import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
function isolated(){try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}}
test('Stage 7 schema isolation restricts direct public access and prevents insecure migration commit',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {inspectSchemaIsolation,assertSchemaIsolation}=await import('../server/postgres-schema-isolation.ts');
 const {runPostgresMigrations}=await import('../server/postgres-migrations.ts');
 const pool=getPostgresPool();
 const client=await pool.connect();
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-hardening-migrations-'));
 try{
  const status=await inspectSchemaIsolation(client);
  assert.equal(status.valid,true);assert.equal(status.tableCount,status.rlsCount);assert.equal(status.exposedGrants,0);
  await client.query('BEGIN');
  try{
   await client.query('CREATE ROLE anon NOLOGIN');
   await client.query('CREATE ROLE authenticated NOLOGIN');
   await client.query('SET LOCAL ROLE anon');
   await assert.rejects(client.query('SELECT * FROM users LIMIT 1'),/permission denied/);
  }finally{await client.query('ROLLBACK');}
  await client.query('BEGIN');
  try{
   await client.query('CREATE TABLE reconstruction_scope_probe(id integer)');
   await client.query('ALTER TABLE reconstruction_scope_probe ENABLE ROW LEVEL SECURITY');
   await client.query('GRANT SELECT(id) ON reconstruction_scope_probe TO PUBLIC');
   await assert.rejects(assertSchemaIsolation(client),/AMS_SCHEMA_ISOLATION_FAILED/);
  }finally{await client.query('ROLLBACK');}
  await fs.cp(path.resolve('db/postgres'),dir,{recursive:true});
  await fs.writeFile(path.join(dir,'060_synthetic_insecure_probe.sql'),'CREATE TABLE reconstruction_scope_probe(id integer);');
  await assert.rejects(runPostgresMigrations(dir),/AMS_SCHEMA_ISOLATION_FAILED/);
  assert.equal((await client.query("SELECT to_regclass('public.reconstruction_scope_probe') AS r")).rows[0].r,null);
  assert.equal((await client.query("SELECT count(*)::int AS n FROM schema_migrations WHERE version='060_synthetic_insecure_probe'")).rows[0].n,0);
 }finally{client.release();await fs.rm(dir,{recursive:true,force:true});await closePostgresPool();}
});

test('Production readiness and vault status retain independent evidence if storage configuration is absent',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 process.env.KAPITECH_DATA_ENCRYPTION_KEY='a'.repeat(64);
 process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER='s3-compatible';
 delete process.env.KAPITECH_DOCUMENT_STORAGE_ENDPOINT;
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');
 const {apiRouter}=await import('../server/routes.ts');
 const express=(await import('express')).default;
 const pg=getPostgresPool(),id='s7-readiness-fixture';
 const app=express();app.use(express.json());app.use('/api',apiRouter);
 const srv=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>{if(srv.listening)r();else{srv.once('listening',r);srv.once('error',j);}});
 const base='http://127.0.0.1:'+(srv.address() as import('node:net').AddressInfo).port+'/api';
 try{
  await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,mfa_enabled,division,status) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','{}',true,'Executive','active')`,[id,id+'@example.test']);
  const token=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token!;
  const headers={Cookie:'kapi_session='+token};
  const response=await fetch(base+'/system/production-readiness',{headers});assert.equal(response.status,409);
  const result=await response.json();assert.equal(result.productionReady,false);assert.equal(Object.keys(result.gates).length,11);
  assert.equal(result.gates.postgres,true);assert.equal(result.gates.mfa,false);assert.equal(result.gates.migrations,true);assert.equal(result.gates.schemaIsolation,true);assert.equal(result.gates.documentStorage,false);
  assert.equal(result.status.documentStorage.databaseAvailable,true);assert.equal(result.status.documentStorage.objectStorageConfigured,false);
  const vault=await fetch(base+'/system/document-vault/status',{headers});assert.equal(vault.status,200);
  assert.equal((await vault.json()).status.productionReady,false);
 }finally{
  await new Promise<void>(r=>srv.close(()=>r()));
  await pg.query('DELETE FROM users WHERE id=$1',[id]);await closePostgresPool();
 }
});
