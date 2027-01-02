import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {Client,type PoolClient} from 'pg';
import {assertSyntheticDatabaseUrl,sealRecoveryArchive,openRecoveryArchive} from '../server/synthetic-recovery-archive.ts';
const q=(v:string)=>'"'+v.replaceAll('"','""')+'"';
const sha=(value:Buffer|string)=>crypto.createHash('sha256').update(value).digest('hex');
type Q=Pick<Client,'query'>|Pick<PoolClient,'query'>;
async function snapshot(client:Q){
 const tables=(await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")).rows.map(r=>String(r.tablename));
 const data:Record<string,string[]>={};
 for(const table of tables)data[table]=(await client.query(`SELECT to_jsonb(t)::text AS row FROM public.${q(table)} t ORDER BY to_jsonb(t)::text`)).rows.map(r=>r.row);
 const sequenceNames=(await client.query("SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename")).rows.map(r=>String(r.sequencename));
 const sequences:Record<string,{last_value:string;is_called:boolean}>={};
 for(const name of sequenceNames)sequences[name]=(await client.query(`SELECT last_value::text,is_called FROM public.${q(name)}`)).rows[0];
 return {tables,data,sequences};
}
async function insertData(client:Q,snap:Awaited<ReturnType<typeof snapshot>>){
 const live=await snapshot(client);assert.deepEqual(live.tables,snap.tables);
 const fks=(await client.query(`SELECT c.relname AS child,p.relname AS parent FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_class p ON p.oid=x.confrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND x.contype='f' AND c.oid<>p.oid`)).rows;
 const remaining=new Set(snap.tables);
 const order:string[]=[];
 while(remaining.size){
  const next=[...remaining].find(table=>!fks.some(r=>r.child===table&&remaining.has(r.parent)));
  if(!next)throw Error('Recovery requires explicit cyclic-FK strategy.');
  order.push(next);remaining.delete(next);
 }
 // The target contains the migrated schema before data loading. Transport
 // outbox/notification triggers would manufacture new events during logical
 // restoration (and collide with archived identity IDs). In this fresh
 // *synthetic target only*, suspend those named derived triggers; keep
 // business integrity, FK and audit controls active. Restore their exact
 // enabled state before committing, just as a data-before-post-data restore.
 const derived=(await client.query("SELECT c.relname AS table_name,t.tgname,t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT t.tgisinternal AND t.tgname ~ '^(ams_live_|ams_notice_)' ORDER BY c.relname,t.tgname")).rows;
 assert.ok(derived.length>0);assert.ok(derived.every(r=>r.tgenabled==='O'));
 for(const t of derived)await client.query('ALTER TABLE public.'+q(t.table_name)+' DISABLE TRIGGER '+q(t.tgname));
 // Newly created test database only; exact schema inventory must match before clearing migration seeds.
 await client.query('TRUNCATE '+snap.tables.map(t=>'public.'+q(t)).join(',')+' RESTART IDENTITY');
 for(const table of order){
  if(!snap.data[table].length)continue;
  const columns=(await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND is_generated='NEVER' ORDER BY ordinal_position",[table])).rows.map(r=>q(r.column_name)).join(',');
  await client.query(`INSERT INTO public.${q(table)} (${columns}) OVERRIDING SYSTEM VALUE SELECT ${columns} FROM jsonb_populate_recordset(NULL::public.${q(table)},$1::jsonb)`,['['+snap.data[table].join(',')+']']);
 }
 for(const [name,s] of Object.entries(snap.sequences))await client.query('SELECT setval($1::regclass,$2::bigint,$3)',['public.'+q(name),s.last_value,s.is_called]);
 for(const t of derived)await client.query('ALTER TABLE public.'+q(t.table_name)+' ENABLE TRIGGER '+q(t.tgname));
 const disabled=(await client.query("SELECT count(*)::int n FROM pg_trigger WHERE NOT tgisinternal AND tgname ~ '^(ams_live_|ams_notice_)' AND tgenabled<>'O'")).rows[0].n;assert.equal(disabled,0);
}

test('Stage 7 encrypted synthetic logical snapshot restores all database rows and two immutable vault objects',async t=>{
 let source:URL;try{source=assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');}catch{t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DOCUMENT_STORAGE_PROVIDER='local';process.env.KAPITECH_DATA_ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {runPostgresMigrations}=await import('../server/postgres-migrations.ts');
 const {postgresDocumentRepository:docs}=await import('../server/postgres-document-repository.ts');
 const {postgresAuditLogRepository:audit}=await import('../server/postgres-audit-log-repository.ts');
 const {getDocumentStorage}=await import('../server/document-storage.ts');
 const {encryptPrivateDocument,decryptPrivateDocument}=await import('../server/private-document-crypto.ts');
 const {verifyVaultObject}=await import('../server/document-vault-health.ts');
 const {inspectSchemaIsolation}=await import('../server/postgres-schema-isolation.ts');
 const {verifyRestoreEvidence}=await import('../server/backup-restore-evidence.ts');
 const suffix=crypto.randomBytes(5).toString('hex'),targetName='ams_restore_'+suffix+'_test';
 const target=new URL(source);target.pathname='/'+targetName;const adminUrl=new URL(source);adminUrl.pathname='/postgres';
 const admin=new Client({connectionString:adminUrl.toString()});await admin.connect();
 let targetCreated=false;
 const storage=getDocumentStorage(),objectKeys:string[]=[];
 try{
  const pg=getPostgresPool(),id='synthetic-recovery-'+suffix;
  await pg.query(`INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$1,$2,'fixture','fixture','Master','Master','Executive','active',true)`,[id,id+'@example.test']);
  await pg.query("INSERT INTO sessions(token_hash,user_id,created_at,last_activity_at,expires_at) VALUES($1,$2,NOW(),NOW(),NOW()+interval '1 hour')",[sha('session-'+suffix),id]);
  await pg.query("INSERT INTO invoices(id,type,subtotal,total,amount_paid,balance_due,currency,status,created_at,updated_at) VALUES($1,'invoice',1250000,1250000,250000,1000000,'IDR','partially_paid',NOW(),NOW())",[id+'-invoice']);
  await pg.query("INSERT INTO invoice_payments(id,invoice_id,amount,paid_at) VALUES($1,$2,250000,CURRENT_DATE)",[id+'-payment',id+'-invoice']);
  const auditEntry={action:'SYNTHETIC_RECOVERY',actor:id,actorRole:'Fixture',details:'Synthetic recovery fixture'};
  await audit.append(auditEntry);
  await docs.create({id:id+'-doc',name:'Synthetic file',title:'Synthetic file',type:'TXT',mimeType:'text/plain',size:'0 B',sizeBytes:0,category:'General',relatedEntity:'General',relatedId:'',owner:id,ownerUserId:id,accessUserIds:[id],sourceType:'private_file',status:'pending_upload',storageKey:sha('placeholder-'+suffix)},auditEntry);
  const archiveObjects:Record<string,string>={};
  for(let version=1;version<=2;version++){
   const content=Buffer.from('Synthetic private file v'+version),encrypted=encryptPrivateDocument(content),key=sha(suffix+'-'+version);objectKeys.push(key);
   const evidence={contentSha256:sha(content),storageSha256:sha(encrypted),storageProvider:storage.provider,sizeBytes:content.length};
   await docs.reserveUpload(id+'-doc',version,key,id,evidence,auditEntry);await storage.put(key,encrypted);
   await docs.confirmUpload(id+'-doc',version,key,id,{...evidence,mimeType:'text/plain',type:'TXT',size:content.length+' B'},auditEntry);
   archiveObjects[key]=encrypted.toString('base64');
  }
  const connection=await pg.connect();let sourceSnapshot:Awaited<ReturnType<typeof snapshot>>;
  try{await connection.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');sourceSnapshot=await snapshot(connection);await connection.query('COMMIT');}
  finally{connection.release();}
  const backupCreatedAt=new Date().toISOString(),key=crypto.randomBytes(32);
  const archive=sealRecoveryArchive({snapshot:sourceSnapshot,objects:archiveObjects},key,target.toString()),archiveHash=sha(archive);
  assert.throws(()=>openRecoveryArchive(archive,key,source.toString(),archiveHash));assert.throws(()=>openRecoveryArchive(archive,crypto.randomBytes(32),target.toString(),archiveHash));assert.throws(()=>openRecoveryArchive(Buffer.concat([archive,Buffer.from('tampered')]),key,target.toString(),archiveHash));
  assert.throws(()=>assertSyntheticDatabaseUrl('postgresql://production.example.test/actual'));
  const restored=openRecoveryArchive(archive,key,target.toString(),archiveHash);
  const restoreStartedAt=new Date().toISOString(),started=Date.now();
  await closePostgresPool();await admin.query('CREATE DATABASE '+q(targetName));targetCreated=true;
  process.env.KAPITECH_POSTGRES_URL=target.toString();await runPostgresMigrations();
  const targetPool=getPostgresPool(),targetConn=await targetPool.connect();
  try{await targetConn.query('BEGIN');await insertData(targetConn,restored.snapshot);await targetConn.query('COMMIT');}
  catch(error){await targetConn.query('ROLLBACK');throw error;}finally{targetConn.release();}
  const check=await targetPool.connect();let restoredSnapshot;
  try{restoredSnapshot=await snapshot(check);}finally{check.release();}
  assert.deepEqual(restoredSnapshot,sourceSnapshot);
  const row=(await targetPool.query('SELECT total::text,amount_paid::text,balance_due::text FROM invoices WHERE id=$1',[id+'-invoice'])).rows[0];assert.deepEqual(row,{total:'1250000.00',amount_paid:'250000.00',balance_due:'1000000.00'});
  const versionInfo=await docs.versionIntegrity();assert.equal(versionInfo.objects.length,2);
  for(const version of versionInfo.objects){
   await storage.delete(version.storage_key);
   assert.equal(await verifyVaultObject(storage,version),false);
   const encrypted=Buffer.from(restored.objects[version.storage_key],'base64');assert.equal(sha(encrypted),version.storage_sha256);
   await storage.put(version.storage_key,encrypted);assert.equal(await verifyVaultObject(storage,version),true);
   assert.ok(decryptPrivateDocument(encrypted).toString().startsWith('Synthetic private file'));
   const previousKey=process.env.KAPITECH_DATA_ENCRYPTION_KEY;process.env.KAPITECH_DATA_ENCRYPTION_KEY=crypto.randomBytes(32).toString('hex');
   assert.equal(await verifyVaultObject(storage,version),false);process.env.KAPITECH_DATA_ENCRYPTION_KEY=previousKey;
   assert.equal(await verifyVaultObject(storage,{...version,storage_sha256:null}),false);
  }
  assert.deepEqual((await docs.findById(id+'-doc')).accessUserIds,[id]);assert.equal((await audit.verifyChain()).valid,true);assert.equal((await inspectSchemaIsolation(targetPool)).valid,true);
  await targetPool.query('DELETE FROM sessions');assert.equal((await targetPool.query('SELECT count(*)::int AS n FROM sessions')).rows[0].n,0);
  const restoreCompletedAt=new Date().toISOString(),elapsedSeconds=(Date.now()-started)/1000;
  const review={version:1,environment:'test',provider:'synthetic-logical-rehearsal',backupSha256:archiveHash,backupCreatedAt,restoreStartedAt,restoreCompletedAt,retentionDays:35,tableCount:sourceSnapshot.tables.length,schemaMigrationCount:sourceSnapshot.data.schema_migrations.length,rowCount:Object.values(sourceSnapshot.data).reduce((s,r)=>s+r.length,0),tablesMatch:true,rowsMatch:true,migrationsMatch:true,documentObjectsVerified:true,auditChainVerified:true,schemaIsolationVerified:true,oldSessionsRevoked:true};
  assert.ok(elapsedSeconds<3600);
  // The 35-day field is a synthetic policy fixture, not a real retention claim.
  const reviewBytes=Buffer.from(JSON.stringify(review));assert.equal(verifyRestoreEvidence(reviewBytes,sha(reviewBytes),{provider:review.provider,backupSha256:archiveHash,backupCreatedAt,restoreVerifiedAt:restoreCompletedAt,production:false,now:Date.now()}).valid,true);
  assert.equal(verifyRestoreEvidence(reviewBytes,sha(reviewBytes),{provider:review.provider,backupSha256:archiveHash,backupCreatedAt,restoreVerifiedAt:restoreCompletedAt,production:true,now:Date.now()}).valid,false);
  t.diagnostic(JSON.stringify({tables:review.tableCount,rows:review.rowCount,migrations:review.schemaMigrationCount,documents:2,elapsedSeconds,archiveHash,synthetic:true}));
 }finally{
  await closePostgresPool();for(const key of objectKeys)await storage.delete(key);
  process.env.KAPITECH_POSTGRES_URL=source.toString();if(targetCreated)await admin.query('DROP DATABASE '+q(targetName)+' WITH (FORCE)');await admin.end();
 }
});
