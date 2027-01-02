import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import test from 'node:test';
import {Client} from 'pg';
import {assertSyntheticDatabaseUrl} from '../server/synthetic-recovery-archive.ts';

const q=(x:string)=>'"'+x.replaceAll('"','""')+'"';
test('Stage 13 production-shaped 55 migration source upgrades to 97 with historical content and canonical linked records intact',async t=>{
 let original:URL;try{original=assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 const {runPostgresMigrations,loadPostgresMigrations}=await import('../server/postgres-migrations.ts');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {inspectSchemaIsolation}=await import('../server/postgres-schema-isolation.ts');
 const {migrationReviewBinding,migrationReleaseFingerprint,hasReviewedMigrationVariant}=await import('../server/migration-review-evidence.ts');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-stage13-production-shape-'));
 const required=await loadPostgresMigrations(),historical=await fs.readFile('tests/fixtures/migrations/046_seed_seo_educational_insights_bf07dba.sql');
 const historicalHash=crypto.createHash('sha256').update(historical).digest('hex');
 assert.equal(historicalHash,'a355292211030f74ed90190c99b41e2d34dd08c9f7f85a6ce80ceea0893460e8');
 const baseline=required.filter(m=>Number(m.version.split('_')[0])<=55);
 assert.equal(baseline.length,55);assert.equal(required.length,97);
 for(const m of baseline)await fs.writeFile(path.join(dir,m.version+'.sql'),m.version==='046_seed_seo_educational_insights'?historical:m.sql);
 const name='ams_legacy55_'+crypto.randomBytes(5).toString('hex')+'_test';
 const adminURL=new URL(original);adminURL.pathname='/postgres';const target=new URL(original);target.pathname='/'+name;
 const admin=new Client({connectionString:adminURL.toString()});await admin.connect();let created=false;
 try{
  await closePostgresPool();await admin.query('CREATE DATABASE '+q(name));created=true;process.env.KAPITECH_POSTGRES_URL=target.toString();
  await runPostgresMigrations(dir);const database=getPostgresPool();
  const pre=(await database.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  assert.equal(pre.length,55);assert.equal(pre.find(r=>r.version.startsWith('046_'))?.checksum,historicalHash);
  await database.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status) VALUES('legacy-user','Synthetic pre-upgrade user','legacy-user','legacy@example.test','fixture','fixture','Staff','Operations','{}','Design','active')");
  await database.query("INSERT INTO clients(id,name) VALUES('legacy-client','Synthetic pre-upgrade client')");
  await database.query("INSERT INTO projects(id,client_id,name,status,created_at,updated_at) VALUES('legacy-project','legacy-client','Synthetic pre-upgrade project','planning',NOW(),NOW())");
  await database.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,created_at,updated_at) VALUES('legacy-task','legacy-project','Synthetic pre-upgrade task','todo','medium','legacy-user',NOW(),NOW())");
  const identities=(await database.query('SELECT id,slug FROM cms_insights ORDER BY slug')).rows;
  await runPostgresMigrations();
  const post=(await database.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  assert.equal(post.length,97);assert.deepEqual(post.filter(r=>pre.some(x=>x.version===r.version)),pre);
  const mismatch=required.filter(m=>post.find(r=>r.version===m.version)?.checksum!==m.checksum);
  assert.deepEqual(mismatch.map(x=>x.version),['046_seed_seo_educational_insights']);
  const schema=(await inspectSchemaIsolation(database));assert.equal(schema.valid,true);
  const identity=(await database.query('SELECT datname,oid::text AS oid FROM pg_database WHERE datname=current_database()')).rows[0];
  // Do not fabricate a review artifact for an actual production database.
  assert.equal(hasReviewedMigrationVariant({version:mismatch[0].version,applied:historicalHash,required:mismatch[0].checksum,requiredCount:required.length,databaseBinding:migrationReviewBinding(identity.datname,identity.oid),releaseSha256:migrationReleaseFingerprint(required)}),false);
  const actual=(await database.query("SELECT t.title,t.status,t.priority,p.name AS project_name,c.name AS client_name,u.name AS user_name FROM tasks t JOIN projects p ON p.id=t.project_id JOIN clients c ON c.id=p.client_id JOIN users u ON u.id=t.assignee_user_id WHERE t.id='legacy-task'")).rows[0];
  assert.deepEqual(actual,{title:'Synthetic pre-upgrade task',status:'todo',priority:'medium',project_name:'Synthetic pre-upgrade project',client_name:'Synthetic pre-upgrade client',user_name:'Synthetic pre-upgrade user'});
  assert.deepEqual((await database.query('SELECT id,slug FROM cms_insights ORDER BY slug')).rows,identities);
  t.diagnostic(JSON.stringify({baseline:pre.length,upgraded:post.length,linkedRecordsPreserved:true,insightIdentities:identities.length,rlsTables:schema.rlsCount,knownVariantPreserved:true,productionVariantReviewIssued:false,synthetic:true}));
 }finally{await closePostgresPool();process.env.KAPITECH_POSTGRES_URL=original.toString();if(created)await admin.query('DROP DATABASE '+q(name)+' WITH (FORCE)');await admin.end();await fs.rm(dir,{recursive:true,force:true});}
});
