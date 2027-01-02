import React,{useEffect,useState} from 'react';
import {Drawer} from '../../ui/Drawer';
import Button from '../../ui/Button';
import {CustomDatePicker} from '../../ui/CustomDatePicker';
import {CustomSelect} from '../../ui/CustomSelect';
import {AdminModuleNotice,AdminStatusBadge} from '../AdminModulePrimitives';
import {api,apiRequest} from '../../../lib/apiClient';
export type InlineTaskPrompt={id:string;title:string;projectName:string;updatedAt?:string;nextStatus:string};
type Pending={id:string;taskId:string;taskTitle:string;projectId:string;projectName:string;version:number;note:string;createdAt:string;workDate:string};
const today=()=> new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const field='w-full min-h-10 border border-line rounded-control bg-panel px-3 py-2 text-sm text-fg';
export function needsInlineTaskTime(task:{status:string;assigneeId?:string;assigneeUserId?:string|null;projectId?:string},next:string,user?:{id?:string;accessLevel?:string}){
 return Boolean(user?.accessLevel&&user.id&&(task.assigneeUserId||task.assigneeId)===user.id&&task.projectId&&!['review','done'].includes(task.status)&&['review','done'].includes(next)&&next!==task.status);
}
export function InlineTaskTime({prompt,onClose,onSaved,revision=0,showPending=true}:{prompt:InlineTaskPrompt|null;onClose:()=>void;onSaved:()=>void;revision?:number;showPending?:boolean}){
 const [pending,P]=useState<Pending[]>([]),[pendingError,PE]=useState(''),[resolve,R]=useState<Pending|null>(null),[requestId,I]=useState(''),[date,D]=useState(today),[minutes,M]=useState(''),[billable,B]=useState(''),[note,N]=useState(''),[busy,U]=useState(false),[error,E]=useState(''),[reload,L]=useState(0),[submittedAction,SA]=useState<'record'|'defer'|null>(null);
 useEffect(()=>{if(!showPending)return;const ac=new AbortController();apiRequest<{items:Pending[]}>('/api/projects/time-handoffs/my',{signal:ac.signal}).then(r=>{if(ac.signal.aborted)return;if(r.success){P(r.data?.items||[]);PE('');}else PE(r.error||'Deferred time source unavailable.');});return()=>ac.abort();},[reload,revision,showPending]);
 useEffect(()=>{if(!prompt&&!resolve)return;I('th_'+crypto.randomUUID().replace(/-/g,''));D(resolve?.workDate||today());M('');B('');N('');E('');SA(null);},[prompt?.id,resolve?.id]);
 const close=()=>{if(!busy){if(submittedAction!==null){E('Check the previous save outcome before closing.');return;}R(null);onClose();}};
 async function submit(action:'record'|'defer'){
  if(busy||!prompt&&!resolve)return;
  if(!date||date>today()){E('Select the actual work date.');return;}
  if(action==='record'&&(!Number.isInteger(Number(minutes))||Number(minutes)<1||Number(minutes)>1440||!billable)){E('Enter the actual date, whole minutes (1–1440), and billable classification.');return;}
  U(true);E('');SA(action);
  const time={requestId,action,date,durationMinutes:Number(minutes),billable:billable==='billable',note};
  const result=resolve?await apiRequest('/api/projects/time-handoffs/'+encodeURIComponent(resolve.id),{method:'PUT',body:JSON.stringify({...time,version:resolve.version})}):await api.tasks.update(prompt!.id,{status:prompt!.nextStatus,updatedAt:prompt!.updatedAt,inlineTime:time});
  U(false);
  if(!result.success){if(result.status===400||result.status===403||result.status===404||result.status===409)SA(null);E(result.error||'Time entry outcome is uncertain. Retry the same request.');return;}
  SA(null);R(null);onClose();L(n=>n+1);onSaved();
 }
 const blocked=busy||submittedAction!==null;
 return <>
 {showPending&&(pending.length>0||pendingError)&&<div className="mx-4 mb-3 mt-3 space-y-2">{pendingError?<AdminModuleNotice tone="warning">{pendingError}</AdminModuleNotice>:<div className="rounded-card border border-warning/30 bg-panel p-3"><div className="flex gap-2 items-center"><AdminStatusBadge tone="warning">{pending.length}</AdminStatusBadge><h3 className="text-sm font-semibold">Deferred task time</h3></div><p className="text-xs text-muted mt-1">Complete these entries without leaving Tasks & Execution.</p><div className="divide-y divide-line mt-2">{pending.map(p=><div className="flex flex-wrap justify-between items-center gap-2 py-2" key={p.id}><div className="text-sm">{p.taskTitle}<div className="text-xs text-muted">{p.projectName}</div></div><Button variant="secondary" onClick={()=>R(p)}>Record time</Button></div>)}</div></div>}</div>}
 <Drawer open={Boolean(prompt||resolve)} title={resolve?'Record deferred time':'Record task time'} description={resolve?resolve.taskTitle:prompt?.title} onClose={close} closeOnEscape={!busy} footer={<><Button variant="secondary" disabled={blocked} onClick={close}>Cancel</Button>{!resolve&&<Button variant="secondary" loading={busy&&submittedAction==='defer'} disabled={blocked&&submittedAction!=='defer'} onClick={()=>void submit('defer')}>{submittedAction==='defer'?'Retry defer':'Defer & continue'}</Button>}<Button loading={busy&&submittedAction==='record'} disabled={blocked&&submittedAction!=='record'} onClick={()=>void submit('record')}>{submittedAction==='record'?'Retry save':resolve?'Save time':'Record & continue'}</Button></>}>
 <div className="ams-inline-task-time space-y-4">
 {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
 <div className="rounded-control border border-line p-3"><span className="text-xs text-muted">Linked project</span><p className="font-semibold text-sm">{resolve?.projectName||prompt?.projectName||'Assigned project'}</p><p className="text-xs text-muted mt-1">Your account and the task are prefilled. The system never infers duration.</p>{prompt&&<AdminStatusBadge tone="info">Next: {prompt.nextStatus==='review'?'Review':'Completed'}</AdminStatusBadge>}</div>
 <label className="block text-sm">Work date (WIB) *<CustomDatePicker stableDrawer aria-label="Work date" value={date} max={today()} onChange={D} disabled={blocked}/></label>
 <label className="block text-sm">Actual minutes *<input type="number" className={field} min="1" max="1440" value={minutes} onChange={e=>M(e.target.value)} disabled={blocked}/>{Number.isInteger(Number(minutes))&&Number(minutes)>0&&Number(minutes)<=1440&&<small className="text-xs text-muted">{Math.floor(Number(minutes)/60)}h {Number(minutes)%60}m</small>}</label>
 <label className="block text-sm">Billing classification *<CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full" aria-label="Billing classification" options={[{value:'',label:'Select classification'},{value:'billable',label:'Billable'},{value:'nonbillable',label:'Non-billable'}]} value={billable} onChange={B} disabled={blocked}/></label>
 <label className="block text-sm">Note (optional)<textarea className={field} value={note} onChange={e=>N(e.target.value)} disabled={blocked}/></label>
 {!resolve&&<AdminModuleNotice tone="info">If time is not known, defer now. A dedicated reminder remains in Tasks & Execution until the real duration is recorded.</AdminModuleNotice>}
 </div></Drawer>
 </>;
}
