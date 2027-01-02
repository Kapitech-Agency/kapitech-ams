import React,{useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../../lib/apiClient';
import Button from '../../ui/Button';
import {AdminModuleNotice,AdminStatusBadge} from '../AdminModulePrimitives';
export type FinanceDraftBinding={id:string;version:number};
type Draft={id:string;kind:string;version:number;payload:Record<string,any>;updated_at:string};
type DraftSession={binding:FinanceDraftBinding|null;save:(payload:Record<string,any>,allowConsumedReplay?:boolean)=>Promise<FinanceDraftBinding>;adopt:(draft:Draft)=>void};
export function useFinanceInputDraft(open:boolean,kind:string,editing:boolean):DraftSession{
 const [binding,B]=useState<FinanceDraftBinding|null>(null),ref=useRef<FinanceDraftBinding|null>(null);
 const set=(b:FinanceDraftBinding|null)=>{ref.current=b;B(b);};
 useEffect(()=>{set(open&&!editing?{id:'fid_'+crypto.randomUUID().replace(/-/g,''),version:0}:null);},[open,kind,editing]);
 async function save(payload:Record<string,any>,allowConsumedReplay=false){
  const current=ref.current||{id:'fid_'+crypto.randomUUID().replace(/-/g,''),version:0};
  if(!ref.current)set(current);
  const result=await apiRequest<{draft:Draft}>('/api/finance/input-drafts/'+encodeURIComponent(current.id),{method:'PUT',body:JSON.stringify({kind,version:current.version,payload})});
  if(!result.success||!result.data?.draft){
   // An ambiguous prior submit may already have consumed the exact input.
   // Reuse the original binding to retrieve the canonical record, never
   // silently create a second one.
   if(allowConsumedReplay&&result.error==='FINANCE_INPUT_DRAFT_CONSUMED'&&current.version>0)return current;
   throw Error(result.error||'Unsubmitted input could not be saved.');
  }
  const next={id:result.data.draft.id,version:result.data.draft.version};set(next);return next;
 }
 return {binding,save,adopt(draft){set({id:draft.id,version:draft.version});}};
}
export function FinanceInputDraftShelf({kind,session,payload,onResume,onSaved,titleOf}:{kind:string;session:DraftSession;payload:Record<string,any>;onResume:(payload:Record<string,any>)=>void;onSaved?:()=>void;titleOf?:(payload:Record<string,any>)=>string}){
 const [drafts,D]=useState<Draft[]>([]),[error,E]=useState(''),[saved,S]=useState(false),[busy,B]=useState(false),[dirtyDraftConfirm,C]=useState<Draft|null>(null);
 useEffect(()=>{const ac=new AbortController();apiRequest<{drafts:Draft[]}>('/api/finance/input-drafts?kind='+encodeURIComponent(kind),{signal:ac.signal}).then(r=>{if(ac.signal.aborted)return;if(r.success)D(r.data?.drafts||[]);else E(r.error||'Draft list unavailable.');});return()=>ac.abort();},[kind]);
 async function save(){B(true);E('');S(false);try{await session.save(payload);S(true);onSaved?.();}catch(e){E(e instanceof Error?e.message:'Draft could not be saved.');}finally{B(false);}}
 return <section className="rounded-card border border-line bg-bg p-3 space-y-2" data-ams-feature-slug="finance-unsubmitted-input">
 <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold">Unsubmitted input</h3><p className="text-xs text-muted">Save incomplete information without recording a transaction or posting.</p></div><Button variant="secondary" loading={busy} onClick={()=>void save()}>Save input draft</Button></div>
 {session.binding?.version? <AdminStatusBadge tone="neutral">Draft v{session.binding.version}</AdminStatusBadge>:null}
 {saved&&<p className="text-xs text-success" role="status">Input saved. You can close and resume later.</p>}
 {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
 {drafts.length>0&&<div className="space-y-1 max-h-36 overflow-y-auto custom-scrollbar">{drafts.filter(d=>d.id!==session.binding?.id).map(d=><div key={d.id} className="flex items-center justify-between gap-2 border-t border-line pt-2"><div className="text-xs text-muted">{titleOf?.(d.payload)||String(d.payload.title||d.payload.description||d.payload.reference||d.payload.invoiceNumber||'Untitled draft')} · v{d.version}</div><Button variant="ghost" onClick={()=>C(d)}>Resume</Button></div>)}</div>}
 {dirtyDraftConfirm&&<div className="border-t border-line pt-2"><p className="text-xs">Open this saved input? Save current changes first if you need them.</p><div className="flex gap-2"><Button variant="secondary" onClick={()=>C(null)}>Keep current</Button><Button onClick={()=>{session.adopt(dirtyDraftConfirm);onResume(dirtyDraftConfirm.payload);C(null);S(false);E('');}}>Open saved input</Button></div></div>}
 </section>;
}
