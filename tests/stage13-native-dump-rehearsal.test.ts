import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import test from 'node:test';
import {Client} from 'pg';
import {assertSyntheticDatabaseUrl} from '../server/synthetic-recovery-archive.ts';
import {inspectSchemaIsolation} from '../server/postgres-schema-isolation.ts';

const exec=promisify(execFile);
const q=(x:string)=>'"'+x.replaceAll('"','""')+'"';
const sha=(x:string|Buffer)=>crypto.createHash('sha256').update(x).digest('hex');
async function snapshot(client:Client){
 const result:Record<string,{count:number;hash:string}>={};
 const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(x=>x.tablename);
 for(const table of tables){
  const rows=(await client.query('SELECT to_jsonb(t)::text AS row FROM public.'+q(table)+' t ORDER BY to_jsonb(t)::text')).rows;
  result[table]={count:rows.length,hash:sha(JSON.stringify(rows.map(r=>r.row)))};
 }
 const seq:Record<string,unknown>={};
 for(const {sequencename:name} of (await client.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename")).rows)
  seq[name]=(await client.query('SELECT last_value::text,is_called FROM public.'+q(name))).rows[0];
 return {result,seq};
}
test('Stage 13 native pg_dump and guarded pg_restore preserve synthetic rows, sequence state, migration history and isolation',async t=>{
 let source:URL;try{source=assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 try{await exec('pg_dump',['--version']);await exec('pg_restore',['--version']);}catch{t.skip('Requires native PostgreSQL client utilities');return;}
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ams-stage13-native-'));
 const suffix=crypto.randomBytes(4).toString('hex'),targetName='ams_'+suffix+'_rehearsal_test',dirtyName='ams_'+suffix+'_dirty_rehearsal_test';
 const target=new URL(source);target.pathname='/'+targetName;const dirty=new URL(source);dirty.pathname='/'+dirtyName;
 const adminUrl=new URL(source);adminUrl.pathname='/postgres';const admin=new Client({connectionString:adminUrl.toString()});
 const src=new Client({connectionString:source.toString()});await admin.connect();await src.connect();
 const targets:string[]=[];
 try{
  const id='native-recovery-'+suffix;
  await src.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test']);
  await src.query("INSERT INTO invoices(id,type,subtotal,total,amount_paid,balance_due,currency,status,created_at,updated_at) VALUES($1,'invoice',1250000,1250000,250000,1000000,'IDR','partially_paid',NOW(),NOW())",[id+'-invoice']);
  await src.query("INSERT INTO invoice_payments(id,invoice_id,amount,paid_at) VALUES($1,$2,250000,CURRENT_DATE)",[id+'-payment',id+'-invoice']);
  const expected=await snapshot(src),backup=path.join(dir,'native.dump');
  const start=Date.now();
  await exec('pg_dump',['--format=custom','--no-owner','--file',backup,'--dbname='+source.toString()],{timeout:30000});
  const backupHash=sha(await fs.readFile(backup));
  for(const name of [targetName,dirtyName]){await admin.query('CREATE DATABASE '+q(name));targets.push(name);}
  const dirtyConn=new Client({connectionString:dirty.toString()});await dirtyConn.connect();await dirtyConn.query('CREATE SCHEMA foreign_fixture; CREATE TABLE foreign_fixture.existing(id int)');await dirtyConn.end();
  const {KAPITECH_POSTGRES_URL:_source,...localEnv}=process.env;
  const baseEnv={...localEnv,KAPITECH_POSTGRES_REHEARSAL_URL:target.toString(),KAPITECH_POSTGRES_REHEARSAL_ISOLATED_CLUSTER:'confirmed',KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256:backupHash};
  const run=(env:NodeJS.ProcessEnv)=>exec(process.execPath,['--import','tsx','scripts/postgres-restore-rehearsal.ts',backup],{env,timeout:30000});
  await assert.rejects(()=>run({...baseEnv,KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256:'a'.repeat(64)}),/SHA-256/);
  await assert.rejects(()=>run({...baseEnv,KAPITECH_POSTGRES_REHEARSAL_URL:dirty.toString()}),/empty PostgreSQL database/);
  const {stdout}=await run(baseEnv);const result=JSON.parse(stdout);
  assert.equal(result.status,'verified');assert.equal(result.migrationChecksumsVerified,true);assert.equal(result.backupSha256,backupHash);
  const restored=new Client({connectionString:target.toString()});await restored.connect();
  try{
   assert.deepEqual(await snapshot(restored),expected);
   const isolation=await inspectSchemaIsolation(restored);assert.equal(isolation.valid,true);
   const invoice=(await restored.query('SELECT total::text,amount_paid::text,balance_due::text FROM invoices WHERE id=$1',[id+'-invoice'])).rows[0];assert.deepEqual(invoice,{total:'1250000.00',amount_paid:'250000.00',balance_due:'1000000.00'});
  }finally{await restored.end();}
  await assert.rejects(()=>run(baseEnv),/empty PostgreSQL database/);
  t.diagnostic(JSON.stringify({tables:Object.keys(expected.result).length,rowCount:Object.values(expected.result).reduce((s,x)=>s+x.count,0),sequenceCount:Object.keys(expected.seq).length,migrations:result.migrationCount,backupHash,backupBytes:result.backupBytes,restoreSeconds:result.elapsedSeconds,elapsedSeconds:(Date.now()-start)/1000,synthetic:true}));
 }finally{
  await src.end();for(const name of targets)await admin.query('DROP DATABASE '+q(name)+' WITH (FORCE)');await admin.end();await fs.rm(dir,{recursive:true,force:true});
 }
});
