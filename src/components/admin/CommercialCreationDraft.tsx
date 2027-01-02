import React,{useEffect,useState} from 'react';
import {apiRequest} from '../../lib/apiClient';
import Button from '../ui/Button';
import {AdminModuleNotice,AdminStatusBadge} from './AdminModulePrimitives';
export type CommercialDraftPayload=Record<string,string|number>;
type Draft={id:string;version:number;payload:CommercialDraftPayload;updated_at:string};
const newId=()=> 'cdr_'+crypto.randomUUID().replace(/-/g,'');
export function useCommercialCreationDraft(endpoint:string,active:boolean){
 const [id,I]=useState(newId),[version,V]=useState(0),[pending,P]=useState<number|null>(null),[drafts,D]=useState<Draft[]>([]),[listError,E]=useState(''),[loading,L]=useState(false);
 useEffect(()=>{if(!active){D([]);E('');return;}const controller=new AbortController();L(true);E('');apiRequest<{drafts:Draft[]}>(endpoint,{signal:controller.signal}).then(r=>{if(controller.signal.aborted)return;L(false);if(r.success)D(r.data?.drafts||[]);else E(r.error||'Saved drafts unavailable.');});return()=>controller.abort();},[active,endpoint]);
 function reset(){I(newId());V(0);P(null);}
 function resume(d:Draft){I(d.id);V(d.version);P(null);}
 async function persist(payload:CommercialDraftPayload){
  const r=await apiRequest<{draft:Draft}>(endpoint+'/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({version,payload})});
  if(!r.success||!r.data?.draft)return {version:null,error:r.error||'Saved draft could not be confirmed. Retry the same input.'};
  V(r.data.draft.version);return {version:r.data.draft.version,error:''};
 }
 async function save(payload:CommercialDraftPayload){if(pending!==null)return {version:null,error:'Check the pending submission first.'};return persist(payload);}
 async function submit<T>(payload:CommercialDraftPayload){
  let v=pending;
  if(v===null){const saved=await persist(payload);if(saved.version===null)return {success:false,error:saved.error,data:undefined as T|undefined};v=saved.version;P(v);}
  const r=await apiRequest<T>(endpoint+'/'+encodeURIComponent(id)+'/submit',{method:'POST',body:JSON.stringify({version:v})});
  if(r.success||r.status===400||r.status===403||r.status===404||r.status===409)P(null);
  return r;
 }
 return {id,version,pending,drafts,listError,loading,reset,resume,save,submit};
}
type Controller=ReturnType<typeof useCommercialCreationDraft>;
export function CommercialDraftPicker({draft,disabled,onResume,titleKey}:{draft:Controller;disabled:boolean;onResume:(payload:CommercialDraftPayload)=>void;titleKey:string}){
 const available=draft.drafts.filter(row=>row.id!==draft.id);
 return <div className="grid gap-2 min-w-0">{draft.version>0&&<div><AdminStatusBadge tone="neutral">Saved draft · v{draft.version}</AdminStatusBadge></div>}
  {draft.loading&&<p role="status" className="text-xs text-muted">Loading saved drafts.</p>}
  {draft.listError&&<AdminModuleNotice tone="warning">{draft.listError}</AdminModuleNotice>}
  {available.length>0&&<div className="rounded-control border border-line p-3 grid gap-2"><p className="text-xs font-semibold">Resume a saved draft</p><div className="max-h-36 overflow-y-auto custom-scrollbar space-y-1">{available.map(row=><Button key={row.id} variant="secondary" disabled={disabled} className="w-full justify-start" onClick={()=>{draft.resume(row);onResume(row.payload);}}>{String(row.payload[titleKey]||'Untitled draft')} · v{row.version}</Button>)}</div>{disabled&&<p className="text-xs text-muted">Save or close current input before switching drafts.</p>}</div>}
 </div>;
}
