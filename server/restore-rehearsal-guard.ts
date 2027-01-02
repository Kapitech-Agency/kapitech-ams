import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';

/**
 * Rehearsal only: use a disposable cluster listening on an explicit loopback
 * port, not a production tunnel, a shared cluster, or a remote database.
 * The separate cluster and absence of production credentials must be verified
 * by the operator; a hostname alone cannot prove cluster isolation.
 */
export function approvedRehearsalTarget(raw:string,productionRaw?:string){
  const u=new URL(raw);
  if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||
    !u.port||u.port==='5432'||!/^\/ams_[a-z0-9_]+_rehearsal_test$/.test(u.pathname)||
    !u.username||u.search||u.hash)throw Error('Restore requires a disposable loopback AMS rehearsal test database on an explicit non-default port.');
  if(productionRaw){
    const production=new URL(productionRaw);
    // Production can be reached through aliases or a different database name.
    // A same database name or same loopback host/port is therefore not allowed.
    const local=['127.0.0.1','localhost','[::1]'].includes(production.hostname);
    if(production.pathname===u.pathname||(local&&(production.port||'5432')===u.port))
      throw Error('PostgreSQL restore rehearsal target must not be the production database.');
  }
  return u;
}

/** Open only a regular file, including on platforms without O_NOFOLLOW.
 * Verify that the same file is still named by the path after open; hashing
 * and snapshotting always use the verified handle, never a second path read. */
async function openRegularBackup(filename:string){
 const before=await fs.promises.lstat(filename,{bigint:true});
 if(!before.isFile()||before.isSymbolicLink())throw Error('PostgreSQL backup must be a regular file, not a symbolic link.');
 const fd=await fs.promises.open(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
 try{
  const opened=await fd.stat({bigint:true}),after=await fs.promises.lstat(filename,{bigint:true});
  if(!opened.isFile()||!after.isFile()||after.isSymbolicLink()||before.dev!==opened.dev||before.ino!==opened.ino||after.dev!==opened.dev||after.ino!==opened.ino)throw Error('PostgreSQL backup path changed or is not a regular file.');
  return fd;
 }catch(error){await fd.close();throw error;}
}

export async function inspectRehearsalArtifact(filename:string,expectedSha:string){
  if(!/^[a-f0-9]{64}$/.test(expectedSha))throw Error('A separately verified expected backup SHA-256 is required.');
  const fd=await openRegularBackup(filename);
  try{
    const st=await fd.stat();
    if(!st.isFile()||st.size<5)throw Error('PostgreSQL backup path must be a regular custom-format dump.');
    const header=Buffer.alloc(5);await fd.read(header,0,5,0);
    if(header.toString('ascii')!=='PGDMP')throw Error('Only trusted PostgreSQL custom-format dumps are accepted; plain SQL and psql meta-commands are refused.');
    const hash=crypto.createHash('sha256');
    await pipeline(fd.createReadStream({start:0,autoClose:false}),new Writable({write(chunk,_encoding,done){hash.update(chunk);done();}}));
    const backupSha256=hash.digest('hex');
    if(backupSha256!==expectedSha)throw Error('Backup artifact SHA-256 does not match the approved manifest.');
    return {backupSha256,backupBytes:st.size};
  }finally{await fd.close();}
}

/** Copy the approved bytes into a private local snapshot; do not invoke
 * pg_restore on a path that can change after hashing. No raw dump is logged.
 */
export async function snapshotRehearsalArtifact(filename:string,expectedSha:string){
 const dir=await fs.promises.mkdtemp(path.join(os.tmpdir(),'ams-approved-rehearsal-'));
 const snapshotPath=path.join(dir,'approved.dump');
 let fd:Awaited<ReturnType<typeof fs.promises.open>>|undefined;
 try{
  fd=await openRegularBackup(filename);
  if(!(await fd.stat()).isFile())throw Error('Backup must be a regular file.');
  await pipeline(fd.createReadStream({start:0,autoClose:false}),fs.createWriteStream(snapshotPath,{flags:'wx',mode:0o600}));
  const evidence=await inspectRehearsalArtifact(snapshotPath,expectedSha);
  return {...evidence,snapshotPath,cleanup:()=>fs.promises.rm(dir,{recursive:true,force:true})};
 }catch(error){await fs.promises.rm(dir,{recursive:true,force:true});throw error;}
 finally{await fd?.close();}
}
