#!/usr/bin/env node
/**
 * Standalone, provider-neutral backup artifact preparation for a future
 * Hostinger cron or supervised operator. This candidate is deliberately
 * synthetic-only. Production activation requires a separately reviewed host,
 * account, offsite destination, access, retention and recovery policy.
 * No application server routes, database mutations, automatic deletion or
 * network uploads. Only encrypted artifacts are persisted by create.
 */
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {pathToFileURL} from 'node:url';

const exec=promisify(execFile),magic=Buffer.from('KAPI-PGDUMP-AESGCM-V1\n');
const sha=b=>createHash('sha256').update(b).digest('hex');
const stamp=()=>new Date().toISOString();
const safeError=(code)=>new Error(code);
export function syntheticSource(value){
 let url;try{url=new URL(value);}catch{throw safeError('BACKUP_SOURCE_INVALID');}
 if(!['postgresql:','postgres:'].includes(url.protocol)||url.hostname!=='127.0.0.1'||!url.port||url.port==='5432'||
   !/^\/ams_[a-z0-9_]+_test$/.test(url.pathname)||!url.username||url.search||url.hash)
   throw safeError('BACKUP_REQUIRES_ISOLATED_SYNTHETIC_SOURCE');
 return url;
}
function cliEnv(url){
 return {PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:process.env.TEMP,TMP:process.env.TMP,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,LANG:'C',PGCONNECT_TIMEOUT:'5',PGSSLMODE:'disable',
  PGHOST:url.hostname,PGPORT:url.port,PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1)};
}
export async function preflight(){
 const versions={};
 for(const name of ['pg_dump','pg_restore']){
  try{const {stdout}=await exec(name,['--version'],{timeout:5000,maxBuffer:4096});const m=stdout.match(/PostgreSQL\)?\s*\)?\s*(\d+(?:\.\d+)?)/i)||stdout.match(/\b(\d+\.\d+)\b/);versions[name]={available:true,version:m?.[1]||'unknown'};}
  catch{versions[name]={available:false,version:null};}
 }
 return {node:process.versions.node,tools:versions,syntheticOnly:true,hostVerified:false,productionReady:false};
}
/** Verify equivalent private permissions on both POSIX and NTFS. Fail closed
 * when an ACL cannot be read; never relax permissions to make a backup run. */
export async function assertPrivateBackupPath(filename,kind){
 const st=await fsp.lstat(filename);
 if(st.isSymbolicLink()||!(kind==='directory'?st.isDirectory():st.isFile()))throw safeError('BACKUP_PATH_MUST_BE_REGULAR');
 if(process.platform!=='win32'){
  if((st.mode&0o077)!==0)throw safeError(kind==='directory'?'BACKUP_DIRECTORY_REQUIRES_MODE_0700':'BACKUP_FILE_REQUIRES_MODE_0600');return;
 }
 const command=[
  "$ErrorActionPreference='Stop'",
  "$p=$env:AMS_BACKUP_ACL_PATH",
  "$item=Get-Item -Force -LiteralPath $p",
  "if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { exit 3 }",
  "$who=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value",
  "$allowed=@($who,'S-1-5-18','S-1-5-32-544')",
  "$acl=Get-Acl -LiteralPath $p",
  "if($allowed -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value){ exit 5 }",
  "foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){ if($rule.AccessControlType -eq 'Allow' -and $allowed -notcontains $rule.IdentityReference.Value){ exit 4 } }",
  "Write-Output 'PRIVATE_ACL_VERIFIED'"
 ].join('; ');
 try{const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,AMS_BACKUP_ACL_PATH:filename},timeout:10000,windowsHide:true,maxBuffer:4096});if(stdout.trim()!=='PRIVATE_ACL_VERIFIED')throw Error('ACL');}
 catch{throw safeError('BACKUP_WINDOWS_PRIVATE_ACL_REQUIRED');}
}
async function privateDir(dir){
 if(!path.isAbsolute(dir))throw safeError('BACKUP_DIRECTORY_MUST_BE_ABSOLUTE');
 const real=await fsp.realpath(dir),resolved=path.resolve(dir);
 if((process.platform==='win32'?real.toLowerCase()!==resolved.toLowerCase():real!==resolved)||/(^|[\\/])(public_html|www|htdocs|dist)([\\/]|$)/i.test(real))throw safeError('BACKUP_DIRECTORY_MUST_BE_PRIVATE');
 await assertPrivateBackupPath(real,'directory');return real;
}
async function openPrivateFile(filename){
 await assertPrivateBackupPath(filename,'file');
 const before=await fsp.lstat(filename,{bigint:true}),fd=await fsp.open(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
 try{const opened=await fd.stat({bigint:true}),after=await fsp.lstat(filename,{bigint:true});
  if(!opened.isFile()||!after.isFile()||after.isSymbolicLink()||before.dev!==opened.dev||before.ino!==opened.ino||after.dev!==opened.dev||after.ino!==opened.ino)throw safeError('BACKUP_PATH_MUST_BE_REGULAR');
  return fd;
 }catch(e){await fd.close();throw e;}
}
async function readKey(filename){
 if(!path.isAbsolute(filename))throw safeError('BACKUP_KEY_FILE_MUST_BE_ABSOLUTE');
 const fd=await openPrivateFile(filename);
 try{const st=await fd.stat();if(st.size>128)throw safeError('BACKUP_KEY_INVALID');
  const raw=await fd.readFile(),key=raw.length===32?raw:Buffer.from(raw.toString('utf8').trim(),'hex');
  if(key.length!==32||!(raw.length===32||/^[a-f0-9]{64}$/i.test(raw.toString('utf8').trim())))throw safeError('BACKUP_KEY_INVALID');
  return key;
 }finally{await fd.close();}
}
export const manifestMac=(manifest,key)=>{const macKey=createHmac('sha256',key).update('KAPI-BACKUP-MANIFEST-KEY-V1').digest();try{return createHmac('sha256',macKey).update('KAPI-MANIFEST-V1\n').update(JSON.stringify(manifest)).digest('hex');}finally{macKey.fill(0);}};
function readManifestEnvelope(raw,key){
 let envelope;try{envelope=JSON.parse(raw);}
 catch{throw safeError('BACKUP_MANIFEST_INVALID');}
 const m=envelope?.manifest,mac=envelope?.mac;
 if(!m||m.version!==1||m.environment!=='synthetic'||m.scope!=='ams-dedicated-database'||!/^\d{4}-\d{2}-\d{2}T/.test(m.startedAt)||!Number.isFinite(Date.parse(m.completedAt))||
   !/^[a-f0-9]{64}$/.test(mac||'')||!timingSafeEqual(Buffer.from(mac,'hex'),Buffer.from(manifestMac(m,key),'hex'))||
   !/^[a-f0-9]{64}$/.test(m.encryptedSha256)||!/^[a-f0-9]{64}$/.test(m.dumpSha256)||!Number.isSafeInteger(m.encryptedBytes)||m.encryptedBytes<magic.length+12+16+5)
   throw safeError('BACKUP_MANIFEST_AUTHENTICATION_FAILED');
 return m;
}
function hashTransform(hash){return new Transform({transform(chunk,_enc,cb){hash.update(chunk);cb(null,chunk);}});}
function requireSynthetic(){if(process.env.KAPITECH_TEMP_BACKUP_MODE!=='synthetic')throw safeError('BACKUP_PRODUCTION_TRANSPORT_DISABLED');}
export async function createBackup({sourceUrl,dir,keyFile}){
 requireSynthetic();const source=syntheticSource(sourceUrl),output=await privateDir(dir),key=await readKey(keyFile);
 const lock=path.join(output,'.ams-backup.lock');let lockFile;
 try{lockFile=await fsp.open(lock,'wx',0o600);}catch{key.fill(0);throw safeError('BACKUP_ALREADY_RUNNING_OR_LOCK_UNAVAILABLE');}
 let staging;try{
  staging=await fsp.mkdtemp(path.join(output,'.partial-'));await assertPrivateBackupPath(staging,'directory');
  const id='ams-'+Date.now()+'-'+randomBytes(6).toString('hex'),artifact=path.join(staging,'backup.kapienc');
  const startedAt=stamp(),iv=randomBytes(12),header=Buffer.concat([magic,iv]),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(header);await fsp.writeFile(artifact,header,{flag:'wx',mode:0o600});
  const dumpHash=createHash('sha256'),encryptedHash=createHash('sha256');encryptedHash.update(header);
  const version=(await preflight()).tools.pg_dump;
  if(!version.available)throw safeError('BACKUP_PG_DUMP_UNAVAILABLE');
  // No connection string in argv. The whole dedicated synthetic database is archived;
  // real provider-managed schema/role scope and object vault need separate review.
  const child=spawn('pg_dump',['--format=custom','--no-password'],{env:cliEnv(source),stdio:['ignore','pipe','pipe']});
  child.stderr.resume(); // protected diagnostics are not copied into app/cron logs
  let expired=false;const timer=setTimeout(()=>{expired=true;child.kill('SIGTERM');setTimeout(()=>child.kill('SIGKILL'),2000).unref();},8*60*1000);timer.unref();
  const childDone=new Promise((resolve,reject)=>{child.once('error',()=>reject(safeError('BACKUP_PG_DUMP_START_FAILED')));child.once('close',code=>code===0&&!expired?resolve():reject(safeError(expired?'BACKUP_TIMEOUT':'BACKUP_PG_DUMP_FAILED')));});
  try{await Promise.all([childDone,pipeline(child.stdout,hashTransform(dumpHash),cipher,hashTransform(encryptedHash),fs.createWriteStream(artifact,{flags:'a',mode:0o600}))]);}
  catch(error){child.kill('SIGKILL');await childDone.catch(()=>{});throw error;}
  finally{clearTimeout(timer);}
  const tag=cipher.getAuthTag();encryptedHash.update(tag);await fsp.appendFile(artifact,tag);
  const st=await fsp.stat(artifact),manifest={
   version:1,environment:'synthetic',scope:'ams-dedicated-database',startedAt,completedAt:stamp(),sourceBinding:sha(source.hostname+':'+source.port+source.pathname),
   pgDumpVersion:version.version,dumpSha256:dumpHash.digest('hex'),encryptedSha256:encryptedHash.digest('hex'),encryptedBytes:st.size,
   offsiteVerified:false,documentVaultVerified:false,retentionVerified:false,productionReady:false
  };
  await fsp.writeFile(path.join(staging,'manifest.json'),JSON.stringify({manifest,mac:manifestMac(manifest,key)},null,2),{flag:'wx',mode:0o600});
  // Publish an encrypted artifact and manifest together; neither partial nor
  // unsuccessful dump can appear as latest. Never delete prior snapshots.
  const final=path.join(output,id);await fsp.rename(staging,final);staging=undefined;
  return {directory:final,manifest};
 }finally{
  key.fill(0);if(staging)await fsp.rm(staging,{recursive:true,force:true});await lockFile.close();await fsp.unlink(lock);
 }
}
export async function decryptBackup({artifactDir,outputDir,keyFile}){
 requireSynthetic();const input=await privateDir(artifactDir),output=await privateDir(outputDir),key=await readKey(keyFile);
 let artifact,manifestHandle,partial;try{
  manifestHandle=await openPrivateFile(path.join(input,'manifest.json'));
  const ms=await manifestHandle.stat();if(!ms.isFile()||ms.size>65536)throw safeError('BACKUP_MANIFEST_INVALID');
  const manifest=readManifestEnvelope(await manifestHandle.readFile('utf8'),key);
  artifact=await openPrivateFile(path.join(input,'backup.kapienc'));
  const info=await artifact.stat();if(!info.isFile()||info.size!==manifest.encryptedBytes)throw safeError('BACKUP_ARTIFACT_SIZE_MISMATCH');
  const hash=createHash('sha256');for await(const chunk of artifact.createReadStream({start:0,autoClose:false}))hash.update(chunk);
  if(hash.digest('hex')!==manifest.encryptedSha256)throw safeError('BACKUP_ARTIFACT_HASH_MISMATCH');
  const header=Buffer.alloc(magic.length+12),tag=Buffer.alloc(16);await artifact.read(header,0,header.length,0);await artifact.read(tag,0,16,info.size-16);
  if(!header.subarray(0,magic.length).equals(magic))throw safeError('BACKUP_ARTIFACT_FORMAT_INVALID');
  const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(magic.length));decipher.setAAD(header);decipher.setAuthTag(tag);
  const plainHash=createHash('sha256');partial=path.join(output,'.restore-'+randomBytes(10).toString('hex')+'.tmp');
  await pipeline(artifact.createReadStream({start:header.length,end:info.size-17,autoClose:false}),decipher,hashTransform(plainHash),fs.createWriteStream(partial,{flags:'wx',mode:0o600}));
  if(plainHash.digest('hex')!==manifest.dumpSha256)throw safeError('BACKUP_PLAINTEXT_HASH_MISMATCH');
  const out=path.join(output,'restore-'+randomBytes(10).toString('hex')+'.dump');await fsp.rename(partial,out);partial=undefined;
  return {dump:out,dumpSha256:manifest.dumpSha256,manifest};
 }finally{key.fill(0);if(partial)await fsp.unlink(partial).catch(()=>{});await artifact?.close();await manifestHandle?.close();}
}
async function main(){
 const op=process.argv[2];
 if(op==='preflight'){console.log(JSON.stringify(await preflight()));return;}
 // Explicit test fixture only. Production environment variables are ignored.
 if(op==='create'){const result=await createBackup({sourceUrl:process.env.KAPITECH_TEMP_BACKUP_TEST_URL,dir:process.env.KAPITECH_TEMP_BACKUP_DIR,keyFile:process.env.KAPITECH_TEMP_BACKUP_KEY_FILE});console.log(JSON.stringify({status:'encrypted-synthetic-backup',manifest:result.manifest}));return;}
 if(op==='decrypt'){const result=await decryptBackup({artifactDir:process.argv[3],outputDir:process.env.KAPITECH_TEMP_BACKUP_DIR,keyFile:process.env.KAPITECH_TEMP_BACKUP_KEY_FILE});console.log(JSON.stringify({status:'verified-synthetic-decryption',dump:result.dump,dumpSha256:result.dumpSha256}));return;}
 throw safeError('USAGE: node scripts/temporary-postgres-backup.mjs preflight|create|decrypt');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(error=>{console.error(/^BACKUP_|^USAGE:/.test(error?.message||'')?error.message:'BACKUP_OPERATION_FAILED');process.exitCode=1;});
