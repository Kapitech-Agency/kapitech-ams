import React from 'react';
import { CalendarDays, FileText, FolderKanban, Palette, Code2, Plus, ArrowUpRight, Users } from 'lucide-react';
import { AdminPanel } from '../AdminModulePrimitives';
import { DashboardEmptyState } from '../DashboardEmptyState';
import { DashboardControl } from '../DashboardControls';
import './ProjectStartWorkspace.css';

type Props = {
  canCreate: boolean;
  onCreate: () => void;
  canAccess: (path:string)=>boolean;
};

/** A first-use work surface only when the canonical project source returned zero
 * records. Instructions are not a persisted checklist or simulated project. */
export const ProjectStartWorkspace: React.FC<Props> = ({canCreate,onCreate,canAccess}) => (
  <div className="ams-v2-project-start" aria-label="Start project delivery">
    <AdminPanel title="Start your first project" description="Set up the client, brief and delivery team before work begins." className="ams-operational-panel ams-overview-panel" headerDivider={false} bodyClassName="ams-v2-project-start-body">
      <div className="ams-v2-project-callout"><DashboardEmptyState eyebrow="Project delivery" icon={<FolderKanban size={17}/>} title="No projects recorded yet" description="Create the project, then plan tasks and milestones." action={canCreate&&<DashboardControl variant="action" size="standard" icon={<Plus size={15}/>} onClick={onCreate}>New project</DashboardControl>}/></div>
      <ol className="ams-v2-project-steps">
        {[
          {label:'Define the brief & scope',detail:'Client, Creative / IT service, owner, schedule and project references.',icon:<FileText size={18}/>,href:'/admin/projects?projects=planning-delivery&planningView=brief'},
          {label:'Plan milestones & tasks',detail:'Set recorded dates, deliverables and the next responsible person.',icon:<CalendarDays size={18}/>,href:'/admin/projects?projects=planning-delivery&planningView=milestones'},
          {label:'Assign and execute',detail:'Review task ownership, deliverables, workload and handover.',icon:<Users size={18}/>,href:'/admin/tasks?layout=list'}
        ].map((step,index)=><li key={step.label}><span className="ams-v2-step-number">{String(index+1).padStart(2,'0')}</span><span className="ams-v2-project-step-icon">{step.icon}</span><div><strong>{step.label}</strong><p>{step.detail}</p></div>{canAccess(step.href)&&<DashboardControl to={step.href} variant="icon" icon={<ArrowUpRight size={14}/>} ariaLabel={'Open '+step.label} title={'Open '+step.label}/>}</li>)}
      </ol>
      <p className="ams-v2-project-start-note">These are recommended setup steps, not recorded completion statuses.</p>
    </AdminPanel>
    <AdminPanel title="Service lines" description="Creative and IT delivery use the same project system." className="ams-operational-panel ams-overview-panel" headerDivider={false} bodyClassName="ams-v2-service-lines">
      <div><span className="ams-v2-service-icon is-creative"><Palette size={20}/></span><div><h3>Creative production</h3><p>Brief, design & production, review, final delivery.</p></div><strong>0</strong></div>
      <div><span className="ams-v2-service-icon is-technology"><Code2 size={20}/></span><div><h3>IT Development</h3><p>Requirements, development, testing and release.</p></div><strong>0</strong></div>
      <p className="ams-v2-project-start-note">No recorded project data for either service line.</p>
    </AdminPanel>
  </div>
);
