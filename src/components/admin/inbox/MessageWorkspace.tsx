import {api} from '../../../lib/apiClient';
import Button from '../../ui/Button';
import {CustomSelect} from '../../ui/CustomSelect';
import {getAdminSession} from '../../../lib/adminAuth';
import {canAccessAmsRoute,getAmsRole} from '../../../lib/amsNavigationAccess';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Building2, Check, FileText, Inbox, Mail, Phone, Star, Trash2, User, X, AlertCircle, UserRound, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ContactSubmission } from '../../../lib/submissions';
import { isInboxHighPriority, isInboxUnassigned } from '../../../lib/inboxTriage';
import { AdminTablePagination } from '../AdminModulePrimitives';
import { DashboardControl } from '../DashboardControls';
import { DashboardEmptyState } from '../DashboardEmptyState';
import { Drawer } from '../../ui/Drawer';
import { Skeleton } from '../../ui/Skeleton';
import { INBOX_CATEGORY_CONTENT, getInboxMessageSubject, getInboxMessageContext, getInboxRecordTypeLabel, formatInboxBudget, getInboxReviewLimit, INBOX_REVIEW_BATCH_SIZE, type InboxCategory, type InboxSort } from './inboxPresentation';
import './MessageWorkspace.css';
import { parseForeignInquiryBudget } from '../../../lib/displayExchangeRates';
import { InquiryReferenceEquivalent } from '../ReferenceCurrencyControls';

type Props = {
  items: ContactSubmission[]; selected: ContactSubmission | null;
  loading: boolean; unavailable: boolean; sourceEmpty: boolean;
  language: string; table: boolean; commercial?: boolean;
  category?: InboxCategory; sourceUnavailable?: boolean; sort?: InboxSort; canOpenVendors?: boolean;
  reviewScopeKey?: string;
  page: number; pageSize: number; onPage: (page: number) => void; onPageSize: (size: number) => void;
  onSelect: (item: ContactSubmission) => void; onBack: () => void; onReset: () => void; onRetry: () => void;
  onStar: (event: React.MouseEvent, id: string, starred?: boolean) => void;
  canManage: boolean; canConvert: boolean; converting: boolean;
  onConvert: () => void; onDelete: () => void; onTemplates: () => void;
  note: string; onNote: (value: string) => void; savingNote: boolean; onSaveNote: () => void;
  statusControl: React.ReactNode; priorityControl: React.ReactNode; ownerControl: React.ReactNode;
  whatsAppHref?: string;serviceLinked?:boolean;serviceControl?:React.ReactNode;
};

function InquiryQualification({submission}:{submission:ContactSubmission}){
 const [record,setRecord]=useState<any>(null),[loading,setLoading]=useState(true),[unavailable,setUnavailable]=useState(false),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [draft,setDraft]=useState({decision:'qualified',need:'',scope:'',nextStep:'',version:0});
 const refresh=async()=>{setLoading(true);const result=await api.leads.qualification(submission.id);setUnavailable(!result.success);if(result.success)setRecord(result.data?.qualification||null);setLoading(false);};
 useEffect(()=>{let current=true;setRecord(null);setLoading(true);setUnavailable(false);setOpen(false);void api.leads.qualification(submission.id).then(result=>{if(current){setUnavailable(!result.success);setRecord(result.success?result.data?.qualification||null:null);setLoading(false);}});return()=>{current=false;};},[submission.id]);
 const openEditor=()=>{setDraft({decision:record?.decision||'qualified',need:record?.need||'',scope:record?.scope||'',nextStep:record?.next_step||'',version:Number(record?.version||0)});setError('');setOpen(true);};
 const save=async()=>{if(busy||!draft.need.trim()||!draft.scope.trim()||!draft.nextStep.trim()){setError('Record the need, scope and next step.');return;}setBusy(true);setError('');try{const result=await api.leads.saveQualification(submission.id,draft);if(result.success&&result.data?.qualification){setRecord(result.data.qualification);setOpen(false);}else{setError(result.error||'Qualification could not be confirmed. Refresh before retrying.');void refresh();}}finally{setBusy(false);}};
 const quoteLink='/admin/finance?tab=quotations&action=create-quotation&clientId='+encodeURIComponent(submission.convertedClientId||'')+'&leadId='+encodeURIComponent(submission.id);
 const quoteUrl=new URL(quoteLink,'https://ams.kapitech.local');
 const canQuote=canAccessAmsRoute(getAmsRole(getAdminSession()?.user),quoteUrl.pathname,quoteUrl.search);
 return <section className="ams-message-handoff" aria-label="Inquiry qualification"><h3>Qualification</h3><p>{loading?'Checking qualification…':unavailable?'Qualification source unavailable.':record?record.decision==='qualified'?'Qualified inquiry':'Not qualified':'Record the client need, scope and next step.'}</p>
 <div className="flex gap-2 flex-wrap">{unavailable?<DashboardControl onClick={()=>void refresh()}>Retry</DashboardControl>:<DashboardControl disabled={loading} onClick={openEditor}>{record?'Review qualification':'Record qualification'}</DashboardControl>}
 {record?.decision==='qualified'&&submission.convertedClientId&&canQuote&&<DashboardControl to={quoteLink} showArrow>Create quotation</DashboardControl>}</div>
 <Drawer open={open} title="Inquiry qualification" description="Record the commercial assessment without contacting the client." onClose={()=>{if(!busy)setOpen(false);}} size="md" footer={<div className="flex justify-end gap-2"><Button variant="secondary" disabled={busy} onClick={()=>setOpen(false)}>Close</Button><Button loading={busy} onClick={()=>void save()}>Save qualification</Button></div>}>
 <div className="ams-drawer-sections space-y-3"><label className="text-xs text-muted block">Decision<CustomSelect stable withinDrawer aria-label="Qualification decision" value={draft.decision} onChange={decision=>setDraft(p=>({...p,decision}))} options={[{value:'qualified',label:'Qualified'},{value:'not_qualified',label:'Not qualified'}]}/></label>
 {([['need','Client need'],['scope','Expected scope'],['nextStep','Next step']] as const).map(([key,label])=><label className="block text-xs text-muted" key={key}>{label} *<textarea className="ams-control w-full" rows={3} value={draft[key]} onChange={e=>setDraft(p=>({...p,[key]:e.target.value}))}/></label>)}{error&&<p className="text-danger text-xs" role="alert">{error}</p>}</div>
 </Drawer></section>;
}

/** Presentation only. Canonical records and existing permission-gated handlers only. */
export const MessageWorkspace: React.FC<Props> = (p) => {
  const t = (en: string, id: string) => p.language === 'id' ? id : en;
  const category = p.category || (p.commercial ? 'client' : 'messages');
  const content = INBOX_CATEGORY_CONTENT[category];
  const readerTitle = useRef<HTMLHeadingElement>(null);
  const register = useRef<HTMLElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSelection = useRef<string | null>(null);
  const selected = p.selected;
  const selectedId = selected?.id;
  const statedForeignBudget = selected && (!selected.type || selected.type === 'inquiry') && category !== 'client-requests' && category !== 'project-support' ? parseForeignInquiryBudget(selected.budget) : null;
  const [wideReview, setWideReview] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 1120px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1120px)');
    const update = () => setWideReview(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const reviewScope = p.reviewScopeKey ?? category + ':' + (p.sort ?? 'newest');
  const [reviewState, setReviewState] = useState({ scope: reviewScope, limit: INBOX_REVIEW_BATCH_SIZE });
  const inlineReader = wideReview && !p.table && !p.loading && !p.unavailable && !p.sourceUnavailable && p.items.length > 0;
  const selectedIndex = selectedId ? p.items.findIndex(item => item.id === selectedId) : -1;
  const reviewLimit = getInboxReviewLimit(p.items.length, reviewState.scope === reviewScope ? reviewState.limit : INBOX_REVIEW_BATCH_SIZE, selectedIndex);
  // A new query starts a new review window. A read-only deep link can reveal
  // its selected record without altering Table's page size or page number.
  useLayoutEffect(() => {
    if (!inlineReader) return;
    setReviewState(previous => {
      const limit = Math.max(previous.scope === reviewScope ? previous.limit : INBOX_REVIEW_BATCH_SIZE, getInboxReviewLimit(p.items.length, INBOX_REVIEW_BATCH_SIZE, selectedIndex));
      return previous.scope === reviewScope && previous.limit === limit ? previous : { scope: reviewScope, limit };
    });
  }, [inlineReader, reviewScope, selectedIndex, p.items.length]);
  const loadMoreReview = () => setReviewState({ scope: reviewScope, limit: reviewLimit + INBOX_REVIEW_BATCH_SIZE });
  // Measure the unscrolled workspace origin once per layout change, not on
  // every wheel event; both panes then own independent bounded scroll areas.
  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    const scrollOwner = workspace?.closest('main');
    if (!workspace || !scrollOwner || !inlineReader) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const shell = workspace.closest('.ams-page-shell');
      const bottom = shell ? Number.parseFloat(getComputedStyle(shell).paddingBottom) || 32 : 32;
      const naturalTop = workspace.getBoundingClientRect().top - scrollOwner.getBoundingClientRect().top + scrollOwner.scrollTop;
      const available = Math.max(320, Math.floor(scrollOwner.clientHeight - naturalTop - bottom));
      const next = available + 'px';
      if (workspace.style.getPropertyValue('--ams-v2-reader-available') !== next) workspace.style.setProperty('--ams-v2-reader-available', next);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('resize', schedule);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(scrollOwner);
    if (workspace.parentElement) observer?.observe(workspace.parentElement);
    // The filters and category navigation change the natural workspace position.
    for (let sibling = workspace.parentElement?.firstElementChild; sibling; sibling = sibling.nextElementSibling) {
      if (sibling !== workspace) observer?.observe(sibling);
    }
    return () => { window.removeEventListener('resize', schedule); observer?.disconnect(); if(frame) cancelAnimationFrame(frame); workspace.style.removeProperty('--ams-v2-reader-available'); };
  }, [inlineReader]);
  useLayoutEffect(() => {
    if (inlineReader && selectedId && readerRef.current) readerRef.current.scrollTop = 0;
  }, [inlineReader, selectedId]);
  useLayoutEffect(() => { if (listRef.current) listRef.current.scrollTop = 0; }, [reviewScope, inlineReader ? 0 : p.page, inlineReader ? 0 : p.pageSize, p.table]);
  useLayoutEffect(() => {
    if (!inlineReader || !selectedId || !listRef.current) return;
    const list = listRef.current;
    const candidates: NodeListOf<HTMLElement> = list.querySelectorAll('[data-message-id]');
    const selectedRow = Array.from<HTMLElement>(candidates).find(row => row.dataset.messageId === selectedId);
    if (!selectedRow) return;
    const box = list.getBoundingClientRect(), row = selectedRow.getBoundingClientRect();
    if (row.top < box.top) list.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
  }, [inlineReader, selectedId, reviewScope]);
  const reviewCounts = {
    unassigned: p.items.filter(isInboxUnassigned).length,
    new: p.items.filter(item => item.status === 'new').length,
    high: p.items.filter(isInboxHighPriority).length
  };
  useEffect(() => {
    if (selectedId) { lastSelection.current = selectedId; readerTitle.current?.focus({ preventScroll: true }); }
    else if (lastSelection.current) {
      const buttons: NodeListOf<HTMLButtonElement> | undefined = register.current?.querySelectorAll('[data-message-id]');
      buttons?.forEach((button) => {
        if (button.dataset.messageId === lastSelection.current) button.focus({ preventScroll: true });
      });
    }
  }, [selectedId, inlineReader]);
  const select = (item: ContactSubmission) => { lastSelection.current = item.id; p.onSelect(item); };
  const date = (value: string) => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? t('Date not recorded', 'Tanggal tidak tercatat') : parsed.toLocaleDateString(p.language === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const status = (item: ContactSubmission) => ({ new: t('New', 'Baru'), 'in-review': t('In review', 'Ditinjau'), contacted: t('Contacted', 'Dihubungi'), closed: item.type === 'inquiry' || !item.type ? t('Closed deal', 'Deal ditutup') : t('Closed', 'Ditutup') }[item.status] || item.status);
  const pageItems = p.items.slice((p.page - 1) * p.pageSize, p.page * p.pageSize);
  const reviewItems = inlineReader ? p.items.slice(0, reviewLimit) : pageItems;
  const subject = (item: ContactSubmission) => getInboxMessageSubject(item);
  const context = (item: ContactSubmission) => getInboxMessageContext(item);
  const star = (item: ContactSubmission) => <button type="button" className={'ams-message-star' + (item.starred ? ' is-saved' : '')} disabled={!p.canManage} aria-pressed={Boolean(item.starred)} aria-label={`${item.starred ? t('Unstar', 'Hapus bintang') : t('Star', 'Beri bintang')} ${item.fullName || item.email}`} onClick={(event) => p.onStar(event, item.id, item.starred)}><Star size={16} aria-hidden="true" /></button>;
  const recordType = (item: ContactSubmission) => <span className="ams-message-type-badge" data-category={item.type||"other"}>{getInboxRecordTypeLabel(item)}</span>;
  const badges = (item: ContactSubmission) => <><span className={'ams-message-status is-' + item.status}>{status(item)}</span>{item.priority === 'urgent' || item.priority === 'high' ? <span className={'ams-message-priority is-' + item.priority}>{item.priority === 'urgent' ? t('Urgent', 'Mendesak') : t('High priority', 'Prioritas tinggi')}</span> : null}</>;
  const state = <div className="ams-message-state">
    <DashboardEmptyState
      eyebrow={content.title}
      icon={<Inbox size={17} aria-hidden="true" />}
      title={p.sourceUnavailable ? content.title + ' · source unavailable' : p.unavailable ? t('Inbox unavailable', 'Inbox tidak tersedia') : p.sourceEmpty ? t('No messages yet', 'Belum ada pesan') : t('No matching messages', 'Tidak ada pesan yang sesuai')}
      description={p.sourceUnavailable ? t('The service request source is unavailable. Retry or review All Messages.','Sumber permintaan layanan tidak tersedia. Coba lagi atau buka Semua Pesan.') : p.unavailable ? t('Messages could not be loaded. Retry to check the inbox.', 'Pesan gagal dimuat. Coba lagi untuk memeriksa inbox.') : p.sourceEmpty ? content.empty : t('Try a different search or reset the filters to see more messages.', 'Ubah pencarian atau reset filter untuk melihat pesan lainnya.')}
      action={p.sourceUnavailable ? <DashboardControl to="/admin/inbox?view=messages" showArrow={false}>View all messages</DashboardControl> : p.unavailable ? <DashboardControl onClick={p.onRetry}>{t('Retry', 'Coba lagi')}</DashboardControl> : !p.sourceEmpty ? <DashboardControl onClick={p.onReset}>{t('Reset filters', 'Reset filter')}</DashboardControl> : undefined}
    />
  </div>;

  const readerFooter = selected ? (<footer className="ams-message-reader-footer is-drawer-footer"><div className="ams-message-next-actions"><DashboardControl variant="primary" to={`mailto:${selected.email}`} showArrow={false} icon={<Mail size={14} />}>Reply by email</DashboardControl><DashboardControl onClick={p.onTemplates} icon={<FileText size={14} />}>{t('Response templates', 'Template balasan')}</DashboardControl></div><span className="ams-message-footer-note">Replies open in your email app</span></footer>) : null;

  const reader = (<section ref={readerRef} data-ams-feature-slug="inbox-message-reader" id="message-workspace-reader" className={'ams-message-reader ' + (inlineReader ? 'ams-message-reader--inline' : 'ams-message-reader--drawer')} aria-label={t('Message detail', 'Detail pesan')} tabIndex={inlineReader ? 0 : undefined}>
      {p.loading ? <div className="ams-message-reader-content" aria-label={t('Loading message detail', 'Memuat detail pesan')}><Skeleton className="h-8 w-1/2" /><Skeleton className="h-4 w-3/4" /><Skeleton className="h-32 w-full" /></div> : selected ? <>
        {inlineReader && <div className="ams-message-reader-utilities ams-v2-reader-sticky-bar"><span>{content.title}</span><div className="ams-v2-reader-utilities">{star(selected)}<button className="ams-v2-reader-close" type="button" disabled={p.savingNote || p.converting} onClick={p.onBack} aria-label={t('Close message detail', 'Tutup detail pesan')}><X size={18}/></button></div></div>}
        <header className="ams-message-reader-header">
          {!inlineReader && <div className="ams-message-reader-utilities"><span>{content.title}</span><div className="ams-v2-reader-utilities">{star(selected)}</div></div>}
          <h2 ref={readerTitle} tabIndex={-1} className="ams-message-subject">{subject(selected)}</h2>
          <div className="ams-message-reader-context"><span><Building2 size={14} aria-hidden="true" />{context(selected)}</span><span className="ams-message-row-context">{badges(selected)}</span></div>
        </header>
        <div className="ams-message-reader-content">
          <div className="ams-message-sender"><span className="ams-message-avatar" aria-hidden="true">{(selected.fullName || selected.email).slice(0, 1).toUpperCase()}</span><div className="ams-message-sender-info"><strong>{selected.fullName || selected.email}</strong><span>{selected.source || t('Source not recorded', 'Sumber tidak tercatat')}</span></div><time dateTime={selected.createdAt}>{date(selected.createdAt)}</time></div>
          <section className="ams-message-brief" aria-labelledby="message-brief-heading"><h3 id="message-brief-heading">{t('Message & brief', 'Pesan & brief')}</h3><p>{selected.message || t('The sender did not include a message.', 'Pengirim tidak menyertakan pesan.')}</p></section>
          <dl className="ams-message-scope"><div><dt>{selected.type === 'vendor' ? 'Specialty / services' : category === 'project-support' ? 'Technical context' : category === 'client-requests' ? 'Request context' : t('Requested services', 'Layanan yang diminta')}</dt><dd>{selected.services?.length ? <div className="ams-message-service-tags">{selected.services.map((service, index) => <span key={`${service}-${index}`}>{service}</span>)}</div> : selected.specialty || t('Not provided', 'Tidak disertakan')}</dd></div><div><dt>{selected.type === 'vendor' ? 'Stated rate' : category === 'client-requests' || category === 'project-support' ? 'Engagement context' : t('Stated budget / rate', 'Anggaran / tarif disampaikan')}</dt><dd title={selected.budget || selected.rateCard || undefined}>{category === 'client-requests' || category === 'project-support' ? context(selected) : formatInboxBudget(selected.budget) || selected.rateCard || t('Not provided', 'Tidak disertakan')}{statedForeignBudget && <InquiryReferenceEquivalent budget={selected.budget || ''} {...statedForeignBudget}/>}</dd></div></dl>
          {p.canManage&&!p.serviceLinked&&(!selected.type||selected.type==='inquiry')&&<div className="ams-message-inquiry-steps">{p.canManage&&!p.serviceLinked&&(!selected.type||selected.type==='inquiry')&&<InquiryQualification submission={selected}/>}
      {p.canManage&&!p.serviceLinked&&(!selected.type||selected.type==='inquiry')&&selected.status!=='closed'&&<section className="ams-message-handoff" aria-label="Inquiry follow-up"><h3>Follow-up</h3><p>Record the next conversation, date and owner.</p><DashboardControl to={`/admin/inbox?view=follow-ups&lead=${encodeURIComponent(selected.id)}`} variant="action" showArrow>Schedule follow-up</DashboardControl></section>}</div>}
          <section className="ams-message-handling" aria-labelledby="message-handling-heading"><h3 id="message-handling-heading">{p.serviceLinked?'Service tracking':t('Triage & ownership', 'Triase & penanggung jawab')}</h3><div className="ams-message-handling-fields"><div><span>Status</span>{p.statusControl}</div><div><span>{t('Priority', 'Prioritas')}</span>{p.priorityControl}</div><div><span>{t('Owner / PIC', 'Penanggung jawab / PIC')}</span>{p.ownerControl}</div></div></section>
          {p.serviceControl}
          {selected.type === 'vendor' ? <section className="ams-message-handoff" aria-label="Vendor intake next step"><h3>Vendor intake</h3><p>Review the application and specialty before managing the canonical vendor profile. An application is not a vendor account.</p>{p.canOpenVendors && <DashboardControl to="/admin/vendors" variant="action" showArrow>Review vendor directory</DashboardControl>}</section> : p.canConvert && (!selected.type || selected.type === 'inquiry') && <section className="ams-message-handoff" aria-label="Commercial next step"><h3>Commercial next step</h3>{selected.convertedClientId ? <><p>Linked client account recorded. Continue account review or agreement planning in Client 360.</p><Link className="ams-message-client-link" to={`/admin/clients?client=${encodeURIComponent(selected.convertedClientId)}`}>{t('View linked client', 'Lihat klien terhubung')}<ArrowUpRight size={14}/></Link></> : <><p>Qualify scope and contact details before creating the canonical client record.</p><DashboardControl onClick={p.onConvert} disabled={p.converting}>{p.converting ? t('Converting…', 'Mengonversi…') : t('Convert to client', 'Konversi ke klien')}</DashboardControl></>}</section>}
          <section className="ams-message-notes" aria-labelledby="message-notes-heading"><div className="ams-message-section-heading"><h3 id="message-notes-heading"><FileText size={14} aria-hidden="true" />{t('Internal notes', 'Catatan internal')}</h3><span>{t('Agency team only', 'Hanya tim agensi')}</span></div><label htmlFor="message-workspace-notes">{t('Discovery, creative direction & technical context', 'Discovery, arahan creative & konteks teknis')}</label><textarea id="message-workspace-notes" value={p.note} onChange={(event) => p.onNote(event.target.value)} disabled={!p.canManage || p.savingNote} placeholder={t('Capture scope, deliverables, constraints and the next agreed step…', 'Catat lingkup, deliverable, batasan, dan langkah berikutnya yang disepakati…')} /><div className="ams-message-notes-action"><DashboardControl onClick={p.onSaveNote} disabled={!p.canManage || p.savingNote || p.note === (selected.internalNotes || '')} icon={<Check size={14} />}>{p.savingNote ? t('Saving…', 'Menyimpan…') : t('Save notes', 'Simpan catatan')}</DashboardControl></div></section>
          <div className="ams-message-contact"><a href={`mailto:${selected.email}`}><Mail size={14} />{selected.email}</a>{selected.phone && <a href={`tel:${selected.phone}`}><Phone size={14} />{selected.phone}</a>}{p.whatsAppHref && <a href={p.whatsAppHref} target="_blank" rel="noopener noreferrer">WhatsApp<ArrowUpRight size={14} /></a>}</div>
          {p.canManage && !p.serviceLinked && <div className="ams-message-record-actions"><DashboardControl variant="quiet" className="ams-message-delete" onClick={p.onDelete} icon={<Trash2 size={14} />} ariaLabel={t('Delete message', 'Hapus pesan')}>{t('Delete message', 'Hapus pesan')}</DashboardControl></div>}
        </div>
      </> : null}

    </section>);

  return <div ref={workspaceRef} className={'ams-message-workspace' + (selected ? ' has-selection' : '') + (p.table ? ' is-table' : '') + (inlineReader ? ' is-review-split' : '') + (!p.loading && p.items.length === 0 ? ' has-empty-state' : '')} data-ams-feature-slug="message-workspace">
    <section ref={register} className="ams-inbox-panel ams-message-register" aria-label={t('Message register', 'Daftar pesan')}>
      <header className="ams-inbox-panel-header ams-message-panel-heading"><div className="ams-message-queue-title"><h2>{content.title}</h2>{!p.loading && !p.unavailable && !p.sourceUnavailable && <span className="ams-message-count">{p.items.length}</span>}</div><span>{!p.sourceUnavailable && (p.sort==='priority' ? t('Priority first','Prioritas dahulu') : p.sort==='oldest' ? t('Oldest first','Terlama dahulu') : t('Newest first', 'Terbaru dahulu'))}</span></header>
      {p.loading ? <div role="status" aria-label={t('Loading messages', 'Memuat pesan')} className="ams-message-loading">{[0, 1, 2, 3, 4].map((row) => <div key={row} className="ams-message-loading-row"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-1/3" /></div>)}</div>
        : !p.items.length ? state : p.table ? <div className="ams-table-scroll ams-message-table-scroll" role="region" tabIndex={0} aria-label={t('Scrollable message table', 'Tabel pesan dapat digeser')}>
        <table data-ams-feature-slug="inbox-leads-directory" className={'ams-table ams-message-table' + (p.commercial ? ' is-commercial' : '')}>
          <thead><tr><th scope="col" className="ams-message-identity-cell">{t('Sender', 'Pengirim')}</th><th scope="col">{t('Message', 'Pesan')}</th><th scope="col">Status</th><th scope="col">{t('Owner', 'PIC')}</th><th scope="col">{t('Source', 'Sumber')}</th><th scope="col">{t('Received', 'Diterima')}</th><th scope="col">{t('Saved', 'Tersimpan')}</th></tr></thead>
          <tbody>{pageItems.map((item) => <tr key={item.id}>
            <td className="ams-message-identity-cell"><button type="button" className="ams-message-text-link" data-message-id={item.id} title={t('Review message', 'Tinjau pesan')} onClick={() => select(item)}>{item.fullName || item.email}</button><span className="ams-message-secondary">{item.company || item.email}</span></td>
            <td><strong className="ams-message-table-subject">{subject(item)}</strong><p className="ams-message-preview">{item.message || t('No message provided', 'Pesan tidak disertakan')}</p></td>
            <td><span className="ams-message-row-context">{badges(item)}</span></td><td><span className={!String(item.assignedTo || '').trim() ? 'ams-message-unassigned' : 'ams-message-owner'}>{item.assignedTo || t('Unassigned', 'Belum ditugaskan')}</span></td>
            <td><span className="ams-message-source-cell">{recordType(item)}<span className="ams-message-secondary">{item.source || t('Not recorded', 'Tidak tercatat')}</span></span></td>
            <td><time dateTime={item.createdAt}>{date(item.createdAt)}</time></td><td>{star(item)}</td>
          </tr>)}</tbody>
        </table></div> : <div ref={listRef} id="message-workspace-list" className="ams-message-rows" role={inlineReader ? "region" : undefined} aria-label={inlineReader ? t("Message list", "Daftar pesan") : undefined} tabIndex={inlineReader ? 0 : undefined} data-ams-feature-slug="inbox-message-list" data-ams-slug="inbox-message-list">
          {reviewItems.map((item) => <div key={item.id} className={'ams-message-row' + (selected?.id === item.id ? ' is-selected' : '')}>
            <button type="button" className="ams-message-row-select" data-message-id={item.id} aria-pressed={selected?.id === item.id} aria-haspopup={inlineReader ? undefined : "dialog"} aria-controls={selected?.id === item.id ? "message-workspace-reader" : undefined} onClick={() => select(item)}>
              <span className="ams-message-row-top"><span className="ams-message-row-person"><span className="ams-message-avatar ams-message-avatar--small" aria-hidden="true">{(item.fullName || item.email).slice(0, 1).toUpperCase()}</span><span><strong>{item.fullName || item.email}</strong><span className="ams-message-company">{item.company || item.email}</span></span></span><time dateTime={item.createdAt}>{date(item.createdAt)}</time></span>
              <span className="ams-message-row-brief"><span className="ams-message-row-subject">{subject(item)}</span><span className="ams-message-preview">{item.message || t('No message provided', 'Pesan tidak disertakan')}</span></span>
              <span className="ams-message-row-bottom"><span className="ams-message-row-context">{recordType(item)}{badges(item)}</span><span className={'ams-message-owner' + (!String(item.assignedTo || '').trim() ? ' ams-message-unassigned' : '')}><User size={12} aria-hidden="true" />{item.assignedTo || t('Unassigned', 'Belum ditugaskan')}</span></span>
            </button>{star(item)}
          </div>)}
        </div>}
      {p.items.length > 0 && !p.loading && (inlineReader ? <footer className="ams-message-review-footer" aria-label={t('Review list controls', 'Kontrol daftar tinjauan')}>
        <span role="status" aria-live="polite">{t(`Showing ${reviewItems.length} of ${p.items.length} messages`, `Menampilkan ${reviewItems.length} dari ${p.items.length} pesan`)}</span>
        {reviewItems.length < p.items.length && <DashboardControl variant="action" icon={<ChevronDown size={14} aria-hidden="true"/>} ariaControls="message-workspace-list" onClick={loadMoreReview}>{t('Load more', 'Muat lainnya')}</DashboardControl>}
      </footer> : <AdminTablePagination total={p.items.length} page={p.page} pageSize={p.pageSize} onPageChange={p.onPage} onPageSizeChange={p.onPageSize} itemLabel={t('messages', 'pesan')} slug="message-workspace-pagination" stablePageSizeMenu fitPageSizeMenuWidth />)}
    </section>

    {inlineReader ? (
      <aside ref={paneRef} className="ams-v2-message-pane" aria-label={t('Inbox review panel','Panel tinjauan inbox')}>
        {selected ? <>{reader}{readerFooter}</> : (
          <section className="ams-v2-inbox-review" aria-label={t('Current queue overview','Ringkasan antrean saat ini')}>
            <div className="ams-v2-inbox-review-header"><div><h2>{t('Review your inbox','Tinjau inbox Anda')}</h2><p>{t('Start with unassigned or high-priority messages.','Mulai dengan pesan tanpa PIC atau prioritas tinggi.')}</p></div></div>
            <div className="ams-v2-inbox-review-metrics">
              {[{label:t('Unassigned','Belum ditugaskan'),count:reviewCounts.unassigned,icon:<UserRound size={18}/>,tone:'warning',view:'unassigned'}, {label:t('New messages','Pesan baru'),count:reviewCounts.new,icon:<Mail size={18}/>,tone:'info',view:'unread'}, {label:t('High priority','Prioritas tinggi'),count:reviewCounts.high,icon:<AlertCircle size={18}/>,tone:'danger',view:null}].map(metric=>{
                const body = <><span className={'ams-v2-inbox-review-icon'+(metric.count > 0 ? ' is-'+metric.tone : '')}>{metric.icon}</span><span>{metric.label}</span><strong>{metric.count}</strong></>;
                return metric.view ? <Link key={metric.label} to={'/admin/inbox?view='+encodeURIComponent(category)+'&saved='+metric.view} className="ams-v2-inbox-review-metric is-action" aria-label={metric.label+': '+metric.count+'. Open queue'}>{body}<ArrowUpRight size={14}/></Link> : <div key={metric.label} className="ams-v2-inbox-review-metric">{body}</div>;
              })}
            </div>
            <p className="ams-v2-inbox-review-note">{t('Counts reflect the current filtered register and may overlap.','Jumlah berasal dari daftar yang sedang difilter dan dapat tumpang tindih.')}</p>
            <div className="ams-v2-select-message"><DashboardEmptyState eyebrow={t('MESSAGE DETAIL','DETAIL PESAN')} icon={<Inbox size={17} aria-hidden="true"/>} title={t('Select a message to review','Pilih pesan untuk ditinjau')} description={t('Read the complete brief, see the owner and status, and choose the next action without leaving this page.','Baca brief lengkap, lihat PIC dan status, lalu pilih langkah berikutnya tanpa meninggalkan halaman ini.')} compact /></div>
          </section>
        )}
      </aside>
    ) : <Drawer slug="inbox-message-detail-drawer" open={Boolean(selected)} onClose={() => { if (!p.savingNote && !p.converting) p.onBack(); }} title={t('Message detail','Detail pesan')} size="2xl" initialFocusRef={readerTitle} closeOnEscape={!p.savingNote && !p.converting} footer={readerFooter}>{reader}</Drawer>}
  </div>;
};
