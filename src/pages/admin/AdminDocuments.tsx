import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  LockKeyhole,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../../lib/apiClient';
import { hasAdminPermission } from '../../lib/adminAuth';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Drawer } from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/Button';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { DashboardControl, DashboardFilterGroup } from '../../components/admin/DashboardControls';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import {
  AdminModuleHeader,
  AdminModuleNotice,
  AdminWorkspaceBreadcrumb,
  AdminPageShell,
  AdminPanel,
  AdminStatusBadge,
  AdminTablePagination,
} from '../../components/admin/AdminModulePrimitives';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  documentLibrarySearchText,
  hasCanonicalDocumentLink,
  matchesDocumentRelatedContext,
  normalizeDocumentRelatedContext,
} from '../../lib/documentLibrarySearch';

interface DocumentItem {
  id: string;
  name?: string;
  title?: string;
  description?: string;
  category?: string;
  department?: string;
  type?: string;
  fileType?: string;
  size?: string | number;
  fileSize?: number;
  sizeBytes?: number;
  url?: string;
  downloadUrl?: string;
  mimeType?: string;
  status?: 'pending_upload' | 'ready' | 'external_link';
  sourceType?: 'private_file' | 'external_link';
  owner?: string;
  uploadedBy?: string;
  uploadedDate?: string;
  uploadedAt?: string;
  updatedAt?: string;
  relatedEntity?: string;
  relatedId?: string;
  accessLevel?: string;
  tags?: string[];
}

type SortKey = 'name' | 'category' | 'size' | 'updated' | 'status';
type DocumentStatusFilter = 'all' | 'ready' | 'pending';
type RelatedRecordFilter = 'all' | 'linked' | 'unlinked';
type TabKey = 'all' | 'project-client' | 'sops' | 'legal' | 'finance' | 'hr' | 'infra';

const DOCUMENT_TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'all', label: 'All files' },
  { key: 'project-client', label: 'Project & Client Files' },
  { key: 'sops', label: 'SOPs & Policies' },
  { key: 'legal', label: 'Legal & Corporate' },
  { key: 'finance', label: 'Finance & Tax' },
  { key: 'hr', label: 'HR & People' },
  { key: 'infra', label: 'Security & Infrastructure' },
];


const DOCUMENT_SCOPE: Record<TabKey, {description: string; empty: string; category: string}> = {
  all: {description:'Secure internal repository for agency operations and delivery documents.',empty:'Store project briefs, deliverables, agreements, SOPs, finance and technical records in the private vault.',category:''},
  'project-client': {description:'Client briefs, project files, creative deliverables and technical handover records.',empty:'Store briefs, signed project references, creative deliverables and IT handover documents. Link the owning client or project when applicable.',category:'Deliverable'},
  sops: {description:'Operating procedures, process guides, and internal reference documents.',empty:'Store agency workflows, SOPs, team handbooks and approved process guides.',category:'SOP & Guides'},
  legal: {description:'Corporate records, signed agreements, and legal documentation.',empty:'Store agreements, NDAs, corporate records and legal evidence in the private vault.',category:'Legal & Corporate'},
  finance: {description:'Finance, invoice, accounting, and tax documents.',empty:'Store invoice documents, tax evidence and accounting references without duplicating finance records.',category:'Finance & Tax'},
  hr: {description:'HR policies, personnel records, and people-operations documents.',empty:'Store authorized HR and people-operations records. Only authorized users should access them.',category:'HR & People'},
  infra: {description:'Security, infrastructure, and access-control documentation.',empty:'Store authorized infrastructure documentation, runbooks and security policies. Keep credentials in the approved secure store.',category:'Security & Keys'},
};
const DOCUMENT_UPLOAD_CATEGORIES = ['Contract','Proposal','Invoice','Deliverable','Compliance','SOP & Guides','Legal & Corporate','Finance & Tax','HR & People','Security & Keys'];

const PAGE_SIZES = [10, 25, 50];
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const ACCEPTED_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip';

const titleOf = (doc: DocumentItem) => String(doc.name || doc.title || 'Untitled document');
const ownerOf = (doc: DocumentItem) => String(doc.owner || doc.uploadedBy || 'Not recorded');
const categoryOf = (doc: DocumentItem) => String(doc.category || 'General');
const readyOf = (doc: DocumentItem) => doc.status === 'ready' || doc.sourceType === 'external_link';
const searchTextOf = (doc: DocumentItem) => [
  titleOf(doc), doc.description, doc.category, doc.department, doc.relatedEntity,
  doc.accessLevel, doc.type, doc.fileType, ...(doc.tags || [])
].filter(Boolean).join(' ').toLowerCase();

const sizeBytesOf = (doc: DocumentItem) => {
  if (typeof doc.fileSize === 'number') return doc.fileSize;
  if (typeof doc.sizeBytes === 'number') return doc.sizeBytes;
  const raw = String(doc.size || '').trim().replace(',', '.');
  const match = raw.match(/^([0-9.]+)\s*(B|KB|MB|GB)?$/i);
  if (!match) return 0;
  const n = Number(match[1]);
  const unit = (match[2] || 'B').toUpperCase();
  return n * ({ B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }[unit] || 1);
};

const formatBytes = (bytes: number) => {
  if (!bytes) return '0 B';
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(1) + ' GB';
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(1) + ' MB';
  if (bytes >= 1024) return Math.round(bytes / 1024) + ' KB';
  return Math.round(bytes) + ' B';
};

const displayedSizeOf = (doc: DocumentItem) => {
  const size = sizeBytesOf(doc);
  const recorded = typeof doc.fileSize === 'number' || typeof doc.sizeBytes === 'number' || /^[0-9.]+\s*(B|KB|MB|GB)?$/i.test(String(doc.size ?? '').trim().replace(',', '.'));
  return recorded && Number.isFinite(size) && size>=0 ? formatBytes(size) : 'Not recorded';
};

const dateOf = (doc: DocumentItem) => {
  const raw = doc.updatedAt || doc.uploadedAt || doc.uploadedDate;
  if (!raw) return 'Not recorded';
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? String(raw) : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

const typeOf = (doc: DocumentItem) => {
  const direct = String(doc.type || doc.fileType || '').trim();
  if (direct) return direct.toUpperCase();
  const name = titleOf(doc);
  const ext = name.includes('.') ? name.split('.').pop() : undefined;
  return ext ? ext.toUpperCase() : 'FILE';
};


const matchesTab = (doc: DocumentItem, tab: TabKey) => {
  if (tab === 'all') return true;
  const text = searchTextOf(doc);
  if (tab === 'project-client') return /project|client|deliverable|brief|case study/.test(text);
  if (tab === 'sops') return /sop|policy|guide|handbook|procedure|manual/.test(text);
  if (tab === 'legal') return /legal|contract|charter|corporate|agreement|nda/.test(text);
  if (tab === 'finance') return /finance|financial|tax|invoice|audit|accounting/.test(text);
  if (tab === 'hr') return /\bhr\b|people|human|employee|culture|talent/.test(text);
  return /security|key|credential|infra|engineering|devops|access/.test(text);
};

const docIcon = (doc: DocumentItem) => {
  const type = typeOf(doc);
  if (type.includes('XLS') || type.includes('CSV')) return <FileSpreadsheet size={16} />;
  if (type.includes('ZIP')) return <FileCode2 size={16} />;
  if (/security|key|credential/i.test(searchTextOf(doc))) return <LockKeyhole size={16} />;
  return <FileText size={16} />;
};

const categoryTone = (doc: DocumentItem) => {
  const text = searchTextOf(doc);
  if (/security|key|credential|infra|engineering|devops/.test(text)) return 'border-warning/25 bg-warning/10 text-warning';
  if (/finance|financial|tax|invoice|accounting|audit/.test(text)) return 'border-success/25 bg-success/10 text-success';
  if (/legal|contract|charter|corporate|agreement|nda/.test(text)) return 'border-accent/25 bg-accent/10 text-accent-text';
  if (/sop|policy|guide|handbook|procedure|manual/.test(text)) return 'border-info/25 bg-info/10 text-info';
  return 'border-line bg-bg text-muted';
};

const statusTone = (doc: DocumentItem) => readyOf(doc)
  ? 'border-success/25 bg-success/10 text-success'
  : 'border-warning/25 bg-warning/10 text-warning';

const statusLabel = (doc: DocumentItem) => readyOf(doc) ? 'Ready' : 'Pending';

export const AdminDocuments: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const canManageDocuments =
    hasAdminPermission('canManageProjects') ||
    hasAdminPermission('canManageCrm') ||
    hasAdminPermission('canAccessServerAndApi');

  const requestedTab = searchParams.get('documents') || 'all';
  const hasDocumentCategoryParam = searchParams.has('documents');
  const isSupportedDocumentCategory = DOCUMENT_TABS.some((tab) => tab.key === requestedTab);
  const activeTab: TabKey = isSupportedDocumentCategory ? requestedTab as TabKey : 'all';
  const hasRelatedContextParams = searchParams.has('relatedEntity') || searchParams.has('relatedId');
  const relatedContext = normalizeDocumentRelatedContext(
    searchParams.get('relatedEntity'),
    searchParams.get('relatedId'),
  );
  const relatedContextEntity = relatedContext?.entity || '';
  const relatedContextId = relatedContext?.id || '';

  useEffect(() => {
    if (!hasDocumentCategoryParam || isSupportedDocumentCategory) return;
    const canonicalParams = new URLSearchParams(searchParams);
    canonicalParams.delete('documents');
    setSearchParams(canonicalParams, { replace: true });
  }, [hasDocumentCategoryParam, isSupportedDocumentCategory, searchParams, setSearchParams]);

  useEffect(() => {
    if (!hasRelatedContextParams || relatedContext) return;
    const canonicalParams = new URLSearchParams(searchParams);
    canonicalParams.delete('relatedEntity');
    canonicalParams.delete('relatedId');
    setSearchParams(canonicalParams, { replace: true });
  }, [hasRelatedContextParams, Boolean(relatedContext), searchParams, setSearchParams]);

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DocumentStatusFilter>('all');
  const [relatedRecordFilter, setRelatedRecordFilter] = useState<RelatedRecordFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('updated');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [notice, setNotice] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState('');
  const [uploadRelatedType, setUploadRelatedType] = useState('General');
  const [uploadRelatedId, setUploadRelatedId] = useState('');
  const [relatedClients, setRelatedClients] = useState<Array<{ id: string; name: string }>>([]);
  const [relatedProjects, setRelatedProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [relatedClientsError, setRelatedClientsError] = useState<string | null>(null);
  const [relatedProjectsError, setRelatedProjectsError] = useState<string | null>(null);
  const [relatedClientsLoading, setRelatedClientsLoading] = useState(false);
  const [relatedProjectsLoading, setRelatedProjectsLoading] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  const [uploadDragActive, setUploadDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedDocument, setSelectedDocument] = useState<DocumentItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const categoryBarRef = useRef<HTMLDivElement>(null);
  const uploadDrawerInputRef = useRef<HTMLInputElement>(null);

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const loadDocuments = async () => {
    setIsLoading(true);
    setLoadError(null);

    const requestDocuments = async () => {
      const response = await api.documents.getAll();
      if (!response.success) {
        throw {
          status: response.status,
          message: response.error || 'The document service could not be reached.'
        };
      }

      const payload = response.data as { documents?: unknown } | undefined;
      if (!Array.isArray(payload?.documents)) throw { message: 'The document source returned an incomplete response. Retry before confirming an empty library.' };
      return payload.documents as DocumentItem[];
    };

    try {
      const loaded = await requestDocuments();
      setDocuments(loaded);
    } catch (firstError: any) {
      let hadAccessFailure = firstError?.status === 401 || firstError?.status === 403;
      // Retry transient server/auth races once before showing the module error state.
      // A 401 can occur briefly while the authenticated session cookie is being
      // restored after navigation or a fresh login.
      if (firstError?.status === 401 || firstError?.status === 502 || firstError?.status === 503) {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        try {
          const loaded = await requestDocuments();
          setDocuments(loaded);
          return;
        } catch (retryError: any) {
          hadAccessFailure = hadAccessFailure || retryError?.status === 401 || retryError?.status === 403;
          firstError = retryError;
        }
      }

      // Retain last-known-good rows for transient service failures, but never keep displaying
      // private records after the session or authorization check has failed.
      if (hadAccessFailure) {
        setDocuments([]);
        setSelectedDocument(null);
        setDeleteTarget(null);
      }

      if (firstError?.status === 401) {
        setLoadError('Your AMS session has expired. Please sign in again and retry.');
      } else if (firstError?.status === 403) {
        setLoadError('You do not have permission to access the document vault.');
      } else if (firstError?.message) {
        setLoadError(firstError.message);
      } else {
        setLoadError('Documents could not be loaded. Please retry.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadDocuments();
  }, []);

  useEffect(() => {
    let mounted = true;
    setRelatedClientsLoading(true);
    setRelatedProjectsLoading(true);
    void Promise.all([api.clients.getAll(), api.projects.getAll()]).then(([clientRes, projectRes]) => {
      if (!mounted) return;
      if (clientRes.success && Array.isArray(clientRes.data?.clients)) {
        setRelatedClients((clientRes.data.clients as Array<Record<string, unknown>>).map((client) => ({
          id: String(client.id || ''),
          name: String(client.company || client.companyName || client.name || client.clientName || client.id || 'Unnamed client'),
        })).filter((client) => client.id));
        setRelatedClientsError(null);
      } else {
        setRelatedClients([]);
        setRelatedClientsError(clientRes.error || 'Client records are unavailable for linking.');
      }
      if (projectRes.success && Array.isArray(projectRes.data?.projects)) {
        setRelatedProjects((projectRes.data.projects as Array<Record<string, unknown>>).map((project) => ({
          id: String(project.id || ''),
          name: String(project.name || project.title || project.id || 'Unnamed project'),
        })).filter((project) => project.id));
        setRelatedProjectsError(null);
      } else {
        setRelatedProjects([]);
        setRelatedProjectsError(projectRes.error || 'Project records are unavailable for linking.');
      }
    }).catch((error) => {
      if (!mounted) return;
      const message = error instanceof Error ? error.message : 'Related records could not be loaded.';
      setRelatedClients([]);
      setRelatedProjects([]);
      setRelatedClientsError(message);
      setRelatedProjectsError(message);
    }).finally(() => {
      if (mounted) {
        setRelatedClientsLoading(false);
        setRelatedProjectsLoading(false);
      }
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [activeTab, searchQuery, statusFilter, relatedRecordFilter, pageSize, relatedContextEntity, relatedContextId]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const items = documents.filter((doc) => {
      const hasLinkedRecord = hasCanonicalDocumentLink(doc);
      const searchableText = documentLibrarySearchText(doc, relatedClients, relatedProjects);
      return matchesTab(doc, activeTab) &&
        (!q || searchableText.includes(q)) &&
        matchesDocumentRelatedContext(doc, relatedContext) &&
        (statusFilter === 'all' || (statusFilter === 'ready' ? readyOf(doc) : !readyOf(doc))) &&
        (relatedRecordFilter === 'all' || (relatedRecordFilter === 'linked' ? hasLinkedRecord : !hasLinkedRecord));
    });

    return items.sort((a, b) => {
      let comparison = 0;
      if (sortKey === 'name') comparison = titleOf(a).localeCompare(titleOf(b));
      if (sortKey === 'category') comparison = categoryOf(a).localeCompare(categoryOf(b));
      if (sortKey === 'size') comparison = sizeBytesOf(a) - sizeBytesOf(b);
      if (sortKey === 'status') comparison = statusLabel(a).localeCompare(statusLabel(b));
      if (sortKey === 'updated') {
        comparison = new Date(a.updatedAt || a.uploadedAt || a.uploadedDate || 0).getTime()
          - new Date(b.updatedAt || b.uploadedAt || b.uploadedDate || 0).getTime();
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [documents, activeTab, searchQuery, statusFilter, relatedRecordFilter, sortKey, sortDirection, relatedClients, relatedProjects, relatedContextEntity, relatedContextId]);

  const totalPages = Math.max(1, Math.ceil(filteredDocuments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDocuments = filteredDocuments.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setRelatedRecordFilter('all');
    const next = new URLSearchParams(searchParams);
    next.delete('documents');
    next.delete('relatedEntity');
    next.delete('relatedId');
    setSearchParams(next);
    setPage(1);
  };

  const changeSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((current) => current === 'asc' ? 'desc' : 'asc');
      return;
    }
    setSortKey(key);
    setSortDirection(key === 'size' || key === 'updated' ? 'desc' : 'asc');
  };

  const handleDownload = (doc: DocumentItem) => {
    const url = doc.downloadUrl || doc.url;
    if (!url) {
      notify('This document has no downloadable file yet.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const validateFile = (file: File | null) => {
    if (!file) return 'Select a document file first.';
    if (file.size <= 0 || file.size > MAX_FILE_SIZE) return 'File size must be between 1 byte and 25 MB.';
    return null;
  };

  const pickFile = (file: File | null) => {
    setUploadFile(file);
    const error = validateFile(file);
    if (error) notify(error);
  };

  const cleanupIncompleteDocument = async (id: string): Promise<{ confirmed: boolean; error?: string }> => {
    try {
      const response = await api.documents.delete(id);
      return response.success
        ? { confirmed: true }
        : { confirmed: false, error: response.error || 'The temporary document record could not be removed.' };
    } catch (error) {
      return {
        confirmed: false,
        error: error instanceof Error ? error.message : 'The temporary document record could not be removed.'
      };
    }
  };

  const relatedRecords = uploadRelatedType === 'Client' ? relatedClients : uploadRelatedType === 'Project' ? relatedProjects : [];
  const relatedRecordLoading = uploadRelatedType === 'Client' ? relatedClientsLoading : uploadRelatedType === 'Project' ? relatedProjectsLoading : false;
  const relatedRecordError = uploadRelatedType === 'Client' ? relatedClientsError : uploadRelatedType === 'Project' ? relatedProjectsError : null;
  const relatedHref = (doc: DocumentItem) => {
    const relatedId = String(doc.relatedId || '').trim();
    if (!relatedId) return null;

    if (doc.relatedEntity === 'Client') {
      const linkedClient = relatedClients.find((record) => record.id === relatedId);
      return linkedClient
        ? '/admin/clients/all-clients?client=' + encodeURIComponent(relatedId)
        : null;
    }

    if (doc.relatedEntity === 'Project') {
      const linkedProject = relatedProjects.find((record) => record.id === relatedId);
      return linkedProject
        ? '/admin/projects?project=' + encodeURIComponent(relatedId)
        : null;
    }

    return null;
  };
  const relatedContextName = relatedContextEntity === 'Client'
    ? relatedClients.find((record) => record.id === relatedContextId)?.name
    : relatedContextEntity === 'Project'
      ? relatedProjects.find((record) => record.id === relatedContextId)?.name
      : null;
  const relatedContextCaption = relatedContext
    ? `Showing documents linked to ${relatedContextName || relatedContextEntity + ' record ' + relatedContextId}. The filter uses the canonical record ID.`
    : null;

  const relatedLabel = (doc: DocumentItem) => {
    if (!doc.relatedId || !['Client', 'Project'].includes(String(doc.relatedEntity || ''))) return doc.relatedEntity || doc.department || 'Internal';
    const records = doc.relatedEntity === 'Client' ? relatedClients : relatedProjects;
    const linked = records.find((record) => record.id === doc.relatedId);
    return linked ? linked.name : `${doc.relatedEntity} record · ${doc.relatedId}`;
  };

  const saveUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageDocuments) return;
    if (uploading) return;
    if (!uploadTitle.trim()) {
      notify('Enter a document title.');
      return;
    }
    if (!DOCUMENT_UPLOAD_CATEGORIES.includes(uploadCategory)) {
      notify('Choose a document category.');
      return;
    }
    if (uploadRelatedType !== 'General' && (!uploadRelatedId || !relatedRecords.some((record) => record.id === uploadRelatedId))) {
      notify(relatedRecordError || 'Select an existing client or project record before uploading.');
      return;
    }
    const fileError = validateFile(uploadFile);
    if (fileError || !uploadFile) {
      if (fileError) notify(fileError);
      return;
    }

    setUploading(true);
    let createdId = '';
    let createAttempted = false;
    let uploadAttempted = false;
    try {
      createAttempted = true;
      const created = await api.documents.create({
        name: uploadTitle.trim(),
        title: uploadTitle.trim(),
        category: uploadCategory,
        type: (uploadFile.name.split('.').pop() || 'FILE').toUpperCase().slice(0, 40),
        mimeType: uploadFile.type || 'application/octet-stream',
        size: formatBytes(uploadFile.size),
        sizeBytes: uploadFile.size,
        relatedEntity: uploadRelatedType,
        relatedId: uploadRelatedType === 'General' ? '' : uploadRelatedId,
      });

      if (!created.success || !created.data?.document) {
        const createOutcomeUnknown = created.status === undefined || created.status >= 500;
        if (createOutcomeUnknown) {
          await loadDocuments();
          notify((created.error || 'The document record could not be confirmed.')
            + ' The record may already exist. Inspect the refreshed vault before retrying the upload.');
        } else {
          notify(created.error || 'Document could not be created.');
        }
        return;
      }

      createdId = String(created.data.document.id);
      uploadAttempted = true;
      const uploaded = await api.documents.uploadContent(createdId, uploadFile);
      if (!uploaded.success || !uploaded.data?.document) {
        // No HTTP response (timeout/network interruption) or a server error can mean
        // the storage write completed but its response did not reach this client.
        // Do not delete a possibly completed document: DELETE also removes its object.
        const uploadOutcomeUnknown = uploaded.status === undefined || uploaded.status >= 500;
        if (uploadOutcomeUnknown) {
          await loadDocuments();
          notify((uploaded.error || 'The upload result could not be confirmed.')
            + ' The file may already be stored. Inspect the refreshed vault before retrying; do not upload it again until its status is clear.');
          return;
        }

        const cleanup = await cleanupIncompleteDocument(createdId);
        if (!cleanup.confirmed) {
          await loadDocuments();
          notify((uploaded.error || 'The file could not be stored in the vault.') + ' Temporary record cleanup could not be confirmed. The vault was refreshed; inspect the document list before retrying.');
        } else {
          notify(uploaded.error || 'The file could not be stored in the vault.');
        }
        return;
      }

      setDocuments((current) => [uploaded.data.document, ...current]);
      setUploadOpen(false);
      setUploadTitle('');
      setUploadCategory('');
      setUploadRelatedType('General');
      setUploadRelatedId('');
      setUploadFile(null);
      setInputKey((current) => current + 1);
      notify('Document stored in the private vault.');
    } catch {
      if (uploadAttempted && createdId) {
        // The request may have reached storage even when its response was lost.
        // Never delete a possibly completed upload from an ambiguous transport failure.
        await loadDocuments();
        notify('The upload result could not be confirmed. The file may already be stored. Inspect the refreshed vault before retrying; do not upload it again until its status is clear.');
      } else if (createAttempted && !createdId) {
        // A timed-out create may have persisted a pending record without returning its ID.
        // Refresh the vault and do not issue an automatic duplicate create.
        await loadDocuments();
        notify('The document record creation result could not be confirmed. Inspect the refreshed vault before retrying; the record may already exist.');
      } else {
        const cleanup = createdId
          ? await cleanupIncompleteDocument(createdId)
          : { confirmed: true };
        if (!cleanup.confirmed) {
          await loadDocuments();
          notify('The document upload failed, and temporary record cleanup could not be confirmed. The vault was refreshed; inspect the document list before retrying.');
        } else {
          notify('The document upload failed. Check the file and try again.');
        }
      }
    } finally {
      setUploading(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || !canManageDocuments) return;
    setDeleteLoading(true);
    try {
      const response = await api.documents.delete(deleteTarget.id);
      if (!response.success) {
        notify(response.error || 'Document could not be deleted.');
        return;
      }
      setDocuments((current) => current.filter((doc) => doc.id !== deleteTarget.id));
      setDeleteTarget(null);
      setSelectedDocument(null);
      notify('Document deleted.');
    } catch {
      notify('Document could not be deleted. Check your session and try again.');
    } finally {
      setDeleteLoading(false);
    }
  };

  const activeFilterCount = [
    searchQuery,
    activeTab !== 'all' ? activeTab : '',
    statusFilter !== 'all' ? statusFilter : '',
    relatedRecordFilter !== 'all' ? relatedRecordFilter : '',
    relatedContextId,
  ].filter(Boolean).length;
  const tabLabel = DOCUMENT_TABS.find((tab) => tab.key === activeTab)?.label || 'All files';
  const confirmedVaultEmpty = !isLoading && !loadError && documents.length===0;
  const scopeInfo = DOCUMENT_SCOPE[activeTab];
  React.useLayoutEffect(() => {
    const bar = categoryBarRef.current;
    const selected = bar?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!bar || !selected) return;
    const outer = bar.getBoundingClientRect(), inner = selected.getBoundingClientRect();
    if (inner.left < outer.left) bar.scrollLeft += inner.left - outer.left - 4;
    else if (inner.right > outer.right) bar.scrollLeft += inner.right - outer.right + 4;
  }, [activeTab]);
  const openUploadForScope = () => {
    if (!canManageDocuments) return;
    const hasUploadDraft = Boolean(uploadTitle.trim() || uploadFile);
    if (!hasUploadDraft) setUploadCategory(scopeInfo.category);
    else if (!uploadCategory && scopeInfo.category) setUploadCategory(scopeInfo.category);
    if (!hasUploadDraft) {
      if (relatedContext && (relatedContext.entity==='Client' ? relatedClients : relatedProjects).some(record=>record.id===relatedContext.id)) {
        setUploadRelatedType(relatedContext.entity);
        setUploadRelatedId(relatedContext.id);
      } else {
        setUploadRelatedType('General');
        setUploadRelatedId('');
      }
    }
    setUploadOpen(true);
  };

  const selectDocumentCategory = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value === 'all') next.delete('documents'); else next.set('documents', value);
    setSearchParams(next);
    setPage(1);
  };
  return (
    <AdminPageShell featureSlug="documents-module" className="documents-module">
      {notice && (
        <div
          className="fixed left-3 right-3 top-16 z-50 flex items-center gap-2 rounded-card border border-line bg-panel px-4 py-2.5 text-xs text-fg sm:left-auto sm:right-6 sm:top-20"
          role="status"
          aria-live="polite"
          data-ams-slug="documents-notice"
        >
          <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <div data-ams-slug="documents-header">
        <AdminModuleHeader
          className="mb-0"
          title={activeTab === 'all' ? 'Document Library' : tabLabel}
          description={scopeInfo.description}
          eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Documents','Document Library', ...(activeTab==='all'?[]:[tabLabel])]}/>}
          actions={(
            <>
              {canManageDocuments && (
                <Button
                  type="button"
                  variant="primary"
                  icon={<Plus size={14} />}
                  onClick={openUploadForScope}
                  data-ams-slug="documents-upload-header"
                >
                  Upload document
                </Button>
              )}
            </>
          )}
        />
      </div>




      <div data-ams-feature-slug="documents-workspace" className="ams-document-body">

        {relatedContextCaption && (
          <div
            className="flex items-start gap-2 rounded-control border border-line bg-bg px-3 py-2.5 text-xs text-muted"
            role="status"
            data-ams-slug="documents-related-context"
          >
            <span className="min-w-0">{relatedContextCaption}</span>
          </div>
        )}

        {isLoading && documents.length > 0 && (
          <div className="flex items-center gap-2 rounded-control border border-line bg-bg px-3 py-2 text-xs text-muted" role="status" data-ams-slug="documents-refreshing">
            <RefreshCw size={13} className="animate-spin" />
            <span>Refreshing document list. Previously loaded records remain visible.</span>
          </div>
        )}

        {loadError && documents.length > 0 && (
          <div className="flex flex-col gap-2 rounded-control border border-danger/20 bg-danger/5 px-3 py-3 text-xs text-danger sm:flex-row sm:items-center sm:justify-between" role="alert" data-ams-slug="documents-error">
            <span>{loadError} Showing the last successfully loaded document list.</span>
            <Button type="button" variant="secondary" onClick={() => void loadDocuments()} data-ams-slug="documents-error-retry">Retry</Button>
          </div>
        )}

          <div className="ams-v2-document-category-bar">
            <div className="ams-mobile-document-category min-[600px]:hidden">
              <span className="ams-mobile-category-label">Document category</span>
              <CustomSelect stable aria-label="Document category" value={activeTab} options={DOCUMENT_TABS.map(tab=>({value:tab.key,label:tab.label}))} onChange={selectDocumentCategory} triggerClassName="w-full min-h-11" />
            </div>
            <div className="ams-desktop-document-category ams-topnav-scroll" ref={categoryBarRef}>
              <DashboardFilterGroup ariaLabel="Document category" value={activeTab} options={DOCUMENT_TABS.map(tab=>({value:tab.key,label:tab.label}))} onChange={selectDocumentCategory} />
            </div>
          </div>
        <AdminFilterToolbar
          slug="documents-filters" compactFields
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search files, related records or tags…"
          searchLabel="Search documents"
          activeFilterCount={Math.max(0, activeFilterCount - Number(Boolean(searchQuery)) - Number(activeTab !== 'all'))}
          onReset={resetFilters}
          actions={(
          <div className="min-w-0 w-full sm:w-[180px]">
            <CustomSelect stable
              value={sortKey + ':' + sortDirection}
              onChange={(value) => {
                const [nextKey, nextDirection] = String(value).split(':') as [SortKey, 'asc' | 'desc'];
                setSortKey(nextKey);
                setSortDirection(nextDirection);
              }}
              triggerClassName="w-full h-9 min-h-9 justify-between"
              aria-label="Sort documents"
              options={[
                { value: 'updated:desc', label: 'Recently updated' },
                { value: 'updated:asc', label: 'Oldest updated' },
                { value: 'name:asc', label: 'Name A–Z' },
                { value: 'name:desc', label: 'Name Z–A' },
                { value: 'size:desc', label: 'Largest files' },
                { value: 'size:asc', label: 'Smallest files' },
                { value: 'category:asc', label: 'Category A–Z' },
                { value: 'category:desc', label: 'Category Z–A' },
                { value: 'status:asc', label: 'Status A–Z' },
                { value: 'status:desc', label: 'Status Z–A' },
              ]}
            />
          </div>
          )}
        >

          <AdminFilterField label="Status">
            <CustomSelect stable
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as DocumentStatusFilter)}
              triggerClassName="w-full h-9 min-h-9 justify-between"
              aria-label="Filter document status"
              slug="documents-status-filter"
              options={[
                { value: 'all', label: 'All statuses' },
                { value: 'ready', label: 'Ready' },
                { value: 'pending', label: 'Pending / not ready' },
              ]}
            />
          </AdminFilterField>
          <AdminFilterField label="Relationship">
            <CustomSelect stable
              value={relatedContext ? 'linked' : relatedRecordFilter}
              onChange={(value) => setRelatedRecordFilter(value as RelatedRecordFilter)}
              disabled={Boolean(relatedContext)}
              triggerClassName="w-full h-9 min-h-9 justify-between"
              aria-label="Filter linked records"
              slug="documents-related-filter"
              options={[
                { value: 'all', label: 'All relationships' },
                { value: 'linked', label: 'Linked record' },
                { value: 'unlinked', label: 'No linked record' },
              ]}
            />
          </AdminFilterField>

        </AdminFilterToolbar>
        <div className={confirmedVaultEmpty ? "ams-v2-documents-start" : "grid min-w-0 gap-4"}>
        <section aria-label="Documents directory" data-ams-slug="documents-directory" className="ams-operational-panel ams-data-table-shell overflow-hidden">
          <div className="ams-admin-panel-header flex flex-wrap items-center justify-between gap-3 border-b border-line">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-fg">{tabLabel}</h2>
              <p className="mt-1 text-xs leading-5 text-muted">
                {isLoading && documents.length === 0 ? 'Loading document library…' : loadError && documents.length === 0 ? 'Document source unavailable' : filteredDocuments.length + ' visible file' + (filteredDocuments.length === 1 ? '' : 's')} · private internal vault
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <AdminStatusBadge tone="info" icon={<LockKeyhole size={12}/>}>Private vault</AdminStatusBadge>
            </div>
          </div>



          {isLoading && documents.length === 0 ? (
            <div className="space-y-2 p-4 sm:p-5" role="status" aria-label="Loading documents" data-ams-slug="documents-loading">
              {[1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="grid min-w-0 grid-cols-1 gap-3 border-b border-line px-2 py-3 last:border-b-0 min-[1280px]:grid-cols-[minmax(180px,1fr)_minmax(80px,130px)_90px_minmax(80px,140px)_100px]">
                  <div className="flex items-center gap-3"><Skeleton className="h-8 w-8 shrink-0" /><div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3.5 w-48 max-w-full" /><Skeleton className="h-3 w-28" /></div></div>
                  <Skeleton className="hidden h-3 w-20 min-[1280px]:block" /><Skeleton className="hidden h-3 w-14 min-[1280px]:block" /><Skeleton className="hidden h-3 w-24 min-[1280px]:block" /><Skeleton className="hidden h-8 w-20 min-[1280px]:block" />
                </div>
              ))}
            </div>
          ) : loadError && documents.length === 0 ? (
            <div role="alert" data-ams-slug="documents-unavailable"><DashboardEmptyState inset eyebrow="Source unavailable" title="Documents unavailable" description={loadError} icon={<FileText size={17}/>} action={<Button type="button" variant="secondary" onClick={() => void loadDocuments()} data-ams-slug="documents-unavailable-retry">Retry</Button>} /></div>
          ) : filteredDocuments.length === 0 ? (
            <div data-ams-slug="documents-empty">
              <DashboardEmptyState inset eyebrow="Document library" icon={<FileText size={17} />}
                title={documents.length ? 'No documents match the current filters' : 'No documents in the vault yet'}
                description={documents.length ? 'Change the search or filters to widen the current document list.' : canManageDocuments ? scopeInfo.empty : 'No documents are visible to your account in the current vault.'}
                action={documents.length && activeFilterCount ? (
                  <Button type="button" variant="secondary" onClick={resetFilters} data-ams-slug="documents-empty-reset">Reset filters</Button>
                ) : canManageDocuments && documents.length === 0 && !confirmedVaultEmpty ? <DashboardControl variant="quiet" icon={<UploadCloud size={14}/>} onClick={openUploadForScope}>Upload document</DashboardControl> : undefined}
              />
            </div>
          ) : (
            <>
              <div className="min-[1280px]:hidden divide-y divide-line" data-ams-feature-slug="documents-mobile-list">
                {pagedDocuments.map((doc) => {
                  const canDownload = Boolean(doc.downloadUrl || doc.url);
                  return (
                    <article key={doc.id} className="p-4" data-ams-slug={'document-' + doc.id}>
                      <div className="flex items-start gap-3">
                        <div className={'flex h-9 w-9 shrink-0 items-center justify-center rounded-control border ' + categoryTone(doc)}>{docIcon(doc)}</div>
                        <button type="button" onClick={() => setSelectedDocument(doc)} className="min-w-0 flex-1 text-left" data-ams-slug={'document-' + doc.id + '-open'}>
                          <h3 className="truncate text-xs font-semibold text-fg">{titleOf(doc)}</h3>
                          <p className="mt-1 truncate text-[10px] text-muted">{typeOf(doc)} · {categoryOf(doc)}</p>
                        </button>
                        <span className={'shrink-0 rounded-badge border px-2 py-1 text-[10px] font-semibold ' + statusTone(doc)}>{statusLabel(doc)}</span>
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-2">
                        <div className="rounded-control border border-line bg-bg p-2.5"><div className="text-[10px] text-muted">Size</div><div className="mt-1 text-[11px] font-medium tabular-nums text-fg">{displayedSizeOf(doc)}</div></div>
                        <div className="rounded-control border border-line bg-bg p-2.5"><div className="text-[10px] text-muted">Updated</div><div className="mt-1 truncate text-[11px] font-medium text-fg">{dateOf(doc)}</div></div>
                      </div>
                      <div className="mt-3 flex min-w-0 items-center gap-2">
                        {doc.owner || doc.uploadedBy ? <ProfileIdentity profile={{ name: ownerOf(doc), contextLabel: 'Document owner' }} size="sm" showRole={false} /> : <span className="text-[11px] text-muted">Owner not recorded</span>}
                        {relatedHref(doc) ? <Link to={relatedHref(doc)!} className="truncate text-[10px] text-accent-text hover:underline">· {relatedLabel(doc)}</Link> : <span className="truncate text-[10px] text-muted">· {relatedLabel(doc)}</span>}
                      </div>
                      <div className="mt-3 flex justify-end gap-1.5">
                        <button type="button" title="View details" aria-label={'View details ' + titleOf(doc)} onClick={() => setSelectedDocument(doc)} data-ams-slug={'document-' + doc.id + '-preview'} className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-line bg-bg text-muted hover:bg-panel-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Eye size={14} /></button>
                        <button type="button" title="Download" aria-label={'Download ' + titleOf(doc)} onClick={() => handleDownload(doc)} disabled={!canDownload} data-ams-slug={'document-' + doc.id + '-download'} className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-line bg-bg text-muted hover:bg-panel-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"><Download size={14} /></button>
                        {canManageDocuments && <button type="button" title="Delete" aria-label={'Delete ' + titleOf(doc)} onClick={() => setDeleteTarget(doc)} data-ams-slug={'document-' + doc.id + '-delete'} className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-line bg-bg text-muted hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><Trash2 size={14} /></button>}
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar" data-ams-feature-slug="documents-table" tabIndex={0} role="region" aria-label="Scrollable private document register">
                <table className="ams-data-table ams-document-table min-w-[920px] text-left">
                  <thead>
                    <tr>
                      {[
                        ['name', 'Document'],
                        ['category', 'Category'],
                        ['size', 'Size'],
                        ['updated', 'Last updated'],
                        ['status', 'Status'],
                      ].map(([key, label]) => (
                        <th scope="col" aria-sort={sortKey===key?(sortDirection==='asc'?'ascending':'descending'):undefined} key={key} data-ams-slug={'documents-column-' + key}>
                          <button type="button" onClick={() => changeSort(key as SortKey)} data-ams-slug={'documents-sort-' + key} className="inline-flex min-h-8 items-center gap-1 rounded-control px-1 text-left text-[11px] font-medium text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                            {label}
                            {sortKey === key && <span aria-hidden="true">{sortDirection === 'asc' ? '↑' : '↓'}</span>}
                          </button>
                        </th>
                      ))}
                      <th className="w-32 text-right ams-register-actions-cell" data-ams-slug="documents-column-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedDocuments.map((doc) => {
                      const canDownload = Boolean(doc.downloadUrl || doc.url);
                      return (
                        <tr key={doc.id} data-ams-slug={'document-' + doc.id}>
                          <td>
                            <div className="flex min-w-0 items-center gap-3">
                              <div className={'flex h-8 w-8 shrink-0 items-center justify-center rounded-control border ' + categoryTone(doc)}>{docIcon(doc)}</div>
                              <button type="button" onClick={() => setSelectedDocument(doc)} className="min-w-0 text-left hover:underline underline-offset-2" data-ams-slug={'document-' + doc.id + '-open'}>
                                <div className="max-w-[400px] truncate text-xs font-medium text-fg" title={titleOf(doc)}>{titleOf(doc)}</div>
                                <div className="mt-1 flex max-w-[440px] items-center gap-2 truncate text-[10px] text-muted"><span>{typeOf(doc)}</span><span>·</span><span>{relatedLabel(doc)}</span></div>
                              </button>
                            </div>
                          </td>
                          <td><span className={'inline-flex rounded-badge border px-2 py-0.5 text-[10px] font-medium ' + categoryTone(doc)}>{categoryOf(doc)}</span></td>
                          <td className="font-mono tabular-nums text-xs text-muted">{displayedSizeOf(doc)}</td>
                          <td><div className="text-xs tabular-nums text-fg">{dateOf(doc)}</div><div className="mt-1">{doc.owner || doc.uploadedBy ? <ProfileIdentity profile={{ name: ownerOf(doc), contextLabel: 'Document owner' }} size="sm" showRole={false} /> : <span className="text-[11px] text-muted">Owner not recorded</span>}</div></td>
                          <td><div className="flex flex-wrap items-center gap-1.5"><span className={'inline-flex items-center gap-1.5 rounded-badge border px-2 py-1 text-[10px] font-semibold ' + statusTone(doc)}><CheckCircle2 size={11} />{statusLabel(doc)}</span>{doc.accessLevel && <span className="rounded-badge border border-line bg-bg px-2 py-1 text-[10px] text-muted">{doc.accessLevel}</span>}</div></td>
                          <td className="text-right ams-register-actions-cell">
                            <div className="ams-table-actions">
                              <button type="button" title="View details" aria-label={'View details ' + titleOf(doc)} onClick={() => setSelectedDocument(doc)} data-ams-slug={'document-' + doc.id + '-preview'} className="ams-table-action"><Eye size={14} /></button>
                              <button type="button" title="Download" aria-label={'Download ' + titleOf(doc)} onClick={() => handleDownload(doc)} disabled={!canDownload} data-ams-slug={'document-' + doc.id + '-download'} className="ams-table-action disabled:opacity-40"><Download size={14} /></button>
                              {canManageDocuments && <button type="button" title="Delete" aria-label={'Delete ' + titleOf(doc)} onClick={() => setDeleteTarget(doc)} data-ams-slug={'document-' + doc.id + '-delete'} className="ams-table-action hover:border-danger/30 hover:bg-danger/5 hover:text-danger"><Trash2 size={14} /></button>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <AdminTablePagination total={filteredDocuments.length} page={safePage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="visible files" slug="documents-pagination" />
            </>
          )}
        </section>

      {canManageDocuments ? <AdminPanel slug="documents-upload-dropzone" className="border-dashed ams-v2-document-dropzone" bodyClassName="ams-document-upload-body">
        <div
          className={(confirmedVaultEmpty ? 'ams-v2-document-dropzone-content flex flex-col gap-3 ' : 'flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ') + (uploadDragActive ? 'rounded-card bg-accent/5 ring-1 ring-accent/30' : '')}
          onDragEnter={(event) => { event.preventDefault(); setUploadDragActive(true); }}
          onDragOver={(event) => { event.preventDefault(); setUploadDragActive(true); }}
          onDragLeave={() => setUploadDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setUploadDragActive(false);
            const file = event.dataTransfer.files?.[0] || null;
            pickFile(file);
            if (file && canManageDocuments && !validateFile(file)) openUploadForScope();
          }}
          data-ams-feature-slug="documents-dropzone"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-muted">
              <UploadCloud size={19} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-fg">Drop a file into the vault</h2>

              </div>
              <p className="mt-1 max-w-3xl text-xs leading-5 text-muted">Drop or browse a supported office file, ZIP, image, or text document. Maximum 25 MB.</p>
            </div>
          </div>
          <input
            key={inputKey}
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_TYPES}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0] || null;
              pickFile(file);
              if (file && canManageDocuments && !validateFile(file)) openUploadForScope();
            }}
            data-ams-slug="documents-upload-input"
          />
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              icon={<UploadCloud size={14} />}
              onClick={() => fileInputRef.current?.click()}
              disabled={!canManageDocuments}
              data-ams-slug="documents-upload-browse"
            >
              Browse files
            </Button>
            {uploadFile && <span className="max-w-[220px] truncate text-[11px] text-muted" title={uploadFile.name}>Selected: {uploadFile.name}</span>}
          </div>
        </div>
      </AdminPanel> : confirmedVaultEmpty ? <AdminPanel title="Private document access" description="Files are visible only through your authorized workspace." className="ams-operational-panel" bodyClassName="p-4"><p className="text-xs leading-5 text-muted">Document uploads are available only to authorized users.</p></AdminPanel> : null}
      </div>
      </div>

      <Drawer slug="documents-upload-drawer"
        open={uploadOpen}
        onClose={() => !uploading && setUploadOpen(false)}
        closeOnEscape={!uploading}
        size="2xl"
        title="Upload document"
        description="Add a file and link it to its owning record. Unsaved selections are retained until upload or page exit."
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setUploadOpen(false)} disabled={uploading} data-ams-slug="documents-upload-cancel">Close</Button>
            <Button type="submit" form="documents-upload-form" variant="primary" loading={uploading} disabled={!canManageDocuments || !uploadTitle.trim() || !DOCUMENT_UPLOAD_CATEGORIES.includes(uploadCategory) || !uploadFile || Boolean(validateFile(uploadFile)) || (uploadRelatedType !== 'General' && (!uploadRelatedId || !relatedRecords.some(record=>record.id===uploadRelatedId)))} icon={<UploadCloud size={14} />} data-ams-slug="documents-upload-submit">Store document</Button>
          </>
        )}
      >
        <form id="documents-upload-form" onSubmit={saveUpload} className="ams-drawer-sections" data-ams-feature-slug="documents-upload-form" data-ams-slug="documents-upload-form">
          <section className="ams-drawer-form-section" aria-labelledby="documents-upload-identity" data-ams-drawer-layout="sections">
            <div><h3 id="documents-upload-identity" className="text-sm font-semibold text-fg">Document identity</h3><p className="mt-1 text-xs text-muted">Give the file a clear title and category.</p></div>
            <div className="ams-drawer-field-grid">
              <label className="ams-accounting-field ams-accounting-field-full" data-ams-slug="documents-upload-title">
                <span className="text-xs font-medium text-muted">Document title *</span>
                <input id="documents-upload-title" value={uploadTitle} onChange={(event) => setUploadTitle(event.target.value)} required placeholder="Document title" className="ams-control w-full"/>
              </label>
            <div className="ams-accounting-field" data-ams-slug="documents-upload-category"><span className="text-xs font-medium text-muted">Category *</span><CustomSelect stable withinDrawer aria-label="Category" className="w-full" value={uploadCategory} onChange={setUploadCategory} options={[{value:'',label:'Choose category'},...DOCUMENT_UPLOAD_CATEGORIES.map(value=>({value,label:value}))]} triggerClassName="h-10 min-h-10 w-full" /></div>
            <div className="ams-accounting-field" data-ams-slug="documents-upload-related"><span className="text-xs font-medium text-muted">Related entity</span><CustomSelect stable withinDrawer aria-label="Related entity" className="w-full" value={uploadRelatedType} onChange={(value) => { setUploadRelatedType(value); setUploadRelatedId(''); }} options={['General','Client','Project'].map((value) => ({ value, label: value }))} triggerClassName="h-10 min-h-10 w-full" /></div>
          </div>
          {uploadRelatedType !== 'General' && (
            <div className="ams-accounting-field" data-ams-slug="documents-upload-related-record">
              <span className="text-xs font-medium text-muted">{uploadRelatedType} record *</span>
              <CustomSelect stable withinDrawer
                aria-label={uploadRelatedType + ' record'}
                className="w-full"
                value={uploadRelatedId}
                onChange={setUploadRelatedId}
                options={relatedRecords.map((record) => ({ value: record.id, label: record.name }))}
                placeholder={relatedRecordLoading ? 'Loading records…' : 'Select an existing ' + uploadRelatedType.toLowerCase()}
                disabled={relatedRecordLoading || Boolean(relatedRecordError) || relatedRecords.length === 0}
                triggerClassName="h-10 min-h-10 w-full"
              />
              {relatedRecordLoading ? <p className="mt-1 text-[10px] text-muted">Loading persisted records.</p> : relatedRecordError ? <p className="mt-1 text-[10px] text-danger">{relatedRecordError}</p> : relatedRecords.length === 0 ? <p className="mt-1 text-[10px] text-muted">No accessible records are available to link.</p> : <p className="mt-1 text-[10px] text-muted">The relationship is stored against the selected record ID.</p>}
            </div>
          )}
          </section>
          <section className="ams-drawer-form-section border-t border-line" aria-labelledby="documents-upload-file-heading" data-ams-drawer-layout="sections">
            <div><h3 id="documents-upload-file-heading" className="text-sm font-semibold text-fg">File attachment</h3><p className="mt-1 text-xs text-muted">A supported file up to 25 MB.</p></div>
          <div data-ams-slug="documents-upload-file">
            <label htmlFor="documents-file-input" className="block text-xs font-medium text-muted">Document file *</label>
            <input id="documents-file-input" ref={uploadDrawerInputRef} key={inputKey} type="file" accept={ACCEPTED_TYPES} onChange={(event) => pickFile(event.target.files?.[0] || null)} className="sr-only" tabIndex={-1}/>
            <div className="ams-v2-documents-file-control"><span>{uploadFile ? 'File selected' : 'No file selected'}</span><Button type="button" variant="secondary" icon={<UploadCloud size={14}/>} onClick={()=>uploadDrawerInputRef.current?.click()}>{uploadFile ? 'Replace file' : 'Choose file'}</Button></div>
            {uploadFile && validateFile(uploadFile) && <p className="mt-1 text-xs text-danger" role="alert">{validateFile(uploadFile)}</p>}
          </div>
          {uploadFile && <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg px-3 py-2.5"><div className="min-w-0"><div className="truncate text-xs font-medium text-fg">{uploadFile.name}</div><div className="mt-1 text-[10px] text-muted">{formatBytes(uploadFile.size)} · {uploadFile.type || 'unknown type'}</div></div><button type="button" onClick={() => { setUploadFile(null); setInputKey((current) => current + 1); }} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-muted hover:bg-danger/10 hover:text-danger" aria-label="Remove selected file"><X size={14} /></button></div>}
          <AdminModuleNotice tone="info">Files are stored in the private vault. Access follows existing AMS permissions.</AdminModuleNotice>
          </section>
        </form>
      </Drawer>

      <Drawer slug="documents-detail-drawer"
        open={Boolean(selectedDocument)}
        onClose={() => setSelectedDocument(null)}
        size="lg"
        title={selectedDocument ? titleOf(selectedDocument) : 'Document details'}
        description={selectedDocument ? categoryOf(selectedDocument) : undefined}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setSelectedDocument(null)} data-ams-slug="documents-preview-close">Close</Button>
            {selectedDocument?.downloadUrl || selectedDocument?.url ? <Button type="button" variant="primary" icon={<Download size={14} />} onClick={() => selectedDocument && handleDownload(selectedDocument)} data-ams-slug="documents-preview-download">Download document</Button> : null}
          </>
        )}
      >
        {selectedDocument && (
          <div className="ams-drawer-sections" data-ams-feature-slug={'document-' + selectedDocument.id + '-details'} data-ams-slug={'document-' + selectedDocument.id + '-details'}>
            <div className="flex items-start gap-3 border-b border-line pb-4">
              <div className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-control border ' + categoryTone(selectedDocument)}>{docIcon(selectedDocument)}</div>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-fg">{titleOf(selectedDocument)}</div><div className="mt-1 text-xs text-muted">{typeOf(selectedDocument)} · {displayedSizeOf(selectedDocument)}</div></div>
              <span className={'rounded-badge border px-2 py-1 text-[10px] font-semibold ' + statusTone(selectedDocument)}>{statusLabel(selectedDocument)}</span>
            </div>
            <section className="ams-drawer-form-section" aria-labelledby="document-metadata-heading">
            <h3 id="document-metadata-heading" className="text-sm font-semibold text-fg">File metadata</h3>
            <div className="ams-drawer-field-grid">
              <div className="min-w-0 border-b border-line pb-3"><div className="text-[10px] text-muted">Category</div><div className="mt-1 text-xs font-semibold text-fg">{categoryOf(selectedDocument)}</div></div>
              <div className="min-w-0 border-b border-line pb-3"><div className="text-[10px] text-muted">Related entity</div><div className="mt-1 text-xs font-semibold text-fg">{relatedLabel(selectedDocument)}{selectedDocument.relatedId ? <span className="mt-1 block break-all text-[10px] font-normal text-muted">Record ID: {selectedDocument.relatedId}</span> : null}{relatedHref(selectedDocument) ? <Link to={relatedHref(selectedDocument)!} className="mt-2 inline-flex text-xs font-medium text-accent-text hover:underline">Open linked {selectedDocument.relatedEntity?.toLowerCase()} record</Link> : null}</div></div>
              <div className="min-w-0 border-b border-line pb-3"><div className="text-[10px] text-muted">Last updated</div><div className="mt-1 text-xs font-semibold tabular-nums text-fg">{dateOf(selectedDocument)}</div></div>
              <div className="min-w-0 border-b border-line pb-3"><div className="text-[10px] text-muted">Owner</div><div className="mt-1">{selectedDocument.owner || selectedDocument.uploadedBy ? <ProfileIdentity profile={{ name: ownerOf(selectedDocument), contextLabel: 'Document owner' }} size="sm" showRole={false} /> : <span className="text-xs text-muted">Not recorded</span>}</div></div>
            </div>
            </section>
            {selectedDocument.description && <div className="border-b border-line pb-4"><div className="text-xs font-semibold text-fg">Description</div><p className="mt-2 text-xs leading-5 text-muted">{selectedDocument.description}</p></div>}
            {(selectedDocument.tags || []).length > 0 && <div className="pb-3"><div className="text-xs font-semibold text-fg">Tags</div><div className="mt-2 flex flex-wrap gap-1.5">{(selectedDocument.tags || []).map((tag) => <span key={tag} className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">{tag}</span>)}</div></div>}
            <section className="ams-drawer-form-section border-t border-line" aria-labelledby="document-access-heading">
              <h3 id="document-access-heading" className="text-sm font-semibold text-fg">File access</h3>
              <div className="ams-drawer-field-grid">
                <div><span className="text-xs text-muted">Access classification</span><p className="mt-1 text-xs font-semibold text-fg">{selectedDocument.accessLevel || 'Not recorded'}</p></div>
                <div><span className="text-xs text-muted">File preview</span><p className="mt-1 text-xs font-semibold text-fg">Not available in this view</p></div>
              </div>
              <AdminModuleNotice tone="info">{selectedDocument.downloadUrl || selectedDocument.url ? 'Use the available file action to open the document. ' : 'No downloadable file is available. '}Version history and retention controls are not connected. Access follows existing AMS permissions.</AdminModuleNotice>
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleteLoading && setDeleteTarget(null)}
        title="Delete document?"
        description={deleteTarget ? 'This will permanently remove "' + titleOf(deleteTarget) + '" from the document registry and private vault.' : 'This document will be permanently deleted.'}
        confirmLabel="Delete permanently"
        onConfirm={() => void confirmDelete()}
        loading={deleteLoading}
      />
    </AdminPageShell>
  );
};

export default AdminDocuments;
