import React,{useState} from 'react';
import {Drawer} from '../ui/Drawer';
import Button from '../ui/Button';
import {CustomSelect} from '../ui/CustomSelect';
import {AdminModuleNotice} from './AdminModulePrimitives';
import {apiRequest} from '../../lib/apiClient';

type Owner={id:string;name:string};
type ImportRow={sourceRow:number;sourceNumber:number;company:string;email?:string;sourceOwner?:string;ownerId?:string|null;[key:string]:unknown};
type ImportFile={schemaVersion:1;sourceId:string;sourceTitle:string;rows:ImportRow[]};
type Counts={received:number;inserted:number;alreadyImported:number;existingProspects:number};
const emptyCounts:Counts={received:0,inserted:0,alreadyImported:0,existingProspects:0};
type ImportStatus={success:boolean;count:number;withEmail:number;assigned:number};

export function OutboundProspectImport({owners,onClose,onComplete}:{owners:Owner[];onClose:()=>void;onComplete:()=>void}){
 const [file,setFile]=useState<ImportFile|null>(null),[mapping,setMapping]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[counts,setCounts]=useState<Counts>(emptyCounts),[verified,setVerified]=useState<ImportStatus|null>(null);
 const ownerLabels:string[]=Array.from(new Set<string>((file?.rows||[]).map(r=>r.sourceOwner?.trim()||'').filter(Boolean)));
 async function read(f:File|undefined){
  setFile(null);setMapping({});setCounts(emptyCounts);setVerified(null);setError('');
  if(!f)return;
  if(f.size>5*1024*1024){setError('Select a JSON import file up to 5 MB.');return;}
  try{
   const value=JSON.parse(await f.text()) as ImportFile;
   if(value.schemaVersion!==1||typeof value.sourceId!=='string'||!value.sourceId.trim()||typeof value.sourceTitle!=='string'||!value.sourceTitle.trim()||!Array.isArray(value.rows)||value.rows.length<1||value.rows.length>5000||value.rows.some(r=>!r||typeof r.company!=='string'||!r.company.trim()||!Number.isInteger(r.sourceRow)||!Number.isInteger(r.sourceNumber)))throw Error();
   if(new Set(value.rows.map(r=>r.sourceRow)).size!==value.rows.length||new Set(value.rows.map(r=>r.company.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' '))).size!==value.rows.length)throw Error();
   setFile(value);
  }catch{setError('Invalid file. Use the prepared outbound prospect JSON with a unique source row and company for every entry.');}
 }
 async function run(){
  if(!file||busy)return;setBusy(true);setError('');setVerified(null);let totals={...emptyCounts};setCounts(totals);
  try{
   // Small, serial, deterministic batches fit the standard JSON limit.
   // Rerun from the same source after an interrupted request; no duplicates or updates.
   for(let i=0;i<file.rows.length;i+=50){
    const rows=file.rows.slice(i,i+50).map(r=>({...r,ownerId:mapping[r.sourceOwner?.trim()||'']||null}));
    const r=await apiRequest<Counts&{success:boolean}>('/api/sales/prospects/import',{method:'POST',body:JSON.stringify({sourceId:file.sourceId,sourceTitle:file.sourceTitle,rows})});
    if(!r.success||!r.data?.success)throw Error(r.error||'Import result could not be confirmed.');
    const b=r.data;totals={received:totals.received+b.received,inserted:totals.inserted+b.inserted,alreadyImported:totals.alreadyImported+b.alreadyImported,existingProspects:totals.existingProspects+b.existingProspects};setCounts(totals);
   }
   const status=await apiRequest<ImportStatus>('/api/sales/prospects/import-status?sourceId='+encodeURIComponent(file.sourceId));
   if(!status.success||!status.data?.success)throw Error('Batches were recorded, but final verification could not be completed. Recheck this source before retrying.');
   setVerified(status.data);onComplete();
  }catch(e){setError((e instanceof Error?e.message:'Import interrupted.')+' Completed batches remain recorded. Retry the same file to safely skip already imported or existing prospects.');onComplete();}
  finally{setBusy(false);}
 }
 return <Drawer open onClose={()=>{if(!busy)onClose();}} closeOnEscape={!busy} title="Import outbound prospects" description="Import uncontacted company prospects without inventing missing contact names or email addresses." size="lg" footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>{verified?'Done':'Cancel'}</Button>{!verified&&<Button disabled={!file||busy} loading={busy} onClick={()=>void run()}>Import prospects</Button>}</>}>
  <div className="space-y-4">
   <AdminModuleNotice tone="info">Existing prospects are never overwritten. Only new leads are recorded; this does not create deals, clients, follow-ups, or send messages. A missing email remains blank.</AdminModuleNotice>
   <label className="block text-sm font-medium text-fg">Prepared prospect file<input aria-label="Prepared prospect file" type="file" accept=".json,application/json" disabled={busy||Boolean(verified)} className="mt-2 block w-full rounded-lg border border-line bg-panel p-3 text-sm text-fg" onChange={e=>void read(e.target.files?.[0])}/></label>
   {file&&<div className="rounded-xl border border-line bg-panel p-3 space-y-3"><div className="font-medium text-fg">{file.sourceTitle}</div><div className="grid grid-cols-2 gap-3 text-sm"><div><span className="text-muted">Prospects</span><div className="text-xl font-semibold">{file.rows.length}</div></div><div><span className="text-muted">Without email</span><div className="text-xl font-semibold">{file.rows.filter(r=>!r.email?.trim()).length}</div></div></div></div>}
   {ownerLabels.length>0&&!verified&&<div className="space-y-3"><h3 className="text-sm font-semibold">Sales owner mapping</h3><p className="text-xs text-muted">Map a source label to an active Sales Officer, or leave it unassigned. Original labels are preserved.</p>{ownerLabels.map(label=><label className="block text-sm" key={label}>{label} ({file?.rows.filter(r=>r.sourceOwner?.trim()===label).length})<CustomSelect disabled={busy} aria-label={'Assign '+label} value={mapping[label]||''} onChange={id=>setMapping(m=>({...m,[String(label)]:id}))} withinDrawer options={[{value:'',label:'Unassigned'},...owners.map(o=>({value:o.id,label:o.name}))]}/></label>)}</div>}
   {(busy||counts.received>0)&&<div className="space-y-2" role="status"><div className="text-sm font-medium">Processed {counts.received} of {file?.rows.length||0}</div><progress className="w-full" max={file?.rows.length||1} value={counts.received}/><p className="text-xs text-muted">{counts.inserted} created · {counts.alreadyImported} already imported · {counts.existingProspects} existing prospects</p></div>}
   {verified&&<AdminModuleNotice tone="success">Verified in AMS: {verified.count} prospects from this source, {verified.withEmail} with email, {verified.assigned} assigned. {counts.existingProspects} existing records were preserved.</AdminModuleNotice>}
   {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
  </div>
 </Drawer>;
}
