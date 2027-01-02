import crypto from 'node:crypto';
import type {Response} from 'express';
import type {AuthenticatedRequest} from './auth.ts';
import type {StoredUser} from './db.ts';
import {hashSessionToken} from './db.ts';
import {getPostgresPool} from './postgres.ts';
import {postgresAuthRepository} from './postgres-repository.ts';
import {canManageProjectPortfolio} from './project-record-access.ts';
import {canManageApplicants} from './applicant-access.ts';
import {isFinanceApprovalOwner} from './finance-owner-authority.ts';
import {accessProfile} from '../src/lib/amsAccessPolicy.ts';

export const LIVE_TOPICS=['dashboard','projects','tasks','sales','inbox','clients','finance','people','documents','cms','settings','notifications','profile'] as const;
export type LiveTopic=typeof LIVE_TOPICS[number];
type Marker={audience:string;topic:LiveTopic;latest:string;count:string;total?:string};
type Projection={cursor:string;topics:LiveTopic[];keys:Map<string,string>};
const profileFor=(u:StoredUser)=>accessProfile(u.accessLevel,u.businessRole);
export function liveAudience(u:StoredUser){
 const master=u.stakeholderType==='Master',r=profileFor(u)?u.businessRole:'',p=u.permissions;
 const groups=new Set(['r:all','u:'+u.id]),topics=new Set<LiveTopic>(['dashboard','notifications','profile']);
 if(master||canManageProjectPortfolio(u)){groups.add('r:project');topics.add('projects');topics.add('tasks');topics.add('people');topics.add('documents');}
 if(master||p.canManageCrm){groups.add('r:sales');topics.add('sales');topics.add('inbox');topics.add('clients');}
 if(master||p.canViewFinancials){groups.add('r:finance');topics.add('finance');}
 if(master||p.canManageCmsContent){groups.add('r:cms');topics.add('cms');}
 if(master||r==='CTO'||r==='Executive Project'){groups.add('r:docs');topics.add('documents');}
 if(master||r==='Chief People Officer'){groups.add('r:people');topics.add('people');}
 if(master){groups.add('r:admin');topics.add('settings');}
 if(canManageApplicants(u)){groups.add('r:applicants');topics.add('cms');topics.add('documents');}
 if(isFinanceApprovalOwner(u)){groups.add('r:owner');topics.add('dashboard');}
 if(r==='Sales Officer')topics.add('sales');
 if(r==='Head of Finance'){for(const t of ['projects','tasks','clients','sales','documents','cms','finance'] as const)topics.add(t);}
 if(p.canManageProjects||p.canManageKanbanTasks){topics.add('projects');topics.add('tasks');topics.add('documents');}
 if(r==='Systems Engineer')topics.add('settings');
 return {groups,topics};
}
export function projectLiveMarkers(user:StoredUser,markers:Marker[]):Projection{
 const {groups,topics}=liveAudience(user),keys=new Map<string,string>();
 for(const m of markers)if(groups.has(m.audience)&&topics.has(m.topic))keys.set(m.audience+'|'+m.topic,m.latest+':'+m.count+':'+(m.total||''));
 const cursor=crypto.createHash('sha256').update(JSON.stringify([user.id,[...groups].sort(),[...topics].sort(),[...keys.entries()].sort(([a],[b])=>a.localeCompare(b))])).digest('hex');
 return {cursor,topics:[...topics],keys};
}
type Subscriber={res:Response;hash:string;user:StoredUser;cursor:string;projection?:Projection;checkedAt:number;startedAt:number;lastStatus:string;stopped:boolean};
const subscriptions=new Set<Subscriber>();
let timer:ReturnType<typeof setTimeout>|undefined,busy=false,lastPrune=0;
const INTERVAL=1800,AUTH_CHECK=15000,MAX_STREAMS=64,MAX_PER_USER=3;
function send(sub:Subscriber,event:string,data:unknown,id?:string){
 if(sub.stopped||sub.res.destroyed)return false;
 const ok=sub.res.write((id?'id: '+id+'\n':'')+'event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n');
 if(!ok){close(sub);return false;}return true;
}
function close(sub:Subscriber){if(sub.stopped)return;sub.stopped=true;subscriptions.delete(sub);if(!sub.res.writableEnded&&!sub.res.destroyed)sub.res.end();if(!subscriptions.size&&timer){clearTimeout(timer);timer=undefined;}}
// Called only after a committed session revocation. Other server instances still
// re-check authoritative credentials on the next event or bounded auth pulse.
export function endRevokedLiveSession(hash:string){for(const sub of [...subscriptions])if(sub.hash===hash){send(sub,'session-ended',{});close(sub);}}
function schedule(){if(!timer&&subscriptions.size){timer=setTimeout(()=>{timer=undefined;void pulse();},INTERVAL);timer.unref?.();}}
async function pulse(){
 if(busy||!subscriptions.size){schedule();return;}
 busy=true;
 try{
  // Count as well as max ID detects out-of-order commits. Cursor isn't a
  // sequence high-water mark and cannot skip late transactions. Initial or
  // reconnect mismatches cause an authoritative snapshot read.
  const {rows}=await getPostgresPool().query<Marker>("SELECT audience,topic,max(id)::text AS latest,count(*)::text AS count,sum(id)::text AS total FROM ams_live_changes GROUP BY audience,topic");
  const now=Date.now();
  for(const sub of [...subscriptions]){
   if(sub.stopped)continue;
   const preliminary=projectLiveMarkers(sub.user,rows);
   const changed=preliminary.cursor!==sub.cursor||!sub.projection||sub.lastStatus!=='connected';
   if(changed||now-sub.checkedAt>=AUTH_CHECK){
    const latest=await postgresAuthRepository.findActiveSessionUser(sub.hash,false);
    if(!latest||latest.id!==sub.user.id||!latest.mfaEnabled||latest.accessLevel!==sub.user.accessLevel||latest.businessRole!==sub.user.businessRole||JSON.stringify(latest.permissions)!==JSON.stringify(sub.user.permissions)){send(sub,'session-ended',{});close(sub);continue;}
    sub.user=latest;sub.checkedAt=now;
   }
   const next=projectLiveMarkers(sub.user,rows);
   const prior=sub.projection;
   const newTopics=new Set<LiveTopic>();
   if(next.cursor!==sub.cursor){
    if(!prior){next.topics.forEach(t=>newTopics.add(t));}
    else{for(const [k,v] of next.keys)if(prior.keys.get(k)!==v)newTopics.add(k.slice(k.lastIndexOf('|')+1) as LiveTopic);
      for(const [k] of prior.keys)if(!next.keys.has(k)){const topic=k.slice(k.lastIndexOf('|')+1) as LiveTopic;if(next.topics.includes(topic))newTopics.add(topic);}
      if(!newTopics.size)next.topics.forEach(t=>newTopics.add(t));}
    if([...newTopics].some(t=>!['notifications','settings'].includes(t)))newTopics.add('dashboard');
   }
   if(sub.lastStatus!=='connected'||!prior||newTopics.size){
    if(!send(sub,'sync',{topics:[...newTopics],status:'connected'},next.cursor))continue;
    sub.lastStatus='connected';
   }else if(now-sub.startedAt>=AUTH_CHECK){if(!sub.res.write(': heartbeat\n\n'))close(sub);sub.startedAt=now;}
   sub.cursor=next.cursor;sub.projection=next;
  }
  // Transport markers are not audit records; retain seven days and prune in
  // bounded batches. Reconnect after retention re-reads canonical sources.
  if(now-lastPrune>3600000){lastPrune=now;void getPostgresPool().query("DELETE FROM ams_live_changes WHERE id IN (SELECT id FROM ams_live_changes WHERE created_at<NOW()-INTERVAL '7 days' ORDER BY id LIMIT 10000)").catch(()=>{});}
 }catch{
  for(const sub of subscriptions)if(sub.lastStatus!=='reconnecting'){send(sub,'sync',{topics:[],status:'reconnecting'});sub.lastStatus='reconnecting';}
 }finally{busy=false;schedule();}
}
export function openLiveWorkspace(req:AuthenticatedRequest,res:Response){
 if(!req.user||!req.sessionToken){res.status(401).json({success:false,error:'Session required.'});return;}
 if(subscriptions.size>=MAX_STREAMS||[...subscriptions].filter(x=>x.user.id===req.user!.id).length>=MAX_PER_USER){res.status(429).json({success:false,error:'Live connection limit reached.'});return;}
 const raw=String(req.get('last-event-id')||'');
 const sub:Subscriber={res,hash:hashSessionToken(req.sessionToken),user:req.user,cursor:/^[a-f0-9]{64}$/.test(raw)?raw:'',checkedAt:0,startedAt:Date.now(),lastStatus:'connecting',stopped:false};
 res.status(200);res.set({'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();res.write('retry: 3000\n\n');
 subscriptions.add(sub);res.on('close',()=>close(sub));res.on('error',()=>close(sub));void pulse();
}
