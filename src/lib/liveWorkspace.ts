import {useEffect,useRef,useState} from 'react';
export const LIVE_TOPICS=['dashboard','projects','tasks','sales','inbox','clients','finance','people','documents','cms','settings','notifications','profile'] as const;
export type LiveTopic=typeof LIVE_TOPICS[number];
type Status='connecting'|'connected'|'reconnecting'|'offline';
const EVENT='kapitech:live-workspace',STATUS='kapitech:live-status';
let currentStatus:Status='connecting';
function publishStatus(next:Status){if(currentStatus===next)return;currentStatus=next;window.dispatchEvent(new CustomEvent(STATUS,{detail:next}));}
function publish(topics:LiveTopic[]){if(topics.length)window.dispatchEvent(new CustomEvent(EVENT,{detail:topics}));}

const retries=new Map<string,{topic:LiveTopic;attempt:number;next:number}>();
let retryTimer:number|undefined;
function topicForEndpoint(path:string):LiveTopic|undefined{
 if(path.startsWith('/api/auth/profile'))return 'profile';
 const x=path.replace(/^\/api\//,'').split(/[/?]/)[0];
 if(['finance','vendor-agreements','vendors'].includes(x))return 'finance';
 if(['projects','tasks','time-logs','timesheets','resources','people'].includes(x))return x==='projects'?'projects':x==='tasks'?'tasks':'people';
 if(['sales','crm'].includes(x))return 'sales';if(x==='leads'||x==='inbox')return 'inbox';
 if(['clients','contracts'].includes(x))return 'clients';if(x==='documents')return 'documents';if(x==='cms')return 'cms';if(x==='dashboard')return 'dashboard';if(x==='notifications')return 'notifications';if(['system','audit-logs','settings'].includes(x))return 'settings';
}
function scheduleRecovery(){
 if(retryTimer||!retries.size||typeof window==='undefined')return;
 retryTimer=window.setTimeout(()=>{
  retryTimer=undefined;const due=new Set<LiveTopic>(),now=Date.now();
  for(const [path,r] of retries){if(r.next>now)continue;if(r.attempt>=6){retries.delete(path);continue;}if(navigator.onLine){due.add(r.topic);r.attempt++;r.next=now+Math.min(60000,3000*2**r.attempt);}else r.next=now+5000;}
  publish([...due]);scheduleRecovery();
 },Math.max(500,Math.min(...[...retries.values()].map(r=>r.next-Date.now()))));
}
/** Coalesced transient GET recovery even when the stream itself stays healthy. */
export function recoverLiveRead(path:string,status?:number,success=false,retrySeconds=0){
 if(typeof window==='undefined')return;
 if(success){retries.delete(path);return;}
 const topic=topicForEndpoint(path);if(!topic||status!==undefined&&status!==429&&status<500)return;
 const next=Date.now()+(status===429?Math.max(3000,retrySeconds*1000||30000):3000);
 if(!retries.has(path)){if(retries.size>=80)retries.delete(retries.keys().next().value!);retries.set(path,{topic,attempt:0,next});}
 else if(status===429){const pending=retries.get(path)!;pending.next=Math.max(pending.next,next);}
 scheduleRecovery();
}
export function useWorkspaceLiveConnection(userId:string|undefined){
 useEffect(()=>{
  if(!userId)return;
  let stopped=false,source:EventSource|null=null,lastFallback=0;
  const offline=()=>publishStatus('offline'),online=()=>{publishStatus('reconnecting');publish([...LIVE_TOPICS]);};
  publishStatus(navigator.onLine?'connecting':'offline');
  if(typeof EventSource!=='undefined'){
   source=new EventSource('/api/live/workspace');
   source.addEventListener('sync',event=>{if(stopped)return;try{const data=JSON.parse((event as MessageEvent).data);publishStatus(data.status==='connected'?'connected':'reconnecting');const topics=Array.isArray(data.topics)?data.topics.filter((t:unknown)=>LIVE_TOPICS.includes(t as LiveTopic)):[];publish(topics);}catch{publishStatus('reconnecting');}});
   source.addEventListener('session-ended',()=>{source?.close();publishStatus('reconnecting');window.dispatchEvent(new Event('kapitech_auth_state_changed'));});
   source.onerror=()=>{if(!stopped)publishStatus(navigator.onLine?'reconnecting':'offline');};
  }else publishStatus('reconnecting');
  // A broken proxy or temporarily unavailable stream must not force the
  // employee to refresh. The existing authorized APIs remain the source.
  const fallback=window.setInterval(()=>{if(currentStatus!=='connected'&&navigator.onLine&&Date.now()-lastFallback>28000){lastFallback=Date.now();publish([...LIVE_TOPICS]);}},30000);
  window.addEventListener('offline',offline);window.addEventListener('online',online);
  return()=>{stopped=true;source?.close();retries.clear();if(retryTimer){clearTimeout(retryTimer);retryTimer=undefined;}clearInterval(fallback);window.removeEventListener('offline',offline);window.removeEventListener('online',online);};
 },[userId]);
}
export function useLiveSyncStatus(){
 const [state,S]=useState(currentStatus);
 useEffect(()=>{const fn=(e:Event)=>S((e as CustomEvent<Status>).detail);window.addEventListener(STATUS,fn);return()=>window.removeEventListener(STATUS,fn);},[]);
 return state;
}
export type LiveRefreshOptions={defer?:()=>boolean;allowDialogs?:boolean;allowHidden?:boolean;minInterval?:number};
/** A single listener per mounted data surface; coalesces changes and never
 * remounts the module. Holds invalidations while drafts or active writes are
 * open; runs once when they settle. */
export function useLiveRefresh(topics:readonly LiveTopic[],refresh:()=>unknown|Promise<unknown>,options:LiveRefreshOptions={}){
 const ref=useRef({refresh,options});ref.current={refresh,options};
 const key=topics.join('|');
 useEffect(()=>{
  let pending=false,busy=false,stopped=false,last=0,timer:number|undefined;
  const flush=()=>{
   timer=undefined;if(stopped||!pending||busy)return;
   const {options:o,refresh:run}=ref.current;
   if(!navigator.onLine||(!o.allowHidden&&document.visibilityState==='hidden')||o.defer?.()||(!o.allowDialogs&&document.querySelector('[role="dialog"][aria-modal="true"]'))||(!o.allowDialogs&&document.activeElement?.matches('input:not([readonly]), textarea, [contenteditable="true"]'))){timer=window.setTimeout(flush,700);return;}
   const delay=Math.max(0,(o.minInterval??800)-(Date.now()-last));if(delay){timer=window.setTimeout(flush,delay);return;}
   pending=false;busy=true;last=Date.now();Promise.resolve().then(run).catch(()=>{}).finally(()=>{busy=false;if(pending&&!stopped&&!timer)timer=window.setTimeout(flush,250);});
  };
  const notify=(event:Event)=>{const changed=(event as CustomEvent<LiveTopic[]>).detail;if(!changed?.some(t=>key.split('|').includes(t)))return;pending=true;if(!busy&&!timer)timer=window.setTimeout(flush,220);};
  const awake=()=>{if(pending&&!busy&&!timer)timer=window.setTimeout(flush,100);};
  window.addEventListener(EVENT,notify);document.addEventListener('visibilitychange',awake);window.addEventListener('online',awake);
  return()=>{stopped=true;window.removeEventListener(EVENT,notify);document.removeEventListener('visibilitychange',awake);window.removeEventListener('online',awake);if(timer)clearTimeout(timer);};
 },[key]);
}
