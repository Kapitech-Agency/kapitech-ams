import {useEffect,useState} from 'react';
import {useLocation} from 'react-router-dom';
import {AdminPanel,AdminModuleNotice,AdminStatusBadge,AdminDataTableShell,AdminRegisterLoading,AdminTablePagination} from '../AdminModulePrimitives';
import {DashboardEmptyState} from '../DashboardEmptyState';
import {Drawer} from '../../ui/Drawer';
import Button from '../../ui/Button';
import {apiRequest} from '../../../lib/apiClient';
import {useLiveRefresh} from '../../../lib/liveWorkspace';

type Allocation={memberId:string;memberName:string;allocationPercent:number;startDate:string;endDate:string};
type Directive={id:string;project_name:string;status:string;created_at:string;executed_at:string|null;allocations:Allocation[]};
const date=(value:string)=>Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'}).format(new Date(value))+' WIB':'Not recorded';
export function AllocationDirectiveWorkspace(){
 const location=useLocation(),focus=new URLSearchParams(location.search).get('directive');
 const [page,P]=useState(1),[size,PS]=useState(10);
 const [rows,setRows]=useState<Directive[]|null>(null),[loading,L]=useState(true),[error,E]=useState(''),[message,M]=useState(''),[selected,S]=useState<Directive|null>(null),[busy,B]=useState(false),[reviewError,F]=useState('');
 const load=async()=>{L(true);try{const response=await apiRequest<{directives:Directive[]}>('/api/resources/directives');if(!response.success||!Array.isArray(response.data?.directives)){E(response.error||'Allocation directives unavailable.');return;}setRows(response.data.directives);E('');}finally{L(false);}};
 useEffect(()=>{void load();},[]);
 useLiveRefresh(['people','projects'],load,{defer:()=>loading||busy||Boolean(selected),minInterval:1200});
 const pending=rows?.filter(r=>r.status==='pending')||[];
 const ordered=rows?[...rows].sort((a,b)=>Number(b.id===focus)-Number(a.id===focus)||Number(b.status==='pending')-Number(a.status==='pending')):[];
 const safePage=Math.min(page,Math.max(1,Math.ceil(ordered.length/size)));
 useEffect(()=>P(1),[focus,size]);
 const open=(r:Directive)=>{S(r);F('');M('');};
 const execute=async()=>{if(!selected||busy||error||selected.status!=='pending'||!selected.allocations.length)return;B(true);F('');try{
  const r=await apiRequest<{status:string;replayed?:boolean}>('/api/resources/directives/'+encodeURIComponent(selected.id)+'/execute',{method:'POST',body:JSON.stringify({})});
  if(!r.success||r.data?.status!=='executed'){F(r.error||'Execution could not be confirmed. Close this review and check the latest directive before retrying.');return;}
  S(null);M('Allocation directive executed. The project plan has been updated.');await load();
 }finally{B(false);}};
 return <section className="min-w-0 space-y-3" data-ams-feature-slug="people-allocation-directives">
 <AdminPanel title="Allocation directives" description="Review management instructions before reserving the specified team capacity." actions={<AdminStatusBadge tone={error?'warning':'neutral'}>{error?'Source unavailable':rows?pending.length+' pending':'Checking source'}</AdminStatusBadge>} bodyClassName="p-0">
 {error&&<div className="p-4"><AdminModuleNotice tone="warning">{error} Do not execute a directive from an unverified source.</AdminModuleNotice><Button className="mt-2" variant="secondary" disabled={loading} onClick={()=>void load()}>Retry</Button></div>}
 {message&&<div className="px-4 pt-3"><AdminModuleNotice tone="success"><span role="status">{message}</span></AdminModuleNotice></div>}
 {loading&&!rows?<div className="p-4"><AdminRegisterLoading label="Loading allocation directives" columns={["Project","Assignments","Requested","Status","Action"]}/></div>:rows&&ordered.length===0?<DashboardEmptyState inset title="No allocation directives" description="Management instructions assigned to you will appear here."/>:rows&&<><AdminDataTableShell><table className="w-full text-xs text-left"><thead className="text-muted border-b border-line"><tr><th className="px-4 py-3">Project</th><th className="px-4 py-3">Assignments</th><th className="px-4 py-3">Requested</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody>{ordered.slice((safePage-1)*size,safePage*size).map(r=><tr key={r.id} className={'border-b border-line last:border-0 '+(r.id===focus?'bg-bg':'')}><td className="px-4 py-3 font-medium break-words">{r.project_name}{r.id===focus&&<div className="text-xs text-muted">Linked directive</div>}</td><td className="px-4 py-3">{r.allocations.length}</td><td className="px-4 py-3 whitespace-nowrap text-muted">{date(r.created_at)}</td><td className="px-4 py-3"><AdminStatusBadge tone={r.status==='executed'?'success':'warning'}>{r.status==='executed'?'Executed':'Pending'}</AdminStatusBadge></td><td className="px-4 py-3 text-right"><Button variant="secondary" onClick={()=>open(r)}>{r.status==='pending'?'Review':'View details'}</Button></td></tr>)}</tbody></table></AdminDataTableShell><AdminTablePagination total={ordered.length} page={safePage} pageSize={size} onPageChange={P} onPageSizeChange={PS} itemLabel='directives' pageSizeAriaLabel='Allocation directives rows per page'/></>}
 </AdminPanel>
 <Drawer open={Boolean(selected)} onClose={()=>{if(!busy)S(null)}} size="lg" title="Review allocation directive" description="Only the assigned People Officer can execute the recorded plan. Server capacity and project-version checks remain authoritative." footer={<><Button variant="secondary" disabled={busy} onClick={()=>S(null)}>Close</Button>{selected?.status==='pending'&&<Button loading={busy} disabled={!!error||!!reviewError||!selected.allocations.length} onClick={()=>void execute()}>Execute allocation</Button>}</>}>
 {selected&&<div className="ams-drawer-sections space-y-4"><AdminPanel title={selected.project_name} description={'Requested '+date(selected.created_at)} actions={<AdminStatusBadge tone={selected.status==='executed'?'success':'warning'}>{selected.status==='executed'?'Executed':'Pending'}</AdminStatusBadge>} bodyClassName="p-4 space-y-3">
 {selected.allocations.length?selected.allocations.map((a,i)=><div key={a.memberId+':'+i} className="rounded-control border border-line p-3"><p className="text-sm font-semibold">{a.memberName||'Assigned member'}</p><p className="mt-1 text-xs text-muted">{a.startDate} to {a.endDate} · {a.allocationPercent}% allocation</p></div>):<AdminModuleNotice tone="warning">No assignments recorded. Ask the project executive for a valid instruction.</AdminModuleNotice>}
 </AdminPanel>{reviewError&&<AdminModuleNotice tone="warning">{reviewError} Close the review to check the latest source.</AdminModuleNotice>}</div>}
 </Drawer>
 </section>;
}
