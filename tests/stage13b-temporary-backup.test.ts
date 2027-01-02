import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import test from 'node:test';
import {Client} from 'pg';
import {syntheticSource,preflight,createBackup,decryptBackup,assertPrivateBackupPath} from '../scripts/temporary-postgres-backup.mjs';
import {inspectSchemaIsolation} from '../server/postgres-schema-isolation.ts';
const exec=promisify(execFile),sha=(x:Buffer|string)=>crypto.createHash('sha256').update(x).digest('hex');
const q=(x:string)=>'"'+x.replaceAll('"','""')+'"';
test('temporary backup prototype fails closed on non-synthetic mode and remote sources',async()=>{
 for(const url of ['postgresql://postgres@production.example.test:45613/ams_prod_test','postgresql://postgres@127.0.0.1:5432/ams_prod_test','postgresql://postgres@127.0.0.1:45613/postgres','postgresql://postgres@127.0.0.1:45613/ams_prod_test?host=remote.example.test'])
  assert.throws(()=>syntheticSource(url));
 const old=process.env.KAPITECH_TEMP_BACKUP_MODE;delete process.env.KAPITECH_TEMP_BACKUP_MODE;
 try{await assert.rejects(()=>createBackup({sourceUrl:'postgresql://postgres@127.0.0.1:45613/ams_test',dir:'/tmp',keyFile:'/tmp/none'}),/PRODUCTION_TRANSPORT_DISABLED/);}
 finally{if(old!==undefined)process.env.KAPITECH_TEMP_BACKUP_MODE=old;}
});
test('actual pg_dump encryption, hash/MAC verification, no overwrite and verified native restore on synthetic PostgreSQL',async t=>{
 let source:URL;try{source=syntheticSource(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated PostgreSQL *_test');return;}
 const tools=await preflight();if(!tools.tools.pg_dump.available||!tools.tools.pg_restore.available){t.skip('Requires native pg_dump and pg_restore');return;}
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'ams-stage13b-'));
 if(process.platform==='win32'){
  // Restrict this newly-created empty synthetic directory only; no user/production ACL changes.
  const command=["$ErrorActionPreference='Stop'","$p=$env:AMS_BACKUP_TEST_ROOT","$who=[Security.Principal.WindowsIdentity]::GetCurrent().User","$acl=Get-Acl -LiteralPath $p","$acl.SetAccessRuleProtection($true,$false)","foreach($r in @($acl.GetAccessRules($true,$false,[Security.Principal.SecurityIdentifier]))){$acl.RemoveAccessRuleSpecific($r)}","foreach($sid in @($who,(New-Object Security.Principal.SecurityIdentifier('S-1-5-18')))){ $rule=New-Object Security.AccessControl.FileSystemAccessRule($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow');$acl.AddAccessRule($rule) }","Set-Acl -LiteralPath $p -AclObject $acl"].join('; ');
  await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,AMS_BACKUP_TEST_ROOT:temp},timeout:15000,windowsHide:true});
  await assertPrivateBackupPath(temp,'directory');
 }
 const out=path.join(temp,'backup'),dec=path.join(temp,'restore');await fs.mkdir(out,{mode:0o700});await fs.mkdir(dec,{mode:0o700});
 const key=path.join(temp,'key'),wrong=path.join(temp,'wrong');await fs.writeFile(key,crypto.randomBytes(32),{mode:0o600});await fs.writeFile(wrong,crypto.randomBytes(32),{mode:0o600});
 const old=process.env.KAPITECH_TEMP_BACKUP_MODE;process.env.KAPITECH_TEMP_BACKUP_MODE='synthetic';
 const adminUrl=new URL(source);adminUrl.pathname='/postgres';const targetName='ams_'+crypto.randomBytes(5).toString('hex')+'_rehearsal_test',target=new URL(source);target.pathname='/'+targetName;
 const src=new Client({connectionString:source.toString()}),admin=new Client({connectionString:adminUrl.toString()});let targetCreated=false;
 await src.connect();await admin.connect();try{
  const id='temp-backup-'+crypto.randomBytes(4).toString('hex');
  const {encryptSecret,decryptSecret}=await import('../server/secret-crypto.ts');
  const profileId=id+'-profile';
  const profilePlain=JSON.stringify({owner:profileId,kind:'fields',value:{displayName:'Synthetic recovery profile',bio:'private recovery fixture',personalEmail:'private@example.test',additionalPhone:''}});
  const cipher=encryptSecret(profilePlain)!;
  await src.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,permissions,division,status) VALUES($1,'Synthetic backup user',$1,$2,'fixture','fixture','Staff','Operations','{}','Design','active')",[profileId,profileId+'@example.test']);
  await src.query("INSERT INTO user_personal_profiles(user_id,profile_cipher) VALUES($1,$2)",[profileId,cipher]);

  await src.query("INSERT INTO invoices(id,type,subtotal,total,amount_paid,balance_due,currency,status,created_at,updated_at) VALUES($1,'invoice',1000,1000,250,750,'IDR','partially_paid',NOW(),NOW())",[id]);
  await src.query("INSERT INTO invoice_payments(id,invoice_id,amount,paid_at) VALUES($1,$2,250,CURRENT_DATE)",[id+'-payment',id]);
  const opts={sourceUrl:source.toString(),dir:out,keyFile:key};
  await fs.writeFile(path.join(out,'.ams-backup.lock'),'simulated active job',{mode:0o600});
  await assert.rejects(()=>createBackup(opts),/ALREADY_RUNNING/);await fs.unlink(path.join(out,'.ams-backup.lock'));
  const first=await createBackup(opts),second=await createBackup(opts);
  assert.notEqual(first.directory,second.directory);assert.ok((await fs.readdir(out)).length===2);
  assert.equal(first.manifest.productionReady,false);assert.equal(first.manifest.offsiteVerified,false);assert.equal(first.manifest.retentionVerified,false);
  assert.equal(first.manifest.documentVaultVerified,false);assert.equal(first.manifest.scope,'ams-dedicated-database');
  const artifact=path.join(first.directory,'backup.kapienc'),manifestFile=path.join(first.directory,'manifest.json');
  const bytes=await fs.readFile(artifact),manifest=await fs.readFile(manifestFile);
  assert.equal(sha(bytes),first.manifest.encryptedSha256);assert.equal(bytes.includes(Buffer.from('PGDMP')),false);
  await assertPrivateBackupPath(artifact,'file');
  if(process.platform!=='win32')assert.equal((await fs.stat(artifact)).mode&0o777,0o600);
  const decode={artifactDir:first.directory,outputDir:dec,keyFile:key};
  await assert.rejects(()=>decryptBackup({...decode,keyFile:wrong}),/AUTHENTICATION_FAILED/);
  const tampered=Buffer.from(bytes);tampered[50]^=1;await fs.writeFile(artifact,tampered);
  await assert.rejects(()=>decryptBackup(decode),/HASH_MISMATCH/);await fs.writeFile(artifact,bytes);
  const modified=JSON.parse(manifest.toString());modified.manifest.retentionVerified=true;await fs.writeFile(manifestFile,JSON.stringify(modified));
  await assert.rejects(()=>decryptBackup(decode),/AUTHENTICATION_FAILED/);await fs.writeFile(manifestFile,manifest);
  assert.deepEqual(await fs.readdir(dec),[]);
  const plain=await decryptBackup(decode),dump=await fs.readFile(plain.dump);assert.equal(dump.subarray(0,5).toString(),'PGDMP');assert.equal(sha(dump),first.manifest.dumpSha256);
  await admin.query('CREATE DATABASE '+q(targetName));targetCreated=true;
  const {KAPITECH_POSTGRES_URL:_old,...env}=process.env;
  const {stdout}=await exec(process.execPath,['--import','tsx','scripts/postgres-restore-rehearsal.ts',plain.dump],{env:{...env,KAPITECH_POSTGRES_REHEARSAL_URL:target.toString(),KAPITECH_POSTGRES_REHEARSAL_ISOLATED_CLUSTER:'confirmed',KAPITECH_POSTGRES_REHEARSAL_EXPECTED_SHA256:plain.dumpSha256},timeout:30000});
  const verified=JSON.parse(stdout);assert.equal(verified.migrationCount,97);assert.equal(verified.migrationChecksumsVerified,true);
  const restored=new Client({connectionString:target.toString()});await restored.connect();
  try{
   const row=(await restored.query('SELECT total::text,amount_paid::text,balance_due::text FROM invoices WHERE id=$1',[id])).rows[0];
   assert.deepEqual(row,{total:'1000.00',amount_paid:'250.00',balance_due:'750.00'});
   const profile=(await restored.query('SELECT profile_cipher FROM user_personal_profiles WHERE user_id=$1',[profileId])).rows[0];assert.equal(profile.profile_cipher,cipher);assert.equal(decryptSecret(profile.profile_cipher),profilePlain);
   const isolation=await inspectSchemaIsolation(restored);assert.equal(isolation.valid,true);
   const tables=(await src.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows;
   for(const {tablename} of tables){const sql='SELECT to_jsonb(t)::text AS row FROM public.'+q(tablename)+' t ORDER BY to_jsonb(t)::text';assert.deepEqual((await restored.query(sql)).rows,(await src.query(sql)).rows);}
   t.diagnostic(JSON.stringify({tables:tables.length,migrations:verified.migrationCount,encryptedBytes:first.manifest.encryptedBytes,encryptedSha: first.manifest.encryptedSha256,restoreSha:verified.backupSha256,synthetic:true,productionReady:false}));
  }finally{await restored.end();}
 }finally{
  await src.end();if(targetCreated)await admin.query('DROP DATABASE '+q(targetName)+' WITH (FORCE)');await admin.end();
  if(old===undefined)delete process.env.KAPITECH_TEMP_BACKUP_MODE;else process.env.KAPITECH_TEMP_BACKUP_MODE=old;
  await fs.rm(temp,{recursive:true,force:true});
 }
});
