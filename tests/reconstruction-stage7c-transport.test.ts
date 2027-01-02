import test from 'node:test';
import assert from 'node:assert/strict';
import {X509Certificate} from 'node:crypto';
import {verifiedPostgresTransport} from '../server/postgres-transport.ts';
import {safeErrorDiagnostic} from '../server/safe-error.ts';
test('TLS downgrade and URI overrides fail closed; only non-production loopback permits plaintext',()=>{
 const remote='postgresql://user:secret@db.example.test/ams';
 assert.deepEqual(verifiedPostgresTransport(remote,{},true).ssl,{rejectUnauthorized:true});
 assert.throws(()=>verifiedPostgresTransport(remote,{KAPITECH_POSTGRES_SSL:'disable'},false));
 assert.throws(()=>verifiedPostgresTransport('postgresql://localhost/test',{KAPITECH_POSTGRES_SSL:'disable'},true));
 assert.equal(verifiedPostgresTransport('postgresql://localhost/test',{KAPITECH_POSTGRES_SSL:'disable'},false).ssl,false);
 assert.throws(()=>verifiedPostgresTransport(remote+'?sslmode=no-verify',{},true));
 assert.throws(()=>verifiedPostgresTransport(remote+'?sslrootcert=/tmp/secret',{},true));
 assert.throws(()=>verifiedPostgresTransport(remote,{KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED:'false'},true));
 assert.equal(new URL(verifiedPostgresTransport(remote+'?sslmode=require',{},true).connectionString).searchParams.has('sslmode'),false);
});
test('safe diagnostic excludes raw database URLs, details and unknown error names or codes',()=>{
 const e=Object.assign(new Error('postgresql://admin:password@secret/real'),{detail:'private customer',code:'23505'});
 assert.deepEqual(safeErrorDiagnostic(e),{name:'Error',code:'23505'});
 assert.deepEqual(safeErrorDiagnostic({name:'private',code:'secret'}),{name:'Error'});
});
test('provider encryption review cannot be inferred merely from using PostgreSQL',async()=>{
 const {providerEncryptionEvidence}=await import('../server/provider-encryption-evidence.ts');
 const now=Date.parse('2026-12-31T00:00:00Z');
 assert.equal(providerEncryptionEvidence({},now).reviewedEvidence,false);
 const evidence={KAPITECH_POSTGRES_ENCRYPTION_REVIEWED_AT:'2026-12-30T00:00:00Z',KAPITECH_POSTGRES_ENCRYPTION_EVIDENCE_SHA256:'a'.repeat(64),KAPITECH_POSTGRES_ENCRYPTION_PROVIDER:'reviewed test provider'};
 assert.equal(providerEncryptionEvidence(evidence,now).reviewedEvidence,true);
 assert.equal(providerEncryptionEvidence({...evidence,KAPITECH_POSTGRES_ENCRYPTION_REVIEWED_AT:'2027-01-01'},now).reviewedEvidence,false);
 assert.equal(providerEncryptionEvidence({...evidence,KAPITECH_POSTGRES_ENCRYPTION_EVIDENCE_SHA256:'missing'},now).reviewedEvidence,false);
});

test('direct and shared-pooler Supabase transport uses the official CA and cannot be downgraded by a legacy flag',()=>{
 const direct='postgresql://user:secret@db.exampleproject.supabase.co/postgres';
 const pooler='postgresql://user:secret@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres';
 for(const endpoint of [direct,pooler]) for(const verify of ['true','false','0','no']){
  const config=verifiedPostgresTransport(endpoint,{KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED:verify},true);
  assert.ok(config.ssl && config.ssl.rejectUnauthorized===true && 'ca' in config.ssl);
  const cert=new X509Certificate(config.ssl.ca);
  assert.equal(cert.fingerprint256.replaceAll(':','').toLowerCase(),'807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa');
 }
 assert.throws(()=>verifiedPostgresTransport(direct+'?sslmode=no-verify',{},true));
 assert.throws(()=>verifiedPostgresTransport(direct,{KAPITECH_POSTGRES_SSL:'disable'},true));
 assert.throws(()=>verifiedPostgresTransport(direct.replace('supabase.co','supabase.co.evil.test'),{KAPITECH_POSTGRES_SSL_REJECT_UNAUTHORIZED:'false'},true));
});