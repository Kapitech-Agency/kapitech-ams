import {AdminActivityFeed} from '../AdminActivityFeed';
import {InfoDisclosureSummary} from '../../ui/InfoDisclosureSummary';
import {useLiveRefresh} from '../../../lib/liveWorkspace';
import React,{useEffect,useRef,useState} from 'react';
import {ClipboardCheck} from 'lucide-react';
import type {AgencyProject} from '../../../lib/projectStore';
import {api} from '../../../lib/apiClient';
import {getAdminSession} from '../../../lib/adminAuth';
import {AdminPanel,AdminStatusBadge} from '../AdminModulePrimitives';
import {DashboardControl} from '../DashboardControls';
import {DashboardEmptyState} from '../DashboardEmptyState';
import {CustomSelect} from '../../ui/CustomSelect';
import {CustomDatePicker} from '../../ui/CustomDatePicker';
import {Drawer} from '../../ui/Drawer';
import {Button} from '../../ui/Button';

type RecordStatus='submitted'|'qa_approved'|'revision_requested'|'sent'|'accepted';
type ReviewRecord={id:string;title:string;submittedBy:string;submittedAt:string;status:RecordStatus;version:number;reviewerId?:string;revisionTaskId?:string;supersedesId?:string;milestoneId?:string;reviewNote?:string;history?:Array<{action:string;at:string;note?:string;actorUsername?:string|null}>;evidence:Array<{kind:string;document_id?:string;name?:string;storage_version?:number;restricted?:boolean}>};
type Source={records:ReviewRecord[];closure:any;canSubmit:boolean;canReview:boolean;managed:boolean};
type Action='submit'|'approve_qa'|'request_revision'|'record_sent'|'record_acceptance'|'close';
const labels:Record<RecordStatus,string>={submitted:'Awaiting QA',qa_approved:'QA approved',revision_requested:'Revision required',sent:'Sent to client',accepted:'Client accepted'};
const actionLabels:Record<Action,string>={submit:'Submit deliverable',approve_qa:'Approve internal QA',request_revision:'Request revision',record_sent:'Record delivery',record_acceptance:'Record client acceptance',close:'Complete project'};
type ReviewForm={title:string;note:string;documentId:string;milestoneId:string;revisionOwnerId:string;revisionDueDate:string;requestId:string};
const newForm=(project:AgencyProject,row?:ReviewRecord):ReviewForm=>({title:row?.title||'',note:'',documentId:'',milestoneId:row?.milestoneId||'',revisionOwnerId:'',revisionDueDate:project.targetEndDate||'',requestId:crypto.randomUUID()});
export const ProjectDeliveryReview:React.FC<{project:AgencyProject;onRefresh:()=>void}>=({project,onRefresh})=>{
 const [source,setSource]=useState<Source|null>(null),[busy,setBusy]=useState(false),[fetching,setFetching]=useState(true),[loadedProject,setLoadedProject]=useState<string|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0);
 const [mode,setMode]=useState<Action|null>(null),[target,setTarget]=useState<ReviewRecord|null>(null),[form,setForm]=useState<ReviewForm|null>(null),[formError,setFormError]=useState('');
 const [documents,setDocuments]=useState<any[]>([]),[owners,setOwners]=useState<Array<{id:string;name:string}>>([]);
 const loading=loadedProject!==project.id&&!error;
 const userId=getAdminSession()?.user.id;const opening=useRef(0);
 useLiveRefresh(['projects','tasks','documents','profile'],()=>setReload(n=>n+1),{defer:()=>fetching||busy||Boolean(mode||form)});
 useEffect(()=>{let active=true;setFetching(true);setError('');void api.projects.deliveryReviews(project.id).then(result=>{if(active){if(result.success&&result.data?.success){setSource(result.data);setLoadedProject(project.id);}else{setSource(null);setLoadedProject(null);setError(result.error||'Review records unavailable.');}}}).catch(()=>{if(active){setSource(null);setLoadedProject(null);setError('Review records unavailable.');}}).finally(()=>{if(active)setFetching(false);});return()=>{active=false;};},[project.id,reload]);
 useEffect(()=>{opening.current++;setMode(null);setTarget(null);setForm(null);setNotice('');return()=>{opening.current++;};},[project.id]);
 const requiresFile=mode==='submit'||mode==='record_sent'||mode==='record_acceptance';
 const open=async(action:Action,row?:ReviewRecord)=>{
  const sequence=++opening.current;setMode(action);setTarget(row||null);setForm(newForm(project,row));setFormError('');setDocuments([]);setOwners([]);
  if(['submit','record_sent','record_acceptance'].includes(action)){
   const result=await api.documents.getAll();if(sequence!==opening.current)return;if(result.success&&Array.isArray(result.data?.documents))setDocuments(result.data.documents.filter(d=>d.sourceType==='private_file'&&d.status==='ready'&&d.relatedEntity==='Project'&&d.relatedId===project.id&&Number(d.storageVersion)>0));else setFormError('Private document source could not be loaded.');
  }
  if(action==='request_revision'){
   const response=await api.auth.getTaskAssignees();if(sequence!==opening.current)return;if(response.success&&Array.isArray(response.data?.assignees)){const memberIds=new Set([project.teamLeadUserId,...(project.teamMemberUserIds||[]),...(project.resourceAllocations||[]).map(a=>a.memberId)]);setOwners(response.data.assignees.filter(u=>memberIds.has(u.id)));}else setFormError('Project owner directory unavailable.');
  }
 };
 const update=<K extends keyof ReviewForm>(key:K,value:ReviewForm[K])=>setForm(prev=>prev?{...prev,[key]:value}:prev);
 const submit=async()=>{
  if(!form||!mode||busy)return;setFormError('');
  const doc=documents.find(d=>d.id===form.documentId);if(!form.note.trim()||(requiresFile&&!doc)||(mode==='submit'&&!form.title.trim())||(mode==='request_revision'&&(!form.revisionOwnerId||!form.revisionDueDate))){setFormError('Complete all required evidence and review fields.');return;}
  setBusy(true);
  try{
   const result=mode==='close'?await api.projects.closeReview(project.id,{note:form.note,expectedUpdatedAt:project.updatedAt})
    :mode==='submit'?await api.projects.submitDelivery(project.id,{title:form.title,note:form.note,requestId:form.requestId,milestoneId:form.milestoneId,documentId:doc.id,storageVersion:doc.storageVersion,supersedesId:target?.id})
    :target?await api.projects.transitionDelivery(project.id,target.id,{action:mode,version:target.version,note:form.note,documentId:doc?.id,storageVersion:doc?.storageVersion,revisionOwnerId:form.revisionOwnerId,revisionDueDate:form.revisionDueDate}):null;
   if(!result?.success){setFormError(result?.error||'The review could not be saved.');return;}
   setMode(null);setNotice(actionLabels[mode]+' saved.');setReload(n=>n+1);onRefresh();
  }finally{setBusy(false);}
 };
 const records=!loading&&!error?(source?.records||[]):[],leaves=records.filter(r=>!records.some(newer=>newer.supersedesId===r.id));
 const reviewReady=!loading&&!error&&project.status==='review'&&source?.managed;
 const validClosure=Boolean(reviewReady&&leaves.length&&leaves.every(r=>r.status==='accepted'));
 return <AdminPanel className="ams-operational-panel ams-overview-panel" title="Delivery review & acceptance" description="Record QA, revision, delivery and client acceptance against private evidence." slug="project-delivery-review" actions={reviewReady&&source?.canSubmit?<DashboardControl variant="primary" onClick={()=>void open('submit')}>Submit deliverable</DashboardControl>:undefined}>
 {notice&&<p role="status" className="mx-4 mb-3 rounded-card border border-success/20 bg-success/5 p-3 text-xs">{notice}</p>}
 {loading?<p role="status" className="p-4 text-xs text-muted">Loading review records…</p>:error?<DashboardEmptyState inset eyebrow="Source unavailable" title="Delivery review could not be loaded" description={error} action={<DashboardControl variant="quiet" onClick={()=>setReload(n=>n+1)}>Retry</DashboardControl>}/>:!source?.managed?<DashboardEmptyState inset eyebrow="Planning required" title="Execution plan not configured" description="Review the project plan and ownership before enabling controlled delivery." icon={<ClipboardCheck size={17}/>}/>:<>
 {!records.length?<DashboardEmptyState inset eyebrow="Deliverables" title="No delivery evidence recorded" description={reviewReady?'Submit the private project deliverable for independent QA.':'Complete project tasks and milestones, then move the project to Review.'} icon={<ClipboardCheck size={17}/>}/>:<div className="divide-y divide-line border-t border-line">{records.map(r=><article className="space-y-2 px-4 py-3" key={r.id}>
 <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="break-words text-sm font-semibold">{r.title}</p><p className="text-xs text-muted">Review version {r.version} · {String(r.submittedAt).slice(0,10)}</p></div><AdminStatusBadge tone={r.status==='accepted'?'success':r.status==='revision_requested'?'warning':'info'}>{labels[r.status]}</AdminStatusBadge></div>
 <div className="grid gap-2 text-xs sm:grid-cols-3">{r.evidence.map(e=><div className="min-w-0" key={e.kind}><p className="capitalize text-muted">{e.kind}</p><p className="break-words font-medium">{e.restricted?'Restricted evidence':(e.name||'Private evidence')+' · v'+e.storage_version}</p></div>)}</div>
 {r.reviewNote&&<p className="break-words text-xs text-muted">{r.reviewNote}</p>}
 {r.revisionTaskId&&<p className="text-xs text-muted">Revision task created · {project.tasks.find(t=>t.id===r.revisionTaskId)?.status==='done'?'Done':'See project tasks'}</p>}
 {r.history?.length>0&&<details className="text-xs"><InfoDisclosureSummary compact>Review history</InfoDisclosureSummary><AdminActivityFeed label="Review history" entries={r.history.map((event,index)=>({key:index,title:event.action.replaceAll('_',' '),time:new Date(event.at).toLocaleString()+' · '+(event.actorUsername||'Unknown user'),description:event.note}))}/></details>}
 {reviewReady&&leaves.includes(r)&&<div className="flex flex-wrap justify-end gap-2">
 {source.canReview&&r.status==='submitted'&&r.submittedBy!==userId&&<><DashboardControl variant="quiet" onClick={()=>void open('request_revision',r)}>Request revision</DashboardControl><DashboardControl variant="action" onClick={()=>void open('approve_qa',r)}>Approve QA</DashboardControl></>}
 {source.canReview&&r.status==='qa_approved'&&<DashboardControl variant="action" onClick={()=>void open('record_sent',r)}>Record delivery</DashboardControl>}
 {source.canReview&&r.status==='sent'&&<DashboardControl variant="action" onClick={()=>void open('record_acceptance',r)}>Record acceptance</DashboardControl>}
 {source.canSubmit&&r.status==='revision_requested'&&<DashboardControl variant="action" onClick={()=>void open('submit',r)}>Submit revision</DashboardControl>}
 </div>}
 </article>)}</div>}
 <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-4"><div className="text-xs text-muted">{source.closure?'Formal closure recorded '+String(source.closure.reviewed_at).slice(0,10):validClosure?'All current deliverables have recorded client acceptance.':'Closure requires completed work, QA and client acceptance.'}</div>{source.canReview&&validClosure&&!source.closure&&<DashboardControl variant="primary" onClick={()=>void open('close')}>Complete project</DashboardControl>}</div>
 </>}
 <Drawer open={Boolean(mode)} onClose={()=>{if(!busy)setMode(null);}} size="xl" slug="project-delivery-review-editor" title={mode?actionLabels[mode]:'Delivery review'} description={project.name} footer={<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setMode(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={()=>void submit()}>{mode?actionLabels[mode]:'Save'}</Button></div>}>
 {form&&<div className="space-y-4">
 {mode==='submit'&&<><label className="block space-y-1.5"><span className="text-xs text-muted">Deliverable title *</span><input className="ams-control w-full" value={form.title} disabled={Boolean(target)} onChange={e=>update('title',e.target.value)} maxLength={200}/></label><label className="block space-y-1.5"><span className="text-xs text-muted">Milestone</span><CustomSelect stable aria-label="Milestone" disabled={Boolean(target)} value={form.milestoneId} onChange={v=>update('milestoneId',v)} options={[{value:'',label:'No milestone'},...project.milestones.map(m=>({value:m.id,label:m.title}))]}/></label></>}
 {requiresFile&&<><label className="block space-y-1.5"><span className="text-xs text-muted">Private project evidence *</span><CustomSelect stable aria-label="Private project evidence" value={form.documentId} onChange={v=>update('documentId',v)} options={[{value:'',label:'Choose file'},...documents.map(d=>({value:d.id,label:d.name+' · version '+d.storageVersion}))]}/></label>{!documents.length&&<p className="text-xs text-muted">Upload the document in Documents and link it to this project. Access must be explicitly authorized.</p>}</>}
 {mode==='request_revision'&&<><label className="block space-y-1.5"><span className="text-xs text-muted">Revision task owner *</span><CustomSelect stable aria-label="Revision owner" value={form.revisionOwnerId} onChange={v=>update('revisionOwnerId',v)} options={[{value:'',label:'Select project member'},...owners.map(o=>({value:o.id,label:o.name}))]}/></label><label className="block space-y-1.5"><span className="text-xs text-muted">Revision due date *</span><CustomDatePicker stableDrawer aria-label="Revision due date" value={form.revisionDueDate} min={project.startDate} max={project.targetEndDate} onChange={v=>update('revisionDueDate',v)}/></label></>}
 {mode==='close'&&<p className="text-xs text-muted">Completing this project records formal closure. It does not create an invoice, payment, journal or external notification.</p>}
 <label className="block space-y-1.5"><span className="text-xs text-muted">{mode==='request_revision'?'Revision feedback':'Evidence / review note'} *</span><textarea className="ams-control w-full" rows={4} maxLength={2000} value={form.note} onChange={e=>update('note',e.target.value)}/></label>
 {formError&&<p role="alert" className="text-xs text-danger">{formError}</p>}</div>}
 </Drawer>
 </AdminPanel>;
};
