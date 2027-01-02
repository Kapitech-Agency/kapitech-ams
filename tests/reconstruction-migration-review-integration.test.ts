import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import test from 'node:test';
import {Client} from 'pg';
import {assertSyntheticDatabaseUrl} from '../server/synthetic-recovery-archive.ts';
const sha=(b:Buffer)=>crypto.createHash('sha256').update(b).digest('hex');
const q=(v:string)=>'"'+v.replaceAll('"','""')+'"';
test('Historical migration 046 variant is reviewed without rewriting checksums or existing article identity',async t=>{
 let original:URL;try{original=assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {runPostgresMigrations,loadPostgresMigrations}=await import('../server/postgres-migrations.ts');
 const {verifyMigrationReviewEvidence,migrationReviewBinding,migrationReleaseFingerprint}=await import('../server/migration-review-evidence.ts');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-migration-046-review-'));
 const name='ams_migration_review_'+crypto.randomBytes(5).toString('hex')+'_test';
 const target=new URL(original);target.pathname='/'+name;
 const adminUrl=new URL(original);adminUrl.pathname='/postgres';
 const admin=new Client({connectionString:adminUrl.toString()});await admin.connect();
 let created=false;
 try{
  const current=getPostgresPool(),version='046_seed_seo_educational_insights';
  const required=await loadPostgresMigrations(),expected=required.find(m=>m.version===version)!;
  // Read historical file fetched from repository commit bf07dba3f114a3491cb4ce40eddcabf1a57c8ad8. No reconstructed source.
  const fixture=await fs.readFile('tests/fixtures/migrations/046_seed_seo_educational_insights_bf07dba.sql');
  const historicalChecksum=sha(fixture);
  assert.equal(historicalChecksum,'a355292211030f74ed90190c99b41e2d34dd08c9f7f85a6ce80ceea0893460e8');
  const schemaSQL="SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default,ordinal_position FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position";
  const rowsSQL="SELECT to_jsonb(i)-'id'-'created_at'-'updated_at'-'published_at' AS article FROM cms_insights i ORDER BY slug";
  const currentSchema=(await current.query(schemaSQL)).rows,currentArticles=(await current.query(rowsSQL)).rows;
  const currentIds=(await current.query("SELECT id,slug FROM cms_insights ORDER BY slug")).rows;
  await closePostgresPool();await admin.query('CREATE DATABASE '+q(name));created=true;process.env.KAPITECH_POSTGRES_URL=target.toString();
  await fs.cp(path.resolve('db/postgres'),dir,{recursive:true});await fs.writeFile(path.join(dir,version+'.sql'),fixture);
  await runPostgresMigrations(dir);
  const variant=getPostgresPool();
  const schema=(await variant.query(schemaSQL)).rows,articles=(await variant.query(rowsSQL)).rows,ids=(await variant.query("SELECT id,slug FROM cms_insights ORDER BY slug")).rows;
  assert.deepEqual(schema,currentSchema);
  assert.deepEqual(articles,currentArticles);
  assert.equal((await variant.query("SELECT count(*)::int AS n FROM cms_insights WHERE status='published' AND published_at IS NULL")).rows[0].n,0);
  assert.notDeepEqual(ids,currentIds);
  const before=(await variant.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows;
  assert.equal(before.find(r=>r.version===version)?.checksum,historicalChecksum);
  await runPostgresMigrations();
  assert.deepEqual((await variant.query('SELECT version,checksum FROM schema_migrations ORDER BY version')).rows,before);
  assert.deepEqual((await variant.query("SELECT id,slug FROM cms_insights ORDER BY slug")).rows,ids);
  const identity=(await variant.query('SELECT datname,oid::text AS oid FROM pg_database WHERE datname=current_database()')).rows[0];
  const databaseBinding=migrationReviewBinding(identity.datname,identity.oid),releaseSha256=migrationReleaseFingerprint(required);
  const e={version,databaseBinding,releaseSha256,appliedChecksum:historicalChecksum,requiredChecksum:expected.checksum,migrationCount:required.length,schemaParity:true,articleContentParity:true,identityReferencesPreserved:true,testEnvironment:'isolated',reviewedAt:new Date().toISOString()};
  const raw=Buffer.from(JSON.stringify(e)),hash=sha(raw),binding={version,applied:historicalChecksum,required:expected.checksum,requiredCount:required.length,databaseBinding,releaseSha256};
  assert.equal(verifyMigrationReviewEvidence(raw,hash,binding),true);
  assert.equal(verifyMigrationReviewEvidence(raw,'a'.repeat(64),binding),false);
  assert.equal(verifyMigrationReviewEvidence(raw,hash,{...binding,required:'a'.repeat(64)}),false);
  t.diagnostic(JSON.stringify({migrationCount:required.length,articleCount:articles.length,differentIdentityCount:ids.filter((r,i)=>r.id!==currentIds[i].id).length,historicalChecksum,requiredChecksum:expected.checksum,reviewArtifactSha256:hash}));
 }finally{
  await closePostgresPool();process.env.KAPITECH_POSTGRES_URL=original.toString();
  if(created)await admin.query('DROP DATABASE '+q(name)+' WITH (FORCE)');await admin.end();await fs.rm(dir,{recursive:true,force:true});
 }
});
