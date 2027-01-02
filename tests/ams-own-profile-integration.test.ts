import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {canonicalProfilePng} from '../server/profile-avatar.ts';

function chunk(name:string,data:Buffer){const type=Buffer.from(name),d=Buffer.concat([type,data]);let crc=0xffffffff;for(const byte of d){crc^=byte;for(let i=0;i<8;i++)crc=(crc&1)?(crc>>>1)^0xedb88320:crc>>>1;}const out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length);d.copy(out,4);out.writeUInt32BE((crc^0xffffffff)>>>0,8+data.length);return out;}
function makePng(w=1,h=1){const header=Buffer.alloc(13);header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;const input=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('tEXt',Buffer.from('Comment\0private-metadata-fixture')),chunk('IDAT',deflateSync(Buffer.from([0,0,100,200,255]))),chunk('IEND',Buffer.alloc(0))]);return 'data:image/png;base64,'+input.toString('base64');}
test('Profile PNG canonicalization strips metadata and rejects invalid dimensions, signature, CRC and external image',()=>{
 const input=makePng(),canonical=canonicalProfilePng(input);assert.equal(canonical.includes(Buffer.from('private-metadata-fixture')),false);assert.equal(canonical.includes(Buffer.from('tEXt')),false);
 assert.deepEqual(canonicalProfilePng('data:image/png;base64,'+canonical.toString('base64')),canonical);
 for(const bad of ['https://external.example/image.png','data:image/svg+xml;base64,PHN2Zy8+',makePng(257,1),makePng(1,0),makePng(2,2),'data:image/png;base64,AAAA'])assert.throws(()=>canonicalProfilePng(bad),/PROFILE_PHOTO_INVALID/);
 const mutated=Buffer.from(input.split(',')[1],'base64');mutated[25]^=1;assert.throws(()=>canonicalProfilePng('data:image/png;base64,'+mutated.toString('base64')),/PROFILE_PHOTO_INVALID/);
});
test('Own profile persists encrypted, versioned and private fields, avatar opt-in and authorized project directory',async t=>{
 const url=new URL(process.env.KAPITECH_POSTGRES_URL||'http://invalid');if(url.hostname!=='127.0.0.1'||!url.pathname.endsWith('_test')){t.skip('Requires isolated PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const {inspectSchemaIsolation}=await import('../server/postgres-schema-isolation.ts');
 const express=(await import('express')).default,db=getPostgresPool(),prefix='own-profile-'+crypto.randomUUID(),roles=['Creative Staff','IT Development Staff','Executive Project','Chief People Officer','CEO','Sales Officer','Creative Staff'] as const,ids=roles.map((_,i)=>prefix+'-'+i);
 const app=express();app.use(express.json({limit:'512kb'}));app.use('/api',apiRouter);const server=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>server.listening?r():server.once('listening',r).once('error',j));
 const base='http://127.0.0.1:'+(server.address() as import('node:net').AddressInfo).port+'/api';const headers:Record<string,string>[]=[];
 try{
  for(let i=0;i<roles.length;i++){const role=roles[i];await auth.createUser({id:ids[i],name:role,username:ids[i],email:ids[i]+'@example.test',passwordHash:'fixture',salt:'fixture',role,businessRole:role,...ACCESS_PROFILES[role],mfaEnabled:i!==6,status:'active',lastLogin:'',createdAt:new Date().toISOString()});const token=(await createSession((await auth.findUserById(ids[i]))!,'127.0.0.1','fixture')).token;headers.push({Cookie:'kapi_session='+token+'; kapi_csrf=fixture','X-CSRF-Token':'fixture','Content-Type':'application/json'});}
  const call=(i:number,path:string,method='GET',body?:unknown)=>fetch(base+path,{method,headers:headers[i],...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const check=async(i:number,path:string,method:string,body:unknown,status:number)=>{const r=await call(i,path,method,body);const data=await r.json();assert.equal(r.status,status,JSON.stringify(data));return data;};
  const own='/auth/profile',avatar='/auth/profile/avatar/'+ids[0],photo=makePng(),canonical=canonicalProfilePng(photo);
  assert.equal((await fetch(base+own)).status,401);await check(6,own,'GET',undefined,403);
  const initial=await check(0,own,'GET',undefined,200);assert.equal(initial.profile.version,0);assert.equal(initial.profile.displayName,'Creative Staff');assert.equal(initial.profile.avatarUrl,null);
  const input={version:0,displayName:'Synthetic display',bio:'Private bio fixture',personalEmail:'personal-fixture@example.test',additionalPhone:'+62 1234567',shareAvatar:false,avatarAction:'replace',avatarData:photo};
  const csrf=await fetch(base+own,{method:'PUT',headers:{Cookie:headers[0].Cookie,'Content-Type':'application/json'},body:JSON.stringify(input)});assert.equal(csrf.status,403);
  await check(0,own,'PUT',{...input,userId:ids[1]},400);await check(0,own,'PUT',{...input,role:'CEO'},400);await check(0,own,'PUT',{...input,avatarData:'https://outside.example/avatar.png'},400);await check(0,own,'PUT',{...input,personalEmail:'invalid'},400);
  const saved=await check(0,own,'PUT',input,200);assert.equal(saved.profile.version,1);assert.equal(saved.profile.personalEmail,input.personalEmail);assert.equal(saved.profile.displayName,input.displayName);assert.equal(saved.profile.shareAvatar,false);assert.equal(saved.profile.avatarUrl,'/api'+avatar+'?v=1');assert.ok(!JSON.stringify(saved).includes('data:image'));
  const row=(await db.query('SELECT profile_cipher,avatar_cipher,version,share_avatar FROM user_personal_profiles WHERE user_id=$1',[ids[0]])).rows[0];assert.equal(row.version,1);assert.match(row.profile_cipher,/^KAPI-SECRET-V1:/);assert.match(row.avatar_cipher,/^KAPI-SECRET-V1:/);assert.doesNotMatch(JSON.stringify(row),/Synthetic display|Private bio fixture|personal-fixture|1234567|private-metadata/);
  const img=await call(0,avatar);assert.equal(img.status,200);assert.match(img.headers.get('content-type')||'',/^image\/png/);assert.match(img.headers.get('cache-control')||'',/no-store/);assert.equal(img.headers.get('x-content-type-options'),'nosniff');assert.deepEqual(Buffer.from(await img.arrayBuffer()),canonical);
  for(const i of [1,2,3,4,5])assert.equal((await call(i,avatar)).status,404);
  const prior=(await check(2,'/auth/task-assignees','GET',undefined,200)).assignees.find((a:any)=>a.id===ids[0]);assert.equal(prior.imageUrl,undefined);
  const changed={version:1,displayName:'Synthetic display revised',bio:input.bio,personalEmail:input.personalEmail,additionalPhone:input.additionalPhone,avatarAction:'keep',shareAvatar:true};
  const concurrent=await Promise.all([call(0,own,'PUT',changed),call(0,own,'PUT',changed)]);assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);
  const shared=await check(0,own,'GET',undefined,200);assert.equal(shared.profile.version,2);assert.equal(shared.profile.shareAvatar,true);
  for(const i of [2,3,4]){const x=await call(i,avatar);assert.equal(x.status,200);assert.deepEqual(Buffer.from(await x.arrayBuffer()),canonical);const directory=await check(i,'/auth/task-assignees','GET',undefined,200),entry=directory.assignees.find((a:any)=>a.id===ids[0]);assert.equal(entry.imageUrl,'/api'+avatar+'?v=2');assert.equal(entry.name,'Creative Staff');assert.doesNotMatch(JSON.stringify(entry),/Private bio fixture|personal-fixture|1234567/);}
  for(const i of [1,5,6])assert.equal((await call(i,avatar)).status,i===6?403:404);
  const owner=(await auth.findUserById(ids[0]))!;assert.equal(owner.name,'Creative Staff');assert.equal(owner.businessRole,'Creative Staff');assert.deepEqual(owner.permissions,ACCESS_PROFILES['Creative Staff'].permissions);assert.equal(owner.mfaEnabled,true);
  await check(4,own,'PUT',{version:0,displayName:'CEO profile',bio:'',personalEmail:'',additionalPhone:'',avatarAction:'keep',shareAvatar:false},200);
  const otherProfile=await check(1,own,'GET',undefined,200);assert.equal(otherProfile.profile.version,0);assert.equal(otherProfile.profile.personalEmail,'');
  await check(0,own,'PUT',{...changed,version:2,shareAvatar:false},200);assert.equal((await call(2,avatar)).status,404);
  await check(0,own,'PUT',{...changed,version:3,shareAvatar:true,avatarAction:'remove'},200);
  const removed=await check(0,own,'GET',undefined,200);assert.equal(removed.profile.avatarUrl,null);assert.equal(removed.profile.shareAvatar,false);assert.equal((await call(0,avatar)).status,404);
  const audit=(await db.query("SELECT details FROM audit_logs WHERE action='OWN_PROFILE_UPDATED' AND actor_user_id=$1",[ids[0]])).rows;assert.equal(audit.length,4);assert.doesNotMatch(JSON.stringify(audit),/Private bio fixture|personal-fixture|1234567|Synthetic display/);
  const cols=(await db.query("SELECT relrowsecurity FROM pg_class WHERE oid='user_personal_profiles'::regclass")).rows[0];assert.equal(cols.relrowsecurity,true);assert.equal((await inspectSchemaIsolation(db)).valid,true);
  const events=(await db.query("SELECT DISTINCT audience,topic FROM ams_live_changes WHERE topic='profile' AND (audience=$1 OR audience IN ('r:project','r:people'))",['u:'+ids[0]])).rows;assert.ok(events.some(r=>r.audience==='u:'+ids[0]));assert.ok(events.some(r=>r.audience==='r:project'));
  // Revoke current authenticated access through canonical master lifecycle and verify own profile is inaccessible.
  await check(4,'/auth/users/'+ids[0],'PUT',{accessLevel:'Staff',businessRole:'Creative Staff',status:'suspended'},200);await check(0,own,'GET',undefined,401);assert.equal((await call(2,avatar)).status,404);
 }finally{await new Promise<void>(r=>server.close(()=>r()));await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[ids]);await closePostgresPool();}
});
