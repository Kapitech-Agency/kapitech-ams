import React,{useEffect,useState} from 'react';
import {api,apiRequest} from '../../lib/apiClient';
import {AdminPageShell,AdminModuleHeader,AdminPanel,AdminModuleNotice,AdminStatusBadge} from './AdminModulePrimitives';

type Lead={id:string;fullName:string;company?:string;priority?:string;status:string};
type Diagnostic={key:string;label:string;state:string;detail:string};
const diagnosticStates:Record<string,{label:string;tone:'success'|'info'|'warning'|'neutral'|'danger'}>={verified:{label:'Verified',tone:'success'},configured:{label:'Configured',tone:'info'},unverified:{label:'Not verified',tone:'warning'},disabled:{label:'Disabled',tone:'neutral'},unavailable:{label:'Unavailable',tone:'danger'},not_configured:{label:'Not configured',tone:'warning'}};
const diagnosticState=(state:string)=>diagnosticStates[state]||{label:'Unknown',tone:'neutral' as const};
// Limited access landing for the two scopes that cannot read the executive
// dashboard. Batch 3/5 will extend the sales workflow and tailored Overview.
export function ScopedRoleHome({role}:{role:'Technical'|'ScopedSales'}){
 const [rows,setRows]=useState<Array<Lead|Diagnostic>>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(false);
 useEffect(()=>{let active=true;setLoading(true);setRows([]);setError(false);
 const load=async()=>{
  const result=role==='Technical'?await api.system.integrationDiagnostics():await apiRequest<{success:boolean;leads:Lead[]}>('/api/sales/leads');
  if(!active)return;
  const data=result.data;
  if(!result.success||!data?.success){setError(true);setLoading(false);return;}
  setRows('integrations' in data?data.integrations:'leads' in data?data.leads:[]);setLoading(false);
 };
 void load().catch(()=>{if(active){setError(true);setLoading(false);}});
 return ()=>{active=false;};
 },[role]);
 return <AdminPageShell featureSlug="scoped-role-overview">
  <AdminModuleHeader title={role==='Technical'?'Technical Overview':'Sales Overview'} description={role==='Technical'?'Read-only integration diagnostics.':'Your assigned sales inquiries.'}/>
  <AdminPanel title={role==='Technical'?'Integration status':'Assigned inquiries'}>
   {loading?<p role="status" className="text-sm text-muted">Loading authorized records…</p>:error?<AdminModuleNotice tone="warning">Source unavailable. No data can be confirmed.</AdminModuleNotice>:rows.length===0?<p className="text-sm text-muted">No authorized records available.</p>:
    <div className="divide-y divide-line px-4">{rows.map(row=><div key={'id' in row?row.id:row.key} className="flex items-start justify-between gap-3 py-3">
      {'id' in row?<div><p className="text-sm font-medium text-fg">{row.fullName}</p><p className="text-xs text-muted">{row.company||'Individual inquiry'}</p></div>:<div><p className="text-sm font-medium text-fg">{row.label}</p><p className="text-xs text-muted">{row.detail}</p></div>}
      <AdminStatusBadge tone={'id' in row?'neutral':diagnosticState(row.state).tone}>{'id' in row?row.status.replaceAll('_',' ').replace(/^./,v=>v.toUpperCase()):diagnosticState(row.state).label}</AdminStatusBadge>
    </div>)}</div>
   }
  </AdminPanel>
 </AdminPageShell>;
}
