import {AdminActivityFeed} from '../AdminActivityFeed';
import {useEffect,useState} from 'react';
import {Drawer} from '../../ui/Drawer';
import Button from '../../ui/Button';
import {AdminModuleNotice,AdminStatusBadge} from '../AdminModulePrimitives';
import {apiRequest} from '../../../lib/apiClient';

type EditorialState={stage:string;version:number;actions:string[];authorUsername?:string|null;editorUsername?:string|null;submitterUsername?:string|null;reviewerUsername?:string|null;ceoSelfApprovalAvailable?:boolean;requiresPublicationEvidence?:boolean;missingPublicFields?:string[];history:{action:string;actorId:string;actorUsername?:string|null;at:string;reason:string;reviewMode?:string}[]};
const labels:Record<string,string>={draft:'Draft',review:'Editorial review',approved:'Approved',published:'Published',archived:'Archived',submit:'Submit for review',approve:'Approve content',return:'Return to draft',publish:'Publish approved content',reopen:'Reopen as draft'};
export const editorialLabel=(record:object,published:boolean)=>labels[String((record as {editorialStage?:string}).editorialStage||(published?'published':'draft'))]||'Draft';
export function CmsEditorialDrawer({kind,id,onClose,onChanged}:{kind:string;id:string|null;onClose:()=>void;onChanged:()=>void|Promise<void>}){
 const [state,setState]=useState<EditorialState|null>(null),[error,setError]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false);
 const endpoint='/api/cms/editorial/'+kind+'/'+encodeURIComponent(id||'');
 useEffect(()=>{let active=true;setState(null);setError('');setReason('');if(!id)return;void apiRequest<{state:EditorialState}>(endpoint).then(r=>{if(!active)return;if(r.success&&r.data?.state)setState(r.data.state);else setError(r.error||'Editorial state unavailable.');});return()=>{active=false;};},[id,endpoint]);
 const act=async(action:string)=>{if(!state||busy)return;setBusy(true);setError('');try{const r=await apiRequest<{state:EditorialState}>(endpoint,{method:'POST',body:JSON.stringify({action,version:state.version,reason})});if(!r.success||!r.data?.state){setError(r.error||'Editorial action failed. Close and reopen to refresh.');return;}setState(r.data.state);setReason('');await onChanged();}catch(e){setError(e instanceof Error?e.message:'Editorial action failed.');}finally{setBusy(false);}};
 return <Drawer open={!!id} onClose={()=>!busy&&onClose()} closeOnEscape={!busy} title="Editorial workflow" description="Draft → editorial review → approval → publication" size="md" slug="cms-editorial-workflow" footer={<Button variant="secondary" onClick={onClose} disabled={busy}>Close</Button>}>
  {error&&<AdminModuleNotice tone="danger" onDismiss={()=>setError('')}>{error}</AdminModuleNotice>}
  {!state&&!error&&<p className="text-xs text-muted" role="status">Loading editorial state…</p>}
  {state&&<div className="space-y-4"><AdminStatusBadge tone={state.stage==='published'?'success':'neutral'}>{labels[state.stage]||state.stage}</AdminStatusBadge>
   <p className="text-xs text-muted">Changes to approved or published content require reopening. Reopening removes public visibility; independent approval is required except for the CEO's audited Website CMS self-approval.</p>
   <dl className="grid grid-cols-2 gap-3 text-xs"><div><dt className="text-muted">Author</dt><dd className="mt-1 font-medium break-words">{state.authorUsername||'Not recorded'}</dd></div><div><dt className="text-muted">Last edited by</dt><dd className="mt-1 font-medium break-words">{state.editorUsername||'Not recorded'}</dd></div><div><dt className="text-muted">Submitted by</dt><dd className="mt-1 font-medium break-words">{state.submitterUsername||'Not recorded'}</dd></div><div><dt className="text-muted">Approved by</dt><dd className="mt-1 font-medium break-words">{state.reviewerUsername||'Not recorded'}</dd></div></dl>
   {state.ceoSelfApprovalAvailable&&<AdminModuleNotice tone="info">As CEO, you may approve your own CMS submission. This exception is recorded in the audit log.</AdminModuleNotice>}
   {state.requiresPublicationEvidence&&state.missingPublicFields?.length?<AdminModuleNotice tone='warning'>Complete public content: {state.missingPublicFields.join(', ')}.</AdminModuleNotice>:null}
   {(state.actions.includes('return')||state.actions.includes('reopen')||state.requiresPublicationEvidence&&state.actions.includes('submit'))&&<label className="block text-xs font-medium text-fg">{state.requiresPublicationEvidence&&state.actions.includes('submit')?'Publication authorization / client consent reference':'Reason for reopening or return'}<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={1000} className="mt-1 min-h-24 w-full rounded-control border border-line bg-bg p-3 text-xs" /></label>}
   <div className="flex flex-wrap gap-2">{state.actions.map(action=><Button key={action} variant={['return','reopen'].includes(action)?'secondary':'primary'} disabled={busy||(['return','reopen'].includes(action)&&!reason.trim())||Boolean(state.requiresPublicationEvidence&&action==='submit'&&(!reason.trim()||state.missingPublicFields?.length))} onClick={()=>void act(action)}>{labels[action]||action}</Button>)}</div>
   {!state.actions.length&&<p className="text-xs text-muted">An independent reviewer must act on this submission.</p>}
   <section className="border-t border-line pt-3"><h3 className="text-xs font-semibold text-fg">Editorial history</h3><AdminActivityFeed label="Editorial history" emptyText="No recorded editorial transitions." entries={state.history.map((event,i)=>({key:i,title:event.reviewMode==='ceo_self_approval'?'Approved by CEO (self-approval)':labels[event.action]||event.action,time:new Date(event.at).toLocaleString()+' · '+(event.actorUsername||'Unknown user'),description:event.reason}))}/></section>
  </div>}
 </Drawer>;
}
