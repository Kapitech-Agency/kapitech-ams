import React,{useEffect,useRef,useState} from 'react';
import {Globe,LogOut} from '../../lib/untitled-ui-icon-bridge';
import {api,type OwnSessionView} from '../../lib/apiClient';
import {AdminModuleNotice,AdminPanel,AdminStatusBadge} from './AdminModulePrimitives';
import {DashboardEmptyState} from './DashboardEmptyState';
import Button from '../ui/Button';
import {Modal} from '../ui/Modal';
import {Drawer} from '../ui/Drawer';
const date=(value:string)=>new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date(value));
export function OwnSessionsWorkspace(){
 const [rows,setRows]=useState<OwnSessionView[]|null>(null),[error,setError]=useState(''),[message,setMessage]=useState('');
 const [operationError,setOperationError]=useState('');
 const [target,setTarget]=useState<OwnSessionView|null>(null),[busy,setBusy]=useState(false);
 const latest=useRef(0),mounted=useRef(false),busyRef=useRef(false);
 async function load(){
  if(busyRef.current)return;
  const request=++latest.current;
  const result=await api.auth.sessions();
  if(!mounted.current||request!==latest.current)return;
  if(result.success&&Array.isArray(result.data?.sessions)){setRows(result.data.sessions);setError('');}
  else{setRows(null);setError(result.error||'Active sessions unavailable.');}
 }
 useEffect(()=>{
  mounted.current=true;void load();
  const timer=window.setInterval(()=>{if(!document.hidden)void load()},15000);
  const onFocus=()=>{void load()};
  window.addEventListener('focus',onFocus);
  return()=>{mounted.current=false;++latest.current;window.clearInterval(timer);window.removeEventListener('focus',onFocus)};
 },[]);
 async function revoke(){
  if(!target||busyRef.current||target.current)return;
  busyRef.current=true;setBusy(true);++latest.current;setError('');setMessage('');setOperationError('');
  const result=await api.auth.revokeOtherSession(target.id);
  if(!mounted.current)return;
  busyRef.current=false;setBusy(false);setTarget(null);
  if(result.success&&Array.isArray(result.data?.sessions)){setRows(result.data.sessions);setMessage('The other session was ended.');}
  else{setRows(null);setOperationError(result.error||'The session outcome could not be verified.');}
  void load();
 }
 return <div className="space-y-4" data-ams-slug="own-sessions-workspace">
  <AdminModuleNotice tone="info">Only sessions for your account are shown. This ends an active session, not saved device trust. To end this session, use Sign out.</AdminModuleNotice>
  <AdminPanel title="Active sessions" description="Automatically checked while open. Dates and times are shown in WIB." bodyClassName="p-4 space-y-3">
   {message&&<AdminModuleNotice tone="success">{message}</AdminModuleNotice>}
   {operationError&&<AdminModuleNotice tone="warning">{operationError} The active-session list is checked again automatically.</AdminModuleNotice>}
   {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
   {rows===null&&!error?<p role="status" className="text-sm text-muted">Checking active sessions…</p>:null}
   {rows?.length===0&&<DashboardEmptyState eyebrow="Sessions" icon={<Globe size={17}/>} title="No active sessions recorded" description="Session inventory is currently empty." compact/>}
   {rows?.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-panel p-3">
    <div className="flex min-w-0 items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-bg text-muted"><Globe size={17}/></span>
      <div className="min-w-0 space-y-1"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold text-fg">{row.device}</p>{row.current&&<AdminStatusBadge tone="success">Current session</AdminStatusBadge>}</div>
      <p className="text-xs text-muted">Signed in {date(row.createdAt)}</p><p className="text-xs text-muted">Last active {date(row.lastActivityAt)}</p><p className="text-xs text-muted">Expires if idle by {date(row.expiresAt)}</p></div>
    </div>
    {!row.current&&<Button type="button" variant="secondary" className="ml-auto shrink-0" icon={<LogOut size={14}/>} onClick={()=>setTarget(row)} disabled={busy}>End session</Button>}
   </div>)}
  </AdminPanel>
  <Modal open={Boolean(target)} onClose={()=>setTarget(null)} busy={busy} size="sm" title="End this session?" description="This signs your account out of the selected session only. Your current session stays active." footer={<><Button type="button" variant="secondary" disabled={busy} onClick={()=>setTarget(null)}>Cancel</Button><Button type="button" variant="destructive" loading={busy} onClick={()=>void revoke()}>End session</Button></>}>
   <p className="text-sm text-fg">{target?.device}</p>{target&&<p className="mt-1 text-xs text-muted">Last active {date(target.lastActivityAt)}</p>}
  </Modal>
 </div>;
}
export function OwnSessionsDrawer({open,onClose}:{open:boolean;onClose:()=>void}){
 return <Drawer open={open} onClose={onClose} size="lg" title="My active sessions" description="Review and end your other AMS sessions." footer={<Button type="button" variant="secondary" onClick={onClose}>Close</Button>}>{open&&<OwnSessionsWorkspace/>}</Drawer>;
}
