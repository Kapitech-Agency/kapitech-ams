import {apiRequest} from '../../lib/apiClient';
import React, { useEffect, useRef, useState } from 'react';
import { Upload, ArrowUpRight, HelpCircle } from 'lucide-react';
import { DropdownPortal } from '../ui/DropdownPortal';
import { CustomSelect } from '../ui/CustomSelect';
import { DashboardControl } from './DashboardControls';
import { ECB_REFERENCE_PAGE, UNAVAILABLE_REFERENCE, referenceRateStatus, parseEcbReferenceXml, referenceEquivalent, type DisplayCurrency, type ReferenceRateSnapshot } from '../../lib/displayExchangeRates';

const PREFERENCE = 'ams-finance-display-currency';
const EVENT = 'ams-reference-display-changed';
let sharedRequest:Promise<ReferenceRateSnapshot>|null=null;
let lastSharedCheck=0;
let lastSharedSnapshot:ReferenceRateSnapshot=UNAVAILABLE_REFERENCE;
const readSnapshot=()=>lastSharedSnapshot;
function getSharedReference(){
  if(sharedRequest)return sharedRequest;
  if(Date.now()-lastSharedCheck<60_000)return Promise.resolve(lastSharedSnapshot);
  sharedRequest=apiRequest<{success:boolean;snapshot:ReferenceRateSnapshot}>('/api/system/display-reference')
    .then(result=>{lastSharedCheck=Date.now();lastSharedSnapshot=result.success&&result.data?.snapshot&&referenceRateStatus(result.data.snapshot)!=='invalid'?result.data.snapshot:UNAVAILABLE_REFERENCE;return lastSharedSnapshot;})
    .catch(()=>{lastSharedCheck=Date.now();lastSharedSnapshot=UNAVAILABLE_REFERENCE;return lastSharedSnapshot;}).finally(()=>{sharedRequest=null;});
  return sharedRequest;
}
function readCurrency(): DisplayCurrency {
  try { return sessionStorage.getItem(PREFERENCE) === 'USD' ? 'USD' : 'IDR'; } catch { return 'IDR'; }
}
export function useReferenceCurrency() {
  const [currency,setCurrency] = useState(readCurrency);
  const [snapshot,setSnapshot] = useState(readSnapshot);
  const [,setClock] = useState(0);
  useEffect(() => {
    const sync=()=>{setCurrency(readCurrency());setSnapshot(readSnapshot());};
    let alive=true;
    const fetchShared=async()=>{const next=await getSharedReference();if(alive)setSnapshot(next);};
    void fetchShared();
    const interval=window.setInterval(()=>{setClock(clock=>clock+1);void fetchShared();},60_000);
    window.addEventListener(EVENT,sync);window.addEventListener('storage',sync);
    return()=>{alive=false;window.clearInterval(interval);window.removeEventListener(EVENT,sync);window.removeEventListener('storage',sync);};
  },[]);
  const selectCurrency=(value:string)=>{
    const next=value==='USD'?'USD':'IDR';setCurrency(next);
    try{sessionStorage.setItem(PREFERENCE,next);window.dispatchEvent(new Event(EVENT));}catch{/* preference only */}
  };
  const importSnapshot=async(xml:string)=>{
    parseEcbReferenceXml(xml);
    // Only Settings presents this action. The server independently parses, validates, audits and persists it.
    const result=await apiRequest<{success:boolean;snapshot:ReferenceRateSnapshot}>('/api/system/display-reference',{method:'POST',body:JSON.stringify({xml,reviewed:true})});
    if(!result.success||!result.data?.snapshot||referenceRateStatus(result.data.snapshot)!=='available')throw Error(result.error||'Unable to confirm the reviewed workspace reference.');
    if(sharedRequest)await sharedRequest;
    lastSharedSnapshot=result.data.snapshot;lastSharedCheck=Date.now();setSnapshot(lastSharedSnapshot);window.dispatchEvent(new Event(EVENT));
  };
  return {currency,snapshot,selectCurrency,importSnapshot};
}
export type ReferenceCurrencyState = ReturnType<typeof useReferenceCurrency>;

export function ReferenceCurrencySelect({ state, label, compact = false }: {state: ReferenceCurrencyState; label: string; compact?: boolean}) {
  return <CustomSelect value={state.currency} onChange={state.selectCurrency} options={[{value:'IDR',label:'IDR'},{value:'USD',label:'USD'}]} aria-label={label} stable size={compact ? 'xs' : 'sm'} fitMenuWidth={false} className={compact ? 'w-[88px]' : 'w-[96px]'} menuClassName="ams-currency-select-menu"/>;
}

/** Dashboard has a single compact display selector in its existing toolbar.
 * Reference metadata and import actions should never occupy chart/card space. */
export function DashboardReferenceCurrency({state}: {state: ReferenceCurrencyState}) {
  const [open,setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const status = referenceRateStatus(state.snapshot);
  const label = status === 'available' ? 'Reference rate details · '+state.snapshot.date : 'Reference rates unavailable; original values shown';
  return <div className="ams-dashboard-reference-currency" role="group" aria-label="Financial display currency">
    <ReferenceCurrencySelect state={state} label="Dashboard display currency" compact/>
    <DashboardControl type="button" buttonRef={trigger} variant="icon" size="compact" icon={<HelpCircle size={15}/>} className={status === 'available' ? '' : 'text-warning'} ariaLabel={label} title={label} ariaExpanded={open} ariaControls={open?'dashboard-reference-rates':undefined} onClick={()=>setOpen(value=>!value)}/>
    <DropdownPortal open={open} anchorRef={trigger} onClose={()=>setOpen(false)} align="right" stableGeometry maxMenuHeight={300} className="ams-popover-surface ams-reference-rate-popover w-[340px] p-3">
      <section id="dashboard-reference-rates" aria-label="Reference currency details">
        <h3 className="text-sm font-semibold text-fg">Display reference</h3>
        <p className="mt-1 text-xs text-muted">Estimated equivalents only. Native records, reporting scope and chart axes are unchanged.</p>
        <ReferenceRateStatus state={state} compact/>
      </section>
    </DropdownPortal>
  </div>;
}

export function ReferenceRateStatus({state, compact = false, canImport = false}: {state: ReferenceCurrencyState; compact?:boolean;canImport?:boolean}) {
  const file = useRef<HTMLInputElement>(null);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const status = referenceRateStatus(state.snapshot);
  const rateLabel = referenceEquivalent(1,'USD','IDR',state.snapshot,'id-ID');
  const readFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    setBusy(true); setError('');
    try {
      if (selected.size > 65_536) throw new Error('The daily ECB XML must be smaller than 64 KB.');
      await state.importSnapshot(await selected.text());
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to read reference rates.'); }
    finally { setBusy(false); }
  };
  return <div data-ams-slug="reference-rate-status" className={(compact ? 'mt-1.5' : 'rounded-card border border-line bg-panel px-3 py-2')+' min-w-0 flex flex-wrap items-center justify-between gap-2 text-xs text-muted'}>
    <div className="min-w-0 space-y-0.5">
      <p role="status" className="break-words">{status === 'available' ? <><strong className="font-medium text-fg">Reference rates · {state.snapshot.date}</strong> · {state.snapshot.origin === 'published' ? 'ECB publication' : 'Operator-reviewed ECB XML'}{rateLabel ? ' · 1 USD '+rateLabel : ''}</> : <strong className="font-medium text-warning">Reference rates unavailable · {status === 'stale' ? 'expired' : 'invalid'}</strong>}</p>
      {!compact && <p>{status === 'available' ? 'Estimated equivalents in summaries only. Registers, forms and exports retain original currencies.' : 'Original amounts only. An administrator can review and import the latest daily XML in Finance Settings.'}</p>}
      {error && <p role="alert" className="text-danger">{error}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <a href={ECB_REFERENCE_PAGE} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-muted hover:text-fg underline underline-offset-2" aria-label="Download latest reference rates XML from ECB">ECB source <ArrowUpRight size={12} aria-hidden="true"/></a>
      {canImport&&<><input type="file" ref={file} accept=".xml,application/xml,text/xml" aria-label="Import ECB daily reference XML" className="sr-only" tabIndex={-1} onChange={readFile}/>
      <DashboardControl variant="action" size="compact" icon={<Upload size={13}/>} type="button" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Reading…' : 'Review & import XML'}</DashboardControl></>}
    </div>
  </div>;
}

export function InquiryReferenceEquivalent({budget, currency, amount}: {budget:string; currency:string; amount:number}) {
  const state = useReferenceCurrency();
  const estimate = referenceEquivalent(amount,currency,'IDR',state.snapshot,'id-ID');
  const unitRate = referenceEquivalent(1,currency,'IDR',state.snapshot,'id-ID');
  return <div className="mt-1 min-w-0 text-xs" data-ams-slug="inquiry-reference-equivalent">
    {estimate ? <p className="font-medium tabular-nums text-fg" title={budget}>{estimate}</p> : <p className="text-muted">IDR estimate unavailable</p>}
    {estimate ? <p className="mt-0.5 text-muted">ECB reference · {state.snapshot.date}{state.snapshot.origin === 'imported' ? ' · imported' : ''}{unitRate ? ' · 1 '+currency+' '+unitRate : ''}</p> : <ReferenceRateStatus state={state} compact/>}
  </div>;
}

export function WorkspaceReferenceSettings(){
 const state=useReferenceCurrency();
 const [reviewed,setReviewed]=useState(false);
 return <section className="rounded-card border border-line bg-panel p-4 space-y-3" aria-label="Workspace exchange reference">
   <div><h2 className="text-sm font-semibold text-fg">Shared exchange reference</h2><p className="mt-1 text-xs text-muted">IDR is the default display currency. Dashboard and Finance retain original ledger amounts; Inbox shows contextual IDR estimates. A reference expires after seven days.</p></div>
   <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" checked={reviewed} onChange={event=>setReviewed(event.target.checked)} className="mt-0.5"/>I obtained the latest ECB daily XML from the official source and reviewed its publication date. This is for estimates only.</label>
   <ReferenceRateStatus state={state} canImport={reviewed}/>
   <p className="text-xs text-muted">Review and import is recorded on the server. File structure and integrity are checked; this is not a live authenticated FX feed or an accounting rate.</p>
 </section>;
}
