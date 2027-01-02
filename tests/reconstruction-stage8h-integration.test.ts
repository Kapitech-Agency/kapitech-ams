import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const isolated=()=>{try{const u=new URL(process.env.KAPITECH_POSTGRES_URL||'');return ['127.0.0.1','localhost','::1','[::1]'].includes(u.hostname)&&u.pathname.endsWith('_test');}catch{return false;}};

test('Stage 8H CMS PostgreSQL saves and edits testimonials using their actual schema',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';
 const {postgresCmsRepository:cms}=await import('../server/postgres-cms-repository.ts');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const db=getPostgresPool(),id='s8h-'+crypto.randomUUID();
 try{
  const created=await cms.create('testimonial',{id,author:'Synthetic author',quote:'Synthetic quote',company:'Synthetic company',isPublished:false});
  assert.equal(created.name,'Synthetic author');assert.equal(created.quote,'Synthetic quote');
  const edited=await cms.update('testimonial',id,{author:'Edited author',quote:'Edited quote',company:'Edited company'});
  assert.equal(edited.author,'Edited author');assert.equal(edited.name,'Edited author');assert.equal(edited.quote,'Edited quote');
  const persisted=await cms.findById('testimonial',id);assert.equal(persisted.name,'Edited author');assert.equal(persisted.company,'Edited company');assert.equal(persisted.isPublished,false);
  assert.equal(await cms.delete('testimonial',id),true);assert.equal(await cms.findById('testimonial',id),null);
 }finally{await db.query("DELETE FROM cms_editorial_reviews WHERE kind='testimonial' AND record_id=$1",[id]);await db.query('DELETE FROM cms_testimonials WHERE id=$1',[id]);await closePostgresPool();}
});

test('Five CMS content types enforce independent review with audited CEO-only self-approval and actual public visibility',async t=>{
 if(!isolated()){t.skip('Requires isolated loopback *_test PostgreSQL');return;}
 process.env.KAPITECH_DATA_SOURCE='postgres';process.env.KAPITECH_DATA_ENCRYPTION_KEY||=crypto.randomBytes(32).toString('hex');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {createSession}=await import('../server/auth.ts');const {apiRouter}=await import('../server/routes.ts');const express=(await import('express')).default;
 const db=getPostgresPool(),prefix='s8h-'+crypto.randomUUID(),author=prefix+'-author',reviewer=prefix+'-reviewer',ceo=prefix+'-ceo',tokens:Record<string,string>={},created:{kind:string;id:string;path:string}[]=[];
 const oldCareer=(await db.query("SELECT value FROM cms_settings WHERE key='careerPositions'")).rows[0];
 const app=express();app.set('trust proxy','loopback');app.use(express.json());app.use('/api',apiRouter);app.use((err:any,_req:any,res:any,_next:any)=>res.status(err.status||500).json({error:err.message}));
 const srv=app.listen(0,'127.0.0.1');await new Promise<void>((r,j)=>srv.listening?r():srv.once('listening',r).once('error',j));const base='http://127.0.0.1:'+(srv.address() as import('node:net').AddressInfo).port+'/api';
 let fixtureIp='192.0.2.10';
 const req=async(path:string,who?:string,method='GET',body?:any)=>{const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','X-Forwarded-For':fixtureIp,...(who?{Cookie:'kapi_session='+tokens[who]+'; kapi_csrf=fixture','X-CSRF-Token':'fixture'}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,body:await r.json()};};
 try{
  for(const id of [author,reviewer]){await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled) VALUES($1,$1,$3,$2,'fixture','fixture','Master','Master','Executive','active',true)",[id,id+'@example.test',id+'.login']);tokens[id]=(await createSession((await auth.findUserById(id))!,'127.0.0.1','fixture')).token!;}
  await db.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status,mfa_enabled,access_level,business_role) VALUES($1,$1,$3,$2,'fixture','fixture','CEO','Master','Management','active',true,'Super Admin','CEO')",[ceo,ceo+'@example.test',ceo+'.login']);
  tokens[ceo]=(await createSession((await auth.findUserById(ceo))!,'127.0.0.1','fixture')).token!;
  const {withHistoryUsernames,withCreatorUsernames}=await import('../server/actor-usernames.ts');
  const raw=[{history:[{actorId:author,actorUsername:'forged'},{actorId:'missing-'+prefix}]}];
  const resolved=await withHistoryUsernames(raw);
  assert.equal(resolved[0].history[0].actorUsername,author+'.login');
  assert.equal(resolved[0].history[1].actorUsername,null);
  assert.equal(raw[0].history[0].actorUsername,'forged','source unchanged');
  const decisions=await withHistoryUsernames([{decisionHistory:[{reviewerId:reviewer,reviewerUsername:'forged'}]}],'decisionHistory');
  assert.equal(decisions[0].decisionHistory[0].reviewerUsername,reviewer+'.login');
  assert.equal((await withCreatorUsernames([{createdByUserId:ceo}]))[0].createdByUsername,ceo+'.login');
  for(const [kind,path,key,payload] of [
   ['service','/cms/services','service',{title:prefix+' service',category:'Development',type:'service',isPublished:true}],
   ['project','/cms/projects','project',{title:prefix+' project',isPublished:true}],
   ['testimonial','/cms/testimonials','testimonial',{author:prefix+' author',quote:'Synthetic testimonial',isPublished:true}],
   ['career','/cms/careers','position',{title:prefix+' job',titleId:'Synthetic role',department:'Fixture',departmentId:'Fixture',isPublished:true}],
   ['insight','/cms/insights','insight',{title:prefix+' insight',language:'en',status:'published',content:[]}]
  ] as const){
   fixtureIp='192.0.2.'+(20+created.length);
   const careerBefore=kind==='career'?(await req(path)).body.positions.map((x:any)=>x.id).sort():null;
   const saved=await req(path,author,'POST',payload);assert.ok([200,201].includes(saved.status),JSON.stringify(saved));const id=saved.body[key].id;created.push({kind,id,path});
   const editorial='/cms/editorial/'+kind+'/'+id,record=path+'/'+id,publicPath=kind==='insight'?path+'?language=en&search='+encodeURIComponent(prefix):path;
   const visible=async()=>{const result=await req(publicPath);assert.equal(result.status,200,JSON.stringify(result));return JSON.stringify(result.body).includes(id);};
   assert.equal(await visible(),false,kind+' draft private');
   if(careerBefore)assert.deepEqual((await req(path)).body.positions.map((x:any)=>x.id).sort(),careerBefore,'Creating first draft must not publish fallback jobs.');
   const initial=(await req(editorial,author)).body.state;assert.equal(initial.stage,'draft');assert.equal(initial.authorUsername,author+'.login');assert.equal(initial.editorUsername,author+'.login');
   assert.equal((await req(editorial)).status,401);assert.equal((await req(editorial,author,'POST',{action:'publish',version:initial.version})).status,409);
   const submitted=await req(editorial,author,'POST',{action:'submit',version:initial.version});assert.equal(submitted.status,200,JSON.stringify(submitted));
   const review=submitted.body.state;assert.equal(review.stage,'review');assert.equal(review.submitterUsername,author+'.login');assert.equal(review.history.at(-1).actorUsername,author+'.login');assert.equal((await req(editorial,author,'POST',{action:'approve',version:review.version})).status,409);
   const listKey=kind==='career'?'positions':kind==='insight'?'insights':kind==='testimonial'?'testimonials':kind==='project'?'projects':'services';
   const adminList=await req(publicPath,reviewer);assert.equal(adminList.body[listKey].find((x:any)=>x.id===id)?.editorialStage,'review');
   assert.equal(await visible(),false);const edited=await req(record,author,'PUT',payload);assert.ok([400,409].includes(edited.status),JSON.stringify(edited));
   const approval=await req(editorial,reviewer,'POST',{action:'approve',version:review.version});assert.equal(approval.status,200,JSON.stringify(approval));assert.equal(approval.body.state.reviewerUsername,reviewer+'.login');assert.equal(await visible(),false);
   assert.equal((await req(editorial,author,'POST',{action:'publish',version:review.version})).status,409);
   const published=await req(editorial,author,'POST',{action:'publish',version:approval.body.state.version});assert.equal(published.status,200,JSON.stringify(published));assert.equal(await visible(),true,kind+' published visible');
   assert.equal((await req(publicPath)).body[listKey].find((x:any)=>x.id===id)?.editorialStage,undefined,kind+' review metadata remains private');
   const forbidden=await req(record,author,'PUT',payload);assert.ok([400,409].includes(forbidden.status),JSON.stringify(forbidden));
   const reopened=await req(editorial,ceo,'POST',{action:'reopen',version:published.body.state.version,reason:'Fixture correction'});assert.equal(reopened.status,200,JSON.stringify(reopened));assert.equal(await visible(),false);assert.equal(reopened.body.state.history.length,4);
   // Reopening as CEO establishes the CEO as author/editor; self-approval must
   // still be explicit and cannot skip draft or publish before approval.
   fixtureIp='192.0.2.'+(40+created.length);
   const ceoDraft=reopened.body.state;
   assert.equal((await req(editorial,ceo,'POST',{action:'approve',version:ceoDraft.version})).status,409);
   const ceoSubmitted=await req(editorial,ceo,'POST',{action:'submit',version:ceoDraft.version});assert.equal(ceoSubmitted.status,200,JSON.stringify(ceoSubmitted));
   const ceoReview=(await req(editorial,ceo)).body.state;assert.equal(ceoReview.stage,'review');
   assert.deepEqual(ceoReview.actions,['approve']);assert.equal(ceoReview.ceoSelfApprovalAvailable,true);
   assert.equal(await visible(),false);
   assert.equal((await req(editorial,ceo,'POST',{action:'publish',version:ceoReview.version})).status,409);
   const selfApproved=await req(editorial,ceo,'POST',{action:'approve',version:ceoReview.version});assert.equal(selfApproved.status,200,JSON.stringify(selfApproved));
   assert.equal(selfApproved.body.state.stage,'approved');assert.equal(selfApproved.body.state.history.at(-1).reviewMode,'ceo_self_approval');
   assert.equal(selfApproved.body.state.history.at(-1).actorId,ceo);assert.equal(selfApproved.body.state.history.at(-1).actorUsername,ceo+'.login');assert.equal(selfApproved.body.state.reviewerUsername,ceo+'.login');assert.equal(selfApproved.body.state.editorUsername,ceo+'.login');assert.equal(await visible(),false);
   const audit=await db.query("SELECT action,actor_user_id FROM audit_logs WHERE action='CMS_EDITORIAL_APPROVE_CEO_SELF' AND actor_user_id=$1 AND details LIKE $2",[ceo,'%'+id+'%']);
   assert.equal(audit.rowCount,1);
   const ceoPublished=await req(editorial,ceo,'POST',{action:'publish',version:selfApproved.body.state.version});assert.equal(ceoPublished.status,200,JSON.stringify(ceoPublished));
   assert.equal(await visible(),true);
   const publicRecord=(await req(publicPath)).body[listKey].find((x:any)=>x.id===id);
   assert.equal(publicRecord?.ceoSelfApprovalAvailable,undefined);
   assert.equal(publicRecord?.editorUsername,undefined);assert.equal(publicRecord?.reviewerUsername,undefined);
   assert.equal(JSON.stringify(publicRecord).includes(ceo+'.login'),false);
   const persisted=await db.query('SELECT history FROM cms_editorial_reviews WHERE kind=$1 AND record_id=$2',[kind,id]);
   assert.equal(persisted.rows[0].history.some((event:any)=>'actorUsername' in event),false,'stored history unchanged');
  }
 }finally{await new Promise<void>(r=>srv.close(()=>r()));for(const c of created){await db.query('DELETE FROM cms_editorial_reviews WHERE kind=$1 AND record_id=$2',[c.kind,c.id]);const table=({service:'cms_services',project:'cms_projects',testimonial:'cms_testimonials',insight:'cms_insights'} as Record<string,string>)[c.kind];if(table)await db.query('DELETE FROM '+table+' WHERE id=$1',[c.id]);}if(oldCareer)await db.query("UPDATE cms_settings SET value=$1::jsonb WHERE key='careerPositions'",[JSON.stringify(oldCareer.value)]);else await db.query("DELETE FROM cms_settings WHERE key='careerPositions'");await db.query('DELETE FROM users WHERE id=ANY($1::text[])',[[author,reviewer,ceo]]);await closePostgresPool();}
});
