import {useLiveRefresh} from '../../lib/liveWorkspace';
import {InboxServiceControl,type ServiceRequestRecord} from '../../components/admin/clients/ClientServiceControls';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
// Shared module chrome renders the canonical ams-page-header primitive.
import { Link, useSearchParams } from 'react-router-dom';
import { 
  Mail, 
  ExternalLink,
  Download, 
  Check, 
  AlertCircle,
  X
} from 'lucide-react';
import { ContactSubmission, getSubmissionSlug, normalizeContactSubmission } from '../../lib/submissions';
import { EmailForwardingGuideModal } from '../../components/EmailForwardingGuideModal';
import { CannedResponsesModal } from '../../components/admin/inbox/CannedResponsesModal';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Modal } from '../../components/ui/Modal';
import { useLanguage } from '../../lib/LanguageContext';
import { api } from '../../lib/apiClient';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';

import { AdminModuleHeader, AdminPageShell, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';
import { InboxMessageNavigation, InboxMessageToolbar } from '../../components/admin/inbox/InboxMessageToolbar';
import { DashboardControl } from '../../components/admin/DashboardControls';
import { isInboxUnassigned, isInboxActionable } from '../../lib/inboxTriage';
import { resolveInboxMessageSelection, sortInboxMessages, INBOX_CATEGORY_CONTENT, type InboxCategory, type InboxSort } from '../../components/admin/inbox/inboxPresentation';
import { MessageWorkspace } from '../../components/admin/inbox/MessageWorkspace';
import { InboxFollowUps } from '../../components/admin/inbox/InboxFollowUps';
import { InboxRoutingTemplates } from '../../components/admin/inbox/InboxRoutingTemplates';
import '../../components/admin/inbox/InboxWorkspace.css';
/** Route presentation before mounting message-only data hooks. */
export const AdminInbox: React.FC = () => {
  const [params] = useSearchParams();
  if (params.get('view') === 'follow-ups') return <InboxFollowUps />;
  if (params.get('view') === 'routing-templates') return <InboxRoutingTemplates />;
  return <AdminInboxMessages />;
};

const AdminInboxMessages: React.FC = () => {
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearInboxPeriod } = useReportingPeriod();
  const { language } = useLanguage();
  const canManageCrm = hasAdminPermission('canManageCrm');
  const canManageClients = hasAdminPermission('canManageClients');
  type InboxTab = 'messages' | 'client' | 'unread' | 'starred' | 'client-requests' | 'project-support' | 'vendor-intake';
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedMessageId = searchParams.get('message');
  const consumedMessageRequest = useRef<string | null>(null);
  const requestedTab = searchParams.get('view') as InboxTab | null;
  const supportedInboxViews: readonly string[] = ['messages', 'client', 'unread', 'starred', 'client-requests', 'project-support', 'vendor-intake'];
  const hasViewParameter = searchParams.has('view');
  const isSupportedInboxView = requestedTab === null || supportedInboxViews.includes(requestedTab);
  const activeInboxTab: InboxTab = requestedTab && supportedInboxViews.includes(requestedTab)
    ? requestedTab
    : 'messages';
  const categoryView: InboxCategory = activeInboxTab === 'unread' || activeInboxTab === 'starred' ? 'messages' : activeInboxTab;
  const requestedSavedView = searchParams.get('saved');
  const savedView = activeInboxTab === 'unread' || activeInboxTab === 'starred' ? activeInboxTab : requestedSavedView === 'unread' || requestedSavedView === 'starred' || requestedSavedView === 'unassigned' || requestedSavedView === 'action-needed' ? requestedSavedView : 'all';
  const [serviceRows,setServiceRows]=useState<ServiceRequestRecord[]>([]);
  const [serviceSource,setServiceSource]=useState<'loading'|'available'|'unavailable'>('loading');
  const isServiceCategory=categoryView==='client-requests'||categoryView==='project-support';
  const isUnavailableCategory=isServiceCategory&&serviceSource==='unavailable';

  // Retired design-mode links must return to the canonical workspace.
  useEffect(() => {
    if (!searchParams.has('preview')) return;
    const canonicalParams = new URLSearchParams(searchParams);
    canonicalParams.delete('preview');
    setSearchParams(canonicalParams, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!hasViewParameter || isSupportedInboxView) return;
    const canonicalParams = new URLSearchParams(searchParams);
    canonicalParams.delete('view');
    setSearchParams(canonicalParams, { replace: true });
  }, [hasViewParameter, isSupportedInboxView, searchParams, setSearchParams]);

  // Core Data & Currency
  const [submissions, setSubmissions] = useState<ContactSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & Views
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [filterOwner, setFilterOwner] = useState<string>('all');
  const [filterChannel, setFilterChannel] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sort, setSort] = useState<InboxSort>(savedView === 'action-needed' ? 'priority' : 'newest');
  const canOpenVendors = canAccessAmsRoute(getAmsRole(getAdminSession()?.user), '/admin/vendors');
  const [directoryOwners,setDirectoryOwners] = useState<string[]>([]);
  const canReadAssignees = hasAdminPermission('canManageProjects') || hasAdminPermission('canManageKanbanTasks');
  useEffect(() => {
    if (!canManageCrm || !canReadAssignees) return;
    let active = true;
    void api.auth.getTaskAssignees().then(result => { if(active && result.success && Array.isArray(result.data?.assignees)) setDirectoryOwners(result.data.assignees.map(item=>item.name).filter(Boolean)); }).catch(()=>{});
    return ()=>{active=false;};
  }, [canManageCrm,canReadAssignees]);
  const layoutFromUrl = searchParams.get('layout') === 'table' ? 'table' : 'split';
  const [viewMode, setViewMode] = useState<'split' | 'table'>(layoutFromUrl);

  // Selection & Panels
  const [selectedSubmission, setSelectedSubmission] = useState<ContactSubmission | null>(null);
  const [detailTab, setDetailTab] = useState<'brief' | 'notes'>('brief');
  const [internalNoteDraft, setInternalNoteDraft] = useState<string>('');
  const [isSavingNote, setIsSavingNote] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [convertingSubmissionId, setConvertingSubmissionId] = useState<string | null>(null);

  // Modals & Feedback
  const [isCannedModalOpen, setIsCannedModalOpen] = useState(false);
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testSending, setTestSending] = useState(false);
  const [prevCount, setPrevCount] = useState<number | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; link?: string; linkText?: string; tone?: 'success' | 'danger' } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{ type: 'delete' | 'mark-read'; id?: string; count?: number; targetStatus?: ContactSubmission['status'] } | null>(null);
  const [confirmActionLoading, setConfirmActionLoading] = useState(false);

  // Server-backed inbox refresh. The API is the only source of truth.
  const refreshInbox = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [res,serviceRes] = await Promise.all([api.leads.getAll(),api.clients.serviceRequests()]);
      if(serviceRes.success&&Array.isArray(serviceRes.data?.requests)){setServiceRows(serviceRes.data.requests);setServiceSource('available');}else{setServiceRows([]);setServiceSource('unavailable');}

      if (!res.success || !Array.isArray(res.data?.leads)) {
        setLoadError(res.error || (language === 'id' ? 'Inbox gagal dimuat.' : 'Inbox could not be loaded.'));
        return;
      }

      const items = (res.data.leads as ContactSubmission[])
        .map(normalizeContactSubmission)
        .filter((item) => item.type !== 'career');
      setSubmissions(items);
      setPrevCount(items.length);
      setLoadError(null);
    } catch {
      setLoadError(language === 'id' ? 'Inbox gagal dimuat. Coba lagi.' : 'Inbox could not be loaded. Please retry.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void refreshInbox();

  }, []);


  useLiveRefresh(['inbox','sales','clients'],()=>refreshInbox(true));
  const activeTabItems = useMemo(() => {
    switch (activeInboxTab) {
      case 'messages': return submissions;
      case 'unread': return submissions.filter((item) => item.status === 'new');
      case 'starred': return submissions.filter((item) => !!item.starred);
      case 'client':
        // Keep Sales Inquiries scoped to actual inquiry records.
        // Legacy records without a type retain their historical inquiry behavior.
        return submissions.filter((item) => (!item.type || item.type === 'inquiry')&&!serviceRows.some(r=>r.lead_id===item.id));
      case 'vendor-intake': return submissions.filter(item => item.type === 'vendor');
      case 'client-requests':
      case 'project-support': return submissions.flatMap(item=>{const service=serviceRows.find(r=>r.lead_id===item.id&&r.request_type===(activeInboxTab==='client-requests'?'client_request':'project_support'));return service?[{...item,status:(service.status==='resolved'?'closed':service.status==='responded'?'contacted':'in-review') as ContactSubmission['status'],priority:service.priority as ContactSubmission['priority'],assignedTo:service.owner_name}]:[];});
      default: return submissions;
    }
  }, [activeInboxTab, submissions, categoryView,serviceRows]);

  const inboxChannelOptions = [
    { value: 'all', label: language === 'id' ? 'Semua kanal' : 'All channels' },
    { value: 'inquiry', label: language === 'id' ? 'Inquiry klien' : 'Client inquiry' },
    { value: 'vendor', label: language === 'id' ? 'Vendor freelance' : 'Freelance vendor' },
    { value: 'newsletter', label: 'Newsletter' },
  ];
  const inboxOwnerOptions = useMemo(() => {
    const owners = Array.from(new Set<string>(submissions.map((item) => String(item.assignedTo || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b));
    return [
      { value: 'all', label: language === 'id' ? 'Semua PIC' : 'All owners' },
      { value: '__no_owner__', label: language === 'id' ? 'Belum ditugaskan' : 'Unassigned' },
      ...owners.map((owner) => ({ value: owner, label: owner })),
    ];
  }, [submissions, language]);

  const isMixedInboxTab = activeInboxTab === 'messages' || activeInboxTab === 'starred';
  const inboxStatusOptions = [
    { value: 'all', label: language === 'id' ? 'Semua Status' : 'All Status' },
    { value: 'new', label: 'Status: New' },
    { value: 'in-review', label: 'Status: In Review' },
    { value: 'contacted', label: 'Status: Contacted' },
    { value: 'closed', label: 'Status: Closed Deal' }
  ];

  useEffect(() => {
    setSelectedSubmission(null);
    setPage(1);
    setFilterStatus('all');
    setFilterPriority('all');
    setFilterOwner('all');
    setFilterChannel('all');
    setSearchQuery('');
    setViewMode(layoutFromUrl);
    setSort(savedView === 'action-needed' ? 'priority' : 'newest');
  }, [activeInboxTab, savedView]);

  useEffect(() => { setViewMode(layoutFromUrl); }, [layoutFromUrl]);

  // Keep selected submission in sync with store
  useEffect(() => {
    if (selectedSubmission) {
      const updated = submissions.find(s => s.id === selectedSubmission.id);
      if (updated) {
        setSelectedSubmission(updated);
        setInternalNoteDraft(updated.internalNotes || '');
      }
    }
  }, [submissions]);

  // When clicking a submission
  const handleSelectSubmission = (sub: ContactSubmission) => {
    setSelectedSubmission(sub);
    setInternalNoteDraft(sub.internalNotes || '');
    setDetailTab('brief');
  };

  const handleConvertToClient = async (submission: ContactSubmission) => {
    if (isUnavailableCategory) return;
    if (!canManageClients || (submission.type && submission.type !== 'inquiry') || convertingSubmissionId) return;
    setConvertingSubmissionId(submission.id);
    try {
      const result = await api.leads.convertToClient(submission.id);
      if (!result.success || !result.data?.client) {
        throw new Error(result.error || 'Lead could not be converted to a client.');
      }
      await refreshInbox();
      setSelectedSubmission((current) => current?.id === submission.id
        ? {
            ...current,
            status: 'closed',
            convertedClientId: result.data!.client.id,
            convertedAt: result.data!.lead?.convertedAt || new Date().toISOString(),
            conversionType: result.data!.created ? 'created-client' : 'linked-existing-client'
          }
        : current);
      setToastMessage({
        text: result.data.replayed
          ? (language === 'id' ? 'Lead ini sudah terhubung ke client.' : 'This lead is already linked to a client.')
          : result.data.created
            ? (language === 'id' ? 'Lead berhasil dikonversi menjadi client.' : 'Lead converted to a client.')
            : (language === 'id' ? 'Lead terhubung ke client yang sudah ada.' : 'Lead linked to an existing client.')
      });
      window.setTimeout(() => setToastMessage(null), 3500);
    } catch (error) {
      setToastMessage({
        text: error instanceof Error ? error.message : (language === 'id' ? 'Lead gagal dikonversi. Coba lagi.' : 'Lead could not be converted. Please retry.'),
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3500);
    } finally {
      setConvertingSubmissionId(null);
    }
  };

  // Status update
  const handleStatusChange = async (id: string, newStatus: ContactSubmission['status']) => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) {
      setToastMessage({ text: language === 'id' ? 'Anda tidak memiliki izin mengelola inbox.' : 'You do not have permission to manage the inbox.', tone: 'danger' });
      window.setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    setIsUpdating(true);
    try {
      const res = await api.leads.update(id, { status: newStatus });
      if (!res.success) throw new Error(res.error || 'Status update failed');
      await refreshInbox();
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Status lead gagal diperbarui. Periksa koneksi lalu coba lagi.'
          : 'Lead status could not be updated. Check your connection and try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setIsUpdating(false);
    }
  };

  // Priority update
  const handlePriorityChange = async (id: string, newPriority: ContactSubmission['priority']) => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) {
      setToastMessage({ text: language === 'id' ? 'Anda tidak memiliki izin mengelola inbox.' : 'You do not have permission to manage the inbox.', tone: 'danger' });
      window.setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    try {
      const res = await api.leads.update(id, { priority: newPriority });
      if (!res.success) throw new Error(res.error || 'Priority update failed');
      await refreshInbox();
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Prioritas lead gagal diperbarui. Coba lagi.'
          : 'Lead priority could not be updated. Please try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Assignee update
  const handleAssigneeChange = async (id: string, assignee: string) => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) {
      setToastMessage({ text: language === 'id' ? 'Anda tidak memiliki izin mengelola inbox.' : 'You do not have permission to manage the inbox.', tone: 'danger' });
      window.setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    try {
      const res = await api.leads.update(id, { assignedTo: assignee });
      if (!res.success) throw new Error(res.error || 'Assignee update failed');
      await refreshInbox();
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Assignee lead gagal diperbarui. Coba lagi.'
          : 'Lead assignee could not be updated. Please try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Star toggle
  const handleToggleStar = async (e: React.MouseEvent, id: string, currentStarred?: boolean) => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) {
      setToastMessage({ text: language === 'id' ? 'Anda tidak memiliki izin mengelola inbox.' : 'You do not have permission to manage the inbox.', tone: 'danger' });
      window.setTimeout(() => setToastMessage(null), 3000);
      return;
    }
    e.stopPropagation();
    try {
      const res = await api.leads.update(id, { starred: !currentStarred });
      if (!res.success) throw new Error(res.error || 'Star update failed');
      await refreshInbox();
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Status bintang gagal diperbarui. Coba lagi.'
          : 'Starred state could not be updated. Please try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    }
  };

  // Save internal notes
  const handleSaveInternalNote = async () => {
    if (isUnavailableCategory) return;
    if (!selectedSubmission || !canManageCrm) return;
    setIsSavingNote(true);
    try {
      const res = await api.leads.update(selectedSubmission.id, { internalNotes: internalNoteDraft });
      if (!res.success) throw new Error(res.error || 'Notes update failed');
      await refreshInbox();
      setToastMessage({
        text: language === 'id' ? 'Catatan internal agensi berhasil disimpan.' : 'Internal team notes saved successfully.'
      });
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Catatan internal gagal disimpan. Periksa koneksi lalu coba lagi.'
          : 'Internal notes could not be saved. Check your connection and try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setIsSavingNote(false);
    }
  };

  // Delete submission
  const handleDelete = async (id: string) => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) return;
    setConfirmAction({ type: 'delete', id });
  };

  const confirmDelete = async (id: string) => {
    if (confirmActionLoading) return;
    setConfirmActionLoading(true);
    try {
      const res = await api.leads.delete(id);
      if (!res.success) throw new Error(res.error || 'Delete failed');
      await refreshInbox();
      if (selectedSubmission?.id === id) setSelectedSubmission(null);
      setToastMessage({
        text: language === 'id' ? 'Pesan telah dihapus.' : 'Record deleted successfully.'
      });
      setTimeout(() => setToastMessage(null), 3000);
    } catch (err) {
      setToastMessage({
        text: language === 'id'
          ? 'Lead gagal dihapus. Coba lagi.'
          : 'The lead could not be deleted. Please try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setConfirmAction(null);
      setConfirmActionLoading(false);
    }
  };

  // Mark all new as the next triage stage for the active inbox.
  const handleMarkAllRead = async () => {
    if (isUnavailableCategory) return;
    if (!canManageCrm) return;
    const count = activeTabItems.filter((item) => item.status === 'new').length;
    if (count > 0) {
      setConfirmAction({
        type: 'mark-read',
        count,
        targetStatus: activeInboxTab === 'client' ? 'in-review' : undefined
      });
    }
  };

  const confirmMarkAllRead = async (count: number, targetStatus?: ContactSubmission['status']) => {
    if (confirmActionLoading) return;
    setConfirmActionLoading(true);
    try {
      const unread = activeTabItems.filter((item) => item.status === 'new');
      for (const item of unread) {
        const nextStatus = targetStatus || 'in-review';
        const res = await api.leads.update(item.id, { status: nextStatus });
        if (!res.success) throw new Error(res.error || 'Bulk status update failed');
      }
      await refreshInbox();
      setToastMessage({
        text: language === 'id'
          ? String(count) + (isMixedInboxTab ? ' record baru diproses.' : ' pesan ditandai telah ditinjau.')
          : String(count) + (isMixedInboxTab ? ' new records processed.' : ' messages marked as In Review.')
      });
      setTimeout(() => setToastMessage(null), 3000);
    } catch {
      setToastMessage({
        text: language === 'id' ? 'Pesan gagal diperbarui. Coba lagi.' : 'Records could not be updated. Please try again.',
        tone: 'danger'
      });
      window.setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setConfirmAction(null);
      setConfirmActionLoading(false);
    }
  };


  // Copy helper
  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Clean WhatsApp number
  const cleanPhoneForWhatsApp = (rawPhone?: string) => {
    if (!rawPhone) return '';
    let digits = rawPhone.replace(/\D/g, '');
    if (digits.startsWith('0')) digits = '62' + digits.substring(1);
    return digits;
  };

  // Relative timestamp calculation
  const formatRelativeTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
      if (diffSec < 60) return language === 'id' ? 'Baru saja' : 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ${language === 'id' ? 'lalu' : 'ago'}`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours}h ${language === 'id' ? 'lalu' : 'ago'}`;
      const diffDays = Math.floor(diffHours / 24);
      if (diffDays < 7) return `${diffDays}d ${language === 'id' ? 'lalu' : 'ago'}`;
      return d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', { month: 'short', day: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Metrics calculation
  const metrics = useMemo(() => ({
    total: activeTabItems.length,
    newCount: activeTabItems.filter((item) => item.status === 'new').length
  }), [activeTabItems]);

  // Filtering
  const filteredItems = useMemo(() => {
    return activeTabItems.filter(item => {
      const matchesStatus = filterStatus === 'all' || item.status === filterStatus;
      const matchesPriority = filterPriority === 'all' || (item.priority || 'normal') === filterPriority;
      const assignedOwner = String(item.assignedTo || '').trim();
      const matchesOwner = filterOwner === 'all' || (filterOwner === '__no_owner__' ? !assignedOwner : assignedOwner === filterOwner);
      const matchesChannel = filterChannel === 'all' || (item.type || 'inquiry') === filterChannel;
      const matchesStarred = savedView === 'starred' ? !!item.starred : true;
      const matchesUnread = savedView === 'unread' ? item.status === 'new' : true;
      const matchesTriage = savedView === 'unassigned' ? isInboxUnassigned(item) : savedView === 'action-needed' ? isInboxActionable(item) : true;

      const queryLower = searchQuery.toLowerCase().trim();
      const matchesSearch = !queryLower || (
        getSubmissionSlug(item).toLowerCase().includes(queryLower) ||
        (item.fullName || '').toLowerCase().includes(queryLower) ||
        (item.email || '').toLowerCase().includes(queryLower) ||
        (item.company || '').toLowerCase().includes(queryLower) ||
        (item.message || '').toLowerCase().includes(queryLower) ||
        (item.positionTitle || '').toLowerCase().includes(queryLower) ||
        (item.services || []).some(s => s.toLowerCase().includes(queryLower)) ||
        (item.source || '').toLowerCase().includes(queryLower) ||
        (item.specialty || '').toLowerCase().includes(queryLower)
      );

      return matchesStatus && matchesPriority && matchesOwner && matchesChannel && matchesStarred && matchesUnread && matchesTriage && matchesSearch && matchesDate(item.createdAt);
    });
  }, [activeTabItems, filterStatus, filterPriority, filterOwner, filterChannel, searchQuery, matchesDate, savedView]);

  const inboxListItems = useMemo(
    () => sortInboxMessages(filteredItems, sort),
    [filteredItems, sort]
  );


  const closeMessageSelection = () => {
    setSelectedSubmission(null);
    if (searchParams.has('message')) {
      const next = new URLSearchParams(searchParams);
      next.delete('message');
      setSearchParams(next, { replace:true });
    }
  };


  useEffect(() => {
    if (selectedSubmission && !filteredItems.some((item) => item.id === selectedSubmission.id)) setSelectedSubmission(null);
  }, [filteredItems]);

    const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const pagedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  useEffect(() => { setPage(1); }, [activeInboxTab, savedView, filterStatus, filterPriority, filterOwner, filterChannel, searchQuery, reportPeriodValue, reportPeriodEnabled, sort]);

  // Exact read-only handoff from Dashboard. The current role/category/filters
  // already constrain inboxListItems; never fall back to another message.
  useEffect(() => {
    if (!requestedMessageId) { consumedMessageRequest.current = null; return; }
    if (loading || loadError || isUnavailableCategory) return;
    const requestKey = categoryView + ':' + savedView + ':' + requestedMessageId;
    if (consumedMessageRequest.current === requestKey) return;
    consumedMessageRequest.current = requestKey;
    const selection = resolveInboxMessageSelection<ContactSubmission>(inboxListItems, requestedMessageId, pageSize);
    if (!selection) {
      setSelectedSubmission(null);
      setToastMessage({ text: language === 'id' ? 'Pesan tidak tersedia dalam daftar saat ini.' : 'The requested message is not available in this inbox scope.', tone:'danger' });
      return;
    }
    setPage(selection.page);
    handleSelectSubmission(selection.record);
  }, [requestedMessageId, loading, loadError, isUnavailableCategory, categoryView, savedView, inboxListItems, pageSize, language]);


  // Export CSV
  const handleExportCSV = () => {
    if (isUnavailableCategory) return;
    if (submissions.length === 0) return;
    const headers = ['ID', 'Slug', 'Date', 'Type', 'Status', 'Priority', 'Full Name', 'Email', 'Company', 'Phone', 'Services', 'Budget', 'Message', 'Source'];
    const rows = activeTabItems.map(s => [
      `"${s.id}"`,
      `"${getSubmissionSlug(s)}"`,
      `"${new Date(s.createdAt).toLocaleString()}"`,
      `"${s.type || 'inquiry'}"`,
      `"${s.status}"`,
      `"${s.priority || 'normal'}"`,
      `"${(s.fullName || '').replace(/"/g, '""')}"`,
      `"${s.email || ''}"`,
      `"${(s.company || '').replace(/"/g, '""')}"`,
      `"${s.phone || ''}"`,
      `"${(s.services || []).join(', ')}"`,
      `"${s.budget || ''}"`,
      `"${(s.message || '').replace(/"/g, '""')}"`,
      `"${s.source || ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', 'kapitech_' + ({ messages: 'all_messages', client: 'sales_inquiries', unread: 'unread_messages', starred: 'starred', 'client-requests': 'client_requests', 'project-support': 'project_support' }[activeInboxTab]) + '_' + new Date().toISOString().split('T')[0] + '.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <AdminPageShell featureSlug="inbox-module" className="ams-inbox-page ams-inbox-message-redesign">
      
      <AdminModuleHeader slug="inbox-header" variant="workspace" className="mb-0" title="Inbox"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency', 'Inbox', 'Messages', ...(categoryView === 'messages' ? [] : [INBOX_CATEGORY_CONTENT[categoryView].title])]} />}
        description="Conversations, creative briefs and technical requests."
        actions={<>
          <DashboardControl icon={<Mail size={14} />} onClick={() => setIsEmailModalOpen(true)}>Email alerts</DashboardControl>
        </>}
      />
      <InboxMessageNavigation category={categoryView} saved={savedView} table={viewMode === 'table'} sourceUnavailable={isUnavailableCategory} />
      {loadError && !isUnavailableCategory && (
        <div className="flex flex-col gap-3 rounded-card border border-warning/25 bg-warning/5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" role="alert" data-ams-slug="inbox-load-unavailable">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-fg">{language === 'id' ? 'Data Inbox tidak tersedia' : 'Inbox data unavailable'}</p>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              {loadError}{' '}{submissions.length > 0
                ? (language === 'id' ? 'Data terakhir yang berhasil dimuat tetap ditampilkan.' : 'The last successfully loaded records remain visible.')
                : (language === 'id' ? 'Jumlah dan status antrean belum bisa diverifikasi.' : 'Queue totals and empty states cannot be verified yet.')}
            </p>
          </div>
          <button type="button" onClick={() => void refreshInbox()} disabled={loading} aria-busy={loading || undefined} className="inline-flex min-h-9 items-center justify-center rounded-control border border-line bg-panel px-3 text-xs font-medium text-muted transition-colors hover:bg-bg hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60">{loading ? (language === 'id' ? 'Memuat…' : 'Retrying…') : (language === 'id' ? 'Coba lagi' : 'Retry')}</button>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div role="status" aria-live="polite" className={`p-3 sm:p-4 rounded-card text-xs font-sans flex items-start sm:items-center justify-between gap-2 animate-in fade-in duration-300 ${toastMessage.tone === 'danger' ? 'bg-danger/10 border border-danger/30 text-danger' : 'bg-success/10 border border-success/30 text-success'}`}>
          <div className="flex items-center gap-2.5">
            {toastMessage.tone === 'danger' ? <AlertCircle size={16} className="text-danger shrink-0" aria-hidden="true" /> : <Check size={16} className="text-success shrink-0" aria-hidden="true" />}
            <span>{toastMessage.text}</span>
          </div>
          {toastMessage.link && (
            <Link
              to={toastMessage.link}
              className="px-3 py-1 rounded-control bg-success text-bg font-medium hover:bg-success/90 transition-colors flex items-center gap-1 shrink-0 ml-3"
            >
              <span>{toastMessage.linkText || 'Open'}</span>
              <ExternalLink size={11} />
            </Link>
          )}
        </div>
      )}

      {!isUnavailableCategory && <InboxMessageToolbar
        sort={sort} onSort={setSort}
          search={searchQuery} onSearch={setSearchQuery}
        status={filterStatus} onStatus={setFilterStatus} statuses={inboxStatusOptions}
        priority={filterPriority} onPriority={setFilterPriority}
        owner={filterOwner} onOwner={setFilterOwner} owners={inboxOwnerOptions}
        channel={filterChannel} onChannel={setFilterChannel} channels={inboxChannelOptions}
        table={viewMode === 'table'} onView={(table) => {
          const next = new URLSearchParams(searchParams);
          if (table) next.set('layout', 'table'); else next.delete('layout');
          next.delete('message');
          setSelectedSubmission(null);
          setViewMode(table ? 'table' : 'split');
          setSearchParams(next);
        }}
        canManage={canManageCrm && !isUnavailableCategory}
        busy={isUpdating || confirmActionLoading} newCount={metrics.newCount}
        canExport={activeTabItems.length > 0 && !loadError && !isUnavailableCategory}
        onReset={() => { clearInboxPeriod(); setSearchQuery(''); setFilterStatus('all'); setFilterPriority('all'); setFilterOwner('all'); setFilterChannel('all'); setPage(1); }}
        onExport={handleExportCSV} onProcess={handleMarkAllRead}
      />}
      {/* 4. MAIN CONTENT VIEW: SPLIT VIEW vs TABLE VIEW */}
      {/* ------------------------------------------------------------- */}
      <MessageWorkspace
          items={inboxListItems}
          reviewScopeKey={JSON.stringify([categoryView, savedView, filterStatus, filterPriority, filterOwner, filterChannel, searchQuery, reportPeriodValue, reportPeriodEnabled, sort])}
          selected={selectedSubmission}
          loading={(loading||isServiceCategory&&serviceSource==='loading')&&!isUnavailableCategory}
          unavailable={Boolean(loadError) && submissions.length === 0 && !isUnavailableCategory}
          sourceEmpty={activeTabItems.length === 0}
          language={language}
          category={categoryView}
          sort={sort}
          canOpenVendors={canOpenVendors}
          sourceUnavailable={isUnavailableCategory}
          whatsAppHref={selectedSubmission?.phone ? `https://wa.me/${cleanPhoneForWhatsApp(selectedSubmission.phone)}` : undefined}
          table={viewMode === 'table'}
          commercial={activeInboxTab === 'client'}
          page={page} pageSize={pageSize} onPage={setPage} onPageSize={setPageSize}
          onSelect={handleSelectSubmission}
          onBack={closeMessageSelection}
          onReset={() => { clearInboxPeriod(); setSearchQuery(''); setFilterStatus('all'); setFilterPriority('all'); setFilterOwner('all'); setFilterChannel('all'); setPage(1); if (savedView !== 'all') { const next = new URLSearchParams(searchParams); next.set('view', categoryView); next.delete('saved'); setSearchParams(next); } }}
          onRetry={() => void refreshInbox()}
          onStar={handleToggleStar}
          canManage={canManageCrm && !isUnavailableCategory}
          canConvert={canManageClients && !isUnavailableCategory && !serviceRows.some(row=>row.lead_id===selectedSubmission?.id)}
          converting={Boolean(convertingSubmissionId)}
          onConvert={() => selectedSubmission && void handleConvertToClient(selectedSubmission)}
          onDelete={() => selectedSubmission && void handleDelete(selectedSubmission.id)}
          onTemplates={() => setIsCannedModalOpen(true)}
          note={internalNoteDraft} onNote={setInternalNoteDraft}
          savingNote={isSavingNote} onSaveNote={handleSaveInternalNote}
          serviceLinked={Boolean(serviceRows.some(row=>row.lead_id===selectedSubmission?.id))}
          serviceControl={selectedSubmission&&(!selectedSubmission.type||selectedSubmission.type==='inquiry')&&serviceSource==='available'&&<InboxServiceControl submission={selectedSubmission} record={serviceRows.find(row=>row.lead_id===selectedSubmission.id)} canManage={canManageCrm} onRefresh={()=>void refreshInbox()}/>}
          statusControl={selectedSubmission && serviceRows.some(r=>r.lead_id===selectedSubmission.id)?<span className="text-xs font-medium">{serviceRows.find(r=>r.lead_id===selectedSubmission.id)?.status}</span>:selectedSubmission && <CustomSelect stable aria-label="Message status" disabled={isUpdating || !canManageCrm || isUnavailableCategory} value={selectedSubmission.status} onChange={(value) => handleStatusChange(selectedSubmission.id, value as ContactSubmission['status'])} options={inboxStatusOptions.filter((option) => option.value !== 'all').map((option) => ({ ...option, label: option.value==='closed' && selectedSubmission.type && selectedSubmission.type!=='inquiry' ? 'Closed' : option.label.replace(/^Status: /, '') }))} />}
          priorityControl={selectedSubmission && serviceRows.some(r=>r.lead_id===selectedSubmission.id)?<span className="text-xs font-medium">{serviceRows.find(r=>r.lead_id===selectedSubmission.id)?.priority}</span>:selectedSubmission && <CustomSelect stable aria-label="Message priority" disabled={!canManageCrm || isUnavailableCategory} value={selectedSubmission.priority || 'normal'} onChange={(value) => handlePriorityChange(selectedSubmission.id, value as ContactSubmission['priority'])} options={[{ value: 'urgent', label: 'Urgent' }, { value: 'high', label: 'High' }, { value: 'normal', label: 'Normal' }, { value: 'low', label: 'Low' }]} />}
          ownerControl={selectedSubmission && serviceRows.some(r=>r.lead_id===selectedSubmission.id)?<span className="text-xs font-medium">{serviceRows.find(r=>r.lead_id===selectedSubmission.id)?.owner_name}</span>:selectedSubmission && <CustomSelect stable aria-label="Message owner" disabled={!canManageCrm || isUnavailableCategory} value={selectedSubmission.assignedTo || ''} onChange={(value) => handleAssigneeChange(selectedSubmission.id, value)} options={[{ value: '', label: 'Unassigned' }, ...inboxOwnerOptions.filter((option) => !['all', '__no_owner__'].includes(option.value)), ...Array.from(new Set([...directoryOwners, getAdminSession()?.user?.profileDisplayName || getAdminSession()?.user?.username || ''].filter(Boolean))).filter(owner=>!inboxOwnerOptions.some(option=>option.value===owner)).map(owner=>({value:owner,label:owner}))]} />}
        />
      {/* ------------------------------------------------------------- */}
      {/* 5. MODALS & DIALOGS */}
      {/* ------------------------------------------------------------- */}
      
      {/* Shared confirmation dialog */}
      <Modal slug="inbox-modal"
        open={Boolean(confirmAction)}
        onClose={() => { if (!confirmActionLoading) setConfirmAction(null); }}
        busy={confirmActionLoading}
        title={confirmAction?.type === 'delete'
          ? (language === 'id' ? 'Hapus pesan?' : 'Delete message?')
          : isMixedInboxTab
              ? (language === 'id' ? 'Proses record baru?' : 'Process new records?')
              : (language === 'id' ? 'Tandai pesan sebagai ditinjau?' : 'Mark messages as reviewed?')}
        description={confirmAction?.type === 'delete'
          ? (language === 'id' ? 'Tindakan ini menghapus data inbox secara permanen dan tidak dapat dibatalkan.' : 'This permanently removes the inbox record and cannot be undone.')
          : isMixedInboxTab
              ? (language === 'id'
                ? `Sebanyak ${confirmAction?.count ?? 0} record baru dalam kategori dasar akan diproses. Tampilan tersimpan, pencarian, dan filter tidak membatasi tindakan ini.`
                : `${confirmAction?.count ?? 0} new records in the base category will be moved to In Review. Saved view, search and filters do not limit this action.`)
              : (language === 'id'
                ? `Sebanyak ${confirmAction?.count ?? 0} pesan baru dalam kategori dasar akan diubah menjadi In Review. Tampilan tersimpan, pencarian, dan filter tidak membatasi tindakan ini.`
                : `${confirmAction?.count ?? 0} new messages in the base category will be moved to In Review. Saved view, search and filters do not limit this action.`)}
        footer={(
          <>
            <button type="button" onClick={() => setConfirmAction(null)} disabled={confirmActionLoading} className="min-h-10 rounded-control border border-line bg-panel px-4 text-xs font-medium text-muted hover:bg-bg hover:text-fg disabled:cursor-not-allowed disabled:opacity-50">Cancel</button>
            <button
              type="button"
              disabled={confirmActionLoading}
              aria-busy={confirmActionLoading || undefined}
              onClick={() => confirmAction?.type === 'delete' && confirmAction.id
                ? void confirmDelete(confirmAction.id)
                : confirmAction?.count
                  ? void confirmMarkAllRead(confirmAction.count, confirmAction.targetStatus)
                  : setConfirmAction(null)}
              className={`min-h-10 rounded-control px-4 text-xs font-semibold text-white ${confirmAction?.type === 'delete' ? 'bg-danger hover:bg-danger/90' : 'bg-accent hover:bg-accent/90'}`}
            >
              {confirmActionLoading
                ? (language === 'id' ? 'Memproses...' : 'Processing...')
                : confirmAction?.type === 'delete'
                  ? (language === 'id' ? 'Hapus Permanen' : 'Delete Permanently')
                  : isMixedInboxTab
                      ? (language === 'id' ? 'Proses Record' : 'Process Records')
                      : (language === 'id' ? 'Tandai In Review' : 'Mark In Review')}
            </button>
          </>
        )}
      />

      {/* Canned Responses Template Modal */}
      {selectedSubmission && (
        <CannedResponsesModal
          isOpen={isCannedModalOpen}
          onClose={() => setIsCannedModalOpen(false)}
          submission={selectedSubmission}
        />
      )}

      {/* Email Forwarding Guide Modal */}
      <EmailForwardingGuideModal
        isOpen={isEmailModalOpen}
        onClose={() => setIsEmailModalOpen(false)}
        adminEmail="kapitechagency@gmail.com"
      />

    </AdminPageShell>
  );
};

export default AdminInbox;
