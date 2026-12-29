/** Module entry opens Overview; existing record/layout deep links retain Registry context. */
export const getProjectsDefaultView = (params: URLSearchParams): 'overview' | 'all' =>
  params.has('project') || params.has('layout') ? 'all' : 'overview';

const contextKeys: Record<string, string> = {
  'planning-delivery': 'planningProject', 'content-campaigns': 'contentProject', resources: 'resourcesProject', controls: 'controlsProject'
};
const registryViews = ['all','planning','active','on-hold','completed','archived'];
export type ProjectLayout = 'board' | 'table' | 'timeline' | 'grid';

/** Grid is the card-first default. Explicit legacy layout links still work. */
export const getProjectRegistryLayout = (value: string | null): ProjectLayout =>
  value === 'table' || value === 'board' || value === 'timeline' ? value : 'grid';

/** Carry presentation context only between authorized Project destinations; never change access rules. */
export function carryProjectWorkspaceContext(pathname: string, search: string, destination: string): string {
  const from = new URLSearchParams(search);
  const target = new URL(destination, 'https://ams.kapitech.local');
  if (!['/admin/projects','/admin/tasks'].includes(pathname) || !['/admin/projects','/admin/tasks'].includes(target.pathname)) return destination;
  const sourceView = from.get('projects') || (pathname === '/admin/projects' && getProjectsDefaultView(from) === 'all' ? 'all' : '');
  const targetView = target.searchParams.get('projects') || '';
  const current = target.searchParams.get('projectContext') || target.searchParams.get(contextKeys[targetView] || 'project') || from.get('projectContext') || (contextKeys[sourceView] ? from.get(contextKeys[sourceView]) : '') || (sourceView === 'sprint' ? from.get('project') : '') || '';
  if(current) {
    target.searchParams.set('projectContext',current);
    if(contextKeys[targetView]) target.searchParams.set(contextKeys[targetView],current);
    if(targetView==='sprint') target.searchParams.set('project',current);
  }
  const registryView = (pathname==='/admin/projects' && registryViews.includes(sourceView)) ? sourceView : from.get('registryView');
  const registryLayout = (pathname==='/admin/projects' && registryViews.includes(sourceView)) ? getProjectRegistryLayout(from.get('layout')) : from.get('registryLayout');
  if(registryView && registryViews.includes(registryView)) target.searchParams.set('registryView',registryView);
  if(registryLayout && ['grid','table','board','timeline'].includes(registryLayout)) target.searchParams.set('registryLayout',registryLayout);
  if(target.pathname==='/admin/projects' && targetView==='all') {
    if(registryView && registryViews.includes(registryView)) target.searchParams.set('projects',registryView);
    if(!target.searchParams.has('layout') && registryLayout && ['grid','table','board','timeline'].includes(registryLayout)) target.searchParams.set('layout',registryLayout);
  }
  return target.pathname+(target.search||'')+target.hash;
}

export type ProjectRegistryPreferences = { search:string; status:string; health:string; client:string; owner:string; service:string; deadline:string; sort:string };
export const emptyProjectRegistryPreferences: ProjectRegistryPreferences = { search:'',status:'',health:'',client:'',owner:'',service:'',deadline:'all',sort:'updated' };
/** Private, tab-local UI preferences only. These never become application records. */
export function readProjectRegistryPreferences(accountId: string): ProjectRegistryPreferences {
  const defaults={...emptyProjectRegistryPreferences};
  if(!accountId || typeof window==='undefined')return defaults;
  try {
    const stored=JSON.parse(window.sessionStorage.getItem('ams:registry-ui:'+accountId)||'{}');
    for(const k of Object.keys(defaults) as Array<keyof ProjectRegistryPreferences>) if(typeof stored[k]==='string') defaults[k]=stored[k];
  } catch {}
  return defaults;
}
export function writeProjectRegistryPreferences(accountId:string, preferences:ProjectRegistryPreferences):void {
  if(!accountId || typeof window==='undefined')return;
  try { window.sessionStorage.setItem('ams:registry-ui:'+accountId,JSON.stringify(preferences)); } catch {}
}
