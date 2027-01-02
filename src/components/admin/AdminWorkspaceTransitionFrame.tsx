import React from 'react';
import {AdminModuleHeader,AdminPageShell,AdminWorkspaceNavigationContext} from './AdminModulePrimitives';
import {WorkspaceLoadingPlaceholder} from '../ui/Skeleton';

/** Presentation-only loading frame. The existing access gate still decides when
 * the protected Outlet is mounted. Only public navigation metadata renders here. */
export const AdminWorkspaceTransitionFrame:React.FC<{label:string}>=({label})=>{
 const nav=React.useContext(AdminWorkspaceNavigationContext);
 // Settings owns its own categorized navigation. Do not draw legacy tabs during loading.
 const loadingNavigation=nav?.moduleLabel==='Settings'?null:nav;
 return <AdminWorkspaceNavigationContext.Provider value={loadingNavigation}><AdminPageShell className="ams-module-transition-frame">
  {/* Do not flash an approximate title or description while the real page loads.
      Keep the full line boxes and navigation without drawing transitional text. */}
  <AdminModuleHeader eyebrow={<span className="ams-transition-header-line ams-transition-header-line--breadcrumb" aria-hidden="true"/>} title={<><span className="sr-only">Loading workspace</span><span className="ams-transition-header-line ams-transition-header-line--title" aria-hidden="true"/></>} description={<span className="ams-transition-header-line ams-transition-header-line--description" aria-hidden="true"/>}/>
  <WorkspaceLoadingPlaceholder label={label} showHeader={false}/>
 </AdminPageShell></AdminWorkspaceNavigationContext.Provider>;
};
