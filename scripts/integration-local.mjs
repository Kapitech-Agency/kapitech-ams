
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import net from 'node:net';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import pg from 'pg';
const exec=promisify(execFile),cwd=process.cwd(),win=process.platform==='win32',bin=process.env.PG_TEST_BIN_DIR;
assert.ok(bin&&/^22\./.test(process.versions.node),'Use Node 22 and a verified PostgreSQL 17 binary directory.');
try{await fs.access(path.join(cwd,'.env'));throw Error('Refusing existing .env');}catch(error){if(error.code!=='ENOENT')throw error;}
const root=await fs.mkdtemp(path.join(os.tmpdir(),'ams-integration-local-')),marker=crypto.randomUUID(),cluster=path.join(root,'pg'),data=path.join(root,'data'),pw=crypto.randomBytes(24).toString('hex');
await fs.writeFile(path.join(root,'SYNTHETIC-MARKER'),marker,{mode:0o600});await fs.writeFile(path.join(root,'password'),pw+'\n',{mode:0o600});await fs.mkdir(data,{mode:0o700});
const pgExe=name=>path.resolve(bin,name+(win?'.exe':''));
const port=async()=>{const s=net.createServer();await new Promise((resolve,reject)=>s.once('error',reject).listen(0,'127.0.0.1',resolve));const p=s.address().port;await new Promise(resolve=>s.close(resolve));return p;};
const pgPort=await port(),db='ams_integration_'+crypto.randomBytes(6).toString('hex')+'_test',url='postgresql://postgres:'+pw+'@127.0.0.1:'+pgPort+'/'+db;
const env={PATH:process.env.PATH,HOME:root,USERPROFILE:root,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:root,TMP:root,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,LANG:process.env.LANG,PG_TEST_BIN_DIR:bin,
 NODE_ENV:'test',APP_URL:'http://127.0.0.1',KAPITECH_DATA_DIR:data,KAPITECH_DATA_SOURCE:'postgres',KAPITECH_POSTGRES_URL:url,KAPITECH_POSTGRES_SSL:'disable',KAPITECH_DOCUMENT_STORAGE_PROVIDER:'local',KAPITECH_DATA_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex'),MANDIRI_ENABLED:'false',MANDIRI_ENVIRONMENT:'disabled'};
const ctl=args=>new Promise((resolve,reject)=>{const child=spawn(pgExe('pg_ctl'),args,{cwd,env,stdio:'ignore',windowsHide:true});const timer=setTimeout(()=>{child.kill();reject(Error('Isolated pg_ctl timeout'));},60000);child.once('error',e=>{clearTimeout(timer);reject(e)});child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Isolated pg_ctl exited '+code))})});
const files=process.argv.slice(2);
assert.ok(files.length&&files.every(file=>/^tests\/[a-z0-9-]+\.test\.ts$/.test(file)),'Specify only isolated test file paths');
let started=false,code=1;
try{
 const ver=(await exec(pgExe('postgres'),['--version'],{env,cwd})).stdout.trim();assert.match(ver,/PostgreSQL\) 17\./);console.log('Synthetic test '+ver);
 await exec(pgExe('initdb'),['-D',cluster,'--no-locale','--encoding=UTF8','--auth=scram-sha-256','-U','postgres','--pwfile='+path.join(root,'password')],{env,cwd,timeout:120000});
 await ctl(['-D',cluster,'-l',path.join(root,'postgres.log'),'-o','-h 127.0.0.1 -p '+pgPort+(win?'':" -c unix_socket_directories=''"),'-w','-t','30','start']);started=true;
 const client=new pg.Client({connectionString:url.replace('/'+db,'/postgres')});await client.connect();try{await client.query('CREATE DATABASE "'+db+'"');}finally{await client.end();}
 await exec(process.execPath,['--import','tsx','scripts/postgres-migrate.ts'],{env,cwd,timeout:120000,maxBuffer:4*1024*1024});
 const verify=new pg.Client({connectionString:url});await verify.connect();try{const count=await verify.query('SELECT count(*)::int AS n FROM schema_migrations');console.log('Applied migrations: '+count.rows[0].n);}finally{await verify.end();}
 const child=spawn(process.execPath,['--import','tsx','--test','--test-concurrency=1',...files],{env,cwd,stdio:'inherit',windowsHide:true});code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',n=>resolve(n??1));});
}finally{
 if(started){const actual=await fs.realpath(root);assert.equal(path.dirname(actual).toLowerCase(),(await fs.realpath(os.tmpdir())).toLowerCase());assert.ok(path.basename(actual).startsWith('ams-integration-local-'));assert.equal(await fs.readFile(path.join(root,'SYNTHETIC-MARKER'),'utf8'),marker);await ctl(['-D',cluster,'-m','fast','-w','-t','30','stop']);}
 console.log('Isolated cluster stopped; no production source used.');
}
process.exitCode=code;
