import React,{useEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,MessageSquare,Plus,Search} from 'lucide-react';
import {useSearchParams} from 'react-router-dom';
import {AdminModuleHeader,AdminPageShell,AdminPanel,AdminSectionTabs,AdminStatusBadge,AdminWorkspaceBreadcrumb,AdminTablePagination,AdminDataTableShell} from '../AdminModulePrimitives';
import {DashboardControl} from '../DashboardControls';
import {DashboardEmptyState} from '../DashboardEmptyState';
import {Drawer} from '../../ui/Drawer';
import Button from '../../ui/Button';
import {CustomSelect} from '../../ui/CustomSelect';
import {CustomDatePicker} from '../../ui/CustomDatePicker';
import {api} from '../../../lib/apiClient';
import {useLiveRefresh} from '../../../lib/liveWorkspace';
import {getAdminSession,hasAdminPermission} from '../../../lib/adminAuth';
import './InboxFollowUps.css';

const FOLLOW_UP_VIEWS=[
 {key:'today',label:'Due Today',description:'Scheduled conversations that need attention today.'},
 {key:'upcoming',label:'Upcoming',description:'Upcoming conversations and agreed next steps.'},
 {key:'overdue',label:'Overdue',description:'Follow-ups whose scheduled time has passed.'},
 {key:'completed',label:'Completed',description:'Follow-ups with a recorded completion.'},
 {key:'cancelled',label:'Cancelled',description:'Cancelled follow-ups and their recorded reasons.'},
] as const;
type Row={id:string;leadId:string;leadName:string;company:string;assigneeId:string;assigneeName:string;scheduledAt:string;note:string;status:string;outcome?:string;version:number;history?:any[]};
type Form={id:string;leadId:string;assigneeId:string;date:string;time:string;note:string;outcome:string};
const localParts=(value:string)=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
 const get=(key:string)=>parts.find(p=>p.type===key)?.value||'';
 return {date:get('year')+'-'+get('month')+'-'+get('day'),time:get('hour')+':'+get('minute')};
};
const freshForm=(leadId=''):Form=>({id:'fu_'+crypto.randomUUID().replaceAll('-',''),leadId,assigneeId:getAdminSession()?.user?.id||'',...localParts(new Date(Date.now()+3600000).toISOString()),note:'',outcome:''});
const formatWhen=(value:string)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short',hourCycle:'h23'}).format(new Date(value))+' WIB';
export const InboxFollowUps:React.FC=()=>{
 const [params,setParams]=useSearchParams();
 const requested=params.get('followup');
 const view=FOLLOW_UP_VIEWS.find(item=>item.key===requested)||FOLLOW_UP_VIEWS[0];
 const [rows,setRows]=useState<Row[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(true),[loadedScope,setLoadedScope]=useState<string|null>(null),[error,setError]=useState<string|null>(null);
 const [search,setSearch]=useState(''),[assignee,setAssignee]=useState(''),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(10),[revision,setRevision]=useState(0);
 const [options,setOptions]=useState<{inquiries:Array<{id:string;name:string;company:string}>;assignees:Array<{id:string;name:string;username:string}>}|null>(null);
 const [form,setForm]=useState<Form|null>(null),[action,setAction]=useState<'create'|'reschedule'|'complete'|'cancel'>('create'),[selected,setSelected]=useState<Row|null>(null);
 const [busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const requestRef=useRef(0);
 const scopeKey=JSON.stringify([view.key,search,assignee,page,pageSize]);
 const pendingScope=loadedScope!==scopeKey;
 useLiveRefresh(['inbox','sales','clients'],()=>setRevision(r=>r+1),{defer:()=>busy||loading||Boolean(form),minInterval:1200});
 const canManage=hasAdminPermission('canManageCrm');
 useEffect(()=>{
  if((!requested||FOLLOW_UP_VIEWS.some(item=>item.key===requested))&&!params.has('preview'))return;
  const next=new URLSearchParams(params);next.delete('preview');if(requested&&!FOLLOW_UP_VIEWS.some(item=>item.key===requested))next.delete('followup');setParams(next,{replace:true});
 },[params,requested,setParams]);
 useEffect(()=>{setPage(1);},[view.key,search,assignee]);
 useEffect(()=>{
  const seq=++requestRef.current;setLoading(true);setError(null);
  void api.followUps.list({view:view.key,search,assigneeId:assignee,page,pageSize}).then(result=>{
   if(seq!==requestRef.current)return;
   if(!result.success||!Array.isArray(result.data?.items)){setError(result.error||'Follow-up source unavailable.');setRows([]);setTotal(0);setLoadedScope(null);return;}
   setRows(result.data.items);setTotal(result.data.total);setLoadedScope(scopeKey);
   const last=Math.max(1,Math.ceil(result.data.total/pageSize));if(page>last)setPage(last);
  }).catch(()=>{if(seq===requestRef.current){setError('Follow-up source unavailable.');setRows([]);setTotal(0);setLoadedScope(null);}}).finally(()=>{if(seq===requestRef.current)setLoading(false);});
  return()=>{requestRef.current++;};
 },[view.key,search,assignee,page,pageSize,revision]);
 useEffect(()=>{let active=true;void api.followUps.options().then(result=>{if(active)setOptions(result.success&&result.data?result.data:null);});return()=>{active=false;};},[revision]);
 useEffect(()=>{const lead=params.get('lead');if(!lead||!options||!canManage||form)return;
  if(options.inquiries.some(i=>i.id===lead)){setForm(freshForm(lead));setAction('create');setSelected(null);}
  const next=new URLSearchParams(params);next.delete('lead');setParams(next,{replace:true});
 },[params,options,canManage,form,setParams]);
 const ownerOptions=useMemo(()=>[{value:'',label:'All owners'},...(options?.assignees||[]).map(u=>({value:u.id,label:u.name}))],[options]);
 const change=(patch:Partial<Form>)=>setForm(prev=>prev?{...prev,...patch}:prev);
 const openRow=(row:Row,mode:'reschedule'|'complete'|'cancel')=>{setSelected(row);setAction(mode);setForm({id:row.id,leadId:row.leadId,assigneeId:row.assigneeId,...localParts(row.scheduledAt),note:row.note,outcome:''});setFormError('');};
 const start=()=>{setSelected(null);setAction('create');setForm(freshForm());setFormError('');};
 const save=async()=>{
  if(!form||busy)return;
  if((action==='create'||action==='reschedule')&&(!form.leadId||!form.assigneeId||!form.date||!/^([01]\d|2[0-3]):[0-5]\d$/.test(form.time)||!form.note.trim())){setFormError('Select an inquiry, active owner, valid date, time and next step.');return;}
  if((action==='complete'||action==='cancel')&&!form.outcome.trim()){setFormError('Record the outcome or reason.');return;}
  setBusy(true);setFormError('');
  const scheduledAt=form.date+'T'+form.time+':00+07:00';
  try{
   const result=action==='create'?await api.followUps.create({id:form.id,leadId:form.leadId,assigneeId:form.assigneeId,scheduledAt,note:form.note}):await api.followUps.change(form.id,{version:selected?.version,action,scheduledAt,assigneeId:form.assigneeId,note:form.note,outcome:form.outcome});
   if(!result.success){setFormError(result.error||'Save could not be confirmed. Review the refreshed queue before retrying.');setRevision(r=>r+1);return;}
   setForm(null);setRevision(r=>r+1);const next=new URLSearchParams(params);next.set('followup',action==='complete'?'completed':action==='cancel'?'cancelled':form.date===localParts(new Date().toISOString()).date?'today':'upcoming');setParams(next);
  }catch{setFormError('Save could not be confirmed. Review the automatically updated queue before retrying.');setRevision(r=>r+1);}finally{setBusy(false);}
 };
 return <AdminPageShell featureSlug="inbox-follow-ups-workspace" className="ams-inbox-message-redesign ams-inbox-follow-ups">
 <AdminModuleHeader slug="inbox-follow-ups-header" variant="workspace" title="Follow-ups" eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Inbox','Follow-ups',view.label]}/>} description="Scheduled conversations, creative feedback and technical next steps." actions={canManage&&<DashboardControl variant="primary" icon={<Plus size={16}/>} disabled={!options} onClick={start}>Schedule follow-up</DashboardControl>}/>
 <AdminSectionTabs ariaLabel="Follow-up views" activeKey={view.key} overflow="scroll" className="ams-inbox-workspace-tabs ams-inbox-follow-ups-tabs" items={FOLLOW_UP_VIEWS.map(item=>({key:item.key,label:item.label,to:`/admin/inbox?view=follow-ups&followup=${item.key}`}))}/>
 <div className="ams-inbox-follow-up-toolbar"><label className="ams-register-search-field"><Search size={15} aria-hidden="true"/><input aria-label="Search follow-ups" placeholder="Search inquiry, company or next step…" value={search} onChange={e=>setSearch(e.target.value)}/></label><CustomSelect stable aria-label="Follow-up owner" value={assignee} onChange={setAssignee} options={ownerOptions}/></div>
 <section className="min-w-0" aria-busy={loading||pendingScope} data-source-status={error?'unavailable':pendingScope?'loading':'available'}>
 <AdminPanel slug="inbox-follow-ups-register" ariaLabel={view.label} title={<span id="inbox-follow-ups-register-title">{view.label}</span>} description={view.description} headerDivider={false} className="ams-inbox-panel ams-inbox-follow-ups-register ams-inbox-availability-panel" bodyClassName="ams-inbox-follow-ups-state" actions={<AdminStatusBadge tone="neutral">{error?'Unavailable':pendingScope?'Loading':loading?'Updating':total+' records'}</AdminStatusBadge>}>
 {pendingScope||error||rows.length===0?<DashboardEmptyState eyebrow="FOLLOW-UP QUEUE" icon={<CalendarDays size={17} aria-hidden="true"/>} title={error?'Follow-ups could not be loaded':pendingScope?'Loading follow-ups':'No follow-ups in this view'} description={error?error:pendingScope?'Checking recorded schedules.':'Recorded internal conversations will appear here when they match this view.'} action={error?<DashboardControl onClick={()=>setRevision(r=>r+1)}>Retry</DashboardControl>:!pendingScope?<DashboardControl to="/admin/inbox?view=messages" icon={<MessageSquare size={14}/>}>Review messages</DashboardControl>:undefined}/>:<AdminDataTableShell embedded><div className="overflow-x-auto" role="region" aria-label="Follow-up register table" tabIndex={0}><table className="ams-system-table w-full min-w-max"><thead><tr><th>Inquiry</th><th>Scheduled (WIB)</th><th>Owner</th><th>Next step / result</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.leadName}</strong><p className="text-xs text-muted">{row.company}</p></td><td>{formatWhen(row.scheduledAt)}</td><td>{row.assigneeName}</td><td className="max-w-[300px] whitespace-normal break-words">{row.outcome||row.note}</td><td><AdminStatusBadge tone={row.status==='completed'?'success':row.status==='cancelled'?'neutral':'warning'}>{row.status}</AdminStatusBadge></td><td>{row.status==='scheduled'&&canManage?<div className="flex gap-1"><DashboardControl onClick={()=>openRow(row,'reschedule')}>Reschedule</DashboardControl><DashboardControl onClick={()=>openRow(row,'complete')}>Complete</DashboardControl><DashboardControl onClick={()=>openRow(row,'cancel')}>Cancel</DashboardControl></div>:<span className="text-muted">Recorded</span>}</td></tr>)}</tbody></table></div><AdminTablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="follow-ups" stablePageSizeMenu fitPageSizeMenuWidth/></AdminDataTableShell>}
 </AdminPanel></section>
 <Drawer open={Boolean(form)} onClose={()=>{if(!busy)setForm(null);}} title={action==='create'?'Schedule follow-up':action==='reschedule'?'Reschedule follow-up':action==='complete'?'Record follow-up outcome':'Cancel follow-up'} description="Internal work queue only. No external message will be sent." size="lg" footer={<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setForm(null)}>Close</Button><Button loading={busy} disabled={!form||busy} onClick={()=>void save()}>Save record</Button></div>}>
 {form&&<div className="ams-drawer-sections space-y-3">
 {(action==='create'||action==='reschedule')?<><label className="block text-xs text-muted">Sales inquiry *<CustomSelect stable withinDrawer aria-label="Sales inquiry" disabled={action==='reschedule'} value={form.leadId} onChange={value=>change({leadId:value})} options={options?.inquiries.map(i=>({value:i.id,label:i.company?i.company+' · '+i.name:i.name}))||[]} placeholder="Select inquiry"/></label><label className="block text-xs text-muted">Owner *<CustomSelect stable withinDrawer aria-label="Owner" value={form.assigneeId} onChange={value=>change({assigneeId:value})} options={options?.assignees.map(u=>({value:u.id,label:u.name}))||[]} placeholder="Select active owner"/></label><div className="ams-drawer-field-grid"><label className="block text-xs text-muted">Date (WIB) *<CustomDatePicker stable stableDrawer aria-label="Date (WIB)" value={form.date} onChange={date=>change({date})}/></label><label className="block text-xs text-muted">Time (WIB) *<input className="ams-control w-full" placeholder="HH:mm" aria-label="Time (WIB)" value={form.time} onChange={e=>change({time:e.target.value})}/></label></div><label className="block text-xs text-muted">Next step *<textarea className="ams-control w-full" rows={4} value={form.note} onChange={e=>change({note:e.target.value})} maxLength={2000}/></label></>:<label className="block text-xs text-muted">{action==='complete'?'Recorded outcome *':'Cancellation reason *'}<textarea className="ams-control w-full" rows={4} value={form.outcome} onChange={e=>change({outcome:e.target.value})} maxLength={2000}/></label>}
 {formError&&<p role="alert" className="text-danger text-sm">{formError}</p>}
 </div>}
 </Drawer>
 </AdminPageShell>;
};
