import { CmsPublicationIcon } from '../../components/admin/cms/CmsPublicationIcon';
import { CmsRegisterScope, cmsPublicationOptions } from '../../components/admin/cms/CmsRegisterScope';
import React, { useState, useEffect } from 'react';
import { Users, Plus, Star, Edit3, Trash2, Check, MessageSquare, MapPin, X } from 'lucide-react';
import type { TestimonialItem } from '../../lib/cmsStore';
import { api } from '../../lib/apiClient';
import { useLanguage } from '../../lib/LanguageContext';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Drawer } from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import { Button } from '../../components/ui/Button';
import { AdminPanel, AdminDataTableShell, AdminRegisterLoading, AdminModuleHeader, AdminWorkspaceBreadcrumb, AdminModuleNotice, AdminStatusBadge, AdminPageShell, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';

const normalizeCmsTestimonial = (item: TestimonialItem): TestimonialItem => ({
  ...item,
  id: String(item?.id || 'testimonial-' + Date.now().toString(36)),
  quote: String(item?.quote || ''),
  quoteId: String(item?.quoteId || ''),
  author: String(item?.author || 'Anonymous client'),
  role: String(item?.role || ''),
  company: String(item?.company || ''),
  location: String(item?.location || ''),
  rating: Number.isFinite(Number(item?.rating)) ? Math.min(5, Math.max(1, Number(item.rating))) : 5,
  // Preserve legacy testimonials without the newer flag; explicit false remains a draft.
  // New testimonial forms still start with isPublished: false.
  isPublished: item?.isPublished !== false,
});

export const AdminCmsTestimonials: React.FC = () => {
  const { language } = useLanguage();
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [editingItem, setEditingItem] = useState<TestimonialItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; author: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [publicationFilter, setPublicationFilter] = useState<'all' | 'published' | 'draft'>('all');

  const loadData = async () => {
    setIsLoading(true); setLoadError(null);
    try {
      const res = await api.cms.getTestimonials();
      if (res.success && Array.isArray(res.data?.testimonials)) setTestimonials(res.data.testimonials.filter(Boolean).map(normalizeCmsTestimonial));
      else setLoadError(res.error || 'Unable to load testimonials.');
    } catch { setLoadError('Unable to load testimonials. Check the connection and retry.'); }
    finally { setIsLoading(false); }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const filteredTestimonials = testimonials.filter((item) => {
    const matchesPublicationState = publicationFilter === 'all'
      || (publicationFilter === 'published' ? item.isPublished === true : item.isPublished !== true);
    if (!matchesPublicationState) return false;
    const query = searchQuery.trim().toLowerCase();
    if (!query) return true;
    return [item.author, item.role, item.company, item.location, item.quote, item.quoteId]
      .map((value) => String(value || '').toLowerCase())
      .some((value) => value.includes(query));
  });
  const totalTestimonialPages = Math.max(1, Math.ceil(filteredTestimonials.length / pageSize));
  const pagedTestimonials = filteredTestimonials.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, publicationFilter, pageSize]);

  useEffect(() => {
    setPage((current) => Math.min(current, totalTestimonialPages));
  }, [totalTestimonialPages]);

  const handleTogglePublished = async (item: TestimonialItem) => {
    const nextPublished = item.isPublished !== true;
    try {
      const res = await api.cms.updateTestimonial(item.id, { isPublished: nextPublished });
      if (!res.success) {
        setStatusMessage(res.error || (language === 'id' ? 'Status publikasi gagal diperbarui.' : 'Publication status could not be updated.'));
      } else {
        await loadData();
        setStatusMessage(nextPublished
          ? (language === 'id' ? 'Status CMS tersimpan sebagai Dipublikasikan. Periksa halaman Testimoni publik untuk memastikan visibilitas.' : 'CMS status saved as Published. Verify the public Testimonials page to confirm visibility.')
          : (language === 'id' ? 'Status CMS tersimpan sebagai Draf. Periksa halaman Testimoni publik untuk memastikan perubahan visibilitas.' : 'CMS status saved as Draft. Verify the public Testimonials page to confirm visibility changes.'));
      }
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : (language === 'id' ? 'Status publikasi gagal diperbarui.' : 'Publication status could not be updated.'));
    }
    window.setTimeout(() => setStatusMessage(null), 3000);
  };

  const handleOpenAdd = () => {
    setStatusMessage(null);
    const template: TestimonialItem = {
      id: 'testi_' + Date.now().toString(36),
      quote: '',
      quoteId: '',
      author: '',
      role: '',
      company: '',
      location: '',
      rating: 5,
      isPublished: false
    };
    setEditingItem(template);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item: TestimonialItem) => {
    setStatusMessage(null);
    setEditingItem({ ...item });
    setIsModalOpen(true);
  };

  const handleDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const res = await api.cms.deleteTestimonial(deleteTarget.id);
      if (!res.success) {
        setStatusMessage(res.error || 'Delete failed.');
        return;
      }
      setDeleteTarget(null);
      await loadData();
      setStatusMessage('Testimoni berhasil dihapus.');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Delete failed.');
    } finally {
      setIsDeleting(false);
    }
    setTimeout(() => setStatusMessage(null), 3000);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!editingItem || !editingItem.author.trim() || (!editingItem.quoteId && !editingItem.quote)) {
      setStatusMessage('Nama author dan isi kutipan testimoni wajib diisi.');
      return;
    }

    setIsSaving(true);
    try {
      const exists = testimonials.some(item => item.id === editingItem.id);
      const res = exists
        ? await api.cms.updateTestimonial(editingItem.id, editingItem)
        : await api.cms.createTestimonial(editingItem);
      if (!res.success) {
        setStatusMessage(res.error || 'Failed to save testimonial.');
        return;
      }
      setIsModalOpen(false);
      setEditingItem(null);
      await loadData();
      setStatusMessage(editingItem.isPublished === true
        ? (language === 'id' ? 'Status CMS tersimpan sebagai Dipublikasikan. Periksa halaman Testimoni publik untuk memastikan visibilitas.' : 'CMS status saved as Published. Verify the public Testimonials page to confirm visibility.')
        : (language === 'id' ? 'Testimoni disimpan sebagai Draf di CMS. Publikasikan dari daftar saat siap.' : 'Testimonial saved as a draft in the CMS. Publish it from the directory when ready.'));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Failed to save testimonial.');
    } finally {
      setIsSaving(false);
    }
    setTimeout(() => setStatusMessage(null), 3000);
  };

  return (
    <AdminPageShell featureSlug="cms-testimonials-module" className="ams-cms-module">
      
      <AdminModuleHeader slug="cms-testimonials-header"
        className="mb-0"
        title="Testimonials"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Website CMS','Testimonials']}/>}
        description={language === 'id'
          ? 'Kelola ulasan klien, feedback kepuasan, dan rekomendasi eksekutif yang tampil di homepage.'
          : 'Manage client reviews, enterprise feedback, and executive recommendations on the homepage.'}
        actions={
          <Button
            type="button"
            variant="primary"
            icon={<Plus size={14} />}
            onClick={handleOpenAdd}
          >
            {language === 'id' ? 'Tambah testimoni' : 'Add testimonial'}
          </Button>
        }
      />
      <AdminPanel title="Testimonial directory" className="ams-operational-panel ams-overview-panel ams-cms-register" actions={<span role="status" className="text-xs text-muted tabular-nums">{isLoading ? 'Loading testimonials…' : loadError ? 'Register unavailable' : <>{filteredTestimonials.length} of {testimonials.length} testimonials</>}</span>}>
      <CmsRegisterScope slug="cms-testimonials-publication-filter" ariaLabel="Testimonial publication status" value={publicationFilter} onChange={value=>{setPublicationFilter(value as 'all'|'published'|'draft');setPage(1);}} options={cmsPublicationOptions(testimonials.length,testimonials.filter(item=>item.isPublished === true).length,!isLoading&&!loadError, language==='id' ? {all:'Semua',published:'Dipublikasikan',draft:'Draf'} : undefined)} countsNote={!isLoading&&!loadError}/>
      <AdminFilterToolbar compactFields
        slug="cms-testimonials-filters"
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search author, company, role, location, or quote..."
        searchLabel="Search testimonials"
        activeFilterCount={0}
        onReset={() => { setSearchQuery('');  setPublicationFilter('all'); setPage(1); }}
      >
      </AdminFilterToolbar>

{statusMessage && (
        <AdminModuleNotice
          tone={/failed|could not|unable|error|gagal|wajib|required/i.test(statusMessage) ? 'danger' : 'success'}
          onDismiss={() => setStatusMessage(null)}
        >
          {statusMessage}
        </AdminModuleNotice>
      )}





      {isLoading ? (
        <AdminRegisterLoading embedded label="Loading testimonials" columns={["Client", "Company / role", "Rating", "Quote", "Location", "Status", "Actions"]} rows={4} />
      ) : loadError ? (
        <div className="rounded-card border border-danger/20 bg-danger/10 p-4">
          <p className="text-sm font-semibold text-fg">Unable to load testimonials</p>
          <p className="mt-1 text-xs leading-5 text-muted">{loadError}</p>
          <Button className="mt-4" variant="secondary" onClick={() => void loadData()}>Retry</Button>
        </div>
      ) : filteredTestimonials.length === 0 ? (
        <AdminDataTableShell embedded>
          <DashboardEmptyState inset eyebrow="Testimonials" icon={<MessageSquare size={17} />}
            title={testimonials.length === 0 ? 'No testimonials yet' : 'No matching testimonials'}
            description={testimonials.length === 0 ? 'Testimonials appear here after they are added to CMS.' : 'Adjust the search or publication filter.'}
            action={!(testimonials.length === 0) ? <Button type="button" variant="secondary" onClick={() => { setSearchQuery(''); setPublicationFilter('all'); setPage(1); }}>Reset filters</Button> : undefined} />
        </AdminDataTableShell>
      ) : (
        <AdminDataTableShell embedded slug="cms-testimonials-directory">
          <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="cms-testimonials-mobile-register" role="list" aria-label="Testimonial cards">
              {pagedTestimonials.map((item) => (
                <article key={item.id} role="listitem" data-ams-slug={'cms-testimonial-card-' + item.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-fg">{item.author}</p>
                      <p className="mt-1 break-words text-[11px] text-muted">{item.company || 'Company not set'}{item.role ? ' · ' + item.role : ''}</p>
                    </div>
                    <span className={'inline-flex shrink-0 rounded-badge border px-2 py-1 text-[10px] font-semibold ' + (item.isPublished === true ? 'border-success/20 bg-success/10 text-success' : 'border-line bg-panel text-muted')}>{item.isPublished === true ? 'Published' : 'Draft'}</span>
                  </div>
                  <div className="mt-3 flex items-center gap-2 text-warning" aria-label={String(item.rating) + ' out of 5 stars'}>
                    <Star size={14} fill="currentColor" aria-hidden="true" /><span className="text-xs tabular-nums text-fg">{item.rating}/5</span>
                  </div>
                  <blockquote className="mt-3 border-l-2 border-line pl-3 text-xs leading-5 text-fg">“{item.quoteId || item.quote || 'No quote provided.'}”</blockquote>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <span className="inline-flex min-w-0 items-center gap-1.5 break-words text-[10px] text-muted"><MapPin size={11} className="shrink-0" />{item.location || 'Location not set'}</span>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button type="button" onClick={() => void handleTogglePublished(item)} className={["inline-flex min-h-9 items-center justify-center gap-1.5 rounded-control border px-3 text-[10px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", "border-line bg-panel text-fg hover:bg-panel-hover"].join(" ")} aria-pressed={item.isPublished === true} aria-label={(item.isPublished === true ? "Unpublish " : "Publish ") + item.author} title={item.isPublished === true ? "Move to draft" : "Publish testimonial"}>{<CmsPublicationIcon published={item.isPublished === true} size={12}/>}{item.isPublished === true ? "Unpublish" : "Publish"}</button>
                      <button type="button" onClick={() => handleOpenEdit(item)} className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-panel-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={'Edit ' + item.author} title="Edit testimonial"><Edit3 size={13} /></button>
                      <button type="button" onClick={() => setDeleteTarget({ id: item.id, author: item.author })} className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={'Delete ' + item.author} title="Delete testimonial"><Trash2 size={13} /></button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            <div data-ams-feature-slug="cms-testimonials-table-scroll" data-ams-slug="cms-testimonials-table-scroll" className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable testimonials register">
            <table className="ams-data-table w-full min-w-[980px] table-fixed text-left">
              <thead>
                <tr className="border-b border-line bg-bg text-[10px] font-medium text-muted">
                  <th className="px-3 py-3">Client</th>
                  <th className="w-[16%] px-3 py-3">Company / role</th>
                  <th className="w-[9%] px-3 py-3">Rating</th>
                  <th className="w-[22%] px-3 py-3">Quote</th>
                  <th className="w-[11%] px-3 py-3">Location</th>
                  <th className="w-[10%] px-3 py-3">Status</th>
                  <th className="px-3 py-3 text-right ams-register-actions-cell ams-cms-actions-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {pagedTestimonials.map((item) => (
                  <tr key={item.id} className="h-10 transition-colors hover:bg-bg/60">
                    <td className="px-3 py-2">
                      <ProfileIdentity profile={{ name: item.author, role: item.role || undefined, contextLabel: item.company || undefined }} showRole={false} size="sm" />
                    </td>
                    <td className="px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-fg">{item.company || 'Company not set'}</p>
                        <p className="mt-0.5 truncate text-[10px] text-muted">{item.role || 'Role not set'}</p>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2 text-warning" aria-label={String(item.rating) + ' out of 5 stars'}>
                        <Star size={14} fill="currentColor" aria-hidden="true" /><span className="text-xs tabular-nums text-fg">{item.rating}/5</span>
                      </div>
                    </td>
                    <td className="max-w-[360px] px-4 py-2.5">
                      <p className="line-clamp-2 text-[11px] leading-4 text-muted">“{item.quoteId || item.quote || 'No quote provided.'}”</p>
                    </td>
                    <td className="px-3 py-2">
                      <span className="inline-flex items-center gap-1 text-[10px] text-muted"><MapPin size={11} />{item.location || 'Not set'}</span>
                    </td>
                    <td className="px-3 py-2"><AdminStatusBadge tone={item.isPublished === true ? 'success' : 'neutral'}>{item.isPublished === true ? 'Published' : 'Draft'}</AdminStatusBadge></td>
                    <td className="ams-register-actions-cell ams-cms-actions-3 px-3 py-2">
                      <div className="ams-register-action-group">
                        <button type="button" onClick={() => handleOpenEdit(item)} className="ams-register-action" aria-label={'Edit ' + item.author} title="Edit testimonial"><Edit3 size={13} /></button>
                        <button type="button" onClick={() => void handleTogglePublished(item)} className="ams-register-action" aria-pressed={item.isPublished === true} aria-label={(item.isPublished === true ? "Unpublish " : "Publish ") + item.author} title={item.isPublished === true ? "Unpublish testimonial" : "Publish testimonial"}>{<CmsPublicationIcon published={item.isPublished === true} size={15}/>}</button>
                        <button type="button" onClick={() => setDeleteTarget({ id: item.id, author: item.author })} className="ams-register-action" aria-label={'Delete ' + item.author} title="Delete testimonial" data-action-tone="danger"><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AdminTablePagination total={filteredTestimonials.length} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="testimonials" slug="cms-testimonials-pagination" />
        </AdminDataTableShell>
      )}


      </AdminPanel>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={language === 'id' ? 'Hapus testimoni?' : 'Delete testimonial?'}
        description={deleteTarget
          ? language === 'id'
            ? `Testimoni dari ${deleteTarget.author} akan dihapus dari CMS dan tidak lagi tampil di situs publik.`
            : `The testimonial from ${deleteTarget.author} will be permanently removed from the CMS and will no longer appear on the public site.`
          : ''}
        confirmLabel={language === 'id' ? 'Hapus testimoni' : 'Delete testimonial'}
        cancelLabel={language === 'id' ? 'Batal' : 'Cancel'}
        onConfirm={() => void handleDelete()}
        onClose={() => !isDeleting && setDeleteTarget(null)}
        loading={isDeleting}
      />

      {/* Modal: Add / Edit Testimonial */}
      {isModalOpen && editingItem && (
        <Drawer slug="cms-testimonial-editor-drawer"
          open={isModalOpen}
          onClose={() => !isSaving && setIsModalOpen(false)}
          closeOnEscape={!isSaving}
          size="2xl"
          title={editingItem.author ? `Edit: ${editingItem.author}` : (language === 'id' ? 'Tambah Testimoni Klien' : 'Add client testimonial')}
          footer={(
            <>
              <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)} disabled={isSaving}>
                {language === 'id' ? 'Batal' : 'Cancel'}
              </Button>
              <Button type="submit" form="testimonial-form" loading={isSaving}>
                {language === 'id' ? 'Simpan Testimoni' : 'Save Testimonial'}
              </Button>
            </>
          )}
        >
          <div className="space-y-4">
            <form id="testimonial-form" data-ams-feature-slug="cms-testimonial-form" data-ams-slug="cms-testimonial-form" onSubmit={handleSaveModal} className="ams-drawer-sections ams-cms-editor">
              {statusMessage&&<AdminModuleNotice tone="danger" onDismiss={()=>setStatusMessage(null)}>{statusMessage}</AdminModuleNotice>}
              <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
                <h3 className="text-sm font-semibold text-fg">{language==='id'?'Identitas klien':'Client attribution'}</h3>
              <div>
                <label className="block text-xs font-sans text-muted mb-1 font-semibold">
                  {language === 'id' ? 'Nama Klien / Eksekutif *' : 'Client / Executive Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={editingItem.author}
                  onChange={(e) => setEditingItem({ ...editingItem, author: e.target.value })}
                  placeholder="e.g., Marcus Thorne"
                  className="ams-control w-full text-xs"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-sans text-muted mb-1 font-semibold">
                    {language === 'id' ? 'Jabatan' : 'Role / Position'}
                  </label>
                  <input
                    type="text"
                    value={editingItem.role}
                    onChange={(e) => setEditingItem({ ...editingItem, role: e.target.value })}
                    placeholder="e.g., VP of Product"
                    className="ams-control w-full text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-sans text-muted mb-1 font-semibold">
                    {language === 'id' ? 'Perusahaan' : 'Company'}
                  </label>
                  <input
                    type="text"
                    value={editingItem.company}
                    onChange={(e) => setEditingItem({ ...editingItem, company: e.target.value })}
                    placeholder="e.g., Finova Global"
                    className="ams-control w-full text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-sans text-muted mb-1 font-semibold">
                  {language === 'id' ? 'Lokasi Klien' : 'Client Location'}
                </label>
                <input
                  type="text"
                  value={editingItem.location}
                  onChange={(e) => setEditingItem({ ...editingItem, location: e.target.value })}
                  placeholder="e.g., Jakarta, Indonesia"
                  className="ams-control w-full text-xs"
                />
              </div>

              </section>
              <section className="ams-drawer-form-section border-t border-line" data-ams-drawer-layout="sections">
                <h3 className="text-sm font-semibold text-fg">{language==='id'?'Kutipan testimoni':'Testimonial content'}</h3>
              <div>
                <label className="block text-xs font-sans text-muted mb-1 font-semibold">
                  {language === 'id' ? 'Isi Kutipan Testimoni *' : 'Testimonial Quote *'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={editingItem.quoteId || editingItem.quote}
                  onChange={(e) => setEditingItem({ ...editingItem, quoteId: e.target.value, quote: e.target.value })}
                  placeholder={language === 'id' ? 'Ceritakan dampak positif atau kecepatan kerja sama dengan Kapitech...' : 'Share client feedback, impact, and delivery speed...'}
                  className="w-full ams-control text-xs text-fg font-sans"
                />
              </div>

            <AdminModuleNotice tone="info">{language==='id'?'Pastikan izin publikasi klien sebelum menerbitkan. Persetujuan tidak tercatat di editor ini.':'Confirm client permission before publishing. Consent is not recorded in this editor.'}</AdminModuleNotice>
              </section>
            </form>
          </div>
        </Drawer>
      )}

    </AdminPageShell>
  );
};
export default AdminCmsTestimonials;
