import {DashboardEmptyState} from './DashboardEmptyState';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import React,{useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,CheckCircle2} from 'lucide-react';
import {apiRequest} from '../../lib/apiClient';
import {getAdminSession} from '../../lib/adminAuth';
import {getWorkspaceDateOnly} from '../../lib/projectDeadlineFilters';
import {AdminPageShell,AdminModuleHeader,AdminPanel,AdminModuleNotice,AdminStatusBadge,AdminMetricStrip} from './AdminModulePrimitives';
import Button from '../ui/Button';
import CustomSelect from '../ui/CustomSelect';

type Priority='urgent'|'high'|'medium'|'low';
type Action={id:string;title:string;detail:string;source:string;status:string;priority:Priority;recordedPriority?:Priority;due?:string;link:string};
type Metric={label:string;value:number|string;detail?:string;link:string};
type PersonalData={success:boolean;role:string;asOf:string;actions:Action[];metrics:Metric[];outcomes?:Array<{id:string;title:string;detail:string;status:string;link:string}>;limited:boolean};
const priorities:Priority[]=['urgent','high','medium','low'];
const tones={urgent:'danger',high:'warning',medium:'info',low:'neutral'} as const;
const human=(s:string)=>s==='todo'?'To do':s.replaceAll('_',' ').replaceAll('-',' ').replace(/^./,v=>v.toUpperCase());
const dueLabel=(date:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return 'Date not recorded';const today=getWorkspaceDateOnly();const value=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));return date===today?'Due today · '+value:date<today?'Overdue · '+value:value;};
export function PersonalOverviewPanel({compact=false}:{compact?:boolean}){
 const [data,setData]=useState<PersonalData|null>(null),[loading,L]=useState(true),[error,E]=useState(''),[filter,F]=useState('all'),[limit,S]=useState(compact?5:12);
 useEffect(()=>{let active=true;const ac=new AbortController();apiRequest<PersonalData>('/api/dashboard/personal',{signal:ac.signal}).then(r=>{if(!active)return;L(false);if(r.success&&r.data?.success)setData(r.data);else E(r.error||'Personal source unavailable.');});return()=>{active=false;ac.abort();};},[]);
 useLiveRefresh(['dashboard'],async()=>{const r=await apiRequest<PersonalData>('/api/dashboard/personal');if(r.success&&r.data?.success){setData(r.data);E('');L(false);}else E(r.error||'Personal source unavailable.');},{allowDialogs:true});
 const rows=data?.actions.filter(a=>filter==='all'||a.priority===filter)||[];
 return <div className={'grid min-w-0 gap-4'+(compact?' ams-personal-overview--compact':'')}>

  <AdminPanel title="My priorities" description="Assigned work and relevant handovers, ordered by urgency." actions={<CustomSelect aria-label="Priority filter (by urgency)" value={filter} onChange={v=>{F(v);S(compact?5:12);}} options={[{value:'all',label:'All urgency levels'},...priorities.map(p=>({value:p,label:human(p)}))]} stable/>} bodyClassName="ams-priority-body p-4 grid gap-4">
   {loading?<p role="status" className="text-sm text-muted">Loading authorized priorities…</p>:error?<AdminModuleNotice tone="warning">{error} Priorities and metrics cannot be confirmed. Reconnecting automatically.</AdminModuleNotice>:data&&<>
    <div role="group" aria-label="Urgency categories" className="ams-priority-grid">{priorities.map(p=><button type="button" key={p} onClick={()=>{F(filter===p?'all':p);S(compact?5:12);}} aria-pressed={filter===p} className="ams-priority-option"><AdminStatusBadge tone={tones[p]}>{human(p)}</AdminStatusBadge><p className="mt-2 text-xl font-semibold tabular-nums">{data.actions.filter(a=>a.priority===p).length}</p></button>)}</div>
    {data.limited&&<AdminModuleNotice tone="info">Showing a bounded set of prioritized records. Open the source registers for the full list.</AdminModuleNotice>}
    {rows.length===0?<DashboardEmptyState eyebrow="My priorities" title={filter==='all'?'No current priorities':'No '+filter+' priorities'} description="No assigned work matches this scope." icon={<CheckCircle2 size={18} aria-hidden/>} tone="success"/>:<div className="divide-y divide-line">{rows.slice(0,limit).map(a=><Link to={a.link} key={a.id} className="flex items-start justify-between gap-3 py-3 text-sm hover:bg-bg px-2 rounded-control focus-visible:outline-2 focus-visible:outline-accent"><div className="min-w-0"><p className="font-medium text-fg break-words">{a.title}</p><p className="mt-1 text-xs text-muted break-words">{a.source} · {a.detail}</p><p className="mt-1 text-xs text-muted">{human(a.status)}{a.due?' · '+dueLabel(a.due):''}{a.recordedPriority?' · '+human(a.recordedPriority)+' priority':''}</p></div><div className="flex items-center gap-2 shrink-0"><AdminStatusBadge tone={tones[a.priority]}>{human(a.priority)} urgency</AdminStatusBadge><ArrowUpRight size={14} aria-hidden className="text-muted"/></div></Link>)}</div>}
    {rows.length>limit&&<Button variant="secondary" onClick={()=>S(n=>n+12)}>Show more ({rows.length-limit})</Button>}
   </>}
  </AdminPanel>
  {!compact&&!error&&data&&data.metrics.length>0&&<AdminMetricStrip slug="personal-work-metrics" metrics={data.metrics.map((m,i)=>({id:m.label+i,label:human(m.label),value:m.value,context:m.detail||'Current assigned records',href:m.link,icon:<CheckCircle2 size={15} aria-hidden/>}))}/>}
  {!compact&&!error&&Boolean(data?.outcomes?.length)&&<AdminPanel title="Recent review outcomes" description="Recorded decisions in the last seven days." bodyClassName="p-4 divide-y divide-line">{data?.outcomes?.map(o=><Link key={o.id} to={o.link} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="font-medium text-sm break-words">{o.title}</p><p className="text-xs text-muted">{o.detail}</p></div><AdminStatusBadge tone="success">{human(o.status)}</AdminStatusBadge></Link>)}</AdminPanel>}
 </div>;
}
export function PersonalOverview(){
 const u=getAdminSession()?.user;
 return <AdminPageShell featureSlug="personal-overview"><AdminModuleHeader title={'Overview'+(u?.name?', '+u.name.split(' ')[0]:'')} description={u?.businessRole?u.businessRole+' · Your work and operational monitoring':'Your work and operational monitoring'} actions={['CTO','Executive Project','Project Manager'].includes(u?.businessRole||'')?<Link to='/admin/dashboard?view=analytics' className='rounded-control border border-line px-3 py-2 text-xs font-medium'>Analytics</Link>:undefined}/><PersonalOverviewPanel/></AdminPageShell>;
}
