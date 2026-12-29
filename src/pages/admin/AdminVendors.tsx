import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
// Shared module chrome renders the canonical ams-page-header primitive.
import {
  Users,
  Plus,
  Search,
  Star,
  DollarSign,
  Briefcase,
  Globe,
  Mail,
  Phone,
  Tag,
  ExternalLink,
  Github,
  CheckCircle2,
  AlertCircle,
  FileText,
  Trash2,
  Edit3,
  X,
  Check,
  ShieldCheck,
  Building2,
  Calendar,
  Layers,
  ArrowUpRight,
  RefreshCw
} from 'lucide-react';
import { VENDOR_EVENT_NAME } from '../../lib/vendorStore';
import type { AgencyVendor, VendorContract, VendorType, VendorStatus } from '../../lib/vendorStore';
import { formatAmount, formatNativeAmount, getActiveCurrency, CurrencyCode, CURRENCY_EVENT } from '../../lib/currency';
import { useLanguage } from '../../lib/LanguageContext';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Drawer } from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { api } from '../../lib/apiClient';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { toSlug } from '../../lib/slug';

import { AdminModuleHeader, AdminWorkspaceBreadcrumb, AdminPageShell, AdminSectionTabs, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { AdminPanel } from '../../components/admin/AdminModulePrimitives';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardControl } from '../../components/admin/DashboardControls';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';

const VendorWorkspaceContainer: React.FC<{ embedded?: boolean; children: React.ReactNode }> = ({ embedded = false, children }) => (
  embedded
    ? <div className="min-w-0 space-y-4">{children}</div>
    : <AdminPageShell featureSlug="vendors-module" className="ams-v2-team-workspace">{children}</AdminPageShell>
);

const VendorDirectorySurface: React.FC<{embedded: boolean; title: string; description: React.ReactNode; actions: React.ReactNode; children: React.ReactNode}> = ({embedded,title,description,actions,children}) => <AdminPanel className="ams-operational-panel ams-overview-panel" title={title} description={description} actions={embedded ? actions : undefined} featureSlug="vendor-directory-register-header">{children}</AdminPanel>;

export const AdminVendors: React.FC<{ embedded?: boolean; searchTerm?: string; onSearchChange?: (value: string) => void }> = ({ embedded = false, searchTerm, onSearchChange }) => {
  const { t, language } = useLanguage();
  const canManageVendors = hasAdminPermission('canManageVendors');
  const navigationRole = getAmsRole(getAdminSession()?.user);
  const canViewSkillMatrix = canAccessAmsRoute(navigationRole, '/admin/vendors', '?view=skill-matrix');
  const canViewVendors =
    canManageVendors ||
    hasAdminPermission('canViewFinancials') ||
    hasAdminPermission('canManageProjects') ||
    hasAdminPermission('canManageKanbanTasks');
  const [vendors, setVendors] = useState<AgencyVendor[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>(getActiveCurrency());
  const [searchQuery, setSearchQuery] = useState('');
  const effectiveSearchQuery = searchTerm ?? searchQuery;
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedType, setSelectedType] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [vettedFilter, setVettedFilter] = useState<string>('All');
  const [vendorPage, setVendorPage] = useState(1);
  const [vendorPageSize, setVendorPageSize] = useState(10);

  // Modals & Drawers
  const [selectedVendor, setSelectedVendor] = useState<AgencyVendor | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [supplierDirty, setSupplierDirty] = useState(false);
  const [discardSupplier, setDiscardSupplier] = useState(false);
  const closeSupplierEditor = () => { if (supplierDirty) setDiscardSupplier(true); else setIsModalOpen(false); };
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [editingVendor, setEditingVendor] = useState<AgencyVendor | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const canReviewVendorIntake = canAccessAmsRoute(navigationRole, '/admin/inbox', '?view=vendor-intake');
  const [statusTone, setStatusTone] = useState<'success' | 'error' | 'info'>('info');

  const showStatus = (message: string | null, tone: 'success' | 'error' | 'info' = 'error') => {
    setStatusMessage(message);
    if (message) setStatusTone(tone);
  };
  const [isLoading, setIsLoading] = useState(true);
  const confirmedVendorEmpty = !embedded && canViewVendors && !isLoading && !loadError && vendors.length===0;

  // Form states
  const [formName, setFormName] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formType, setFormType] = useState<VendorType>('freelancer');
  const [formCategory, setFormCategory] = useState<AgencyVendor['primaryCategory']>('Frontend Dev');
  const [formSkills, setFormSkills] = useState('');
  const [formRate, setFormRate] = useState<number | ''>('');
  const [formRating, setFormRating] = useState<number>(5.0);
  const [formLocation, setFormLocation] = useState('');
  const [formPortfolio, setFormPortfolio] = useState('');
  const [formGithub, setFormGithub] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formStatus, setFormStatus] = useState<VendorStatus>('active');
  const [formIsVetted, setFormIsVetted] = useState<boolean>(false);

  const loadVendors = async (silent = false) => {
    if (!silent) {
      setIsLoading(true);
      showStatus(null);
    }
    setLoadError(false);
    if (!canViewVendors) {
      setVendors([]);
      if (!silent) setIsLoading(false);
      return;
    }
    try {
      const res = await api.vendors.getAll();
      if (res.success && Array.isArray(res.data?.vendors)) {
        setVendors((res.data.vendors as AgencyVendor[]).map((vendor) => ({
          ...vendor,
          slug: vendor.slug || toSlug(vendor.companyName || vendor.name || vendor.id, 'vendor-record'),
          contracts: Array.isArray(vendor.contracts)
            ? vendor.contracts.map((contract) => ({ ...contract, slug: contract.slug || toSlug(contract.title || contract.id, 'vendor-contract-record') }))
            : []
        })));
      } else {
        setLoadError(true);
        if (!silent) showStatus(res.error || (language === 'id' ? 'Vendor gagal dimuat.' : 'Failed to load vendors.'));
      }
    } catch {
      setLoadError(true);
      if (!silent) showStatus(language === 'id' ? 'Vendor gagal dimuat.' : 'Failed to load vendors.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadVendors();
    const handleVendorUpdate = () => void loadVendors(true);
    window.addEventListener(VENDOR_EVENT_NAME, handleVendorUpdate);
    return () => window.removeEventListener(VENDOR_EVENT_NAME, handleVendorUpdate);
  }, [canViewVendors, language]);

  useEffect(() => {
    const handleCurrency = (e: Event) => {
      const custom = e as CustomEvent<{ currency: CurrencyCode }>;
      if (custom.detail?.currency) {
        setCurrency(custom.detail.currency);
      }
    };
    window.addEventListener(CURRENCY_EVENT, handleCurrency);
    return () => window.removeEventListener(CURRENCY_EVENT, handleCurrency);
  }, []);

  useEffect(() => {
    if (!canViewVendors || isModalOpen || isDrawerOpen || deleteTarget || isLoading) return;
    const refresh = () => { if (document.visibilityState === 'visible') void loadVendors(true); };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [embedded, canViewVendors, isModalOpen, isDrawerOpen, deleteTarget, isLoading, language]);

  // Filtered list
  const filteredVendors = useMemo(() => {
    return vendors.filter(v => {
      const matchSearch =
        v.name.toLowerCase().includes(effectiveSearchQuery.toLowerCase()) ||
        (v.companyName && v.companyName.toLowerCase().includes(effectiveSearchQuery.toLowerCase())) ||
        v.email.toLowerCase().includes(effectiveSearchQuery.toLowerCase()) ||
        v.skills.some(s => s.toLowerCase().includes(effectiveSearchQuery.toLowerCase()));

      const matchCat = selectedCategory === 'All' || v.primaryCategory === selectedCategory;
      const matchType = selectedType === 'All' || v.type === selectedType;
      const matchStatus = statusFilter === 'All' || v.status === statusFilter;
      const matchVetted = vettedFilter === 'All' || (vettedFilter === 'vetted' ? (v.isVetted ?? true) : !(v.isVetted ?? true));

      return matchSearch && matchCat && matchType && matchStatus && matchVetted;
    });
  }, [vendors, effectiveSearchQuery, selectedCategory, selectedType, statusFilter, vettedFilter]);

  const vendorPageCount = Math.max(1, Math.ceil(filteredVendors.length / vendorPageSize));
  const paginatedVendors = filteredVendors.slice((vendorPage - 1) * vendorPageSize, vendorPage * vendorPageSize);

  useEffect(() => {
    setVendorPage(1);
  }, [effectiveSearchQuery, selectedCategory, selectedType, statusFilter, vettedFilter]);

  useEffect(() => {
    setVendorPage((current) => Math.min(current, vendorPageCount));
  }, [vendorPageCount]);

  const handleOpenAdd = () => {
    setEditingVendor(null);
    setFormName('');
    setFormCompany('');
    setFormEmail('');
    setFormPhone('');
    setFormType('freelancer');
    setFormCategory('Frontend Dev');
    setFormSkills('');
    setFormRate('');
    setFormRating(5.0);
    setFormLocation('');
    setFormPortfolio('');
    setFormGithub('');
    setFormNotes('');
    setFormStatus('active');
    setFormIsVetted(false);
    setSupplierDirty(false);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (v: AgencyVendor) => {
    setEditingVendor(v);
    setFormName(v.name);
    setFormCompany(v.companyName || '');
    setFormEmail(v.email);
    setFormPhone(v.phone);
    setFormType(v.type);
    setFormCategory(v.primaryCategory);
    setFormSkills(v.skills.join(', '));
    setFormRate(v.hourlyRate);
    setFormRating(v.rating);
    setFormLocation(v.location);
    setFormPortfolio(v.portfolioUrl || '');
    setFormGithub(v.githubUrl || '');
    setFormNotes(v.notes || '');
    setFormStatus(v.status);
    setFormIsVetted(v.isVetted ?? false);
    setSupplierDirty(false);
    setIsModalOpen(true);
  };

  const handleToggleVettedQuick = async (v: AgencyVendor, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!canManageVendors) return;

    const optimistic: AgencyVendor = {
      ...v,
      isVetted: !(v.isVetted ?? true),
      updatedAt: new Date().toISOString()
    };

    setVendors(prev => prev.map(item => item.id === v.id ? optimistic : item));
    if (selectedVendor?.id === v.id) setSelectedVendor(optimistic);

    try {
      const res = await api.vendors.update(optimistic.id, optimistic);
      if (!res.success || !res.data?.vendor) {
        setVendors(prev => prev.map(item => item.id === v.id ? v : item));
        if (selectedVendor?.id === v.id) setSelectedVendor(v);
        showStatus(res.error || (language === 'id' ? 'Gagal memperbarui vendor.' : 'Failed to update vendor.'));
        return;
      }

      const savedVendor = res.data.vendor as AgencyVendor;
      setVendors(prev => prev.map(item => item.id === v.id ? savedVendor : item));
      if (selectedVendor?.id === v.id) setSelectedVendor(savedVendor);
      window.dispatchEvent(new Event(VENDOR_EVENT_NAME));
      showStatus(
        language === 'id'
          ? `Status verifikasi ${v.name} diubah menjadi ${savedVendor.isVetted ? 'Terverifikasi (Vetted)' : 'Standar'}`
          : `Verification status for ${v.name} set to ${savedVendor.isVetted ? 'Vetted' : 'Standard'}`,
        'success'
      );
      setTimeout(() => showStatus(null), 3000);
    } catch {
      setVendors(prev => prev.map(item => item.id === v.id ? v : item));
      if (selectedVendor?.id === v.id) setSelectedVendor(v);
      showStatus(language === 'id' ? 'Gagal memperbarui vendor.' : 'Failed to update vendor.');
    }
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim() || !formEmail.trim()) {
      showStatus(language === 'id' ? 'Nama vendor dan email wajib diisi.' : 'Vendor name and email are required.');
      return;
    }

    const skillsArray = formSkills
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const vendorToSave: AgencyVendor = {
      id: editingVendor ? editingVendor.id : 'ven_' + Date.now().toString(36),
      name: formName.trim(),
      companyName: formCompany.trim() || undefined,
      email: formEmail.trim(),
      phone: formPhone.trim(),
      type: formType,
      primaryCategory: formCategory,
      skills: skillsArray,
      hourlyRate: Number(formRate) || 0,
      currency: 'IDR',
      rating: Number(formRating) || 5.0,
      completedProjectsCount: editingVendor ? editingVendor.completedProjectsCount : 0,
      status: formStatus,
      isVetted: formIsVetted,
      location: formLocation.trim(),
      portfolioUrl: formPortfolio.trim() || undefined,
      githubUrl: formGithub.trim() || undefined,
      contracts: editingVendor ? editingVendor.contracts : [],
      notes: formNotes.trim() || undefined,
      createdAt: editingVendor ? editingVendor.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (!canManageVendors) {
      showStatus(language === 'id' ? 'Anda tidak memiliki izin mengelola vendor.' : 'You do not have permission to manage vendors.');
      return;
    }
    const response = editingVendor
      ? await api.vendors.update(vendorToSave.id, vendorToSave)
      : await api.vendors.create(vendorToSave);
    if (!response.success || !response.data?.vendor) {
      showStatus(response.error || (language === 'id' ? 'Vendor gagal disimpan.' : 'Failed to save vendor.'));
      return;
    }
    const savedVendor = response.data.vendor as AgencyVendor;
    setVendors(prev => editingVendor
      ? prev.map(item => item.id === savedVendor.id ? savedVendor : item)
      : [savedVendor, ...prev]);
    window.dispatchEvent(new Event(VENDOR_EVENT_NAME));
    setIsModalOpen(false);
    showStatus(language === 'id' ? 'Data vendor berhasil disimpan!' : 'Vendor profile saved successfully!', 'success');
    setTimeout(() => showStatus(null), 3500);

    if (selectedVendor && selectedVendor.id === vendorToSave.id) {
      setSelectedVendor(vendorToSave);
    }
  };

  const handleDeleteVendor = (id: string, name: string) => {
    if (!canManageVendors) return;
    setDeleteTarget({ id, name });
  };

  const confirmDeleteVendor = async (id: string) => {
    try {
      const response = await api.vendors.delete(id);
      if (!response.success) {
        showStatus(response.error || (language === 'id' ? 'Vendor gagal dihapus.' : 'Failed to delete vendor.'));
        return;
      }
      setVendors(prev => prev.filter(item => item.id !== id));
      window.dispatchEvent(new Event(VENDOR_EVENT_NAME));
      if (selectedVendor?.id === id) {
        setIsDrawerOpen(false);
        setSelectedVendor(null);
      }
      setDeleteTarget(null);
      showStatus(language === 'id' ? 'Vendor telah dihapus.' : 'Vendor deleted successfully.', 'success');
      setTimeout(() => showStatus(null), 3000);
    } catch {
      showStatus(language === 'id' ? 'Vendor gagal dihapus.' : 'Failed to delete vendor.');
    }
  };

  if (isLoading && vendors.length === 0) {
    return (
      <VendorWorkspaceContainer embedded={embedded}>
        {!embedded && <AdminModuleHeader slug="vendors-header"
          className="mb-0"
          eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Team & Resources','Vendors & Freelancers','Directory']}/>}
          title={t('admin.nav.vendors')}
          description={language === 'id' ? 'Kelola direktori vendor, keahlian, rate, kontrak, dan status verifikasi.' : 'Manage vendor profiles, skills, rates, contracts, and verification status.'}
        />}
      {!embedded && (
        <AdminSectionTabs
          ariaLabel="Vendors and freelancers worksheets"
          activeKey="directory"
          className="ams-operational-tabs w-full"
          items={[
            { key: 'directory', label: 'Directory', to: '/admin/vendors' },
            ...(canViewSkillMatrix ? [{ key: 'skills', label: 'Skills & Service Matrix', to: '/admin/vendors?view=skill-matrix' }] : []),
            { key: 'contracts-rates', label: 'Contracts & Rates', to: '/admin/vendors?preview=contracts-rates' },
            { key: 'engagement-status', label: 'Engagement Status', to: '/admin/vendors?preview=engagement-status' },
          ]}
        />
      )}

        <div className="space-y-3" role="status" aria-label="Loading vendors">
          <Skeleton className="h-[72px] rounded-card border border-line bg-panel" />
          <Skeleton className="h-[420px] rounded-card border border-line bg-panel" />
        </div>
      </VendorWorkspaceContainer>
    );
  }

  const directoryFilters = !confirmedVendorEmpty && <AdminFilterToolbar ariaLabel="Vendor directory controls" slug={embedded ? "finance-vendor-directory-filters" : "vendor-directory-filters"} searchValue={effectiveSearchQuery} onSearchChange={onSearchChange || setSearchQuery} searchLabel={language === "id" ? "Cari vendor" : "Search vendors"} searchPlaceholder={language === "id" ? "Cari nama, keahlian, atau email..." : "Search name, skills, or email..."} activeFilterCount={[selectedCategory,selectedType,statusFilter,vettedFilter].filter(value => value !== 'All').length} onReset={() => {(onSearchChange || setSearchQuery)('');setSelectedCategory('All');setSelectedType('All');setStatusFilter('All');setVettedFilter('All');}} columns={4} compactFields><AdminFilterField label="Service category"><CustomSelect stable
              value={selectedCategory}
              onChange={val => setSelectedCategory(val)}
              options={[
                { value: 'All', label: language === 'id' ? 'Semua Bidang' : 'All Categories' },
                { value: 'Frontend Dev', label: 'Frontend Dev' },
                { value: 'Backend Dev', label: 'Backend Dev' },
                { value: 'UI/UX Design', label: 'UI/UX Design' },
                { value: 'DevOps & Cloud', label: 'DevOps & Cloud' },
                { value: '3D & Motion', label: '3D & Motion' },
                { value: 'SEO & Copy', label: 'SEO & Copy' }
              ]}
             aria-label="Vendor category"/></AdminFilterField>
<AdminFilterField label="Engagement type"><CustomSelect stable
              value={selectedType}
              onChange={val => setSelectedType(val)}
              options={[
                { value: 'All', label: language === 'id' ? 'Semua Tipe' : 'All Types' },
                { value: 'freelancer', label: 'Freelancer' },
                { value: 'contractor', label: 'Contractor' },
                { value: 'agency_partner', label: 'Agency Partner' }
              ]}
             aria-label="Vendor type"/></AdminFilterField>
<AdminFilterField label="Status"><CustomSelect stable
              value={statusFilter}
              onChange={val => setStatusFilter(val)}
              options={[
                { value: 'All', label: language === 'id' ? 'Semua Status' : 'All Status' },
                { value: 'active', label: 'Active' },
                { value: 'under_review', label: 'Review' },
                { value: 'inactive', label: 'Inactive' }
              ]}
             aria-label="Vendor status"/></AdminFilterField>
<AdminFilterField label="Verification"><CustomSelect stable
              value={vettedFilter}
              onChange={val => setVettedFilter(val)}
              options={[
                { value: 'All', label: language === 'id' ? 'Semua Verifikasi' : 'All Verification' },
                { value: 'vetted', label: language === 'id' ? 'Hanya Vetted' : 'Vetted Only' },
                { value: 'unvetted', label: language === 'id' ? 'Belum Vetted' : 'Unvetted' }
              ]}
             aria-label="Vendor verification"/></AdminFilterField></AdminFilterToolbar>;

  return (
    <VendorWorkspaceContainer embedded={embedded}>
      {!embedded && (
        <AdminModuleHeader
          className="mb-0"
          eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Team & Resources','Vendors & Freelancers','Directory']}/>}
          title={language === 'id' ? 'Direktori Vendor' : 'Vendor Directory'}
          description={language === 'id' ? 'Direktori personel vendor, freelance, kontraktor, dan partner operasional yang digunakan lintas project.' : 'Directory of vendor personnel, freelancers, contractors, and operational partners used across projects.'}
          actions={(
            <Button type="button" variant="primary" onClick={handleOpenAdd} disabled={!canManageVendors} icon={<Plus size={15}/>}>{language === 'id' ? 'Tambah Vendor' : 'Add vendor'}</Button>
          )}
        />
      )}

      {!embedded && (
        <AdminSectionTabs
          ariaLabel="Vendors and freelancers worksheets"
          activeKey="directory"
          className="ams-operational-tabs w-full"
          items={[
            { key: 'directory', label: 'Directory', to: '/admin/vendors' },
            ...(canViewSkillMatrix ? [{ key: 'skills', label: 'Skills & Service Matrix', to: '/admin/vendors?view=skill-matrix' }] : []),
            { key: 'contracts-rates', label: 'Contracts & Rates', to: '/admin/vendors?preview=contracts-rates' },
            { key: 'engagement-status', label: 'Engagement Status', to: '/admin/vendors?preview=engagement-status' },
          ]}
        />
      )}

      <div className={embedded?"min-w-0 space-y-4":"ams-team-body"}>
      {/* Operation feedback */}
      {statusMessage && (
        <div role={statusTone === 'error' ? 'alert' : 'status'} aria-live={statusTone === 'error' ? 'assertive' : 'polite'} className={'p-3 rounded-card border text-xs font-sans flex items-center justify-between animate-in fade-in duration-200 ' + (statusTone === 'error' ? 'bg-danger/10 border-danger/30 text-danger' : statusTone === 'success' ? 'bg-success/10 border-success/30 text-success' : 'bg-panel border-line text-fg')}>
          <div className="flex items-center gap-2">
            {statusTone === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
            <span>{statusMessage}</span>
          </div>
          <button type="button" aria-label={language === 'id' ? 'Tutup notifikasi' : 'Dismiss notification'} onClick={() => showStatus(null)} className="rounded-control p-1 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}


      {/* Vendors Grid */}
      {!embedded&&loadError&&vendors.length>0&&<div role="status" className="flex items-center justify-between gap-3 rounded-control border border-warning/30 bg-panel p-3 text-xs text-muted"><span>Vendor source unavailable. Previously loaded profiles may be stale.</span><Button type="button" variant="secondary" onClick={()=>void loadVendors()}>Retry sources</Button></div>}
      {embedded && directoryFilters}
      {!embedded && directoryFilters}
      <div className={confirmedVendorEmpty ? "ams-v2-team-start-lanes" : "min-w-0"}><VendorDirectorySurface embedded={embedded} title={language === 'id' ? 'Direktori vendor' : embedded ? 'Supplier directory' : 'Vendor directory'} actions={<DashboardControl variant="primary" size="compact" icon={<Plus size={14}/>} disabled={!canManageVendors} onClick={handleOpenAdd}>{language === 'id' ? 'Tambah vendor' : 'New supplier'}</DashboardControl>} description={<span aria-live="polite">{isLoading ? 'Loading vendor directory…' : loadError ? 'Vendor source unavailable · previously loaded profiles may be stale' : confirmedVendorEmpty ? '0 recorded vendor profiles' : filteredVendors.length + ' of ' + vendors.length + ' vendors'}</span>}>

<section data-ams-feature-slug="vendor-directory-list" data-ams-slug="vendor-directory-list" className={filteredVendors.length > 0 ? 'p-4' : undefined} aria-label='Vendor directory records'><div className={embedded?"grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3":"grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"}>
        {paginatedVendors.map(vendor => (
          <div
            key={vendor.id}
            className="w-full h-full rounded-card border border-line bg-panel p-4 transition-[border-color,background-color] hover:border-accent/30 flex flex-col justify-between group"
          >
            <div>
              {/* Header Card */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ProfileIdentity profile={{ name: vendor.name, role: undefined, contextLabel: [vendor.primaryCategory, vendor.companyName].filter(Boolean).join(' · ') || undefined, companyEmail: vendor.email, phone: vendor.phone }} size="md" showRole={false} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">

                      {(vendor.isVetted ?? true) && (
                        <span
                          onClick={(e) => handleToggleVettedQuick(vendor, e)}
                          title={language === 'id' ? 'Mitra Terverifikasi Kapitech (Klik untuk ubah)' : 'Kapitech Vetted Talent (Click to toggle)'}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-badge text-[9px] font-sans font-semibold bg-accent/10 text-accent-text border border-accent/30 cursor-pointer hover:bg-accent/15 transition-colors"
                        >
                          <ShieldCheck size={10} />
                          <span>Vetted</span>
                        </span>
                      )}
                    </div>
                    {vendor.companyName && (
                      <p className="text-[11px] font-sans text-muted flex items-center gap-1">
                        <Building2 size={11} className="text-muted" />
                        <span>{vendor.companyName}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-badge text-[10px] font-sans capitalize ${
                      vendor.status === 'active'
                        ? 'bg-success/10 text-success border border-success/30'
                        : vendor.status === 'under_review'
                        ? 'bg-warning/10 text-warning border border-warning/30'
                        : 'bg-panel text-muted border border-line'
                    }`}
                  >
                    {vendor.status}
                  </span>
                </div>
              </div>

              {/* Category & Hourly Rate */}
              <div className="mt-4 flex items-center justify-between pb-3 border-b border-line">
                <div>
                  <span className="text-[10px] font-sans text-muted normal-case block">
                    {language === 'id' ? 'Spesialisasi' : 'Pillar'}
                  </span>
                  <span className="text-xs font-semibold text-fg mt-0.5 block">{vendor.primaryCategory}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-sans text-muted normal-case block">
                    {language === 'id' ? 'Tarif Jam' : 'Hourly Rate'}
                  </span>
                  <span className="text-xs font-sans font-semibold text-success mt-0.5 block">
                    {embedded ? formatNativeAmount(vendor.hourlyRate, vendor.currency || 'IDR', true) : formatAmount(vendor.hourlyRate, currency)}/hr
                  </span>
                </div>
              </div>

              {/* Skills Tags */}
              <div className="mt-3.5 space-y-1.5">
                <span className="text-[10px] font-sans text-muted normal-case block">
                  {language === 'id' ? 'Keahlian Inti' : 'Core Tech Stack'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {vendor.skills.map((skill, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-chip bg-panel border border-line text-[10px] font-sans text-muted"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="mt-5 pt-3.5 border-t border-line flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-sans text-warning">
                <Star size={13} className="fill-warning text-warning" />
                <span className="font-semibold">{vendor.rating.toFixed(1)}</span>
                <span className="text-[10px] text-muted">({vendor.completedProjectsCount} projects)</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => {
                    setSelectedVendor(vendor);
                    setIsDrawerOpen(true);
                  }}
                  className="px-2.5 py-1 rounded-control bg-panel hover:bg-panel-hover border border-line text-xs font-sans text-fg transition-colors"
                >
                  {language === 'id' ? 'Detail' : 'View'}
                </button>
                <button
                  onClick={() => handleOpenEdit(vendor)}
                                  disabled={!canManageVendors}
                  className="p-1.5 rounded-control bg-panel hover:bg-panel-hover border border-line text-muted hover:text-fg transition-colors"
                  title="Edit Vendor"
                >
                  <Edit3 size={13} />
                </button>
                <button
                  onClick={() => handleDeleteVendor(vendor.id, vendor.name)}
                           disabled={!canManageVendors}
                  className="p-1.5 rounded-control bg-panel hover:bg-danger/10 border border-line text-muted hover:text-danger transition-colors"
                  title="Delete Vendor"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div></section>

{filteredVendors.length === 0 && (
        <DashboardEmptyState inset eyebrow="Vendors & freelancers" icon={loadError ? <AlertCircle size={17}/> : <Users size={17}/>}
          title={loadError
            ? (language === 'id' ? 'Vendor tidak dapat dimuat' : 'Unable to load vendors')
            : (language === 'id' ? (vendors.length ? 'Tidak ada vendor yang cocok' : 'Belum ada vendor') : (vendors.length ? 'No matching vendors found' : 'No vendors yet'))}
          description={loadError
            ? (language === 'id' ? 'Data vendor belum tersedia karena layanan gagal dimuat. Coba muat ulang.' : 'Vendor data is unavailable because the service could not be reached. Try loading again.')
            : vendors.length
              ? (language === 'id' ? 'Tidak ada vendor yang cocok dengan filter saat ini.' : 'No vendors match the current search or filters.')
              : (language === 'id' ? 'Belum ada profil vendor dalam direktori.' : 'Record a vetted Creative or IT contractor to connect their skills, contact and delivery commitments.')}
          action={loadError ? (
            <Button type="button" variant="secondary" icon={<RefreshCw size={14} />} loading={isLoading} onClick={() => void loadVendors()}>
              {language === 'id' ? 'Coba lagi' : 'Retry loading'}
            </Button>
          ) : vendors.length ? (
            <Button type="button" variant="secondary" onClick={() => { (onSearchChange || setSearchQuery)(''); setSelectedCategory('All'); setSelectedType('All'); setStatusFilter('All'); setVettedFilter('All'); }}>
              {language === 'id' ? 'Hapus filter' : 'Clear filters'}
            </Button>
          ) : canManageVendors && !embedded ? (
            <Button type="button" variant="secondary" icon={<Plus size={14}/>} onClick={handleOpenAdd}>
              {language === 'id' ? 'Tambah vendor' : 'Add vendor'}
            </Button>
          ) : undefined}
        />
      )}

      {filteredVendors.length > 0 && (
      <AdminTablePagination
        total={filteredVendors.length}
        page={vendorPage}
        pageSize={vendorPageSize}
        onPageChange={setVendorPage}
        onPageSizeChange={setVendorPageSize}
        itemLabel="vendors"
        slug="vendor-directory-pagination"
      />
      )}

</VendorDirectorySurface>
      {confirmedVendorEmpty && <AdminPanel title={language==='id' ? 'Temukan mitra delivery' : 'Find delivery partners'} description={language==='id' ? 'Tinjau aplikasi vendor dan keahlian yang tercatat.' : 'Review contractor applications and recorded skills before onboarding.'} className="ams-operational-panel ams-overview-panel" headerDivider={false} bodyClassName="ams-v2-team-next">
        {canReviewVendorIntake && <DashboardControl to="/admin/inbox?view=vendor-intake" variant="quiet" icon={<Mail size={17}/>} trailingIcon={<ArrowUpRight size={14}/>}>{language==='id' ? 'Tinjau aplikasi vendor' : 'Review vendor intake'}</DashboardControl>}
        {canViewSkillMatrix && <DashboardControl to="/admin/vendors?view=skill-matrix" variant="quiet" icon={<Layers size={17}/>} trailingIcon={<ArrowUpRight size={14}/>}>{language==='id' ? 'Matriks keahlian' : 'Skills & Service Matrix'}</DashboardControl>}
        <p>{language==='id' ? 'Aplikasi Inbox tidak otomatis menjadi vendor. Profil tersimpan adalah direktori resmi.' : 'Inbox applications do not automatically become vendors. Save a canonical vendor profile after review.'}</p>
      </AdminPanel>}</div>
      </div>

      {/* Detail Slideover Drawer */}
      {isDrawerOpen && selectedVendor && (
        <Drawer
          slug="vendor-detail-drawer"
          open={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          size={embedded?"lg":"2xl"}
          title={selectedVendor.name}
          description={selectedVendor.primaryCategory}
          footer={(
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                onClick={() => {
                  setIsDrawerOpen(false);
                  handleOpenEdit(selectedVendor);
                }}
              >
                {language === 'id' ? 'Edit Profil' : 'Edit Profile'}
              </Button>
            </div>
          )}
        >
          <div className={embedded?"space-y-4 text-xs font-sans":"space-y-4 text-xs font-sans ams-accounting-inspection"}>
            <div>
              <div className={embedded?"py-4 space-y-4 text-xs font-sans":"space-y-4 text-xs font-sans"}>
                <div>
                  <span className="text-[10px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Kontak & Lokasi' : 'Contact & Location'}
                  </span>
                  <div className="space-y-1.5 bg-panel p-4 rounded-card border border-line">
                    <div className="flex items-center gap-2 text-muted">
                      <Mail size={13} className="text-accent" />
                      <a href={`mailto:${selectedVendor.email}`} className="text-fg hover:underline">
                        {selectedVendor.email}
                      </a>
                    </div>
                    <div className="flex items-center gap-2 text-muted">
                      <Phone size={13} className="text-success" />
                      <span>{selectedVendor.phone}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted">
                      <Globe size={13} className="text-info" />
                      <span>{selectedVendor.location}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Tarif & Kontrak' : 'Rate & Contracts'}
                  </span>
                  <div className="bg-panel p-4 rounded-card border border-line flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-sans text-muted">Standard Hourly</span>
                      <p className="text-sm font-sans font-semibold text-success">
                        {embedded ? formatNativeAmount(selectedVendor.hourlyRate, selectedVendor.currency || 'IDR', true) : formatAmount(selectedVendor.hourlyRate, currency)}/hr
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-sans text-muted">Engagement</span>
                      <p className="text-xs font-semibold text-fg capitalize">{selectedVendor.type.replace('_', ' ')}</p>
                    </div>
                  </div>
                </div>

                {selectedVendor.notes && (
                  <div>
                    <span className="text-[10px] font-sans text-muted normal-case block mb-1">
                      {language === 'id' ? 'Catatan Kinerja' : 'Performance Notes'}
                    </span>
                    <div className="bg-panel p-4 rounded-card border border-line text-muted leading-relaxed">
                      {selectedVendor.notes}
                    </div>
                  </div>
                )}
              </div>
            </div>

          </div>
        </Drawer>
      )}

      {/* Add / Edit Modal */}
      <Drawer slug="vendor-editor-drawer"
        open={isModalOpen}
        onClose={closeSupplierEditor}
        closeOnOutsideClick={!supplierDirty}
        size="2xl"
        title={editingVendor ? (language === 'id' ? 'Edit Profil Vendor' : embedded ? 'Edit supplier' : 'Edit Vendor Profile') : (language === 'id' ? 'Tambah Vendor Baru' : embedded ? 'New supplier' : 'Add New Talent Vendor')}
        description={language === 'id' ? 'Kelola profil, keahlian, dan evaluasi SLA vendor.' : 'Manage vendor profile, skills, and SLA review.'}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={closeSupplierEditor}>
              {language === 'id' ? 'Batal' : 'Cancel'}
            </Button>
            <Button type="submit" form="vendor-form">
              {language === 'id' ? 'Simpan Vendor' : embedded ? 'Save supplier' : 'Save Vendor'}
            </Button>
          </>
        )}
      >
            <form id="vendor-form" data-ams-feature-slug="vendor-form" data-ams-slug="vendor-form" onSubmit={handleSaveVendor} onChange={() => setSupplierDirty(true)} className={embedded ? "ams-billing-editor ams-finance-spend-editor" : "ams-billing-editor ams-finance-spend-editor ams-drawer-sections"}>
              {!embedded&&<div className="ams-drawer-form-section"><h3 className="text-sm font-semibold text-fg">Contact information</h3><p className="text-xs text-muted">Canonical vendor identity and work contact.</p></div>}
              <div className="grid grid-cols-1 gap-3 ams-v2-vendor-form-pair">
                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Nama Lengkap *' : 'Contact name *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={e => setFormName(e.target.value)}
                    aria-label="Contact name" placeholder="e.g. Dimas Pratama"
                    className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Nama Perusahaan / Studio' : 'Company / Studio'}
                  </label>
                  <input
                    type="text"
                    value={formCompany}
                    onChange={e => setFormCompany(e.target.value)}
                    aria-label="Company or studio" placeholder="e.g. PixelCraft Studio"
                    className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 ams-v2-vendor-form-pair">
                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">Email *</label>
                  <input
                    type="email"
                    required
                    value={formEmail}
                    onChange={e => setFormEmail(e.target.value)}
                    aria-label="Email" placeholder="talent@example.com"
                    className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Telepon / WhatsApp' : 'Phone / WhatsApp'}
                  </label>
                  <input
                    type="text"
                    value={formPhone}
                    onChange={e => setFormPhone(e.target.value)}
                    aria-label="Phone or WhatsApp" placeholder="+62 812..."
                    className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              {!embedded&&<div className="ams-drawer-form-section border-t border-line"><h3 className="text-sm font-semibold text-fg">Service and engagement</h3><p className="text-xs text-muted">Recorded service category, engagement type and rate.</p></div>}
              <div className="grid grid-cols-1 gap-3 ams-v2-vendor-form-pair">
                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Kategori Layanan' : 'Category'}
                  </label>
                  <CustomSelect stable withinDrawer={!embedded}
                    className="w-full" triggerClassName="w-full h-10" aria-label={language==='id' ? 'Kategori layanan' : 'Category'}
                    value={formCategory}
                    onChange={val => { setSupplierDirty(true); setFormCategory(val as any); }}
                    options={[
                      { value: 'Frontend Dev', label: 'Frontend Dev' },
                      { value: 'Backend Dev', label: 'Backend Dev' },
                      { value: 'UI/UX Design', label: 'UI/UX Design' },
                      { value: 'DevOps & Cloud', label: 'DevOps & Cloud' },
                      { value: '3D & Motion', label: '3D & Motion' },
                      { value: 'SEO & Copy', label: 'SEO & Copy' }
                    ]}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Tarif per Jam (IDR)' : 'Hourly Rate (IDR)'}
                  </label>
                  <input
                    type="number"
                    value={formRate}
                    onChange={e => setFormRate(e.target.value==='' ? '' : Number(e.target.value))}
                    placeholder={language==='id' ? 'Tarif yang disepakati' : 'Agreed rate'}
                    className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 ams-v2-vendor-form-pair">
                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Tipe Kemitraan' : 'Engagement Type'}
                  </label>
                  <CustomSelect stable withinDrawer={!embedded}
                    className="w-full" triggerClassName="w-full h-10" aria-label={language==='id' ? 'Tipe kemitraan' : 'Engagement type'}
                    value={formType}
                    onChange={val => { setSupplierDirty(true); setFormType(val as any); }}
                    options={[
                      { value: 'freelancer', label: 'Freelancer' },
                      { value: 'contractor', label: 'Contractor' },
                      { value: 'agency_partner', label: 'Agency Partner' }
                    ]}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                    {language === 'id' ? 'Status' : 'Status'}
                  </label>
                  <CustomSelect stable withinDrawer={!embedded}
                    className="w-full" triggerClassName="w-full h-10" aria-label="Status"
                    value={formStatus}
                    onChange={val => { setSupplierDirty(true); setFormStatus(val as any); }}
                    options={[
                      { value: 'active', label: 'Active' },
                      { value: 'under_review', label: 'Under Review' },
                      { value: 'inactive', label: 'Inactive' }
                    ]}
                  />
                </div>
              </div>

              <div className="ams-v2-vendor-form-pair grid gap-3"><label className="block"><span className="text-[11px] text-muted">{language==='id' ? 'Rating review (1–5)' : 'Review rating (1–5)'}</span><input type="number" min={1} max={5} step="0.1" value={formRating} onChange={e=>setFormRating(Number(e.target.value))} className="ams-control mt-1 w-full"/><span className="mt-1 block text-xs text-muted">{language==='id' ? 'Konfirmasi atau sesuaikan nilai awal sistem.' : 'Confirm or adjust the existing AMS default before saving.'}</span></label><label className="block"><span className="text-[11px] text-muted">{language==='id' ? 'Lokasi' : 'Location'}</span><input type="text" value={formLocation} onChange={e=>setFormLocation(e.target.value)} placeholder={language==='id' ? 'Kota, negara' : 'City, country'} className="ams-control mt-1 w-full"/></label></div>

              {!embedded&&<div className="ams-drawer-form-section border-t border-line"><h3 className="text-sm font-semibold text-fg">Verification and capabilities</h3><p className="text-xs text-muted">Record evidence-backed vetting, capabilities and review notes.</p></div>}
              {/* Vetted Status Verification Toggle */}
              <div className="p-4 rounded-card bg-panel border border-line flex items-center justify-between">
                <div>
                  <span className="text-xs font-semibold text-fg flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-accent" />
                    <span>{language === 'id' ? 'Mitra Terverifikasi (Vetted)' : 'Kapitech Vetted Talent'}</span>
                  </span>
                  <p className="text-[11px] text-muted mt-0.5">
                    {language === 'id'
                      ? 'Tandai bahwa portfolio, NDA, dan review SLA telah divalidasi oleh partner agensi.'
                      : 'Select only after the NDA, portfolio deliverables, and background review have been verified.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={formIsVetted}
                  onChange={e => setFormIsVetted(e.target.checked)}
                  className="w-4 h-4 rounded-badge bg-panel border-line text-accent focus:ring-0 focus:ring-offset-0 cursor-pointer"
                />
              </div>

              <div>
                <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                  {language === 'id' ? 'Keahlian (pisahkan koma)' : 'Skills (comma separated)'}
                </label>
                <input
                  type="text"
                  value={formSkills}
                  onChange={e => setFormSkills(e.target.value)}
                  placeholder="Next.js, Tailwind, Docker, Three.js"
                  className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="text-[11px] font-sans text-muted normal-case block mb-1">
                  {language === 'id' ? 'Catatan & Evaluasi SLA' : 'Notes & SLA Review'}
                </label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder="Reliable performance and clean deliverables..."
                  className="w-full px-3 py-2 rounded-control bg-panel border border-line text-xs font-sans text-fg focus:outline-none focus:border-accent"
                />
              </div>

            </form>
      </Drawer>
      <ConfirmDialog
        open={discardSupplier}
        onClose={() => setDiscardSupplier(false)}
        title={language === 'id' ? 'Buang perubahan?' : 'Discard unsaved changes?'}
        description={language === 'id' ? 'Perubahan profil belum disimpan.' : 'Supplier profile changes have not been saved.'}
        confirmLabel={language === 'id' ? 'Buang perubahan' : 'Discard changes'}
        cancelLabel={language === 'id' ? 'Lanjut edit' : 'Keep editing'}
        onConfirm={() => { setDiscardSupplier(false); setSupplierDirty(false); setIsModalOpen(false); }}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={language === 'id' ? 'Hapus vendor?' : 'Delete vendor?'}
        description={language === 'id' ? `Vendor ${deleteTarget?.name || ''} akan dihapus dari direktori.` : `Vendor ${deleteTarget?.name || ''} will be removed from the directory.`}
        confirmLabel={language === 'id' ? 'Hapus' : 'Delete'}
        onConfirm={() => { if (deleteTarget) void confirmDeleteVendor(deleteTarget.id); }}
      />
    </VendorWorkspaceContainer>
  );
};
