import {OwnSessionsDrawer} from '../../components/admin/OwnSessionsWorkspace';
import {AdminWorkspaceTransitionFrame} from '../../components/admin/AdminWorkspaceTransitionFrame';
import {api} from '../../lib/apiClient';
import {useLiveRefresh,useWorkspaceLiveConnection} from '../../lib/liveWorkspace';
import {AuthTransitionContext} from '../../components/admin/RequireAdminAuth';
import {displayAccessIdentity} from '../../lib/amsAccessPolicy';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './AmsV2Shell.css';
import { motion, useReducedMotion } from 'motion/react';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import {
  LayoutDashboard, Inbox, Briefcase, ClipboardCheck, Plus, MoreHorizontal, ReceiptText, ChevronLeft, ChevronRight,
  X,
  LogOut,
  Search,
} from '../../lib/untitled-ui-icon-bridge';
import { getAdminSession, logoutAdmin, hasAdminPermission } from '../../lib/adminAuth';
import { useLanguage } from '../../lib/LanguageContext';
import { CommandPalette } from '../../components/admin/CommandPalette';
import { AdminNotificationCenter } from '../../components/admin/AdminNotificationCenter';
import { Modal } from '../../components/ui/Modal';
import { getAmsRole, getAmsHomePath, getNavigationGroupsForRole, canAccessAmsRoute, isNavigationItemActive } from '../../lib/amsNavigationAccess';
import { carryProjectWorkspaceContext } from '../../lib/projectsWorkspaceNavigation';
import { getAmsModuleSubnavigation, getAmsWorkspaceNavigationModule, isAmsModuleSubnavigationItemActive } from '../../lib/amsModuleSubnavigation';
import { AdminWorkspaceNavigationContext } from '../../components/admin/AdminModulePrimitives';
import { AmsBrandLogo } from '../../components/admin/AmsBrandLogo';
import UserProfileSettingsModal from '../../components/admin/UserProfileSettingsModal';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import { DynamicAdminSidebarNavigation } from '../../components/admin/DynamicAdminSidebar';
import Button from '../../components/ui/Button';
import { ReportingPeriodProvider } from '../../lib/ReportingPeriodContext';
import { getReportingComponentScope } from '../../lib/reportingPeriods';


export const AdminLayout: React.FC = () => {
  const { language } = useLanguage();
  const reduceMotion = useReducedMotion();
  const location = useLocation();
  const verifyingAccess=React.useContext(AuthTransitionContext);
  const reportingComponentScope = getReportingComponentScope(location.pathname, location.search);
  const navigate = useNavigate();
  const session = getAdminSession();
  const amsRole = getAmsRole(session?.user);
  useWorkspaceLiveConnection(session?.user.id);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return window.localStorage.getItem('kapitech_ams_sidebar_collapsed_v2') === '1'; } catch { return false; }
  });
  const [sidebarContentCollapsed,setSidebarContentCollapsed]=useState(sidebarCollapsed);
  useEffect(()=>{if(sidebarCollapsed||reduceMotion){setSidebarContentCollapsed(sidebarCollapsed);return;}const timer=window.setTimeout(()=>setSidebarContentCollapsed(false),165);return()=>window.clearTimeout(timer);},[sidebarCollapsed,reduceMotion]);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [headerHost, setHeaderHost] = useState<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [profileView, setProfileView] = useState<'edit' | 'sessions' | null>(null);
  const [profileName, setProfileName] = useState(
    session?.user.name?.trim() || session?.user.username || 'My account'
  );
  const [profileAvatarUrl, setProfileAvatarUrl] = useState<string | null>(
    () => null
  );
  const [profileBio, setProfileBio] = useState('');
  const [profilePersonalEmail, setProfilePersonalEmail] = useState('');
  const [profileAdditionalPhone, setProfileAdditionalPhone] = useState('');
  const [profilePhone, setProfilePhone] = useState(() => '');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = window.localStorage.getItem('kapitech_ams_theme_v2');
      if (saved === 'light' || saved === 'dark') return saved;
      return 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try { window.localStorage.setItem('kapitech_ams_sidebar_collapsed_v2', sidebarCollapsed ? '1' : '0'); } catch {}
  }, [sidebarCollapsed]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem('kapitech_ams_theme_v2', theme); } catch {}
  }, [theme]);

  useEffect(() => {
    setMobileMenuOpen(false);
    setQuickActionsOpen(false);
  }, [location.pathname, location.search]);

  // The utilities live inside the actual page header, never in a second global topbar.
  // One mounted host means embedded worksheets cannot duplicate notifications or profile menus.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const update = () => setHeaderHost(content.querySelector<HTMLElement>('[data-ams-page-header-utilities]'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleOpenCommandPalette = () => setCommandPaletteOpen(true);
    window.addEventListener('open_command_palette', handleOpenCommandPalette);
    return () => window.removeEventListener('open_command_palette', handleOpenCommandPalette);
  }, []);

  const profileReadSequence=useRef(0);
  const profileOwner=useRef(session?.user.id);
  profileOwner.current=session?.user.id;
  const loadOwnProfile=async()=>{
    const owner=profileOwner.current,sequence=++profileReadSequence.current;
    if(!owner||session?.user.mfaEnabled!==true)return;
    const response=await api.auth.profile();
    if(sequence!==profileReadSequence.current||profileOwner.current!==owner||!response.success||!response.data?.profile)return;
    const p=response.data.profile;setProfileName(p.displayName);setProfileAvatarUrl(p.avatarUrl);
    setProfileBio(p.bio);setProfilePersonalEmail(p.personalEmail);setProfileAdditionalPhone(p.additionalPhone);
  };
  useEffect(()=>{
    ++profileReadSequence.current;setProfileName(session?.user.name||session?.user.username||'My account');
    setProfileAvatarUrl(null);setProfileBio('');setProfilePersonalEmail('');setProfileAdditionalPhone('');setProfilePhone('');
    void loadOwnProfile();
    return()=>{++profileReadSequence.current};
  },[session?.user.id,session?.user.mfaEnabled]);
  useLiveRefresh(['profile'],loadOwnProfile,{minInterval:1000});
  useEffect(() => {
    const handleProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?:string; name?: string; avatarUrl?: string | null; bio?: string; personalEmail?: string; additionalPhone?: string; phone?: string }>).detail;
      if(detail?.userId!==profileOwner.current)return;
      ++profileReadSequence.current;
      if (detail?.name) setProfileName(detail.name);
      if ('avatarUrl' in (detail || {})) setProfileAvatarUrl(detail?.avatarUrl || null);
      if (typeof detail?.bio === 'string') setProfileBio(detail.bio);
      if (typeof detail?.personalEmail === 'string') setProfilePersonalEmail(detail.personalEmail);
      if (typeof detail?.additionalPhone === 'string') setProfileAdditionalPhone(detail.additionalPhone);
      if (typeof detail?.phone === 'string') setProfilePhone(detail.phone);
    };

    window.addEventListener('kapitech_profile_updated', handleProfileUpdated);
    return () => window.removeEventListener('kapitech_profile_updated', handleProfileUpdated);
  }, []);

  // Mobile navigation is a true drawer: lock the page, trap keyboard focus, and restore focus on close.
  useEffect(() => {
    if (!mobileMenuOpen && !quickActionsOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';

    const getFocusable = () => {
      const drawer = document.querySelector<HTMLElement>('.ams-mobile-drawer > .relative');
      if (!drawer) return [];
      return Array.from(drawer.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((element) => element.getClientRects().length > 0);
    };

    const focusFirstControl = () => {
      const closeButton = document.querySelector<HTMLElement>('.ams-mobile-drawer > .relative button[aria-label="Close navigation menu"]');
      (closeButton || getFocusable()[0])?.focus();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMobileMenuOpen(false);
        setQuickActionsOpen(false);
        return;
      }

      if (event.key !== 'Tab') return;
      const focusable = getFocusable();
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const frame = window.requestAnimationFrame(focusFirstControl);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      if (previousActiveElement?.isConnected) previousActiveElement.focus();
    };
  }, [mobileMenuOpen, quickActionsOpen]);

  const handleLogout = () => setLogoutConfirmOpen(true);

  const confirmLogout = () => {
    setLogoutConfirmOpen(false);
    logoutAdmin();
    navigate('/admin/login', { replace: true });
  };

  const profileAccessLevel=session?.user?displayAccessIdentity(session.user).level:'Unclassified';
  const profileTitle = session?.user ? displayAccessIdentity(session.user).role : 'AMS user';
  const toggleTheme = () => setTheme(current => current === 'dark' ? 'light' : 'dark');
  const workspaceProfile = {
                  id: session?.user?.id,
                  name: session?.user.username||'My account',
                  role: profileTitle,
                  division: session?.user?.division,
                  username: session?.user?.username,
                  companyEmail: session?.user?.email,
                  personalEmail: profilePersonalEmail,
                  phone: profilePhone,
                  additionalPhone: profileAdditionalPhone,
                  bio: profileBio,
                  avatarUrl: profileAvatarUrl,
                  lastActive: session?.user?.lastLogin
  } as const;
  const workspaceNavigationModule = getAmsWorkspaceNavigationModule(location.pathname, location.search, amsRole);

  const workspaceModuleLabel = workspaceNavigationModule ? { dashboard: 'Dashboard', inbox: 'Inbox', projects: 'Projects', clients: 'Clients', finance: 'Finance', team: 'Team & Resources', documents: 'Documents', cms: 'Website CMS', settings: 'Settings', crm: 'Sales & CRM', tasks: 'Projects' }[workspaceNavigationModule] : undefined;

  const mfaSetupRequired = Boolean(
    session?.user
    && (new URLSearchParams(location.search).get('mfaRequired') === '1' || session.user.mfaEnabled !== true)
  );
  // Dashboard already owns its approved Overview / Analytics navigation in the page.
  // A second shell-level copy offers the same destinations and creates duplicate current links.
  const workspaceTabItems = workspaceNavigationModule && workspaceNavigationModule !== 'dashboard'
    ? getAmsModuleSubnavigation(workspaceNavigationModule, amsRole, mfaSetupRequired).map(item => workspaceNavigationModule === 'projects' ? {...item, to: carryProjectWorkspaceContext(location.pathname, location.search, item.to)} : item)
    : [];
  const activeWorkspaceTab = workspaceTabItems.find((item) =>
    isAmsModuleSubnavigationItemActive(item, location.pathname, location.search, location.hash, amsRole)
  );
  const visibleNavigation = getNavigationGroupsForRole(amsRole).flatMap(group => group.items);
  const inboxNav = visibleNavigation.find(item => item.key === 'inbox');
  const projectsNav = visibleNavigation.find(item => item.key === 'project-hub' || item.key === 'assigned-tasks');
  const homePath = getAmsHomePath(amsRole);
  const alternateMobileNav = !inboxNav && homePath.startsWith('/admin/tasks') ? visibleNavigation.find(item => item.key === 'website-cms') : undefined;
  const homeNav = visibleNavigation.find(item => item.key === 'dashboard-hub');
  const homeActive = Boolean(homeNav && isNavigationItemActive(homeNav, location.pathname, location.search, location.hash, amsRole));
  const routeAllowed = (to: string) => { const url = new URL(to, 'https://ams.kapitech.local'); return canAccessAmsRoute(amsRole, url.pathname, url.search); };
  const inboxActive = Boolean(inboxNav && isNavigationItemActive(inboxNav, location.pathname, location.search, location.hash, amsRole));
  const projectsActive = Boolean(projectsNav && !homeActive && isNavigationItemActive(projectsNav, location.pathname, location.search, location.hash, amsRole));
  const alternateMobileActive = Boolean(alternateMobileNav && isNavigationItemActive(alternateMobileNav, location.pathname, location.search, location.hash, amsRole));
  const moreActive = !homeActive && !inboxActive && !projectsActive && !alternateMobileActive;
  const quickActions = [
    { to: '/admin/projects?create=1', label: 'New project', icon: Briefcase, allowed: hasAdminPermission('canManageProjects') },
    { to: '/admin/finance?tab=accounts-receivable&action=create-invoice', label: 'Create invoice', icon: ReceiptText, allowed: hasAdminPermission('canManageInvoices') },
  ].filter(action => action.allowed && routeAllowed(action.to));
  return (
    <ReportingPeriodProvider scope={reportingComponentScope}>
      <div className="flex flex-col min-[900px]:flex-row ams-shell ams-v2">
      
      {/* Universal Command Palette */}
      <CommandPalette 
        isOpen={commandPaletteOpen} 
        onClose={() => setCommandPaletteOpen(false)} 
      />

      {/* ------------------------------------------------------------- */}
      {/* DESKTOP SIDEBAR */}
      <motion.aside
        initial={false}
        animate={{ width: sidebarCollapsed ? 76 : 232 }}
        transition={{ duration: reduceMotion ? 0 : 0.22, ease: [0.2, 0.7, 0.2, 1] }}
        className={`hidden min-[900px]:flex w-[232px] shrink-0 flex-col relative bg-panel border-r border-line h-full z-30 ams-sidebar-expanded ${sidebarContentCollapsed ? 'ams-sidebar--collapsed' : 'ams-sidebar-labels-visible overflow-hidden'} ${sidebarCollapsed===sidebarContentCollapsed?'':'ams-sidebar--transitioning'}`}
      >
        <div className="ams-sidebar-brand-row relative flex h-[52px] min-h-[52px] shrink-0 items-center border-b border-line px-3.5">
          <Link to={homePath} aria-label="Kapitech AMS home" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control px-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <AmsBrandLogo className="h-7 w-7 shrink-0" />
            <div className="ams-sidebar-brand-text min-w-0">
              <div className="flex items-center gap-1.5 leading-none">
                <span className="truncate text-[13px] font-semibold text-fg">KAPITECH</span>
                <span className="ams-sidebar-brand-suffix">AMS</span>
              </div>
            </div>
          </Link>
          <Button type="button" variant="ghost" aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed} aria-controls="ams-desktop-sidebar-content"
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            icon={sidebarCollapsed ? <ChevronRight size={15}/> : <ChevronLeft size={15}/>}
            onClick={() => setSidebarCollapsed(current => !current)}
            className="ams-sidebar-collapse-control" />
        </div>

        <div id="ams-desktop-sidebar-content" className="flex-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain px-3.5 py-4 custom-scrollbar ams-sidebar-content">
          <div className="ams-sidebar-workspace" aria-label="Agency workspace">
            <span className="ams-sidebar-workspace__mark" aria-hidden="true">K</span>
            <div className="ams-sidebar-workspace__identity min-w-0">
              <p className="ams-sidebar-workspace__meta">Agency workspace</p>
              <p className="ams-sidebar-workspace__name">Kapitech Agency</p>
            </div>
          </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Search everything in AMS"
                aria-keyshortcuts="Control+K Meta+K"
                icon={<Search size={14} />}
                className="ams-sidebar-search w-full justify-start gap-2 px-2.5"
              >
                <span className="ams-sidebar-search-label min-w-0 flex-1 whitespace-nowrap text-left text-[12px] font-medium">Search</span>
                <kbd className="rounded-control border border-line bg-panel px-1.5 py-0.5 text-[10px] text-muted">Ctrl K</kbd>
              </Button>
          <DynamicAdminSidebarNavigation role={amsRole} pathname={location.pathname} search={location.search} hash={location.hash} />
        </div>
        <div className="ams-sidebar-footer shrink-0 border-t border-line bg-panel px-3.5 pb-3.5 pt-3">
          <div className="ams-sidebar-profile">
            <ProfileIdentity profile={workspaceProfile} size="sm" compact={sidebarContentCollapsed} directOpen actionMenu menuPlacement="above"
              secondaryLabel={profileAccessLevel} showMenuChevron={!sidebarCollapsed}
              theme={theme} onToggleTheme={toggleTheme}
              onEdit={() => setProfileView('edit')} onSessions={session?.user.mfaEnabled===true?()=>setProfileView('sessions'):undefined} onLogout={handleLogout} slug="workspace-profile-desktop"
              className="ams-sidebar-profile-trigger" />
          </div>
        </div>
      </motion.aside>

      <Modal
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        size="sm"
        title={language === 'id' ? 'Keluar dari AMS?' : 'Sign out of AMS?'}
        description={language === 'id' ? 'Sesi Anda akan diakhiri pada perangkat ini.' : 'Your current AMS session will be ended on this device.'}
        footer={(
          <>
            <Button type="button" variant="secondary" onClick={() => setLogoutConfirmOpen(false)}>
              {language === 'id' ? 'Tetap masuk' : 'Stay signed in'}
            </Button>
            <Button type="button" variant="destructive" onClick={confirmLogout} icon={<LogOut size={14} />}>
              {language === 'id' ? 'Keluar' : 'Sign out'}
            </Button>
          </>
        )}
      >
        <div className="flex items-start gap-3 rounded-card border border-danger/20 bg-danger/5 p-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-danger/20 bg-danger/10 text-danger">
            <LogOut size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-fg">{language === 'id' ? 'Konfirmasi keluar' : 'Confirm sign out'}</p>
            <p className="mt-1 text-[11px] leading-5 text-muted">{language === 'id' ? 'Anda dapat masuk kembali kapan saja dengan akun AMS yang sama.' : 'You can sign in again at any time with the same AMS account.'}</p>
          </div>
        </div>
      </Modal>

      <UserProfileSettingsModal
        open={profileView === 'edit'}
        onClose={() => setProfileView(null)}
        displayName={profileName}
        title={profileTitle}
      />

      <OwnSessionsDrawer open={profileView==='sessions'} onClose={()=>setProfileView(null)}/>

      {/* Mobile Drawer */}
      {(mobileMenuOpen || quickActionsOpen) && (
        <div
          className="min-[900px]:hidden ams-mobile-drawer fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label={quickActionsOpen ? "Quick actions" : "AMS navigation"}
        >
          <button
            type="button"
            aria-label="Close navigation menu"
            className="fixed inset-0 bg-bg/80 cursor-default"
            onClick={() => { setMobileMenuOpen(false); setQuickActionsOpen(false); }}
          />

          <motion.div
            initial={{ y: 20, opacity: 0.98 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.2, ease: 'easeOut' }}
            className={"relative z-50 flex h-[100dvh] w-[300px] max-w-[86vw] flex-col overflow-hidden border-r border-line bg-panel ams-mobile-sheet" + (quickActionsOpen ? " ams-mobile-sheet--quick" : "")}
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-panel p-3.5">
              {quickActionsOpen ? <h2 className="text-lg font-semibold text-fg">Quick actions</h2> : <Link to={homePath} onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2.5">
                <AmsBrandLogo className="h-7 w-7 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                    <span>KAPITECH</span>
                    <span className="rounded-badge border border-accent/30 px-1.5 py-0.5 text-xs text-accent-text">AMS</span>
                  </div>
                  <p className="mt-[-2px] text-[10px] text-muted">Agency Management System</p>
                </div>
              </Link>}
              <button
                type="button"
                onClick={() => { setMobileMenuOpen(false); setQuickActionsOpen(false); }}
                aria-label="Close navigation menu"
                className="flex h-10 w-10 items-center justify-center rounded-control border border-line bg-bg text-muted hover:bg-panel-hover hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4 custom-scrollbar">
              {quickActionsOpen ? (
                <div className="ams-mobile-quick-actions">
                  <p>Start existing agency workflows.</p>
                  {quickActions.map(({ to, label, icon: Icon }) => <Link key={to} to={to} onClick={() => setQuickActionsOpen(false)} className="ams-mobile-quick-action"><Icon size={20} aria-hidden="true" /><span>{label}</span></Link>)}
                </div>
              ) : <>
                <div className="ams-mobile-more-utilities">
                  <button type="button" className="ams-mobile-quick-action" onClick={() => { setMobileMenuOpen(false); setCommandPaletteOpen(true); }}><Search size={20} aria-hidden="true"/><span>Search everything</span></button>
                </div>
                <DynamicAdminSidebarNavigation role={amsRole} pathname={location.pathname} search={location.search} hash={location.hash} onNavigate={() => setMobileMenuOpen(false)} />
              </> }
            </div>
          </motion.div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MAIN CONTENT AREA — no separate topbar */}
      {/* ------------------------------------------------------------- */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto custom-scrollbar">
        
        <div ref={contentRef} className="ams-content flex-1 min-h-0 w-full max-w-[1560px] mx-auto">
          <AdminWorkspaceNavigationContext.Provider value={workspaceTabItems.length > 1 ? {items: workspaceTabItems, activeKey: activeWorkspaceTab?.key || '', moduleLabel: workspaceModuleLabel} : null}>
            {verifyingAccess?<AdminWorkspaceTransitionFrame label="Verifying module access" />:<Outlet />}
          </AdminWorkspaceNavigationContext.Provider>
        </div>

      </main>

      <nav className="ams-mobile-bottom-nav min-[900px]:hidden" aria-label="Mobile primary navigation">
        <Link to={homePath} aria-current={homeActive ? 'page' : undefined} className="ams-mobile-nav-item"><LayoutDashboard size={21} aria-hidden="true"/><span>Home</span></Link>
        {inboxNav ? <Link to={inboxNav.to} aria-current={inboxActive ? 'page' : undefined} className="ams-mobile-nav-item"><Inbox size={21} aria-hidden="true"/><span>Inbox</span></Link>
          : alternateMobileNav ? <Link to={alternateMobileNav.to} aria-current={alternateMobileActive ? 'page' : undefined} className="ams-mobile-nav-item"><ClipboardCheck size={21} aria-hidden="true"/><span>CMS</span></Link>
          : !homePath.startsWith('/admin/tasks') && routeAllowed('/admin/tasks') ? <Link to="/admin/tasks" aria-current={location.pathname === '/admin/tasks' ? 'page' : undefined} className="ams-mobile-nav-item"><ClipboardCheck size={21} aria-hidden="true"/><span>Tasks</span></Link> : null}
        {quickActions.length > 0 ? <button type="button" className="ams-mobile-create" aria-label="Open quick actions" aria-expanded={quickActionsOpen} onClick={() => setQuickActionsOpen(true)}><Plus size={25} aria-hidden="true"/></button>
          : <button type="button" className="ams-mobile-nav-item" aria-label="Search everything in AMS" onClick={() => setCommandPaletteOpen(true)}><Search size={21} aria-hidden="true"/><span>Search</span></button>}
        {projectsNav ? <Link to={projectsNav.to} aria-current={projectsActive ? 'page' : undefined} className="ams-mobile-nav-item"><Briefcase size={21} aria-hidden="true"/><span>{projectsNav.key === 'assigned-tasks' ? 'Assigned' : 'Projects'}</span></Link> : null}
        <button type="button" className="ams-mobile-nav-item" data-active={moreActive || undefined} aria-label="Open navigation menu" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)}><MoreHorizontal size={21} aria-hidden="true"/><span>More</span></button>
      </nav>
      {headerHost && createPortal(
        <>
          <div className="ams-page-global-identity" role="group" aria-label="Workspace utilities">
            <Button type="button" variant="ghost" aria-label="Search everything in AMS" aria-keyshortcuts="Control+K Meta+K" onClick={() => setCommandPaletteOpen(true)} icon={<Search size={18}/>} className="min-[900px]:hidden ams-page-icon-button"/>
            <AdminNotificationCenter />
              <div className="ams-mobile-profile-identity min-[900px]:hidden">
              <ProfileIdentity
                profile={workspaceProfile}
                compact
                size="sm"
                directOpen
                actionMenu
                theme={theme} onToggleTheme={toggleTheme}
                onEdit={() => setProfileView('edit')} onSessions={session?.user.mfaEnabled===true?()=>setProfileView('sessions'):undefined}
                onLogout={handleLogout}
                slug="workspace-profile"
              />
              </div>
          </div>
        </>, headerHost
      )}

      </div>
    </ReportingPeriodProvider>
  );
};
export default AdminLayout;