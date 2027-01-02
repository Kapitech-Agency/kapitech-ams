import {InfoDisclosureSummary} from '../../components/ui/InfoDisclosureSummary';
import { AdminModuleNotice } from '../../components/admin/AdminModulePrimitives';
import {FinanceGuideHeader,FinanceGuideButtons,FinanceStep,useFinanceGuide} from '../../components/admin/finance/FinanceGuide';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
// Shared module chrome renders the canonical ams-page-header primitive.
// Shared module chrome renders the canonical ams-page-header primitive.
import { Activity, ArrowDown, Check, CheckCircle2, CircleAlert, CircleDashed, CalendarDays, ExternalLink, FileText, Mail as MailIcon, MessageSquare, Phone, Globe, Plus, ShieldAlert, Users, X } from 'lucide-react';
import { AgencyClient, createClientSlug, normalizeAgencyClient } from '../../lib/clientStore';
import { formatNativeAmount } from '../../lib/currency';
import { linkedBilledValue, linkedProjectCount, scopedClientLinkedRecords, type ClientLinkedRecordsState } from '../../lib/client360Records';
import { useLanguage } from '../../lib/LanguageContext';
import { getAdminSession,hasAdminPermission } from '../../lib/adminAuth';
import { api } from '../../lib/apiClient';
import {CommercialDraftPicker,useCommercialCreationDraft,type CommercialDraftPayload} from '../../components/admin/CommercialCreationDraft';
import { Button } from '../../components/ui/Button';
import { CustomDatePicker } from '../../components/ui/CustomDatePicker';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { AdminPanel, AdminModuleHeader, AdminPageShell, AdminSectionTabs, AdminTablePagination, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardControl, DashboardFilterGroup } from '../../components/admin/DashboardControls';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { ClientDirectoryRegister } from '../../components/admin/clients/ClientDirectoryRegister';
import { CLIENT_ONBOARDING_TABS } from '../../components/admin/clients/ClientWorkspace';
import { ClientOnboardingWorkspace, ClientOnboardingChecklistBoundary, clientOnboardingHref, ClientOnboardingWorksheet } from '../../components/admin/clients/ClientOnboardingWorkspace';


type SortKey = 'name' | 'company' | 'industry' | 'status' | 'updatedAt' | 'projectsCount' | 'totalSpend';
type SortDirection = 'asc' | 'desc';
type SlaFilter = 'all' | 'healthy' | 'near' | 'over' | 'not-configured' | 'spend-not-recorded';
type StatusScope = 'all' | 'active' | 'lead' | 'at-risk';

const getStatusScopeFromSearchParams = (searchParams: URLSearchParams): StatusScope => {
  const scope = searchParams.get('scope');
  if (scope === 'active') return 'active';
  if (scope === 'onboarding') return 'lead';
  if (scope === 'at-risk') return 'at-risk';
  return 'all';
};

const getStatusScopeQueryValue = (scope: StatusScope): string | null => {
  if (scope === 'lead') return 'onboarding';
  return scope === 'all' ? null : scope;
};
type ClientInteractionType = 'call' | 'email' | 'meeting' | 'message' | 'note';

type ClientInteraction = {
  id: string;
  clientId: string;
  type: ClientInteractionType;
  subject: string;
  summary: string;
  contactName?: string;
  outcome?: string;
  nextStep?: string;
  occurredAt: string;
  createdByUserId?: string;
  createdByName?: string;
  createdByUsername?: string|null;
  createdAt: string;
  sourceType?: 'manual' | 'system';
  systemAction?: string;
  sourceReferenceId?: string;
};

const CLIENT_INTERACTION_OPTIONS: Array<{ value: ClientInteractionType; label: string }> = [
  { value: 'meeting', label: 'Meeting' },
  { value: 'call', label: 'Phone call' },
  { value: 'email', label: 'Email' },
  { value: 'message', label: 'Message' },
  { value: 'note', label: 'Internal note' },
];

const clientInteractionLabel = (type: ClientInteractionType) =>
  CLIENT_INTERACTION_OPTIONS.find((item) => item.value === type)?.label || 'Interaction';

const formatClientStatusLabel = (value: unknown) => {
  const normalized = String(value || '').trim().replace(/[_-]+/g, ' ');
  return normalized ? normalized.split(' ').map((word) => word ? word[0].toUpperCase() + word.slice(1) : word).join(' ') : 'Not set';
};

const toLocalDateTimeInput = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

const getClientServiceContext = (client: AgencyClient, language: string) => {
  if (client.activeRetainer) {
    return client.retainerRenewal
      ? (language === 'id' ? 'Retainer aktif · perpanjangan ' : 'Active retainer · renews ') + formatDate(client.retainerRenewal, language)
      : (language === 'id' ? 'Retainer aktif · tanggal perpanjangan belum tercatat' : 'Active retainer · renewal date not recorded');
  }
  if (client.retainerId || client.retainerTier || client.retainerRenewal) {
    return language === 'id' ? 'Detail retainer tercatat, tidak ditandai aktif' : 'Retainer details recorded, not marked active';
  }
  return language === 'id' ? 'Konteks layanan retainer belum tercatat' : 'No retainer service context recorded';
};

const formatInteractionTimestamp = (value: string, language: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date not recorded';
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(date);
};

type ClientProjectReference = {
  id: string;
  slug?: string;
  name?: string;
  clientId?: string;
  status?: string;
  targetEndDate?: string;
  progressPercent?: number;
};
type ClientInvoiceReference = {
  id: string;
  clientId?: string;
  invoiceNumber?: string;
  number?: string;
  type?: string;
  currency?: string;
  total?: number;
  status?: string;
  dueDate?: string;
  issueDate?: string;
  createdAt?: string;
};
type ClientDocumentReference = {
  id: string;
  name?: string;
  title?: string;
  fileName?: string;
  category?: string;
  relatedEntity?: string;
  relatedId?: string;
  status?: string;
  updatedAt?: string;
};
type ClientInboxReference = {
  id: string;
  convertedClientId?: string;
  fullName?: string;
  company?: string;
  type?: string;
  status?: string;
  createdAt?: string;
};
type ClientContractSummary = {
  id: string;
  contractNumber?: string;
  title?: string;
  contractType?: string;
  status?: string;
  clientId?: string;
  clientName?: string;
  projectName?: string;
  contractValue?: number;
  currency?: 'IDR' | 'USD';
  documentUrl?: string;
  startDate?: string;
  endDate?: string;
  renewalDate?: string;
  signedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

const normalizeClientRelationName = (value: unknown) =>
  String(value || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

const CONTRACT_STATUS_PRESENTATION: Record<string, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'border-line bg-bg text-muted' },
  in_review: { label: 'In review', className: 'border-warning/25 bg-warning/10 text-warning' },
  sent: { label: 'Sent for signature', className: 'border-info/25 bg-info/10 text-info' },
  signed: { label: 'Signed', className: 'border-accent/25 bg-accent/10 text-accent-text' },
  active: { label: 'Active', className: 'border-success/25 bg-success/10 text-success' },
  completed: { label: 'Completed', className: 'border-line bg-bg text-muted' },
  expired: { label: 'Expired', className: 'border-danger/25 bg-danger/10 text-danger' },
  terminated: { label: 'Terminated', className: 'border-danger/25 bg-danger/10 text-danger' },
};

const isSecureContractDocumentUrl = (value?: string) => {
  if (!value) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

const STATUS_OPTIONS: Array<{ value: AgencyClient['status']; label: string }> = [
  { value: 'lead', label: 'Lead' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'inactive', label: 'Inactive' }
];

const statusMeta: Record<AgencyClient['status'], { label: string; tone: 'success' | 'info' | 'warning' | 'neutral'; icon: React.ReactNode }> = {
  active: { label: 'Active', tone: 'success', icon: <Activity size={12} aria-hidden="true" /> },
  completed: { label: 'Completed', tone: 'neutral', icon: <Check size={12} aria-hidden="true" /> },
  lead: { label: 'Lead', tone: 'info', icon: <Users size={12} aria-hidden="true" /> },
  inactive: { label: 'Inactive', tone: 'neutral', icon: <X size={12} aria-hidden="true" /> }
};

const getClientSlaState = (client: AgencyClient): Exclude<SlaFilter, 'all'> => {
  const budget = client.slaDailyAdSpendBudget;
  const spend = client.currentDailyAdSpend;
  const hasConfiguredBudget = typeof budget === 'number' && Number.isFinite(budget) && budget > 0;
  if (!hasConfiguredBudget) return 'not-configured';
  if (typeof spend !== 'number' || !Number.isFinite(spend)) return 'spend-not-recorded';
  if (spend > budget) return 'over';
  if (spend / budget >= 0.9) return 'near';
  return 'healthy';
};

const statusClasses: Record<'success' | 'info' | 'warning' | 'neutral', string> = {
  success: 'bg-success/10 text-success',
  info: 'bg-info/10 text-info',
  warning: 'bg-warning/10 text-warning',
  neutral: 'bg-bg text-muted'
};

type ClientProfileReadinessItem = {
  key: string;
  label: string;
  complete: boolean;
};

const getClientProfileReadiness = (client: AgencyClient): ClientProfileReadinessItem[] => [
  { key: 'company', label: 'Company name', complete: Boolean(String(client.company || '').trim()) },
  { key: 'contact', label: 'Primary contact', complete: Boolean(String(client.name || '').trim()) },
  { key: 'email', label: 'Business email', complete: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(client.email || '').trim()) },
  { key: 'phone', label: 'Phone / WhatsApp', complete: Boolean(String(client.phone || '').trim()) },
  { key: 'industry', label: 'Industry', complete: Boolean(String(client.industry || '').trim()) },
  { key: 'location', label: 'Business location', complete: Boolean(String(client.location || '').trim()) },
  { key: 'requirements', label: 'Project requirements / account notes', complete: Boolean(String(client.notes || '').trim()) },
];

const formatDate = (value: string, language: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(date);
};

type Client360SurfaceProps = { open:boolean; expanded:boolean; title:string; description?:string; breadcrumbItems?:readonly string[]; onClose:()=>void; footer:React.ReactNode; children:React.ReactNode };
/** One Client 360 presentation, either expanded in the workspace or in the existing review drawer. */
export const Client360Surface: React.FC<Client360SurfaceProps> = ({open,expanded,title,description,breadcrumbItems,onClose,footer,children}) => {
  if (!open) return null;
  if (expanded) return <section data-ams-slug="client-360-full-workspace" aria-label="Client 360 full workspace" className="grid min-w-0 gap-4">
    <AdminModuleHeader eyebrow={<AdminWorkspaceBreadcrumb items={breadcrumbItems||['Kapitech Agency','Clients','Directory','Client 360']}/>} title={title} description={description} actions={footer} />
    {children}
  </section>;
  return <Drawer slug="client-directory-detail-drawer" open={open} onClose={onClose} size="3xl" title={title} description={description} footer={footer}>{children}</Drawer>;
};

/** Reveal the final optional section only inside its owning drawer. */
const revealClientOptionalValues = (event: React.SyntheticEvent<HTMLDetailsElement>) => {
  const details = event.currentTarget;
  if (!details.open) return;
  window.requestAnimationFrame(() => {
    if (!details.isConnected || !details.open) return;
    const drawerBody = details.closest<HTMLElement>('.ams-drawer-body');
    if (!drawerBody) return;
    const bodyBounds = drawerBody.getBoundingClientRect();
    const detailsBounds = details.getBoundingClientRect();
    const maxTop = Math.max(0, drawerBody.scrollHeight - drawerBody.clientHeight);
    // If the section is taller than the viewport, reveal its beginning rather
    // than skipping the first fields. The rest remains reachable in the drawer.
    const targetTop = detailsBounds.height > drawerBody.clientHeight
      ? Math.min(maxTop, Math.max(0, drawerBody.scrollTop + detailsBounds.top - bodyBounds.top))
      : maxTop;
    drawerBody.scrollTo({
      top: targetTop,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  });
};

export const AdminClients: React.FC = () => {
  const { matchesDate, enabled: clientPeriodEnabled, clearFilter: clearClientPeriod } = useReportingPeriod();
  const canManageClients = hasAdminPermission('canManageClients');
  const canViewClientContracts = canManageClients || hasAdminPermission('canManageCrm') || hasAdminPermission('canManageProjects');
  const canManageClientInteractions = canManageClients || hasAdminPermission('canManageCrm');
  const sessionUser=getAdminSession()?.user;
  const canHandoffClient=Boolean(sessionUser?.mfaEnabled && (sessionUser.stakeholderType==='Master'||(['Executive','Project_Manager'].includes(sessionUser.stakeholderType||'')&&hasAdminPermission('canManageProjects'))));
  const canReviewOnboarding=Boolean(sessionUser?.mfaEnabled&&canManageClientInteractions);
  const canViewClientProjects = hasAdminPermission('canManageProjects') || hasAdminPermission('canManageKanbanTasks');
  const canViewClientFinance = hasAdminPermission('canViewFinancials');
  const canViewClientInbox = hasAdminPermission('canManageCrm');
  const canViewClientDocuments = hasAdminPermission('canManageProjects') || hasAdminPermission('canManageCrm') || hasAdminPermission('canAccessServerAndApi');
  const { t, language } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const currency = 'IDR' as const; // ClientStore recorded spend and SLA amounts are native IDR.
  const [clients, setClients] = useState<AgencyClient[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AgencyClient['status']>('all');
  const [industryFilter, setIndustryFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [slaFilter, setSlaFilter] = useState<SlaFilter>('all');
  const statusScope = getStatusScopeFromSearchParams(searchParams);
  const previousScope = React.useRef(statusScope);
  const [sortKey, setSortKey] = useState<SortKey>('updatedAt');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'success' | 'danger'>('success');

  const [selectedClient, setSelectedClient] = useState<AgencyClient | null>(null);
  const [expandedClient360, setExpandedClient360] = useState(false);
  const closeClient360 = () => {setSelectedClient(null);setExpandedClient360(false);};
  const [clientContracts, setClientContracts] = useState<ClientContractSummary[]>([]);
  const [contractsLoading, setContractsLoading] = useState(false);
  const [contractsError, setContractsError] = useState<string | null>(null);
  const [clientInteractions, setClientInteractions] = useState<ClientInteraction[]>([]);
  const [interactionsLoading, setInteractionsLoading] = useState(false);
  const [interactionsError, setInteractionsError] = useState<string | null>(null);
  const [interactionReloadKey, setInteractionReloadKey] = useState(0);
  const [clientRelatedProjectsRaw, setClientRelatedProjects] = useState<ClientLinkedRecordsState<ClientProjectReference>>({ status: 'idle', records: [] });
  const [clientRelatedInvoicesRaw, setClientRelatedInvoices] = useState<ClientLinkedRecordsState<ClientInvoiceReference>>({ status: 'idle', records: [] });
  const [clientRelatedDocumentsRaw, setClientRelatedDocuments] = useState<ClientLinkedRecordsState<ClientDocumentReference>>({ status: 'idle', records: [] });
  const [clientRelatedInboxRaw, setClientRelatedInbox] = useState<ClientLinkedRecordsState<ClientInboxReference>>({ status: 'idle', records: [] });
  const [clientRelatedReloadKey, setClientRelatedReloadKey] = useState(0);
  const clientRelatedProjects=scopedClientLinkedRecords<ClientProjectReference>(clientRelatedProjectsRaw,selectedClient?.id,canViewClientProjects);
  const clientRelatedInvoices=scopedClientLinkedRecords<ClientInvoiceReference>(clientRelatedInvoicesRaw,selectedClient?.id,canViewClientFinance);
  const clientRelatedDocuments=scopedClientLinkedRecords<ClientDocumentReference>(clientRelatedDocumentsRaw,selectedClient?.id,canViewClientDocuments);
  const clientRelatedInbox=scopedClientLinkedRecords<ClientInboxReference>(clientRelatedInboxRaw,selectedClient?.id,canViewClientInbox);
  const [interactionDrawerOpen, setInteractionDrawerOpen] = useState(false);
  const [interactionClient, setInteractionClient] = useState<AgencyClient | null>(null);
  const [interactionSaving, setInteractionSaving] = useState(false);
  const [interactionFormError, setInteractionFormError] = useState<string | null>(null);
  const [interactionForm, setInteractionForm] = useState({
    type: 'meeting' as ClientInteractionType,
    subject: '',
    summary: '',
    contactName: '',
    outcome: '',
    nextStep: '',
    occurredAt: toLocalDateTimeInput(new Date()),
  });
  const [detailView, setDetailView] = useState('profile');
  useEffect(() => { setDetailView('profile'); }, [selectedClient?.id]);
  const requestedWorksheet = searchParams.get('worksheet');
  const onboardingWorksheet: ClientOnboardingWorksheet = requestedWorksheet === 'required-documents' || requestedWorksheet === 'kickoff-readiness' ? requestedWorksheet : 'onboarding-checklist';
  const contactsView = statusScope !== 'lead' && searchParams.get('worksheet') === 'contacts';
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<AgencyClient | null>(null);
  const clientGuide=useFinanceGuide(isClientModalOpen,editingClient?.id||'new');
  const clientGuideSteps=['Contact & company','Account context','Review & save'];
  const [deleteTarget, setDeleteTarget] = useState<AgencyClient | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [location, setLocation] = useState('');
  const [industry, setIndustry] = useState('');
  const [clientStatus, setClientStatus] = useState<AgencyClient['status']>('active');
  const [totalSpend, setTotalSpend] = useState(0);
  const [projectsCount, setProjectsCount] = useState(0);
  const [role, setRole] = useState('');
  const [notes, setNotes] = useState('');
  const [slaDailyBudget, setSlaDailyBudget] = useState(0);
  const [currentDailySpend, setCurrentDailySpend] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const clientDraft=useCommercialCreationDraft('/api/clients/creation-drafts',isClientModalOpen&&!editingClient);
  const clientDraftPayload=()=>({name,company,email,phone,website,location,industry,status:clientStatus,totalSpend:Number(totalSpend)||0,projectsCount:Math.max(0,Number(projectsCount)||0),contactPersonRole:role,notes,slaDailyAdSpendBudget:Math.max(0,Number(slaDailyBudget)||0),currentDailyAdSpend:Math.max(0,Number(currentDailySpend)||0)});
  const resumeClient=(p:CommercialDraftPayload)=>{setName(String(p.name||''));setCompany(String(p.company||''));setEmail(String(p.email||''));setPhone(String(p.phone||''));setWebsite(String(p.website||''));setLocation(String(p.location||''));setIndustry(String(p.industry||''));setRole(String(p.contactPersonRole||''));setNotes(String(p.notes||''));setClientStatus((p.status||'lead') as AgencyClient['status']);setTotalSpend(Number(p.totalSpend)||0);setProjectsCount(Number(p.projectsCount)||0);setSlaDailyBudget(Number(p.slaDailyAdSpendBudget)||0);setCurrentDailySpend(Number(p.currentDailyAdSpend)||0);clientGuide.resumeAt(!p.name||!p.company?0:1);setFormError(null);};
  async function saveClientDraft(){if(isSaving||editingClient||clientDraft.pending!==null)return;setIsSaving(true);setFormError(null);try{const result=await clientDraft.save(clientDraftPayload());if(result.version===null){setFormError(result.error);return;}setIsClientModalOpen(false);showToast('Private client draft saved. Resume it from New client.');}finally{setIsSaving(false);}}

  const showToast = (message: string, tone: 'success' | 'danger' = 'success') => {
    setStatusTone(tone);
    setStatusMessage(message);
    window.setTimeout(() => setStatusMessage(null), 3500);
  };

  React.useLayoutEffect(() => {
    if (previousScope.current === statusScope) return;
    previousScope.current = statusScope;
    setStatusFilter('all');
    setSlaFilter('all');
    if (statusScope === 'lead') { setSortKey('updatedAt'); setSortDirection('desc'); }
    setPage(1);
  }, [statusScope]);

  const clientRead = React.useRef({epoch:0, active:false, mounted:false, lastAt:0});
  const clientBusy = React.useRef(false);
  clientBusy.current = Boolean(isClientModalOpen || selectedClient || deleteTarget || interactionDrawerOpen || isSaving || isDeleting || interactionSaving);
  const loadData = async (foreground = true) => {
    const read = clientRead.current;
    if (!foreground && (read.active || clientBusy.current || document.visibilityState !== 'visible')) return;
    const epoch = ++read.epoch;
    read.active = true;
    read.lastAt = Date.now();
    if (foreground) {setIsLoading(true);setErrorMessage(null);}
    const valid = () => read.mounted && epoch === read.epoch && (foreground || !clientBusy.current);
    try {
      const res = await api.clients.getAll();
      if (!valid()) return;
      if (res.success && Array.isArray(res.data?.clients)) {
        setClients((res.data.clients as AgencyClient[]).map(normalizeAgencyClient));
        setErrorMessage(null);
      } else {
        setErrorMessage(language === 'id' ? 'Daftar klien gagal dimuat.' : 'Client directory could not be loaded.');
      }
    } catch {
      if (valid()) setErrorMessage(language === 'id' ? 'Daftar klien gagal dimuat.' : 'Client directory could not be loaded.');
    } finally {
      if (epoch === read.epoch) {read.active = false; if (read.mounted && foreground) setIsLoading(false);}
    }
  };
  useLiveRefresh(['clients','projects','sales'],()=>loadData(false),{defer:()=>clientRead.current.active||clientBusy.current});
  useLiveRefresh(['clients','projects','sales','inbox','finance','documents'],()=>{if(selectedClient?.id)setClientRelatedReloadKey(value=>value+1);},{defer:()=>clientBusy.current});
  const latestClientRead = React.useRef(loadData);
  latestClientRead.current = loadData;
  useEffect(() => {
    const read = clientRead.current;
    read.mounted = true;
    void latestClientRead.current();
    return () => {
      read.mounted=false;read.epoch++;read.active=false;
    };
  }, [language]);

  useEffect(() => {
    const requestedClientId = searchParams.get('client');
    if (!requestedClientId || isLoading) return;
    const linkedClient = clients.find((client) => String(client.id) === requestedClientId);
    if (!linkedClient) return;
    setSelectedClient(linkedClient);
    setExpandedClient360(true);
    const next = new URLSearchParams(searchParams);
    next.delete('client');
    setSearchParams(next, { replace: true });
  }, [searchParams, isLoading, clients, setSearchParams]);

  const filteredClients = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const result = clients.filter((client) => {
      if (!matchesDate(client.createdAt || client.updatedAt)) return false;
      const searchable = [
        client.name,
        client.company,
        client.email,
        client.phone,
        client.id,
        client.industry,
        client.location,
        client.slug
      ].filter(Boolean).join(' ').toLowerCase();

      if (query && !searchable.includes(query)) return false;
      if (statusFilter !== 'all' && client.status !== statusFilter) return false;
      if (industryFilter !== 'all' && client.industry !== industryFilter) return false;
      if (locationFilter !== 'all' && client.location !== locationFilter) return false;

      const slaState = getClientSlaState(client);

      if (slaFilter !== 'all' && slaState !== slaFilter) return false;
      if (statusScope === 'active' && client.status !== 'active') return false;
      if (statusScope === 'lead' && client.status !== 'lead') return false;
      if (statusScope === 'at-risk' && !['near', 'over'].includes(slaState)) return false;

      return true;
    });

    return [...result].sort((a, b) => {
      let comparison = 0;

      if (sortKey === 'projectsCount') {
        comparison = Number(a.projectsCount || 0) - Number(b.projectsCount || 0);
      } else if (sortKey === 'totalSpend') {
        const billedA = typeof a.totalSpend === 'number' && Number.isFinite(a.totalSpend) ? a.totalSpend : null;
        const billedB = typeof b.totalSpend === 'number' && Number.isFinite(b.totalSpend) ? b.totalSpend : null;
        if (billedA === null && billedB !== null) return 1;
        if (billedA !== null && billedB === null) return -1;
        comparison = (billedA ?? 0) - (billedB ?? 0);
      } else if (sortKey === 'updatedAt') {
        comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      } else {
        comparison = String(a[sortKey] || '').localeCompare(
          String(b[sortKey] || ''),
          undefined,
          { sensitivity: 'base' }
        );
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [
    clients,
    searchQuery,
    statusFilter,
    industryFilter,
    locationFilter,
    slaFilter,
    statusScope,
    sortKey,
    sortDirection,
    matchesDate,
  ]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, industryFilter, locationFilter, slaFilter, statusScope, sortKey, sortDirection, pageSize]);
  useEffect(() => {
    if (!selectedClient || !canViewClientContracts) {
      setClientContracts([]);
      setContractsError(null);
      setContractsLoading(false);
      return;
    }

    let active = true;
    setClientContracts([]);
    setContractsError(null);
    setContractsLoading(true);

    void api.contracts.getAll().then((response) => {
      if (!active) return;
      if (!response.success || !Array.isArray(response.data?.contracts)) {
        setContractsError(response.error || 'Contract register could not be loaded.');
        return;
      }

      const rows = (response.data.contracts as ClientContractSummary[])
        .filter((contract) => {
          const contractClientId = String(contract.clientId || '').trim();
          if (contractClientId) return contractClientId === selectedClient.id;
          return normalizeClientRelationName(contract.clientName) === normalizeClientRelationName(selectedClient.company);
        })
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

      setClientContracts(rows);
    }).catch((error) => {
      if (active) setContractsError(error instanceof Error ? error.message : 'Contract register could not be loaded.');
    }).finally(() => {
      if (active) setContractsLoading(false);
    });

    return () => { active = false; };
  }, [selectedClient?.id, selectedClient?.company, canViewClientContracts]);
  useEffect(() => {
    if (!selectedClient || !canManageClientInteractions) {
      setClientInteractions([]);
      setInteractionsError(null);
      setInteractionsLoading(false);
      return;
    }

    let active = true;
    setClientInteractions([]);
    setInteractionsError(null);
    setInteractionsLoading(true);
    void api.clients.getInteractions(selectedClient.id).then((response) => {
      if (!active) return;
      if (!response.success || !Array.isArray(response.data?.interactions)) {
        setInteractionsError(response.error || 'Client interaction history could not be loaded.');
        return;
      }
      setClientInteractions(response.data.interactions as ClientInteraction[]);
    }).catch((error) => {
      if (active) setInteractionsError(error instanceof Error ? error.message : 'Client interaction history could not be loaded.');
    }).finally(() => {
      if (active) setInteractionsLoading(false);
    });

    return () => { active = false; };
  }, [selectedClient?.id, canManageClientInteractions, interactionReloadKey]);

  useEffect(() => {
    if (!selectedClient) {
      setClientRelatedProjects({ status: 'idle', records: [] });
      setClientRelatedInvoices({ status: 'idle', records: [] });
      setClientRelatedDocuments({ status: 'idle', records: [] });
      setClientRelatedInbox({ status: 'idle', records: [] });
      return;
    }

    let active = true;
    const clientId = selectedClient.id;
    const begin = <T,>(permitted: boolean, setter: React.Dispatch<React.SetStateAction<ClientLinkedRecordsState<T>>>) => {
      setter(previous => permitted && previous.clientId === clientId && previous.status === 'ready' ? previous : {clientId, status: permitted ? 'loading' : 'restricted', records: [] });
    };
    begin(canViewClientProjects, setClientRelatedProjects);
    begin(canViewClientFinance, setClientRelatedInvoices);
    begin(canViewClientDocuments, setClientRelatedDocuments);
    begin(canViewClientInbox, setClientRelatedInbox);

    if (canViewClientProjects) {
      void api.projects.getAll().then((response) => {
        if (!active) return;
        if (!response.success || !Array.isArray(response.data?.projects)) {
          setClientRelatedProjects({ clientId, status: 'error', records: [] });
          return;
        }
        const rows = (response.data.projects as ClientProjectReference[])
          .filter((project) => String(project.clientId || '').trim() === clientId)
          .sort((left, right) => String(right.targetEndDate || '').localeCompare(String(left.targetEndDate || '')));
        setClientRelatedProjects({ clientId, status: 'ready', records: rows });
      }).catch(() => {
        if (active) setClientRelatedProjects({ clientId, status: 'error', records: [] });
      });
    }

    if (canViewClientFinance) {
      void api.finance.getInvoices().then((response) => {
        if (!active) return;
        if (!response.success || !Array.isArray(response.data?.invoices)) {
          setClientRelatedInvoices({ clientId, status: 'error', records: [] });
          return;
        }
        const rows = (response.data.invoices as ClientInvoiceReference[])
          .filter((invoice) => String(invoice.clientId || '').trim() === clientId)
          .sort((left, right) => String(right.issueDate || right.createdAt || '').localeCompare(String(left.issueDate || left.createdAt || '')));
        setClientRelatedInvoices({ clientId, status: 'ready', records: rows });
      }).catch(() => {
        if (active) setClientRelatedInvoices({ clientId, status: 'error', records: [] });
      });
    }

    // Documents use the existing authenticated read endpoint. Only canonical client IDs are linked here.
    if (canViewClientDocuments) {
      void api.documents.getAll().then((response) => {
      if (!active) return;
      if (!response.success || !Array.isArray(response.data?.documents)) {
        setClientRelatedDocuments({ clientId, status: 'error', records: [] });
        return;
      }
      const rows = (response.data.documents as ClientDocumentReference[])
        .filter((document) =>
          String(document.relatedEntity || '').toLowerCase() === 'client' &&
          String(document.relatedId || '').trim() === clientId
        )
        .sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')));
      setClientRelatedDocuments({ clientId, status: 'ready', records: rows });
      }).catch(() => {
        if (active) setClientRelatedDocuments({ clientId, status: 'error', records: [] });
      });
    }

    if (canViewClientInbox) {
      void api.leads.getAll().then((response) => {
        if (!active) return;
        if (!response.success || !Array.isArray(response.data?.leads)) {
          setClientRelatedInbox({ clientId, status: 'error', records: [] });
          return;
        }
        const rows = (response.data.leads as ClientInboxReference[])
          .filter((lead) => String(lead.convertedClientId || '').trim() === clientId)
          .sort((left, right) => String(right.createdAt || '').localeCompare(String(left.createdAt || '')));
        setClientRelatedInbox({ clientId, status: 'ready', records: rows });
      }).catch(() => {
        if (active) setClientRelatedInbox({ clientId, status: 'error', records: [] });
      });
    }

    return () => { active = false; };
  }, [selectedClient?.id, canViewClientProjects, canViewClientFinance, canViewClientInbox, canViewClientDocuments, clientRelatedReloadKey]);



  const renderClientLinkedRecords = <T,>(
    state: ClientLinkedRecordsState<T>,
    emptyMessage: string,
    renderRecords: (records: T[]) => React.ReactNode
  ) => {
    if (state.status === 'loading') {
      return <div className="p-3 text-xs text-muted" role="status">{language === 'id' ? 'Memuat referensi...' : 'Loading linked records...'}</div>;
    }
    if (state.status === 'restricted') {
      return <div className="p-3 text-xs leading-5 text-muted" role="status">{language === 'id' ? 'Dibatasi untuk peran Anda saat ini.' : 'Restricted for your current role.'}</div>;
    }
    if (state.status === 'error') {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3" role="alert">
          <span className="text-xs leading-5 text-muted">{language === 'id' ? 'Referensi tidak tersedia dari sumber saat ini.' : 'Linked records are unavailable from the current source.'}</span>
          <Button type="button" variant="secondary" onClick={() => setClientRelatedReloadKey((value) => value + 1)}>{language === 'id' ? 'Coba lagi' : 'Retry'}</Button>
        </div>
      );
    }
    if (state.status === 'ready' && state.records.length === 0) {
      return <DashboardEmptyState inset eyebrow="Linked records" title="No linked records" description={emptyMessage} />;
    }
    if (state.status !== 'ready') return null;
    return renderRecords(state.records);
  };



  const pageCount = Math.max(1, Math.ceil(filteredClients.length / pageSize));
  const paginatedClients = useMemo(
    () => filteredClients.slice((page - 1) * pageSize, page * pageSize),
    [filteredClients, page, pageSize]
  );

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const industryOptions = useMemo(() => Array.from(new Set(clients.map((client) => client.industry).filter(Boolean))).sort(), [clients]);
  const locationOptions = useMemo(() => Array.from(new Set(clients.map((client) => client.location).filter(Boolean))).sort(), [clients]);

  const resetFilters = () => {
    clearClientPeriod();
    setSearchQuery(''); setStatusFilter('all'); setIndustryFilter('all');
    setLocationFilter('all'); setSlaFilter('all'); setPage(1);
  };

  const changeStatusScope = (scope: StatusScope) => {
    setStatusFilter('all');
    setSlaFilter('all');
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    const queryValue = getStatusScopeQueryValue(scope);
    if (queryValue) nextParams.set('scope', queryValue);
    else nextParams.delete('scope');
    setSearchParams(nextParams);
  };

  const openCreate = () => {
    clientDraft.reset();
    setEditingClient(null);
    setName('');
    setCompany('');
    setEmail('');
    setPhone('');
    setWebsite('');
    setLocation('');
    setIndustry('');
    setClientStatus(statusScope === 'lead' ? 'lead' : 'active');
    setTotalSpend(0);
    setProjectsCount(0);
    setRole('');
    setNotes('');
    setSlaDailyBudget(0);
    setCurrentDailySpend(0);
    setFormError(null);
    setIsClientModalOpen(true);
  };

  const openEdit = (client: AgencyClient) => {
    setEditingClient(client);
    setName(client.name);
    setCompany(client.company);
    setEmail(client.email);
    setPhone(client.phone);
    setWebsite(client.website || '');
    setLocation(client.location);
    setIndustry(client.industry);
    setClientStatus(client.status);
    setTotalSpend(client.totalSpend || 0);
    setProjectsCount(client.projectsCount || 0);
    setRole(client.contactPersonRole || '');
    setNotes(client.notes || '');
    setSlaDailyBudget(client.slaDailyAdSpendBudget || 0);
    setCurrentDailySpend(client.currentDailyAdSpend || 0);
    setFormError(null);
    setIsClientModalOpen(true);
  };

  const handleSaveClient = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageClients) return;
    if (isSaving) return;

    if (clientDraft.pending===null&&(!name.trim() || !company.trim())) {
      setFormError(language === 'id' ? 'Nama kontak dan perusahaan wajib diisi.' : 'Contact name and company are required.');
      return;
    }

    clientRead.current.epoch++; clientRead.current.active=false;
    setIsSaving(true);
    setFormError(null);

    const clientId = editingClient?.id || 'client_' + Date.now().toString(36);
    const clientData: AgencyClient = {
      id: clientId,
      slug: editingClient?.slug || createClientSlug(company.trim(), clientId),
      name: name.trim(),
      company: company.trim(),
      email: email.trim(),
      phone: phone.trim(),
      website: website.trim(),
      location: location.trim(),
      industry: industry.trim(),
      status: clientStatus,
      totalSpend: Number(totalSpend) || 0,
      projectsCount: Math.max(0, Number(projectsCount) || 0),
      contactPersonRole: role.trim(),
      notes: notes.trim(),
      slaDailyAdSpendBudget: Math.max(0, Number(slaDailyBudget) || 0),
      currentDailyAdSpend: Math.max(0, Number(currentDailySpend) || 0),
      createdAt: editingClient?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      const res = editingClient
        ? await api.clients.update(clientData.id, clientData)
        : await clientDraft.submit<{client:AgencyClient}>(clientDraftPayload());

      if (!res.success || !res.data?.client) {
        setFormError(res.error || (language === 'id' ? 'Klien gagal disimpan.' : 'Client could not be saved.'));
        return;
      }

      const savedClient = normalizeAgencyClient(res.data.client as AgencyClient);
      setClients((current) => editingClient
        ? current.map((item) => item.id === savedClient.id ? savedClient : item)
        : [savedClient, ...current.filter(item=>item.id!==savedClient.id)]);
      setIsClientModalOpen(false);
      showToast(language === 'id' ? 'Klien berhasil disimpan.' : 'Client saved.');
    } catch {
      setFormError(language === 'id' ? 'Klien gagal disimpan.' : 'Client could not be saved.');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !canManageClients || isDeleting) return;
    clientRead.current.epoch++; clientRead.current.active=false;
    setIsDeleting(true);
    try {
      const res = await api.clients.delete(deleteTarget.id);
      if (!res.success) {
        showToast(res.error || (language === 'id' ? 'Klien gagal dihapus.' : 'Client could not be deleted.'), 'danger');
        return;
      }
      setClients((current) => current.filter((client) => client.id !== deleteTarget.id));
      if (selectedClient?.id === deleteTarget.id) setSelectedClient(null);
      showToast(language === 'id' ? 'Klien dihapus.' : 'Client deleted.');
      setDeleteTarget(null);
    } catch {
      showToast(language === 'id' ? 'Klien gagal dihapus.' : 'Client could not be deleted.', 'danger');
    } finally {
      setIsDeleting(false);
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((current) => current === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDirection(key === 'updatedAt' ? 'desc' : 'asc');
    }
  };

  const handleExport = () => {
    const headers = statusScope === 'lead'
      ? ['Client ID', 'Slug', 'Contact', 'Company', 'Email', 'Phone', 'Industry', 'Status', 'Location', 'Website']
      : ['Client ID', 'Slug', 'Contact', 'Company', 'Industry', 'Status', 'Projects', 'Cumulative billed value (IDR)', 'Location', 'SLA budget', 'Current daily spend'];
    const exportRows = filteredClients.map((client) => {
      const values = statusScope === 'lead'
        ? [client.id, client.slug, client.name, client.company, client.email, client.phone, client.industry, client.status, client.location, client.website || '']
        : [
            client.id,
            client.slug,
            client.name,
            client.company,
            client.industry || '',
            client.status,
            client.projectsCount,
            typeof client.totalSpend === 'number' && Number.isFinite(client.totalSpend) ? client.totalSpend : '',
            client.location || '',
            client.slaDailyAdSpendBudget ?? '',
            client.currentDailyAdSpend ?? '',
          ];
      return values.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',');
    });
    const csv = [headers.map((value) => '"' + value.replace(/"/g, '""') + '"').join(','), ...exportRows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = statusScope === 'lead' ? 'kapitech-client-onboarding-accounts.csv' : 'kapitech-client-directory.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(href);

    showToast(statusScope === 'lead'
      ? (language === 'id' ? 'Akun onboarding berhasil diekspor.' : 'Onboarding accounts exported.')
      : (language === 'id' ? 'Direktori berhasil diekspor.' : 'Directory exported.'));
  };

  const openInteractionDrawer = () => {
    if (!selectedClient || !canManageClientInteractions) return;
    setInteractionClient(selectedClient);
    setInteractionForm({
      type: 'meeting',
      subject: '',
      summary: '',
      contactName: selectedClient.name || '',
      outcome: '',
      nextStep: '',
      occurredAt: toLocalDateTimeInput(new Date()),
    });
    setInteractionFormError(null);
    setSelectedClient(null);
    setInteractionDrawerOpen(true);
  };

  const closeInteractionDrawer = () => {
    if (interactionSaving) return;
    const clientToReopen = interactionClient;
    setInteractionDrawerOpen(false);
    setInteractionClient(null);
    setInteractionFormError(null);
    if (clientToReopen) setSelectedClient(clientToReopen);
  };

  const saveClientInteraction = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!interactionClient || !canManageClientInteractions || interactionSaving) return;

    const subject = interactionForm.subject.trim();
    const summary = interactionForm.summary.trim();
    if (!subject || !summary) {
      setInteractionFormError('Subject and summary are required.');
      return;
    }
    const occurredAt = new Date(interactionForm.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      setInteractionFormError('Enter a valid date and time for this interaction.');
      return;
    }

    clientRead.current.epoch++; clientRead.current.active=false;
    setInteractionSaving(true);
    setInteractionFormError(null);
    try {
      const response = await api.clients.createInteraction(interactionClient.id, {
        type: interactionForm.type,
        subject,
        summary,
        contactName: interactionForm.contactName.trim(),
        outcome: interactionForm.outcome.trim(),
        nextStep: interactionForm.nextStep.trim(),
        occurredAt: occurredAt.toISOString(),
      });
      if (!response.success || !response.data?.interaction) {
        setInteractionFormError(response.error || 'Interaction could not be saved.');
        return;
      }

      const created = response.data.interaction as ClientInteraction;
      const clientToReopen = interactionClient;
      setClientInteractions(current => [created, ...current.filter(item => item.id !== created.id)]
        .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || ''))));
      setInteractionDrawerOpen(false);
      setInteractionClient(null);
      setInteractionFormError(null);
      setSelectedClient(clientToReopen);
      showToast('Client interaction saved.');
    } catch (error) {
      setInteractionFormError(error instanceof Error ? error.message : 'Interaction could not be saved.');
    } finally {
      setInteractionSaving(false);
    }
  };

  const selectedClientReadiness = selectedClient ? getClientProfileReadiness(selectedClient) : [];
  const selectedClientReadinessCount = selectedClientReadiness.filter((item) => item.complete).length;
  const selectedClientReadinessPercent = selectedClientReadiness.length
    ? Math.round((selectedClientReadinessCount / selectedClientReadiness.length) * 100)
    : 0;

  const spendCapContext = (client: AgencyClient) => {
    const budget = typeof client.slaDailyAdSpendBudget === 'number' && Number.isFinite(client.slaDailyAdSpendBudget) && client.slaDailyAdSpendBudget > 0 ? client.slaDailyAdSpendBudget : null;
    const spend = typeof client.currentDailyAdSpend === 'number' && Number.isFinite(client.currentDailyAdSpend) ? client.currentDailyAdSpend : null;
    const slaState = getClientSlaState(client);
    const headroom = budget !== null && spend !== null ? Math.max(0, Math.min(100, (1 - spend / budget) * 100)) : null;
    return headroom === null ? slaState === 'not-configured' ? 'Spend cap not configured' : 'Spend not recorded' : headroom.toFixed(1) + '% spend cap headroom';
  };

  return (
    <AdminPageShell featureSlug="clients-module" className="ams-clients-module">
      {!(selectedClient && expandedClient360) && <>
      <div data-ams-feature-slug="clients-header" data-ams-slug="clients-header">
        <span className="sr-only" data-ams-feature-slug="clients-key-accounts-tab" data-ams-slug="clients-key-accounts-tab">Clients & Key Accounts</span>
        <AdminModuleHeader slug="clients-header"
          className="mb-0"
          eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Clients',statusScope==='lead'?'Onboarding':'Directory',statusScope==='lead'?(CLIENT_ONBOARDING_TABS.find(tab=>tab.key===onboardingWorksheet)?.label||'Onboarding Checklist'):contactsView?'Primary contacts':'Companies']}/>}
          title={statusScope === 'lead' ? 'Client Onboarding' : 'Client Directory'}
          description={statusScope === 'lead'
            ? 'Review prospective client accounts and recorded profile details.'
            : 'Find client accounts, primary contacts and recorded delivery commitments.'}
        actions={(
          <>
            <DashboardControl variant="action" size="standard" onClick={handleExport} disabled={isLoading || Boolean(errorMessage) || filteredClients.length === 0} icon={<ArrowDown size={14} aria-hidden="true" />}>{statusScope === 'lead' ? 'Export accounts' : 'Export directory'}</DashboardControl>
            {canManageClients && (
              <DashboardControl variant="primary" size="standard" onClick={openCreate} disabled={isLoading} icon={<Plus size={14} aria-hidden="true" />}>{statusScope === 'lead' ? 'New lead' : 'New client'}</DashboardControl>
            )}
          </>
          )}
        />
      </div>
      

      <AdminSectionTabs className="ams-operational-tabs"
        ariaLabel={statusScope === 'lead' ? 'Client Onboarding worksheets' : 'Client Directory worksheets'}
        activeKey={statusScope === 'lead' ? onboardingWorksheet : contactsView ? 'contacts' : 'companies'}
        items={statusScope === 'lead' ? CLIENT_ONBOARDING_TABS.map(item => ({...item, to: clientOnboardingHref(item.key as ClientOnboardingWorksheet, searchParams.get('onboardingClient') || '')})) : [
          {key:'companies', label:'Companies', to:'/admin/clients/all-clients'},
          {key:'contacts', label:'Primary contacts', to:'/admin/clients/all-clients?worksheet=contacts'},
        ]}
      />
      {statusScope === 'lead' && <ClientOnboardingWorkspace worksheet={onboardingWorksheet} canReview={canReviewOnboarding} canHandoff={canHandoffClient} />}
      {statusScope === 'lead' && onboardingWorksheet !== 'onboarding-checklist' ? null : <>


      {errorMessage && (
        <div role="alert" aria-live="assertive" className="flex flex-col gap-3 rounded-card border border-danger/25 bg-danger/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2.5">
            <CircleAlert size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-fg">{language === 'id' ? 'Direktori klien tidak tersedia' : 'Client directory unavailable'}</p>
              <p className="mt-1 text-xs leading-5 text-muted">{errorMessage}</p>
            </div>
          </div>
          <Button type="button" variant="secondary" loading={isLoading} onClick={() => void loadData()} className="shrink-0 self-start sm:self-auto">
            {language === 'id' ? 'Coba lagi' : 'Retry loading'}
          </Button>
        </div>
      )}

            

      <ClientDirectoryRegister records={paginatedClients} loading={isLoading} unavailable={Boolean(errorMessage)} hasAccounts={statusScope === 'lead' ? clients.some(client => client.status === 'lead') : clients.length > 0}
        contacts={contactsView} onboarding={statusScope === 'lead'} canManage={canManageClients} canReviewInquiries={canViewClientInbox} canViewAgreements={canViewClientContracts}
        onboardingGuidance={statusScope === 'lead' ? <ClientOnboardingChecklistBoundary /> : undefined} sortKey={sortKey} direction={sortDirection}
        total={filteredClients.length} loadedTotal={statusScope === 'lead' ? clients.filter(client => client.status === 'lead').length : clients.length}
        onCreate={canManageClients ? openCreate : undefined}
        controls={<>
          {statusScope !== 'lead' && <DashboardFilterGroup ariaLabel="Client scopes" value={statusScope} onChange={value => changeStatusScope(value as StatusScope)} options={[{value:'all',label:'All accounts'},{value:'active',label:'Active'},{value:'at-risk',label:'Spend cap exceptions'}]} />}
      <AdminFilterToolbar slug="client-directory-filters" compactFields searchValue={searchQuery} onSearchChange={setSearchQuery}
        searchLabel={statusScope === 'lead' ? 'Search onboarding accounts' : 'Search clients'}
        searchPlaceholder="Search company, primary contact, email or industry…"
        activeFilterCount={[statusFilter, industryFilter, locationFilter, slaFilter].filter(value => value !== 'all').length + Number(clientPeriodEnabled)}
        onReset={resetFilters} columns={statusScope === 'lead' ? 3 : 4} actions={<><AdminComponentPeriodControl scopeLabel="Account dates" matchDesktopWidth/><CustomSelect stable fitMenuWidth value={sortKey + ':' + sortDirection} onChange={value => {const [key, direction] = value.split(':'); setSortKey(key as SortKey);setSortDirection(direction as SortDirection);}} aria-label="Sort client accounts" options={[{value:'company:asc',label:'Company A–Z'},{value:'company:desc',label:'Company Z–A'},{value:'name:asc',label:'Contact A–Z'},{value:'name:desc',label:'Contact Z–A'},{value:'updatedAt:desc',label:'Recently updated'},{value:'updatedAt:asc',label:'Oldest update'},{value:'industry:asc',label:'Industry A–Z'},...(statusScope !== 'lead' ? [{value:'totalSpend:desc',label:'Billed value: highest'},{value:'projectsCount:desc',label:'Project count: highest'}] : [])]} /></>} >
        {statusScope !== 'lead' && <AdminFilterField label="Relationship status"><CustomSelect stable fitMenuWidth value={statusFilter} onChange={value => setStatusFilter(value as 'all' | AgencyClient['status'])} options={[{value:'all',label:'All statuses'}, ...STATUS_OPTIONS]} aria-label="Filter client status" /></AdminFilterField>}
        <AdminFilterField label="Industry"><CustomSelect stable fitMenuWidth value={industryFilter} onChange={setIndustryFilter} options={[{value:'all',label:'All industries'}, ...industryOptions.map(value => ({value,label:value}))]} aria-label="Filter industry" /></AdminFilterField>
        <AdminFilterField label="Location"><CustomSelect stable fitMenuWidth value={locationFilter} onChange={setLocationFilter} options={[{value:'all',label:'All locations'}, ...locationOptions.map(value => ({value,label:value}))]} aria-label="Filter location" /></AdminFilterField>
        {statusScope !== 'lead' && <AdminFilterField label="Advertising spend cap"><CustomSelect stable fitMenuWidth value={slaFilter} onChange={value => setSlaFilter(value as SlaFilter)} options={[{value:'all',label:'All spend cap states'},{value:'healthy',label:'Within cap'},{value:'near',label:'Near cap'},{value:'over',label:'Over cap'},{value:'not-configured',label:'Not configured'},{value:'spend-not-recorded',label:'Spend not recorded'}]} aria-label="Filter spend cap health" /></AdminFilterField>}
      </AdminFilterToolbar>
        </>}
        onSort={toggleSort} onInspect={client=>{setSelectedClient(client);setExpandedClient360(statusScope!=='lead');}} onEdit={openEdit} onReset={resetFilters} onRetry={() => void loadData()}
        profileContext={client => {const fields = getClientProfileReadiness(client); return 'Profile fields: ' + fields.filter(field => field.complete).length + '/' + fields.length + ' recorded';}}
        formatDate={value => formatDate(value, language)} serviceContext={client => getClientServiceContext(client, language)} spendContext={spendCapContext}
        pagination={<AdminTablePagination total={filteredClients.length} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="accounts" slug="client-directory-pagination" stablePageSizeMenu fitPageSizeMenuWidth />} />
      {statusScope === 'lead' && (isLoading || Boolean(errorMessage) || clients.some(client => client.status === 'lead')) && <ClientOnboardingChecklistBoundary />}
      </>}
      </>}

      <Client360Surface
        open={!!selectedClient}
        breadcrumbItems={['Kapitech Agency','Clients',statusScope==='lead'?'Onboarding':'Directory','Client 360']}
        expanded={expandedClient360}
        onClose={closeClient360}
        title={selectedClient?.company || 'Client details'}
        description={selectedClient ? `${selectedClient.name || 'Primary contact not recorded'} · Client 360` : undefined}
        footer={<div className="flex flex-wrap justify-end gap-2">{canManageClientInteractions && <Button type="button" variant="secondary" onClick={openInteractionDrawer} icon={<Plus size={13} aria-hidden="true" />}>Log interaction</Button>}{canManageClients && <Button type="button" variant="secondary" onClick={() => { if (!selectedClient) return; const client = selectedClient; setSelectedClient(null); openEdit(client); }}>{selectedClient?.status === 'lead' ? 'Edit lead profile' : 'Edit client'}</Button>}{!expandedClient360 && <DashboardControl variant="action" onClick={()=>setExpandedClient360(true)}>Open full Client 360</DashboardControl>}<Button type="button" variant="secondary" onClick={closeClient360}>{expandedClient360?(statusScope==='lead'?'Back to onboarding':'Back to directory'):'Close'}</Button></div>}
      >
        {selectedClient && (
          <div className="space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="mb-2 text-[10px] font-medium text-muted">Recorded primary contact</p>
                <ProfileIdentity profile={{ name: selectedClient.name || selectedClient.company || 'Client contact', role: selectedClient.contactPersonRole || undefined, contextLabel: selectedClient.company, companyEmail: selectedClient.email, phone: selectedClient.phone }} />
              </div>
              <span className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-badge px-2 py-1 text-xs font-semibold ${statusClasses[statusMeta[selectedClient.status].tone]}`}>
                {statusMeta[selectedClient.status].icon}
                {statusMeta[selectedClient.status].label}
              </span>
            </div>

            <DashboardFilterGroup ariaLabel="Client 360 sections" value={detailView} onChange={setDetailView} options={[
              {value:'profile',label:'Account profile'}, {value:'linked',label:'Linked work'},
              ...(canViewClientContracts ? [{value:'agreements',label:'Agreements'}] : []), ...(canManageClientInteractions ? [{value:'activity',label:'Interactions'}] : [])
            ]} />

            {detailView === 'activity' && canManageClientInteractions && (
              <AdminPanel slug="client-interaction-timeline" title="Relationship timeline" description="Saved client calls, meetings, emails, messages and internal notes." className="ams-operational-panel ams-overview-panel">
                {interactionsLoading ? (
                  <div className="space-y-2 p-4" role="status" aria-label="Loading client interaction history">
                    {[1, 2, 3].map(item => <div key={item} className="h-16 animate-pulse rounded-control border border-line bg-bg" />)}
                  </div>
                ) : interactionsError ? (
                  <div className="flex flex-col items-start gap-2 p-4" role="alert">
                    <p className="text-xs font-medium text-fg">Interaction history unavailable</p>
                    <p className="text-xs leading-5 text-muted">{interactionsError}</p>
                    <Button type="button" variant="secondary" onClick={() => setInteractionReloadKey(value => value + 1)}>Retry loading</Button>
                  </div>
                ) : clientInteractions.length ? (
                  <div className="divide-y divide-line">
                    {clientInteractions.map(interaction => (
                      <article key={interaction.id} data-ams-slug={'client-interaction-' + interaction.id} className="flex gap-3 px-4 py-3">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted" aria-hidden="true">
                          {interaction.type === 'meeting' ? <CalendarDays size={14} /> : interaction.type === 'email' ? <MailIcon size={14} /> : interaction.type === 'call' ? <Phone size={14} /> : interaction.type === 'message' ? <MessageSquare size={14} /> : <FileText size={14} />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className="text-xs font-semibold text-fg">{interaction.subject}</span>
                            <span className={'rounded-badge border px-2 py-0.5 text-[10px] font-medium ' + (interaction.sourceType === 'system' ? 'border-accent/25 bg-accent/10 text-accent-text' : 'border-line bg-bg text-muted')}>{interaction.sourceType === 'system' ? 'System activity' : clientInteractionLabel(interaction.type)}</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-fg">{interaction.summary}</p>
                          {(interaction.contactName || interaction.outcome || interaction.nextStep) && (
                            <dl className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2">
                              {interaction.contactName && <div><dt className="text-[10px] text-muted">Contact</dt><dd className="mt-0.5 text-xs text-fg">{interaction.contactName}</dd></div>}
                              {interaction.outcome && <div><dt className="text-[10px] text-muted">Outcome</dt><dd className="mt-0.5 text-xs text-fg">{interaction.outcome}</dd></div>}
                              {interaction.nextStep && <div className="sm:col-span-2"><dt className="text-[10px] text-muted">Next step</dt><dd className="mt-0.5 text-xs text-fg">{interaction.nextStep}</dd></div>}
                            </dl>
                          )}
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted">
                            <span>{formatInteractionTimestamp(interaction.occurredAt, language)}</span>
                            <span>Logged by {interaction.createdByUsername || (interaction.sourceType==='system'?'System':'Unknown user')}</span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <DashboardEmptyState inset eyebrow="Relationship timeline" title="No interactions recorded yet" description="Record the next client conversation and its agreed next step." icon={<MessageSquare size={17} />} action={<DashboardControl variant="quiet" onClick={openInteractionDrawer} icon={<Plus size={13} />}>Log first interaction</DashboardControl>} />
                )}
              </AdminPanel>
            )}

            {detailView === 'profile' && selectedClient.status === 'lead' && (
              <section
                aria-label="Profile details"
                data-ams-feature-slug="client-onboarding-readiness"
                data-ams-slug="client-onboarding-readiness"
                className="rounded-card border border-line bg-bg p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-fg">Profile details</h3>
                    <p className="mt-1 text-xs leading-5 text-muted">Recorded profile fields; this is not an onboarding requirement checklist.</p>
                  </div>
                  <span className="shrink-0 rounded-badge border border-line bg-panel px-2 py-1 text-xs font-semibold tabular-nums text-fg">
                    {selectedClientReadinessCount}/{selectedClientReadiness.length} · {selectedClientReadinessPercent}%
                  </span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Client profile readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={selectedClientReadinessPercent}>
                  <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: selectedClientReadinessPercent + '%' }} />
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {selectedClientReadiness.map((item) => (
                    <div key={item.key} className="flex min-w-0 items-center gap-2 rounded-control border border-line bg-panel px-3 py-2.5">
                      {item.complete
                        ? <CheckCircle2 size={14} className="shrink-0 text-success" aria-hidden="true" />
                        : <CircleDashed size={14} className="shrink-0 text-muted" aria-hidden="true" />}
                      <span className="min-w-0 flex-1 text-xs text-fg">{item.label}</span>
                      <span className={'shrink-0 text-[10px] font-medium ' + (item.complete ? 'text-success' : 'text-muted')}>
                        {item.complete ? 'Complete' : 'Missing'}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-[10px] leading-4 text-muted">
                  This score covers profile completeness only. Contract approval, project kickoff, and billing readiness must be verified in their existing AMS modules.
                </p>
              </section>
            )}

            {detailView === 'agreements' && canViewClientContracts && (
              <AdminPanel slug="client-contract-history" title="Contracts & Statements of Work" description="Saved agreements linked to this client record." className="ams-operational-panel ams-overview-panel" actions={<DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" to="/admin/contracts" icon={<FileText size={14} />}>Contract register</DashboardControl>}>
                {contractsLoading ? (
                  <div className="space-y-2 p-4" role="status" aria-label="Loading client contracts">
                    {[1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-control border border-line bg-bg" />)}
                  </div>
                ) : contractsError ? (
                  <div className="flex items-start gap-2.5 p-4" role="alert">
                    <CircleAlert size={15} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />
                    <div>
                      <p className="text-xs font-medium text-fg">Contract register unavailable</p>
                      <p className="mt-1 text-xs leading-5 text-muted">{contractsError}</p>
                    </div>
                  </div>
                ) : clientContracts.length ? (
                  <div className="divide-y divide-line">
                    {clientContracts.map((contract) => {
                      const state = CONTRACT_STATUS_PRESENTATION[String(contract.status || '').toLowerCase()] || {
                        label: String(contract.status || 'Unknown').replace(/_/g, ' '),
                        className: 'border-line bg-bg text-muted',
                      };
                      const dateRange = [contract.startDate, contract.endDate].filter(Boolean).join(' – ');
                      return (
                        <article key={contract.id} data-ams-slug={'client-contract-' + contract.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-fg">{contract.title || contract.contractNumber || 'Untitled contract'}</span>
                              <span className={'inline-flex rounded-badge border px-2 py-0.5 text-[10px] font-semibold ' + state.className}>{state.label}</span>
                            </div>
                            <p className="mt-1 text-[10px] text-muted">
                              {contract.contractNumber || contract.id}
                              {contract.contractType ? ' · ' + String(contract.contractType).replace(/_/g, ' ').toUpperCase() : ''}
                              {contract.projectName ? ' · ' + contract.projectName : ''}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-muted">
                              {dateRange && <span className="inline-flex items-center gap-1"><CalendarDays size={11} aria-hidden="true" />{dateRange}</span>}
                              {contract.signedAt && <span>Signed {formatDate(contract.signedAt, language)}</span>}
                              {Number.isFinite(Number(contract.contractValue)) && <span className="font-medium tabular-nums text-fg">{formatNativeAmount(Number(contract.contractValue) || 0, contract.currency === 'USD' ? 'USD' : 'IDR')}</span>}
                            </div>
                          </div>
                          {isSecureContractDocumentUrl(contract.documentUrl) && (
                            <a href={contract.documentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-control border border-line bg-bg px-3 text-xs font-medium text-fg transition-colors hover:bg-panel-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                              Open document <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <DashboardEmptyState inset eyebrow="Client agreements" title="No linked contracts yet" description="Saved agreements appear here when linked by client ID or exact company name. Review the canonical contract register." icon={<FileText size={17} />} />
                )}
              </AdminPanel>
            )}

            {detailView === 'linked' && (
            <section aria-label="Client 360 linked records" data-ams-feature-slug="client-360-linked-records" data-ams-slug="client-360-linked-records" className="grid min-w-0 gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-fg">Linked work and records</h3>
                <p className="mt-1 text-xs leading-5 text-muted">The Projects, Inbox, Finance and Documents panels below use only explicit client ID relationships. Missing links in these panels are not inferred from company names.</p>
              </div>
              <div className="grid min-w-0 grid-cols-1 gap-4 min-[900px]:grid-cols-2">
                <section aria-label="Client projects" data-ams-slug="client-360-projects" className="min-w-0 rounded-card border border-line bg-panel">
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div><h4 className="text-sm font-semibold text-fg">Projects &amp; delivery</h4><p className="mt-1 text-xs text-muted">Projects linked by client ID.</p></div>
                    <div className="flex flex-wrap justify-end gap-2"><Link to="/admin/projects" className="shrink-0 text-[10px] font-medium text-accent-text hover:underline">Register</Link>{hasAdminPermission('canManageProjects') && <Link to={'/admin/projects?create=1&clientId='+encodeURIComponent(selectedClient.id)} className="shrink-0 text-[10px] font-medium text-accent-text hover:underline">New linked project</Link>}</div>
                  </div>
                  {renderClientLinkedRecords<ClientProjectReference>(clientRelatedProjects, 'No projects are explicitly linked to this client.', (records) => (
                    <div className="divide-y divide-line">
                      {records.slice(0, 5).map((project) => (
                        <article key={project.id} className="flex min-w-0 items-start justify-between gap-2 px-3 py-3">
                          <div className="min-w-0">
                            <Link to={'/admin/projects?projects=all&project=' + encodeURIComponent(project.slug || project.id) + '&projectContext=' + encodeURIComponent(project.id)} className="break-words text-xs font-medium text-fg hover:text-accent-text">{project.name || 'Untitled project'}</Link>
                            <p className="mt-1 text-xs text-muted">{formatClientStatusLabel(project.status)} · {project.targetEndDate ? formatDate(project.targetEndDate, language) : 'Deadline not recorded'}</p>
                          </div>
                          {typeof project.progressPercent === 'number' && Number.isFinite(project.progressPercent) && <span className="shrink-0 text-[10px] tabular-nums text-muted">{project.progressPercent}%</span>}
                        </article>
                      ))}
                      {records.length > 5 && <p className="px-3 py-2 text-[10px] text-muted">Showing 5 of {records.length} linked projects.</p>}
                    </div>
                  ))}
                </section>

                <section aria-label="Client inbox history" data-ams-slug="client-360-inbox" className="min-w-0 rounded-card border border-line bg-panel">
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div><h4 className="text-sm font-semibold text-fg">Inbox history</h4><p className="mt-1 text-xs text-muted">Inbox inquiries explicitly converted to this client.</p></div>
                    <Link to="/admin/inbox?view=client" className="shrink-0 text-[10px] font-medium text-accent-text hover:underline">Inbox</Link>
                  </div>
                  {renderClientLinkedRecords<ClientInboxReference>(clientRelatedInbox, 'No Inbox inquiry is explicitly linked to this client.', (records) => (
                    <div className="divide-y divide-line">
                      {records.slice(0, 5).map((lead) => (
                        <article key={lead.id} className="flex min-w-0 items-start justify-between gap-2 px-3 py-3">
                          <div className="min-w-0">
                            <p className="break-words text-xs font-medium text-fg">{lead.fullName || lead.company || 'Unlabelled inquiry'}</p>
                            <p className="mt-1 text-[10px] leading-4 text-muted">{formatClientStatusLabel(lead.status)} · {lead.createdAt ? formatDate(lead.createdAt, language) : 'Received date not recorded'}</p>
                          </div>
                          <span className="shrink-0 text-[10px] text-muted">{formatClientStatusLabel(lead.type)}</span>
                        </article>
                      ))}
                      {records.length > 5 && <p className="px-3 py-2 text-[10px] text-muted">Showing 5 of {records.length} linked inquiries.</p>}
                    </div>
                  ))}
                </section>

                <section aria-label="Client finance references" data-ams-slug="client-360-finance" className="min-w-0 rounded-card border border-line bg-panel">
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div><h4 className="text-sm font-semibold text-fg">Finance references</h4><p className="mt-1 text-xs text-muted">Invoice records linked by client ID.</p></div>
                    <Link to={'/admin/finance?tab=accounts-receivable&clientId=' + encodeURIComponent(selectedClient.id)} className="shrink-0 text-[10px] font-medium text-accent-text hover:underline">Finance</Link>
                  </div>
                  {renderClientLinkedRecords<ClientInvoiceReference>(clientRelatedInvoices, 'No invoice is explicitly linked to this client.', (records) => (
                    <div className="divide-y divide-line">
                      {records.slice(0, 5).map((invoice) => (
                        <article key={invoice.id} className="flex min-w-0 items-start justify-between gap-2 px-3 py-3">
                          <div className="min-w-0">
                            <p className="break-all text-xs font-medium text-fg">{invoice.invoiceNumber || invoice.number || invoice.id}</p>
                            <p className="mt-1 text-[10px] leading-4 text-muted">{formatClientStatusLabel(invoice.status)} · {invoice.dueDate ? formatDate(invoice.dueDate, language) : 'Due date not recorded'}</p>
                          </div>
                        </article>
                      ))}
                      {records.length > 5 && <p className="px-3 py-2 text-[10px] text-muted">Showing 5 of {records.length} linked invoices.</p>}
                    </div>
                  ))}
                </section>

                <section aria-label="Client documents" data-ams-slug="client-360-documents" className="min-w-0 rounded-card border border-line bg-panel">
                  <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div><h4 className="text-sm font-semibold text-fg">Documents</h4><p className="mt-1 text-xs text-muted">Files linked by client ID.</p></div>
                    <Link to={'/admin/documents?documents=project-client&relatedEntity=Client&relatedId=' + encodeURIComponent(selectedClient.id)} className="shrink-0 text-[10px] font-medium text-accent-text hover:underline">Documents</Link>
                  </div>
                  {renderClientLinkedRecords<ClientDocumentReference>(clientRelatedDocuments, 'No document is explicitly linked to this client.', (records) => (
                    <div className="divide-y divide-line">
                      {records.slice(0, 5).map((document) => (
                        <article key={document.id} className="flex min-w-0 items-start justify-between gap-2 px-3 py-3">
                          <div className="min-w-0">
                            <p className="break-words text-xs font-medium text-fg">{document.name || document.title || document.fileName || document.id}</p>
                            <p className="mt-1 text-[10px] leading-4 text-muted">{document.category || 'Category not recorded'} · {formatClientStatusLabel(document.status)}</p>
                          </div>
                        </article>
                      ))}
                      {records.length > 5 && <p className="px-3 py-2 text-[10px] text-muted">Showing 5 of {records.length} linked documents.</p>}
                    </div>
                  ))}
                </section>
              </div>
            </section>

            )}

            {detailView === 'profile' && <>
            <div className={expandedClient360 ? "grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" : "grid min-w-0 gap-4"}>
            <div className="grid min-w-0 content-start gap-4">
            <AdminPanel title="Account details" className="ams-operational-panel ams-overview-panel" bodyClassName="px-4 pb-4">
              <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted">Email</p>
                {selectedClient.email ? (
                  <a href={`mailto:${selectedClient.email}`} className="mt-1 block truncate text-sm text-fg hover:text-accent-text">{selectedClient.email}</a>
                ) : <p className="mt-1 text-sm text-fg">—</p>}
              </div>
              <div>
                <p className="text-xs text-muted">Phone</p>
                {selectedClient.phone ? (
                  <a href={`tel:${selectedClient.phone}`} className="mt-1 block text-sm text-fg hover:text-accent-text">{selectedClient.phone}</a>
                ) : <p className="mt-1 text-sm text-fg">—</p>}
              </div>
              <div>
                <p className="text-xs text-muted">Industry</p>
                <p className="mt-1 text-sm text-fg">{selectedClient.industry || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Location</p>
                <p className="mt-1 text-sm text-fg">{selectedClient.location || '—'}</p>
              </div>

              <div>
                <p className="text-xs text-muted">Website</p>
                {selectedClient.website ? (
                  <a href={selectedClient.website} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-2 truncate text-sm text-accent-text hover:text-fg">
                    <Globe size={14} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">{selectedClient.website}</span>
                  </a>
                ) : <p className="mt-1 text-sm text-fg">—</p>}
              </div>
            </div>
            </AdminPanel>
            {selectedClient.notes && <AdminPanel title="Account notes" className="ams-operational-panel ams-overview-panel" bodyClassName="px-4 pb-4"><p className="whitespace-pre-wrap break-words text-sm leading-6 text-fg">{selectedClient.notes}</p></AdminPanel>}
            </div>
            <div className="grid min-w-0 content-start gap-4">
            <AdminPanel title="Delivery & commercial context" className="ams-operational-panel ams-overview-panel" bodyClassName="px-4 pb-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted">Linked projects in scope</p>
                  <p className="mt-1 text-base font-medium tabular-nums text-fg">{linkedProjectCount(clientRelatedProjects)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted">Cumulative billed value · in scope</p>
                  <p className="mt-1 text-base font-medium tabular-nums text-fg">{linkedBilledValue(clientRelatedInvoices)}</p>
                </div>
              </div>
            </AdminPanel>

            {(typeof selectedClient.slaDailyAdSpendBudget === 'number' && Number.isFinite(selectedClient.slaDailyAdSpendBudget)) || (typeof selectedClient.currentDailyAdSpend === 'number' && Number.isFinite(selectedClient.currentDailyAdSpend)) ? (
              <AdminPanel title="Daily advertising spend cap" className="ams-operational-panel ams-overview-panel" bodyClassName="px-4 pb-4">
                <div className="mt-2 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted">Current spend</p>
                    <p className="mt-1 text-sm tabular-nums text-fg">{typeof selectedClient.currentDailyAdSpend === 'number' && Number.isFinite(selectedClient.currentDailyAdSpend) ? formatNativeAmount(selectedClient.currentDailyAdSpend, currency) : (language === 'id' ? 'Belum dicatat' : 'Not recorded')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Agreed cap</p>
                    <p className="mt-1 text-sm tabular-nums text-fg">{typeof selectedClient.slaDailyAdSpendBudget === 'number' && Number.isFinite(selectedClient.slaDailyAdSpendBudget) ? formatNativeAmount(selectedClient.slaDailyAdSpendBudget, currency) : (language === 'id' ? 'Belum ditetapkan' : 'Not configured')}</p>
                  </div>
                </div>
              </AdminPanel>
            ) : null}


            <div className="px-1 text-xs text-muted">
              Last updated {formatDate(selectedClient.updatedAt, language)}
            </div>
            </div>
            </div>
            </>}
          </div>
        )}
      </Client360Surface>

      <Drawer slug="client-editor-drawer"
        open={isClientModalOpen}
        onClose={() => !isSaving && (editingClient||clientDraft.pending===null) && setIsClientModalOpen(false)}
        size="xl"
        title={editingClient ? 'Edit client' : statusScope === 'lead' ? 'Add lead' : 'Add client'}
        description={editingClient
          ? 'Update the client record and operational settings.'
          : statusScope === 'lead'
            ? 'Add a prospective client to the Lead queue for onboarding review.'
            : 'Create a client record with the information your team needs to operate the account.'}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setIsClientModalOpen(false)} disabled={isSaving||!editingClient&&clientDraft.pending!==null} className="w-full sm:w-auto">
              Cancel
            </Button>
            {!editingClient&&<Button type="button" variant="secondary" disabled={isSaving||clientDraft.pending!==null} onClick={()=>void saveClientDraft()}>Save draft &amp; close</Button>}
            {!editingClient&&clientDraft.pending!==null?<Button type="submit" form="client-form" loading={isSaving}>Check submission</Button>:<FinanceGuideButtons guide={clientGuide} steps={clientGuideSteps} formId="client-form" disabled={isSaving} saveLabel={editingClient?'Save changes':statusScope==='lead'?'Create lead':'Create client'} validate={()=>clientGuide.step===0&&(!name.trim()||!company.trim())?'Record the contact person and company.':''}/>}
          </>
        }
      >
        <form id="client-form" data-ams-feature-slug="client-editor-form" data-ams-slug="client-editor-form" onSubmit={handleSaveClient} className="ams-client-editor">
          {formError && (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/10 p-3 text-xs leading-5 text-danger">
              <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <FinanceGuideHeader steps={clientGuideSteps} step={clientGuide.step} error={clientGuide.error}/>
          <FinanceStep index={0} step={clientGuide.step}>
          {!editingClient&&<CommercialDraftPicker draft={clientDraft} disabled={isSaving||Boolean(name||company||email||phone||website||location||industry||role||notes)} onResume={resumeClient} titleKey="company"/>}
          <section aria-labelledby="client-contact-section" data-ams-drawer-layout="sections" className="ams-drawer-form-section">
            <div>
              <h3 id="client-contact-section" className="text-sm font-semibold text-fg">Contact information</h3>
              <p className="mt-1 text-xs leading-4 text-muted">Primary contact and company details.</p>
            </div>
            <div className="ams-drawer-field-grid">
              <div><label htmlFor="client-name" className="mb-1.5 block">Contact person *</label><input id="client-name" type="text" required value={name} onChange={(event) => setName(event.target.value)} placeholder="Contact person" /></div>
              <div><label htmlFor="client-company" className="mb-1.5 block">Company *</label><input id="client-company" type="text" required value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company name" /></div>
              <div><label htmlFor="client-role" className="mb-1.5 block">Contact role</label><input id="client-role" type="text" value={role} onChange={(event) => setRole(event.target.value)} placeholder="Role or title" /></div>
              <div><label htmlFor="client-industry" className="mb-1.5 block">Industry</label><input id="client-industry" type="text" value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="Industry" /></div>
              <div><label htmlFor="client-email" className="mb-1.5 block">Email</label><input id="client-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="contact@company.com" /></div>
              <div><label htmlFor="client-phone" className="mb-1.5 block">Phone / WhatsApp</label><input id="client-phone" type="text" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+62 ..." /></div>
              <div><label htmlFor="client-website" className="mb-1.5 block">Website</label><input id="client-website" type="url" value={website} onChange={(event) => setWebsite(event.target.value)} placeholder="https://company.com" /></div>
              <div><label htmlFor="client-location" className="mb-1.5 block">Location</label><input id="client-location" type="text" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="City, country" /></div>
            </div>
          </section>

          </FinanceStep><FinanceStep index={1} step={clientGuide.step}>
          <section aria-labelledby="client-account-section" data-ams-drawer-layout="sections" className="ams-drawer-form-section border-t border-line pt-5">
            <div>
              <h3 id="client-account-section" className="text-sm font-semibold text-fg">Account settings</h3>
              <p className="mt-1 text-xs leading-4 text-muted">Keep the account state aligned with the relationship.</p>
            </div>
            <div className="ams-drawer-field-grid">
              <div>
                <label htmlFor="client-status" className="mb-1.5 block">Account status</label>
                <CustomSelect stable id="client-status" value={clientStatus} onChange={(value) => setClientStatus(value as AgencyClient['status'])} options={STATUS_OPTIONS} aria-label="Client account status" className="w-full" triggerClassName="w-full" />
              </div>
            </div>
          </section>

          <section aria-labelledby="client-notes-section" data-ams-drawer-layout="sections" className="ams-drawer-form-section border-t border-line pt-4">
            <div>
              <h3 id="client-notes-section" className="text-sm font-semibold text-fg">Notes & requirements</h3>
              <p className="mt-1 text-xs leading-4 text-muted">Preferences, requirements, billing context, or operational notes.</p>
            </div>
            <textarea id="client-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Client preferences, requirements, billing notes..." className="w-full min-w-0 resize-y" />
          </section>
          <details className="ams-v2-disclosure rounded-card border border-line bg-bg p-4" data-ams-slug="client-advanced-recorded-values" onToggle={revealClientOptionalValues}>
            <InfoDisclosureSummary>Optional recorded values &amp; service terms</InfoDisclosureSummary>
            <p className="mt-2 text-muted">Relationship and ad-spend fields are optional context; they are not a universal creative or IT service commitment.</p>
            <div className="mt-4 space-y-5">
          <section aria-labelledby="client-relationship-section" data-ams-drawer-layout="sections" className="ams-drawer-form-section border-t border-line pt-5">
            <div>
              <h3 id="client-relationship-section" className="text-sm font-semibold text-fg">Client relationship</h3>
              <p className="mt-1 text-xs leading-4 text-muted">Operational values tracked on the client record.</p>
            </div>
            <div className="ams-drawer-field-grid">
              <div><label htmlFor="client-projects" className="mb-1.5 block">Projects count</label><input id="client-projects" type="number" min="0" inputMode="numeric" value={projectsCount} onChange={(event) => setProjectsCount(Number(event.target.value))} /></div>
              <div><label htmlFor="client-spend" className="mb-1.5 block">Cumulative billed value</label><input id="client-spend" type="number" min="0" inputMode="decimal" value={totalSpend} onChange={(event) => setTotalSpend(Number(event.target.value))} /></div>
            </div>
          </section>

          <section aria-labelledby="client-sla-section" data-ams-drawer-layout="sections" className="ams-drawer-form-section border-t border-line pt-4">
            <div>
              <h3 id="client-sla-section" className="text-sm font-semibold text-fg">Daily ad-spend SLA</h3>
              <p className="mt-1 text-xs leading-4 text-muted">Optional tracking for the configured daily cap.</p>
            </div>
            <div className="ams-drawer-field-grid">
              <div><label htmlFor="client-sla" className="mb-1.5 block">Agreed daily cap</label><input id="client-sla" type="number" min="0" inputMode="decimal" value={slaDailyBudget} onChange={(event) => setSlaDailyBudget(Number(event.target.value))} /></div>
              <div><label htmlFor="client-daily-spend" className="mb-1.5 block">Current daily spend</label><input id="client-daily-spend" type="number" min="0" inputMode="decimal" value={currentDailySpend} onChange={(event) => setCurrentDailySpend(Number(event.target.value))} /></div>
            </div>
          </section>

            </div>
          </details>
          </FinanceStep><FinanceStep index={2} step={clientGuide.step}>
            <div className="ams-guided-review-summary"><h3>Review client account</h3><dl><div><dt>Company</dt><dd>{company||'Not recorded'}</dd></div><div><dt>Primary contact</dt><dd>{name||'Not recorded'}</dd></div><div><dt>Account status</dt><dd>{clientStatus}</dd></div><div><dt>Contact channels</dt><dd>{[email,phone].filter(Boolean).join(' · ')||'Not recorded'}</dd></div><div><dt>Notes</dt><dd>{notes||'Not recorded'}</dd></div></dl></div>
            <AdminModuleNotice tone="info">Saving creates or updates the canonical client. Related agreements, onboarding and projects follow this record. Save a private draft to resume later. Submitted accounts are created once in the canonical directory.</AdminModuleNotice>
          </FinanceStep>
</form>
      </Drawer>
      <Drawer
        slug="client-interaction-create-drawer"
        open={interactionDrawerOpen}
        onClose={closeInteractionDrawer}
        closeOnEscape={!interactionSaving}
        size="lg"
        title="Log client interaction"
        description={interactionClient ? 'Record a persistent relationship update for ' + interactionClient.company + '.' : 'Record a persistent client relationship update.'}
        footer={<div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={interactionSaving} onClick={closeInteractionDrawer}>Cancel</Button><Button type="submit" form="client-interaction-form" variant="primary" loading={interactionSaving} disabled={interactionSaving} icon={<CheckCircle2 size={14} aria-hidden="true" />}>Save interaction</Button></div>}
      >
        <form id="client-interaction-form" onSubmit={saveClientInteraction} className="ams-client-editor" noValidate>
          {interactionFormError && <div role="alert" className="rounded-control border border-danger/30 bg-danger/10 p-3 text-xs leading-5 text-danger">{interactionFormError}</div>}
          {interactionClient && <div className="rounded-control border border-line bg-bg px-3 py-2.5"><p className="text-xs font-medium text-muted">Client</p><p className="mt-1 text-xs font-semibold text-fg">{interactionClient.company}</p><p className="mt-0.5 text-[10px] text-muted">{interactionClient.id}</p></div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="client-interaction-type" className="mb-1.5 block">Interaction type</label>
              <CustomSelect stable id="client-interaction-type" value={interactionForm.type} onChange={value => setInteractionForm(current => ({ ...current, type: value as ClientInteractionType }))} options={CLIENT_INTERACTION_OPTIONS} aria-label="Interaction type" className="w-full" triggerClassName="w-full" />
            </div>
            <div>
              <label htmlFor="client-interaction-date" className="mb-1.5 block">Date and time</label>
              <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2"><CustomDatePicker id="client-interaction-date" stableDrawer required value={interactionForm.occurredAt.split('T')[0]} disabled={interactionSaving} onChange={value => setInteractionForm(current => ({...current, occurredAt:value+'T'+(current.occurredAt.split('T')[1]||'')}))} /><input aria-label="Interaction time (24-hour)" inputMode="numeric" placeholder="HH:mm" maxLength={5} value={interactionForm.occurredAt.split('T')[1]||''} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({...current, occurredAt:current.occurredAt.split('T')[0]+'T'+event.target.value}))} /></div>
            </div>
          </div>
          <div>
            <label htmlFor="client-interaction-subject" className="mb-1.5 block">Subject <span className="text-danger">*</span></label>
            <input id="client-interaction-subject" type="text" required maxLength={160} value={interactionForm.subject} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({ ...current, subject: event.target.value }))} placeholder="e.g. Website scope alignment" className="w-full" />
          </div>
          <div>
            <label htmlFor="client-interaction-summary" className="mb-1.5 block">Summary <span className="text-danger">*</span></label>
            <textarea id="client-interaction-summary" rows={4} required maxLength={4000} value={interactionForm.summary} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({ ...current, summary: event.target.value }))} placeholder="Record what was discussed, decisions, concerns, or requests." className="w-full resize-y" />
            <p className="mt-1 text-[10px] text-muted">{interactionForm.summary.length}/4000 characters</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="client-interaction-contact" className="mb-1.5 block">Contact person</label>
              <input id="client-interaction-contact" value={interactionForm.contactName} maxLength={160} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({ ...current, contactName: event.target.value }))} placeholder="Client contact" className="w-full" />
            </div>
            <div>
              <label htmlFor="client-interaction-outcome" className="mb-1.5 block">Outcome</label>
              <input id="client-interaction-outcome" value={interactionForm.outcome} maxLength={1000} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({ ...current, outcome: event.target.value }))} placeholder="Decision or agreement" className="w-full" />
            </div>
          </div>
          <div>
            <label htmlFor="client-interaction-next-step" className="mb-1.5 block">Next step</label>
            <input id="client-interaction-next-step" value={interactionForm.nextStep} maxLength={500} disabled={interactionSaving} onChange={event => setInteractionForm(current => ({ ...current, nextStep: event.target.value }))} placeholder="Action owner or follow-up" className="w-full" />
          </div>
          <p className="text-[10px] leading-4 text-muted">Entries are saved to AMS and visible to users with client-management access. Do not include passwords, payment credentials, or other secrets.</p>
        </form>
      </Drawer>

      <Modal
        open={!!deleteTarget}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        busy={isDeleting}
        size="sm"
        title="Delete client?"
        description={deleteTarget ? `This will remove the client record for ${deleteTarget.company}.` : undefined}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>Cancel</Button>
            <Button type="button" variant="destructive" onClick={() => void confirmDelete()} loading={isDeleting}>Delete client</Button>
          </>
        }
      >
        {deleteTarget && (
          <div className="space-y-3">
            <p className="text-sm text-fg">
              You are deleting <span className="font-medium">{deleteTarget.company}</span>.
            </p>
            <p className="text-xs leading-5 text-muted">
              The existing client API will remove this record. Confirm only if this is the intended client.
            </p>
          </div>
        )}
      </Modal>
    </AdminPageShell>
  );
};

export default AdminClients;