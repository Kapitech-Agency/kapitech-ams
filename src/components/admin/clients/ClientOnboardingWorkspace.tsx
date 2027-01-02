import {InfoDisclosureSummary} from '../../ui/InfoDisclosureSummary';
import {useLiveRefresh} from '../../../lib/liveWorkspace';
import React,{useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {CalendarDays,ClipboardCheck,FileText} from 'lucide-react';
import {api} from '../../../lib/apiClient';
import {CustomSelect} from '../../ui/CustomSelect';
import {CustomDatePicker} from '../../ui/CustomDatePicker';
import {Drawer} from '../../ui/Drawer';
import {Button} from '../../ui/Button';
import {AdminPanel,AdminStatusBadge} from '../AdminModulePrimitives';
import {DashboardControl} from '../DashboardControls';
import {DashboardEmptyState} from '../DashboardEmptyState';

export type ClientOnboardingWorksheet='onboarding-checklist'|'required-documents'|'kickoff-readiness';
export function clientOnboardingHref(worksheet:ClientOnboardingWorksheet,clientId=''){
 const params=new URLSearchParams({scope:'onboarding'});
 if(worksheet!=='onboarding-checklist')params.set('worksheet',worksheet);
 if(clientId)params.set('onboardingClient',clientId);
 return '/admin/clients/all-clients?'+params.toString();
}
export const ClientOnboardingChecklistBoundary=()=> <details className="ams-v2-onboarding-guidance rounded-card border border-line bg-panel" data-ams-slug="onboarding-requirements-boundary">
 <InfoDisclosureSummary><span className="ams-info-disclosure-title-stack"><strong>Onboarding requirements</strong><small>Review the evidence required for delivery handoff.</small></span></InfoDisclosureSummary>
 <div className="ams-onboarding-sequence grid gap-4 px-4 pb-4 pt-2 md:grid-cols-2 xl:grid-cols-4" aria-label="Onboarding evidence sequence">
 {[
 ['01','Lead account','Review the saved account and primary contact.'],
 ['02','Qualification','Confirm requirements and customer acceptance of the quotation.'],
 ['03','Agreement','Record an independent signature review against a private document version.'],
 ['04','Kickoff','Review the scope, accountable owner, dates and internal budget.']
 ].map(([number,title,description])=><article key={number} className="min-w-0 flex items-start gap-3"><span className="ams-onboarding-step" aria-hidden="true">{number}</span><div><h3 className="text-sm font-semibold text-fg">{title}</h3><p className="mt-1.5 text-xs leading-5 text-muted">{description}</p></div></article>)}
 </div>
 <p className="flex gap-2 border-t border-line px-4 py-3 text-xs leading-5 text-muted"><ClipboardCheck size={15} className="shrink-0"/>This is review guidance, not a completion status. Profile review does not approve onboarding.</p>
 </details>;

export type OnboardingRecord={contract_id:string;contract_number:string;client_id:string;company:string;name:string;contract_status:string;document_name?:string;document_id?:string;storage_version?:number;signed_reviewed_at?:string;owner_user_id?:string;owner_name?:string;kickoff_date?:string;target_end_date?:string;internal_budget?:string;contact_verified?:boolean;scope_verified?:boolean;review_note?:string;version?:number;status?:'reviewed'|'handed_off';project_id?:string;linked_project_id?:string};
type Owner={id:string;name:string};
const dateInput=(value?:string)=>value?String(value).slice(0,10):'';
const stateLabel=(row:OnboardingRecord)=>row.status==='handed_off'?'Handed off':row.linked_project_id?'Existing project':!row.document_id?'Signature evidence required':row.status==='reviewed'?'Reviewed':'Review required';
const stateTone=(row:OnboardingRecord)=>row.status==='handed_off'?'success':row.status==='reviewed'?'info':'warning';
type SurfaceProps={worksheet:ClientOnboardingWorksheet;records:OnboardingRecord[];loading:boolean;error:string;clientId:string;contractId:string;canReview:boolean;canHandoff:boolean;onClient:(id:string)=>void;onContract:(id:string)=>void;onSelect:(row:OnboardingRecord)=>void;onRetry:()=>void;onReview:(row:OnboardingRecord)=>void;onHandoff:(row:OnboardingRecord)=>void};
export const ClientOnboardingEvidence:React.FC<SurfaceProps>=p=>{
 const documents=p.worksheet==='required-documents';
 const title=p.worksheet==='onboarding-checklist'?'Onboarding checklist':documents?'Required Documents':'Kickoff Readiness';
 const Icon=documents?FileText:CalendarDays;
 const clients=[...new Map(p.records.map(row=>[row.client_id,{value:row.client_id,label:row.company||row.name}])).values()];
 const records=p.records.filter(row=>!p.clientId||row.client_id===p.clientId);
 const selected=records.find(row=>row.contract_id===p.contractId)||(records.length===1&&!p.contractId&&p.clientId?records[0]:undefined);
 const list=p.worksheet==='onboarding-checklist'&&!p.clientId;
 return <AdminPanel title={title} description="Review saved agreements and evidence before starting delivery." className="ams-operational-panel ams-overview-panel" slug={'client-onboarding-'+p.worksheet}>
 {p.loading?<p role="status" className="p-4 text-xs text-muted">Loading onboarding records…</p>:p.error?<DashboardEmptyState inset eyebrow="Source unavailable" title="Onboarding records could not be verified" description={p.error} icon={<Icon size={17}/>} action={<DashboardControl variant="quiet" onClick={p.onRetry}>Retry loading</DashboardControl>}/>:!p.records.length?<DashboardEmptyState inset eyebrow="Agreements" title="No signed agreements recorded" description="Record independently reviewed signature evidence for an agreement before onboarding." icon={<Icon size={17}/>} action={<DashboardControl variant="quiet" to="/admin/contracts">Review agreements</DashboardControl>}/>:<>
 <div className="grid gap-3 px-4 pb-3 sm:grid-cols-2">
 <label className="block space-y-1.5"><span className="text-xs text-muted">Client account</span><CustomSelect stable id="onboarding-account" value={p.clientId} aria-label="Client account" onChange={p.onClient} options={[{value:'',label:'Choose a client account'},...clients]}/></label>
 {!list&&<label className="block space-y-1.5"><span className="text-xs text-muted">Agreement</span><CustomSelect stable id="onboarding-agreement" value={selected?.contract_id||p.contractId} aria-label="Agreement" onChange={p.onContract} disabled={!p.clientId} options={[{value:'',label:'Choose an agreement'},...records.map(row=>({value:row.contract_id,label:row.contract_number}))]}/></label>}
 </div>
 {list?<div className="divide-y divide-line border-t border-line">{records.map(row=><div key={row.contract_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><p className="text-sm font-semibold text-fg">{row.company||row.name}</p><p className="text-xs text-muted">{row.contract_number}</p></div><div className="flex items-center gap-2"><AdminStatusBadge tone={stateTone(row)}>{stateLabel(row)}</AdminStatusBadge><DashboardControl variant="quiet" onClick={()=>p.onSelect(row)}>Review</DashboardControl></div></div>)}</div>:!selected?<DashboardEmptyState inset eyebrow="Select an agreement" title={p.clientId&&!records.length?'Selected account unavailable':'Choose an agreement to review'} description="Select the canonical account and agreement; no other account is substituted." icon={<Icon size={17}/>}/>:<div className="space-y-4 border-t border-line p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-semibold text-fg">{selected.company||selected.name}</p><p className="text-xs text-muted">{selected.contract_number}</p></div><AdminStatusBadge tone={stateTone(selected)}>{stateLabel(selected)}</AdminStatusBadge></div>
 <div className="grid gap-3 sm:grid-cols-2 text-xs">
 <div><p className="text-muted">Signature evidence</p><p className="mt-1 font-medium text-fg">{selected.document_id?(selected.document_name||'Private signed file')+' · version '+selected.storage_version:'Not recorded'}</p></div>
 <div><p className="text-muted">Signature reviewed</p><p className="mt-1 font-medium text-fg">{dateInput(selected.signed_reviewed_at)||'Not reviewed'}</p></div>
 {!documents&&<>
 <div><p className="text-muted">Client contact and scope</p><p className="mt-1 font-medium text-fg">{selected.contact_verified&&selected.scope_verified?'Verified':'Review required'}</p></div>
 <div><p className="text-muted">Project owner</p><p className="mt-1 font-medium text-fg">{selected.owner_name||'Unassigned'}</p></div>
 <div><p className="text-muted">Kickoff date</p><p className="mt-1 font-medium text-fg">{dateInput(selected.kickoff_date)||'Not recorded'}</p></div>
 <div><p className="text-muted">Internal budget</p><p className="mt-1 font-medium text-fg">{selected.internal_budget!=null?'IDR '+Number(selected.internal_budget).toLocaleString('id-ID'):'Not recorded'}</p></div>
 </>}
 </div>
 <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
 <DashboardControl variant="quiet" to="/admin/contracts">Review agreement</DashboardControl>
 {selected.linked_project_id?<DashboardControl variant="quiet" to="/admin/projects">Open project registry</DashboardControl>:!documents&&selected.document_id&&<>
 {p.canReview&&<DashboardControl variant="action" onClick={()=>p.onReview(selected)}>{selected.status==='reviewed'?'Revise evidence':'Review onboarding'}</DashboardControl>}
 {selected.status==='reviewed'&&p.canHandoff&&<DashboardControl variant="primary" onClick={()=>p.onHandoff(selected)}>Create planning project</DashboardControl>}
 </>}
 </div>
 {!documents&&<p className="text-xs text-muted">Profile completeness and contract status alone cannot authorize a kickoff. Handoff creates a planning project, not an invoice or payment.</p>}
 </div>}
 </>}
 </AdminPanel>;
};

type Props={worksheet:ClientOnboardingWorksheet;canReview:boolean;canHandoff:boolean};
type ReviewForm={contactVerified:boolean;scopeVerified:boolean;ownerId:string;kickoffDate:string;targetEndDate:string;internalBudget:string;reviewNote:string};
export const ClientOnboardingWorkspace:React.FC<Props>=p=>{
 const [params,setParams]=useSearchParams();
 const [records,setRecords]=useState<OnboardingRecord[]>([]),[owners,setOwners]=useState<Owner[]>([]),[loading,setLoading]=useState(true),[syncing,setSyncing]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [target,setTarget]=useState<OnboardingRecord|null>(null),[handoff,setHandoff]=useState<OnboardingRecord|null>(null),[form,setForm]=useState<ReviewForm|null>(null),[busy,setBusy]=useState(false),[formError,setFormError]=useState('');
 const [reload,setReload]=useState(0);
 useLiveRefresh(['clients','projects','documents'],()=>setReload(n=>n+1),{defer:()=>syncing||loading||busy||Boolean(target||handoff||form)});
 useEffect(()=>{let current=true;setSyncing(true);setError('');
 void api.contracts.onboarding().then(res=>{if(!current)return;if(res.success&&res.data?.success){setRecords(res.data.items);setOwners(res.data.owners);}else{setRecords([]);setOwners([]);setError(res.error||'The onboarding source is unavailable.');}}).catch(()=>{if(current){setRecords([]);setOwners([]);setError('The onboarding source is unavailable.');}}).finally(()=>{if(current){setLoading(false);setSyncing(false);}});
 return()=>{current=false;};},[reload]);
 const choose=(key:string,value:string)=>setParams(prev=>{const next=new URLSearchParams(prev);if(value)next.set(key,value);else next.delete(key);if(key==='onboardingClient')next.delete('onboardingContract');return next;});
 const edit=(row:OnboardingRecord)=>{setFormError('');setTarget(row);setForm({contactVerified:Boolean(row.contact_verified),scopeVerified:Boolean(row.scope_verified),ownerId:row.owner_user_id||'',kickoffDate:dateInput(row.kickoff_date),targetEndDate:dateInput(row.target_end_date),internalBudget:row.internal_budget??'',reviewNote:row.review_note||''});};
 const save=async()=>{if(!target||!form||busy)return;setFormError('');
 if(!form.contactVerified||!form.scopeVerified||!form.ownerId||!form.kickoffDate||!form.internalBudget.trim()||!Number.isFinite(Number(form.internalBudget))||Number(form.internalBudget)<0||!form.reviewNote.trim()||(form.targetEndDate&&form.targetEndDate<form.kickoffDate)){setFormError('Complete the required evidence, owner, dates and internal IDR budget.');return;}
 setBusy(true);try{const res=await api.contracts.saveOnboarding(target.contract_id,{...form,internalBudget:Number(form.internalBudget),version:target.version||0});if(!res.success){setFormError(res.error||'Review could not be saved.');return;}setTarget(null);setNotice('Onboarding review saved.');setReload(n=>n+1);}finally{setBusy(false);}};
 const createProject=async()=>{if(!handoff||busy)return;setBusy(true);setFormError('');try{const res=await api.contracts.handoff(handoff.contract_id,handoff.version||0);if(!res.success){setFormError(res.error||'Handoff could not be completed.');return;}setHandoff(null);setNotice(res.data?.replayed?'Existing project confirmed.':'Planning project created.');setReload(n=>n+1);}finally{setBusy(false);}};
 const update=<K extends keyof ReviewForm>(key:K,value:ReviewForm[K])=>setForm(prev=>prev?{...prev,[key]:value}:prev);
 return <div className="grid min-w-0 gap-4">
 {notice&&<p className="rounded-card border border-success/20 bg-success/5 px-4 py-3 text-xs text-fg" role="status">{notice}</p>}
 <ClientOnboardingEvidence worksheet={p.worksheet} records={records} loading={loading} error={error} clientId={params.get('onboardingClient')||''} contractId={params.get('onboardingContract')||''} canReview={p.canReview} canHandoff={p.canHandoff} onClient={id=>choose('onboardingClient',id)} onContract={id=>choose('onboardingContract',id)} onSelect={row=>setParams(prev=>{const next=new URLSearchParams(prev);next.set('onboardingClient',row.client_id);next.set('onboardingContract',row.contract_id);return next;})} onRetry={()=>setReload(n=>n+1)} onReview={edit} onHandoff={row=>{setFormError('');setHandoff(row);}}/>
 <Drawer open={!!target} onClose={()=>{if(!busy)setTarget(null);}} title="Review onboarding" description="Verify required evidence before the project handoff." size="2xl" slug="client-onboarding-review" footer={<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setTarget(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={()=>void save()}>Save review</Button></div>}>
 {form&&<div className="ams-drawer-sections space-y-4">
 <section className="space-y-3"><h3 className="text-sm font-semibold">Readiness evidence</h3><p className="text-xs text-muted">{target?.contract_number} · {target?.company||target?.name} · private signature v{target?.storage_version}</p>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.contactVerified} onChange={e=>update('contactVerified',e.target.checked)}/> Primary contact verified</label>
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.scopeVerified} onChange={e=>update('scopeVerified',e.target.checked)}/> Agreed scope verified</label></section>
 <section className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2"><h3 className="col-span-full text-sm font-semibold">Ownership and schedule</h3>
 <label className="space-y-1.5 col-span-full"><span className="text-xs text-muted">Project owner *</span><CustomSelect stable value={form.ownerId} onChange={id=>update('ownerId',id)} aria-label="Project owner" options={[{value:'',label:'Select owner'},...owners.map(o=>({value:o.id,label:o.name}))]}/></label>
 <label className="space-y-1.5"><span className="text-xs text-muted">Kickoff date *</span><CustomDatePicker stableDrawer aria-label="Kickoff date" value={form.kickoffDate} onChange={value=>update('kickoffDate',value)}/></label>
 <label className="space-y-1.5"><span className="text-xs text-muted">Target end date</span><CustomDatePicker stableDrawer aria-label="Target end date" min={form.kickoffDate} value={form.targetEndDate} onChange={value=>update('targetEndDate',value)}/></label>
 <label className="col-span-full space-y-1.5"><span className="text-xs text-muted">Internal project budget (IDR) *</span><input className="ams-control w-full" type="number" min="0" step="0.01" value={form.internalBudget} onChange={e=>update('internalBudget',e.target.value)}/></label>
 <label className="col-span-full space-y-1.5"><span className="text-xs text-muted">Review note *</span><textarea className="ams-control w-full" rows={4} maxLength={2000} value={form.reviewNote} onChange={e=>update('reviewNote',e.target.value)}/></label>
 </section>{formError&&<p role="alert" className="text-xs text-danger">{formError}</p>}</div>}
 </Drawer>
 <Drawer open={!!handoff} onClose={()=>{if(!busy)setHandoff(null);}} title="Create planning project" description="Confirm the handoff against the recorded review." size="lg" slug="client-onboarding-handoff" footer={<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setHandoff(null)}>Cancel</Button><Button variant="primary" loading={busy} onClick={()=>void createProject()}>Create planning project</Button></div>}><p className="text-sm text-fg">{handoff?.contract_number} · {handoff?.company||handoff?.name}</p><p className="mt-2 text-xs text-muted">One project will be created with the recorded owner, dates and internal budget. No invoice or payment will be created.</p>{formError&&<p role="alert" className="mt-3 text-xs text-danger">{formError}</p>}</Drawer>
 </div>;
};
