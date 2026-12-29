import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  SearchX,
  X,
  LayoutDashboard,
  Layers,
  Briefcase,
  Receipt,
  Users,
    Inbox,
  Settings,
  ArrowRight,
  FileText,
  FolderOpen,
  Loader2
} from '../../lib/untitled-ui-icon-bridge';
import { useLanguage } from '../../lib/LanguageContext';
import { getAdminSession } from '../../lib/adminAuth';
import { useRbacRole } from '../../lib/rbacEngine';
import { api } from '../../lib/apiClient';
import { Modal } from '../ui/Modal';
import Button from '../ui/Button';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SearchResult {
  id: string | number;
  type: string;
  name: string;
  url: string;
  status?: string;
  owner?: string;
}

interface QuickAction {
  id: string;
  title: string;
  category: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  action: () => void;
  moduleKey?: string;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose }) => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const session = getAdminSession();
  const { isAllowed } = useRbacRole(
    session?.user?.stakeholderType,
    session?.user?.division,
    session?.user?.role,
    session?.user?.permissions
  );
  const searchRequestId = useRef(0);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchUnavailable, setSearchUnavailable] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const resultsId = 'ams-global-search-results';
  const optionId = (index: number) => resultsId + '-option-' + index;
  const selectableItemsRef = useRef<Array<
    { kind: 'result'; result: SearchResult } | { kind: 'action'; action: QuickAction }
  >>([]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSearchResults([]);
      setSearchUnavailable(false);
      setActiveIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!query.trim()) {
      searchRequestId.current += 1;
      setSearchResults([]);
      setSearchUnavailable(false);
      setIsSearching(false);
      return;
    }

    const requestId = ++searchRequestId.current;
    setSearchResults([]);
    setSearchUnavailable(false);
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.search.query(query);
        if (requestId !== searchRequestId.current) return;
        if (res.success && Array.isArray(res.data?.results)) {
          setSearchResults((res.data.results as SearchResult[]).filter((result) => {
            const resultPath = result.url.startsWith('http')
              ? new URL(result.url, window.location.origin).pathname
              : result.url.split(/[?#]/)[0];
            const removedPaths = ['/admin/crm', '/admin/proposals', '/admin/approvals', '/admin/clients/lead-accounts'];
            return !removedPaths.some((path) => resultPath === path || resultPath.startsWith(path + '/'));
          }));
        } else {
          setSearchResults([]);
          setSearchUnavailable(true);
        }
      } catch {
        if (requestId === searchRequestId.current) { setSearchResults([]); setSearchUnavailable(true); }
      } finally {
        if (requestId === searchRequestId.current) setIsSearching(false);
      }
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, searchResults.length]);

  const quickActions: QuickAction[] = [
    {
      id: 'nav_dash',
      title: language === 'id' ? 'Buka Dashboard Overview' : 'Open Dashboard Overview',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: LayoutDashboard,
      label: 'Dashboard',
      moduleKey: 'dashboard',
      action: () => { navigate('/admin/dashboard'); onClose(); }
    },
    {
      id: 'nav_inbox',
      title: language === 'id' ? 'Lihat Inbox Formulir Masuk' : 'View Inbound Inquiries Inbox',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: Inbox,
      label: 'Inbox',
      moduleKey: 'inbox',
      action: () => { navigate('/admin/inbox'); onClose(); }
    },
    {
      id: 'nav_projects',
      title: language === 'id' ? 'Lihat Client Projects & Task Execution' : 'View Client Projects & Tasks',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: Layers,
      label: language === 'id' ? 'Proyek' : 'Projects',
      moduleKey: 'projects',
      action: () => { navigate('/admin/projects'); onClose(); }
    },
    {
      id: 'nav_clients',
      title: language === 'id' ? 'Buka Direktori Klien' : 'Open Client Directory',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: Users,
      label: language === 'id' ? 'Klien' : 'Clients',
      moduleKey: 'clients',
      action: () => { navigate('/admin/clients/all-clients'); onClose(); }
    },
    {
      id: 'nav_invoicing',
      title: language === 'id' ? 'Buka Finance' : 'Open Finance',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: Receipt,
      label: language === 'id' ? 'Keuangan' : 'Finance',
      moduleKey: 'invoicing',
      action: () => { navigate('/admin/finance'); onClose(); }
    },
    {
      id: 'nav_team',
      title: language === 'id' ? 'Buka Team & Resources' : 'Open Team & Resources',
      category: language === 'id' ? 'Navigasi' : 'Navigation',
      icon: Users,
      label: language === 'id' ? 'Tim & Sumber Daya' : 'Team & Resources',
      moduleKey: 'timelogs',
      action: () => { navigate('/admin/team'); onClose(); }
    },
    {
      id: 'nav_documents',
      title: language === 'id' ? 'Brankas Dokumen & Aset' : 'Documents & Asset Vault',
      category: language === 'id' ? 'Navigasi' : 'System',
      icon: FolderOpen,
      label: language === 'id' ? 'Dokumen' : 'Documents',
      moduleKey: 'documents',
      action: () => { navigate('/admin/documents'); onClose(); }
    },
    {
      id: 'nav_cms_projects',
      title: language === 'id' ? 'Kelola Project Portfolio & Case Studies' : 'Manage Project Portfolio & Case Studies',
      category: language === 'id' ? 'CMS' : 'CMS',
      icon: Layers,
      label: language === 'id' ? 'Studi Kasus' : 'Case Studies',
      moduleKey: 'cms_projects',
      action: () => { navigate('/admin/cms/projects'); onClose(); }
    },
    {
      id: 'nav_cms_services',
      title: language === 'id' ? 'Kelola Services Catalog' : 'Manage Services Catalog',
      category: language === 'id' ? 'CMS' : 'CMS',
      icon: Briefcase,
      label: language === 'id' ? 'Katalog Layanan' : 'Services',
      moduleKey: 'services',
      action: () => { navigate('/admin/cms/services'); onClose(); }
    },
    {
      id: 'nav_cms_testimonials',
      title: language === 'id' ? 'Kelola Testimonials' : 'Manage Testimonials',
      category: language === 'id' ? 'CMS' : 'CMS',
      icon: Users,
      label: language === 'id' ? 'Testimoni' : 'Testimonials',
      moduleKey: 'testimonials',
      action: () => { navigate('/admin/cms/testimonials'); onClose(); }
    },
    {
      id: 'nav_settings',
      title: language === 'id' ? 'Pengaturan Sistem & Audit Trail' : 'System Settings & Audit Trail',
      category: language === 'id' ? 'Sistem' : 'System',
      icon: Settings,
      label: language === 'id' ? 'Pengaturan' : 'Settings',
      moduleKey: 'settings',
      action: () => { navigate('/admin/settings'); onClose(); }
    }
  ];

  const filteredActions = quickActions.filter((item) => {
    if (item.moduleKey && !isAllowed(item.moduleKey)) return false;
    return (
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.title.toLowerCase().includes(query.toLowerCase()) ||
      item.category.toLowerCase().includes(query.toLowerCase())
    );
  });

  const selectableItems = [
    ...searchResults.map((result) => ({ kind: 'result' as const, result })),
    ...filteredActions.map((action) => ({ kind: 'action' as const, action }))
  ];
  selectableItemsRef.current = selectableItems;

  // Keep the highlighted command inside the list viewport without moving focus
  // from the search input or scrolling the containing page.
  useEffect(() => {
    if (!isOpen) return;
    const list = listRef.current;
    const selected = document.getElementById(optionId(activeIndex));
    if (!list || !selected) return;
    const bounds = list.getBoundingClientRect();
    const row = selected.getBoundingClientRect();
    if (row.top < bounds.top) list.scrollTop -= bounds.top - row.top;
    else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
  }, [isOpen, activeIndex, searchResults.length, query]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (isOpen) {
          onClose();
        } else {
          window.dispatchEvent(new CustomEvent('open_command_palette'));
        }
        return;
      }

      if (!isOpen) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      // Only the combobox handles option navigation. Enter on Close or Clear
      // must activate that native button, never a highlighted destination.
      if (event.target !== inputRef.current) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const items = selectableItemsRef.current;
        setActiveIndex((index) =>
          items.length ? (index + 1) % items.length : 0
        );
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        const items = selectableItemsRef.current;
        setActiveIndex((index) =>
          items.length
            ? (index - 1 + items.length) % items.length
            : 0
        );
        return;
      }

      const items = selectableItemsRef.current;

      if (event.key === 'Enter' && items.length > 0) {
        event.preventDefault();
        const selected = items[activeIndex];
        if (selected?.kind === 'result') {
          navigate(selected.result.url);
          onClose();
        } else if (selected?.kind === 'action') {
          selected.action.action();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, isOpen, navigate, onClose]);

  const runSelected = (index: number) => {
    const selected = selectableItems[index];
    if (!selected) return;
    if (selected.kind === 'result') {
      navigate(selected.result.url);
      onClose();
    } else {
      selected.action.action();
    }
  };

  const isId = language === 'id';
  const hasOptions = selectableItems.length > 0;

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      size="xl"
      slug="ams-global-command-palette"
      dialogClassName="ams-v2-command-palette"
      title={isId ? 'Pencarian AMS' : 'Search AMS'}
      initialFocusRef={inputRef}
      footer={
        <div className="ams-command-hints">
          <span><kbd>↑ ↓</kbd> {isId ? 'Navigasi' : 'Navigate'}</span>
          <span><kbd>↵</kbd> {isId ? 'Pilih' : 'Select'}</span>
          <span><kbd>Esc</kbd> {isId ? 'Tutup' : 'Close'}</span>
        </div>
      }
    >
      <div className="ams-command-content">
        <div className="ams-v2-command-search-field" data-ams-focus-owner="compound">
          <div className="ams-command-input-row">
            {isSearching ? (
              <Loader2 size={18} className="ams-command-input-icon animate-spin" aria-hidden="true" />
            ) : (
              <Search size={18} className="ams-command-input-icon" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={isId
                ? 'Cari invoice, proyek, klien, atau modul…'
                : 'Search invoices, projects, clients, or modules…'}
              className="ams-v2-command-search-input min-w-0 flex-1 border-0 bg-transparent p-0 outline-none shadow-none focus:border-0 focus:shadow-none"
              aria-label={isId ? 'Pencarian AMS' : 'AMS search'}
              aria-autocomplete="list"
              aria-expanded={hasOptions}
              aria-controls={hasOptions ? resultsId : undefined}
              aria-activedescendant={selectableItems[activeIndex] ? optionId(activeIndex) : undefined}
              autoComplete="off"
            />
            {query ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                aria-label={isId ? 'Hapus pencarian' : 'Clear search'}
                title={isId ? 'Hapus pencarian' : 'Clear search'}
                icon={<X size={16} />}
                className="ams-command-clear"
              />
            ) : (
              <kbd className="ams-command-launch-key">Ctrl / ⌘ K</kbd>
            )}
          </div>
        </div>

        {searchUnavailable && (
          <div className="ams-command-notice" role="status">
            {isId ? 'Pencarian data tidak tersedia. Menu navigasi tetap dapat digunakan.' : 'Record search is unavailable. Navigation commands are still available.'}
          </div>
        )}

        {hasOptions ? (
          <div ref={listRef} id={resultsId} className="ams-command-list custom-scrollbar" role="listbox" aria-label={isId ? 'Hasil pencarian' : 'Command results'}>
            {searchResults.length > 0 && (
              <div role="group" aria-labelledby="ams-command-records-title" className="ams-command-group">
                <div className="ams-command-group-heading" id="ams-command-records-title">
                  <span>{isId ? 'Data AMS' : 'AMS records'}</span>
                  <span>{searchResults.length}</span>
                </div>
                {searchResults.map((result, index) => {
                  const isActive = index === activeIndex;
                  return (
                    <button
                      key={`${result.type}_${result.id}`}
                      id={optionId(index)}
                      type="button"
                      tabIndex={-1}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => runSelected(index)}
                      className="ams-command-option"
                    >
                      <FileText size={16} className="ams-command-option-icon" aria-hidden="true" />
                      <span className="ams-command-option-copy">
                        <span className="ams-command-option-title">{result.name}</span>
                        <span className="ams-command-option-meta">{[result.type, result.status, result.owner].filter(Boolean).join(' · ')}</span>
                      </span>
                      <ArrowRight size={15} className="ams-command-option-arrow" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}

            {filteredActions.length > 0 && (
              <div role="group" aria-labelledby="ams-command-navigation-title" className="ams-command-group">
                <div id="ams-command-navigation-title" className="ams-command-group-heading">
                  {isId ? 'Navigasi' : 'Navigation'}
                </div>
                {filteredActions.map((item, index) => {
                  const selectableIndex = searchResults.length + index;
                  const isActive = selectableIndex === activeIndex;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      id={optionId(selectableIndex)}
                      type="button"
                      tabIndex={-1}
                      role="option"
                      aria-selected={isActive}
                      title={item.title}
                      onMouseEnter={() => setActiveIndex(selectableIndex)}
                      onClick={() => runSelected(selectableIndex)}
                      className="ams-command-option"
                    >
                      <Icon size={16} className="ams-command-option-icon" aria-hidden="true" />
                      <span className="ams-command-option-copy">
                        <span className="ams-command-option-title">{item.label}</span>
                      </span>
                      {item.category === 'CMS' && <span className="ams-command-option-context">Website CMS</span>}
                      <ArrowRight size={15} className="ams-command-option-arrow" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="ams-command-empty" role="status">
            {isSearching ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <SearchX size={20} aria-hidden="true" />}
            <p>{searchUnavailable ? (isId ? 'Data tidak tersedia' : 'Record search unavailable') : isSearching ? (isId ? 'Sedang mencari…' : 'Searching…') : (isId ? 'Tidak ada hasil' : 'No results')}</p>
            {!isSearching && <span>{isId ? 'Coba kata kunci lain.' : 'Try a different keyword.'}</span>}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default CommandPalette;
