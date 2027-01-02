import { getTeamPreviewWorksheet,teamPreviewUrl } from './teamPreviewNavigation';
import { FINANCE_AREAS, financeBankingUrl, financeWorksheetUrl, getFinanceArea } from './financeWorkspaceNavigation';
import { getProjectsDefaultView } from './projectsWorkspaceNavigation';
import { canAccessAmsRoute, type AmsRole } from './amsNavigationAccess';

export type AmsSidebarModuleKey = 'dashboard' | 'inbox' | 'projects' | 'clients' | 'finance' | 'team' | 'documents' | 'cms' | 'settings' | 'crm' | 'tasks';

export interface AmsSidebarSubnavigationItem {
  key: string;
  label: string;
  to: string;
  slug?: string;
  /** False means the documented workspace exists in the target architecture but is not implemented yet. */
  available?: boolean;
}

export function getAmsWorkspaceNavigationModule(pathname: string, search = '', role?: AmsRole): AmsSidebarModuleKey | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin/dashboard') return 'dashboard';
  if (path === '/admin/inbox') return 'inbox';
  if (path === '/admin/sales' || path === '/admin/crm') return 'crm';
  if (path === '/admin/documents') return 'documents';
  if (path === '/admin/finance' || path.startsWith('/admin/finance/')) return 'finance';
  if (path === '/admin/projects') return 'projects';
  if (path === '/admin/tasks') {
    const params = new URLSearchParams(search);
    if (params.get('taskscope') === 'my' && params.get('workspace') !== 'project' && role !== 'PM' && role !== 'AssignedStaff') return null;
    return 'projects';
  }
  if (path === '/admin/clients' || path.startsWith('/admin/clients/') || path === '/admin/contracts') return 'clients';
  if (path === '/admin/team' || path === '/admin/time-logs' || path === '/admin/vendors') return 'team';
  if (path.startsWith('/admin/cms/')) return 'cms';
  if (path === '/admin/settings') return 'settings';
  return null;
}

/** Persistent contextual navigation contains module workspaces only. Worksheet and filter controls stay in the owning page. */
const MODULE_SUBNAVIGATION: Record<AmsSidebarModuleKey, AmsSidebarSubnavigationItem[]> = {
  dashboard: [
    { key: 'overview', label: 'Overview', to: '/admin/dashboard' },
    { key: 'analytics', label: 'Analytics', to: '/admin/dashboard?view=analytics' },
  ],
  inbox: [
    { key: 'messages', label: 'Messages', to: '/admin/inbox?view=messages', slug: 'inbox-workspace-messages' },
    { key: 'follow-ups', label: 'Follow-ups', to: '/admin/inbox?view=follow-ups', slug: 'inbox-workspace-follow-ups' },
    { key: 'routing-templates', label: 'Routing & Templates', to: '/admin/inbox?view=routing-templates', slug: 'inbox-workspace-routing-templates' },
  ],
  crm: [
    { key: 'overview', label: 'Overview', to: '/admin/sales?view=overview', slug: 'sales-workspace-overview' },
    { key: 'leads', label: 'Leads & Prospects', to: '/admin/sales?view=leads', slug: 'sales-workspace-leads' },
    { key: 'pipeline', label: 'Sales Pipeline', to: '/admin/sales?view=pipeline', slug: 'sales-workspace-pipeline' },
    { key: 'follow-ups', label: 'Follow-ups', to: '/admin/sales?view=follow-ups', slug: 'sales-workspace-follow-ups' },
    { key: 'quotations', label: 'Quotations', to: '/admin/sales?view=quotations', slug: 'sales-workspace-quotations' },
    { key: 'performance', label: 'Targets & Performance', to: '/admin/sales?view=performance', slug: 'sales-workspace-performance' },
  ],
  projects: [
    { key: 'overview', label: 'Overview', to: '/admin/projects?projects=overview', slug: 'projects-workspace-overview' },
    { key: 'registry', label: 'Project Registry', to: '/admin/projects?projects=all', slug: 'projects-workspace-registry' },
    { key: 'tasks', label: 'Tasks & Execution', to: '/admin/tasks', slug: 'projects-workspace-tasks' },
    { key: 'planning-delivery', label: 'Planning & Delivery', to: '/admin/projects?projects=planning-delivery', slug: 'projects-workspace-planning-delivery' },
    { key: 'content-campaigns', label: 'Content & Campaigns', to: '/admin/projects?projects=content-campaigns', slug: 'projects-workspace-content-campaigns' },
    { key: 'resources', label: 'Project Resources', to: '/admin/projects?projects=resources', slug: 'projects-workspace-resources' },
    { key: 'controls', label: 'Project Controls', to: '/admin/projects?projects=controls', slug: 'projects-workspace-controls' },
  ],
  clients: [
    { key: 'directory', label: 'Directory', to: '/admin/clients/all-clients', slug: 'clients-workspace-directory' },
    { key: 'onboarding', label: 'Onboarding', to: '/admin/clients/all-clients?scope=onboarding', slug: 'clients-workspace-onboarding' },
    { key: 'agreements', label: 'Agreements', to: '/admin/contracts', slug: 'clients-workspace-agreements' },
    { key: 'service-health', label: 'Service & Health', to: '/admin/clients/sla-monitoring', slug: 'clients-workspace-service-health' },
  ],
  finance: FINANCE_AREAS.map(area => ({
    key: area.key,
    label: area.label,
    to: area.key === 'banking' ? financeBankingUrl('accounts') : financeWorksheetUrl(area.tabs[0]),
    slug: area.slug
  })),
  team: [
    { key: 'team', label: 'Team & Capacity', to: '/admin/team', slug: 'team-workspace-capacity' },
    { key: 'people-ops', label: 'People Operations', to: teamPreviewUrl('people-profiles'), slug:'team-workspace-people-ops' },
    { key: 'vendors', label: 'Vendors & Freelancers', to: '/admin/vendors', slug: 'team-workspace-vendors' },
  ],
  documents: [
    { key: 'library', label: 'Document Library', to: '/admin/documents', slug: 'documents-workspace-library' },
  ],
  cms: [
    { key: 'projects', label: 'Case Studies', to: '/admin/cms/projects', slug: 'cms-workspace-case-studies' },
    { key: 'services', label: 'Services', to: '/admin/cms/services', slug: 'cms-workspace-services' },
    { key: 'insights', label: 'Insights', to: '/admin/cms/insights', slug: 'cms-workspace-insights' },
    { key: 'testimonials', label: 'Testimonials', to: '/admin/cms/testimonials', slug: 'cms-workspace-testimonials' },
    { key: 'careers', label: 'Careers', to: '/admin/cms/careers', slug: 'cms-workspace-careers' },
  ],
  settings: [
    { key: 'overview', label: 'System Overview', to: '/admin/settings?tab=overview', slug: 'settings-workspace-overview' },
    { key: 'access', label: 'Users & Access', to: '/admin/settings?tab=security', slug: 'settings-workspace-access' },
    { key: 'audit', label: 'Audit Log', to: '/admin/settings?tab=audit', slug: 'settings-workspace-audit' },
    { key: 'integrations', label: 'Integrations', to: '/admin/settings?tab=integrations', slug: 'settings-workspace-integrations' },
  ],
  tasks: [],
};

export function getAmsModuleSubnavigation(
  moduleKey: AmsSidebarModuleKey,
  role: AmsRole,
  allowMfaSetup = false
): AmsSidebarSubnavigationItem[] {
  let items = MODULE_SUBNAVIGATION[moduleKey];
  const mfaAccessOnly = moduleKey === 'settings' && allowMfaSetup && role !== 'Admin';
  if (mfaAccessOnly) {
    items = [{ key: 'access', label: 'Users & Access', to: '/admin/settings?tab=security' }];
  } else if (moduleKey === 'projects') {
    if (role === 'AssignedStaff') {
      items = [{key:'tasks',label:'My Tasks',to:'/admin/tasks?taskscope=my&workspace=project'},{key:'sprint',label:'Sprint & Delivery',to:'/admin/projects?projects=sprint'}];
    } else if (role === 'Freelancer') {
      items = [{ key: 'tasks', label: 'Tasks & Execution', to: '/admin/tasks?taskscope=my&workspace=project' }];
    } else if (role === 'Finance' || role === 'Creative') {
      items = items.filter((item) => item.key === 'tasks').map((item) => ({ ...item, to: '/admin/projects?projects=sprint' }));
    }
  } else if (moduleKey === 'team' && role === 'Finance') {
    items = items.filter((item) => item.key === 'vendors');
  } else if (moduleKey === 'cms' && role !== 'Admin') {
    items = [...items.filter((item) => item.key === 'insights'), ...items.filter((item) => item.key !== 'insights')];
    if (canAccessAmsRoute(role, '/admin/cms/careers', '?tab=applicants') && !canAccessAmsRoute(role, '/admin/cms/careers')) {
      items = items.map((item) => item.key === 'careers' ? { ...item, label: 'Applicants', to: '/admin/cms/careers?tab=applicants' } : item);
    }
  }
  return items.filter((item) => {
    if (mfaAccessOnly) return true;
    const target = new URL(item.to, 'https://ams.kapitech.local');
    return canAccessAmsRoute(role, target.pathname, target.search);
  });
}

export function isAmsModuleSubnavigationItemActive(
  item: Pick<AmsSidebarSubnavigationItem, 'key' | 'to' | 'available'>,
  pathname: string,
  search = '',
  hash = '',
  role?: AmsRole
): boolean {
  if (item.available === false) return false;
  const path = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const target = new URL(item.to, 'https://ams.kapitech.local');
  const targetPath = target.pathname.replace(/\/+$/, '') || '/';
  const itemKey = item.key;

  if (path === '/admin/sales') return itemKey === (params.get('view') || 'overview');
  if (path === '/admin/finance/quotations') return itemKey === 'receivables';
  if (path === '/admin/inbox') {
    // Follow-ups and Routing & Templates have dedicated presentation routes.
    // This does not imply connected reminder or automatic-routing workflows.
    const view = params.get('view');
    return itemKey === (view === 'follow-ups' || view === 'routing-templates' ? view : 'messages');
  }
  if (path === '/admin/documents') return itemKey === 'library';
  if (path === '/admin/finance') {
    return itemKey === getFinanceArea(params.get('tab') || 'executive-summary').key;
  }
  if (path === '/admin/dashboard') {
    const requestedView = params.get('view');
    // Preserve compatibility with old bookmarks; Performance resolves to Analytics.
    const selectedView = requestedView === 'performance' || requestedView === 'analytics' ? 'analytics' : 'overview';
    return itemKey === selectedView;
  }
  if (path === '/admin/projects') {
    const selected = params.get('projects') || getProjectsDefaultView(params);
    if (selected === 'overview') return itemKey === 'overview';
    if (selected === 'planning-delivery') return itemKey === 'planning-delivery';
    if (selected === 'resources') return itemKey === 'resources';
    if (selected === 'content-campaigns') return itemKey === 'content-campaigns';
    if (selected === 'controls') return itemKey === 'controls';
    if (['all', 'planning', 'active', 'on-hold', 'completed', 'archived'].includes(selected)) return itemKey === 'registry';
    if (selected === 'budget') return itemKey === 'controls';
    if (selected === 'sprint') return itemKey === (role==='AssignedStaff'?'sprint':'tasks');
    return itemKey === 'registry';
  }
  if (itemKey === 'tasks' && path === '/admin/tasks') return params.get('taskscope') !== 'my' || params.get('workspace') === 'project' || role === 'PM' || role==='AssignedStaff';
  if (path === '/admin/clients/all-clients') {
    if (itemKey === 'directory') return params.get('scope') !== 'onboarding' && hash !== '#client-onboarding-readiness';
    if (itemKey === 'onboarding') return params.get('scope') === 'onboarding' || hash === '#client-onboarding-readiness';
  }
  if (itemKey === 'agreements') return path === '/admin/contracts' || path === '/admin/clients/retainers';
  if (itemKey === 'service-health') return path === '/admin/clients/sla-monitoring';
  if (path === '/admin/team' && (itemKey==='team'||itemKey==='people-ops')) return itemKey===(getTeamPreviewWorksheet(path,search)?.group==='people-ops'?'people-ops':'team');
  if (itemKey === 'vendors') return path === '/admin/vendors';
  // Recorded time is a management drill-down of Team & Capacity, not a separate task workspace.
  if (path === '/admin/time-logs') return itemKey === 'team';
  if (itemKey === 'overview' && path === '/admin/settings') return !params.get('tab') || params.get('tab') === 'overview';
  if (itemKey === 'access' && path === '/admin/settings') return ['profile', 'rbac', 'security'].includes(params.get('tab') || '');
  if (itemKey === 'audit' && path === '/admin/settings') return params.get('tab') === 'audit';
  if (itemKey === 'integrations' && path === '/admin/settings') return ['branding', 'api', 'integrations'].includes(params.get('tab') || '');

  if (path !== targetPath) return false;
  for (const key of target.searchParams.keys()) if (target.searchParams.get(key) !== params.get(key)) return false;
  if (target.hash) return hash === target.hash;
  return true;
}
