import {useLiveRefresh} from '../../lib/liveWorkspace';
import React,{useEffect,useRef,useState} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {ArrowUpRight} from 'lucide-react';
import {apiRequest} from '../../lib/apiClient';
import Button from '../ui/Button';
import Drawer from '../ui/Drawer';
import {AdminPanel,AdminModuleNotice,AdminStatusBadge,AdminDataTableShell} from './AdminModulePrimitives';
type Entry={kind:string;id:string;version:number;title:string;applicant:string;amount:string|null;currency:string;project:string|null;evidence:string;reference:string;date:string;status:string;eligible:boolean;link:string;detail:Record<string,unknown>};
type Snapshot={success:boolean;items:Entry[];limited:boolean};
const human=(v:string)=>v.replaceAll('-',' ').replace(/^./,s=>s.toUpperCase());
const value=(r:Entry)=>r.amount===null?'Not applicable':r.currency+' '+new Intl.NumberFormat('en-GB',{maximumFractionDigits:2}).format(Number(r.amount));
const actionLabel=(r:Entry)=>r.kind==='journal-entry'?'Approve & post journal':r.kind==='quotation'?'Approve quotation':r.kind==='vendor-agreement'?'Approve rate agreement':r.kind==='expense'?'Approve expense':r.kind==='petty-cash-voucher'?'Approve voucher':r.kind==='monthly-closing'?'Approve close control':'Approve record';
export function FinanceApprovalCenter(){
 const [snapshot,S]=useState<Snapshot|null>(null),[loading,L]=useState(true),[error,E]=useState(''),[notice,N]=useState(''),[selected,D]=useState<Entry|null>(null),[reason,R]=useState(''),[busy,B]=useState(false),[decisionError,DE]=useState(''),[limit,SL]=useState(8),[evidence,EV]=useState('');
 const requestLock=useRef(false);
 const [params,setParams]=useSearchParams();const focusReviewId=params.get('reviewId'),focusReviewKind=params.get('reviewKind');
 const load=async()=>{const r=await apiRequest<Snapshot>('/api/finance/approval-center');L(false);if(r.success&&r.data?.success){S(r.data);E('');}else{S(null);E(r.error||'Approval source unavailable.');}};
 useEffect(()=>{void load();},[]);
 useLiveRefresh(['finance','dashboard'],load,{allowDialogs:true,defer:()=>requestLock.current,minInterval:1500});
 function select(row:Entry){D(row);R('');EV(row.evidence);DE('');N('');}
 useEffect(()=>{if(!focusReviewId||!focusReviewKind||!snapshot||loading)return;const entry=snapshot.items.find(r=>r.id===focusReviewId&&r.kind===focusReviewKind);if(entry)select(entry);else N('The requested record is no longer in the current pending review queue.');setParams(current=>{const next=new URLSearchParams(current);next.delete('reviewId');next.delete('reviewKind');return next;},{replace:true});},[focusReviewId,focusReviewKind,snapshot,loading,setParams]);
 async function decide(action:'approve'|'reject'){
  if(!selected||!reason.trim()||!selected.eligible||requestLock.current)return;
  requestLock.current=true;B(true);DE('');
  const r=await apiRequest('/api/finance/approval-center/decision',{method:'POST',body:JSON.stringify({kind:selected.kind,id:selected.id,version:selected.version,action,reason:reason.trim(),evidenceReference:evidence})});
  requestLock.current=false;B(false);
  if(!r.success){DE(r.error||'Decision failed.');if(r.status===409||!r.status)void load();return;}
  N(action==='approve'?'Review recorded successfully.':'Returned for correction. No payment or posting was made.');D(null);void load();
 }
 const items=snapshot?.items||[];
 return <AdminPanel title="Finance Approval Center" description="Independent owner review. Decisions stay linked to their source Finance records." actions={snapshot&&<AdminStatusBadge tone={items.length?'warning':'neutral'}>{items.length}{snapshot.limited?'+':''} pending</AdminStatusBadge>} bodyClassName="p-4">
  {notice&&<AdminModuleNotice tone="success">{notice}</AdminModuleNotice>}
  {loading?<p role="status" className="text-sm text-muted">Loading pending Finance review…</p>:error?<AdminModuleNotice tone="warning">{error} Pending decisions are unconfirmed.</AdminModuleNotice>:items.length===0?<p className="py-4 text-sm text-muted">No records awaiting owner review.</p>:<AdminDataTableShell embedded className="ams-approval-register"><div className="overflow-x-auto" role="region" aria-label="Pending Finance reviews" tabIndex={0}><table role="table" className="ams-data-table ams-responsive-register w-full text-left"><thead><tr><th scope="col">Record</th><th scope="col" className="text-right">Amount</th><th scope="col">Status</th><th scope="col" className="text-right">Action</th></tr></thead><tbody className="divide-y divide-line">{items.slice(0,limit).map(r=><tr key={r.kind+':'+r.id}><td data-label="Record" className="min-w-0"><p className="text-sm font-medium text-fg truncate" title={r.title}>{r.title}</p><p className="text-xs text-muted truncate" title={[human(r.kind),r.applicant,r.project].filter(Boolean).join(' · ')}>{human(r.kind)} · {r.applicant}{r.project?' · '+r.project:''}</p></td><td data-label="Amount" className="text-right whitespace-nowrap text-sm font-semibold tabular-nums">{value(r)}</td><td data-label="Status" className="whitespace-nowrap"><AdminStatusBadge tone={r.eligible?'warning':'neutral'}>{r.eligible?'Pending review':'Independent review required'}</AdminStatusBadge></td><td data-label="Action" className="text-right"><Button variant="secondary" onClick={()=>select(r)}>Review</Button></td></tr>)}</tbody></table></div></AdminDataTableShell>}
  {items.length>limit&&<Button variant="secondary" onClick={()=>SL(n=>n+12)}>Show more</Button>}
  <Drawer open={Boolean(selected)} title="Review Finance record" description="Confirm the source, supporting evidence, and decision." size="lg" onClose={()=>{if(!busy)D(null);}} closeOnEscape={!busy} footer={selected&&<div className="flex flex-wrap items-center gap-2 justify-end"><Button variant="secondary" disabled={busy} onClick={()=>D(null)}>Cancel</Button><Button variant="destructive" disabled={!selected.eligible||!reason.trim()||busy} onClick={()=>void decide('reject')}>Return for correction</Button><Button loading={busy} disabled={!selected.eligible||!reason.trim()||(selected.kind==='expense'&&!evidence.trim())} onClick={()=>void decide('approve')}>{actionLabel(selected)}</Button></div>}>
   {selected&&<div className="ams-drawer-form-section ams-finance-approval-review" data-ams-drawer-layout="sections">
    <div className="ams-approval-summary rounded-card border border-line p-4"><p className="text-sm font-semibold">{selected.title}</p><p className="mt-2 text-xl font-semibold tabular-nums">{value(selected)}</p><dl className="ams-approval-summary-grid grid grid-cols-2 gap-3 mt-4 text-xs">{[['Applicant',selected.applicant],['Record',human(selected.kind)],['Project',selected.project||'Not linked'],['Reference',selected.reference],['Date / period',String(selected.date||'Not recorded').slice(0,10)],['Version',selected.version]].map(([k,v])=><div key={k}><dt className="text-muted">{k}</dt><dd className="mt-1 break-words text-fg">{v}</dd></div>)}</dl><Link to={selected.link} className="inline-flex min-h-9 gap-2 items-center mt-4 px-3 rounded-control border border-line bg-panel text-xs font-medium text-fg hover:bg-panel-hover">Open source register <ArrowUpRight size={13} className="shrink-0"/></Link></div>
    {!selected.eligible&&<AdminModuleNotice tone="warning">You cannot independently review your own record or one without a verified maker.</AdminModuleNotice>}
    {selected.kind==='expense'?<label className="ams-approval-field">Supporting evidence reference<input className="ams-control w-full" value={evidence} maxLength={500} onChange={e=>EV(e.target.value)}/></label>:<div className="text-xs"><p className="text-muted">Supporting evidence reference</p><p className="mt-1 break-words">{selected.evidence||'No reference recorded; inspect the source before approving.'}</p></div>}
    {selected.detail&&<dl className="ams-approval-detail grid gap-3 rounded-card border border-line p-3 text-xs">{Object.entries(selected.detail).filter(([k,v])=>k!=='lines'&&k!=='quoteItems'&&v!==undefined&&v!==null&&v!=='').map(([k,v])=><div key={k} className="ams-approval-detail-pair"><dt className="text-muted">{human(k.replace(/([A-Z])/g,' $1'))}</dt><dd className="break-words text-right">{String(v)}</dd></div>)}</dl>}
    {Array.isArray(selected.detail?.lines)&&<div className="rounded-card border border-line p-3 text-xs"><h3 className="font-medium mb-2">Journal lines</h3>{selected.detail.lines.map((line:any,i)=><div key={i} className="flex justify-between gap-2 py-1"><span>{line.accountCode}</span><span>Debit {line.debit} · Credit {line.credit}</span></div>)}</div>}
    {Array.isArray(selected.detail?.quoteItems)&&<div className="rounded-card border border-line p-3 text-xs"><h3 className="font-medium mb-2">Quotation line items</h3>{selected.detail.quoteItems.map((line:any,i:number)=><div key={i} className="grid gap-1 py-2 border-b border-line"><span className="font-medium">{line.description}</span><span>Qty {line.quantity} · {selected.currency} {line.unitPrice} · Total {line.amount}</span></div>)}</div>}
    {selected.kind==='quotation'&&<AdminModuleNotice tone="info">Approval permits the quotation to proceed. No invoice or customer message is sent.</AdminModuleNotice>}
    {selected.kind==='vendor-agreement'&&<AdminModuleNotice tone="info">Rate approval alone does not activate an agreement or make a payment. Signed document verification remains required.</AdminModuleNotice>}
    {selected.kind==='journal-entry'&&<AdminModuleNotice tone="info">Approval posts this journal to the accounting ledger. It does not initiate a bank transfer.</AdminModuleNotice>}
    {selected.kind==='petty-cash-voucher'&&<AdminModuleNotice tone="info">Approval does not post the voucher. Posting remains a separate controlled action.</AdminModuleNotice>}
    <label className="ams-approval-field">Decision reason<textarea rows={3} maxLength={500} className="ams-control w-full" value={reason} onChange={e=>R(e.target.value)} placeholder="Record your review or the correction needed."/></label>
    {decisionError&&<AdminModuleNotice tone="danger">{decisionError}</AdminModuleNotice>}
   </div>}
  </Drawer>
 </AdminPanel>;
}
