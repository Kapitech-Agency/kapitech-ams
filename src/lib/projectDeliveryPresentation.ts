import type { AgencyProject, ProjectTask } from './projectStore';

export type DeliveryWorkspace = 'planning-delivery' | 'content-campaigns' | 'resources' | 'controls';
export const deliveryWorksheets = {
  'planning-delivery': [{key:'brief',label:'Project Brief'},{key:'milestones',label:'Milestones'},{key:'timeline',label:'Timeline'}],
  'content-campaigns': [{key:'production',label:'Production Work'},{key:'assets',label:'Assets & References'},{key:'publishing',label:'Calendar & Publishing'},{key:'performance',label:'Campaign Performance'}],
  resources: [{key:'allocations',label:'Team & Allocations'},{key:'ownership',label:'Task Ownership'},{key:'capacity',label:'Capacity & Conflicts'}],
  controls: [{key:'delivery',label:'Delivery Signals'},{key:'changes',label:'Changes & Risks'},{key:'budget',label:'Budget & Actuals'},{key:'handover',label:'Handover & Closure'}],
} as const;
export const deliveryParams: Record<DeliveryWorkspace,{view:string;project:string}> = {
  'planning-delivery':{view:'planningView',project:'planningProject'},
  'content-campaigns':{view:'contentView',project:'contentProject'},
  resources:{view:'resourceView',project:'resourcesProject'},
  controls:{view:'controlView',project:'controlsProject'},
};
export const resolveDeliveryWorksheet = (workspace:DeliveryWorkspace,value:string|null):string => deliveryWorksheets[workspace].find(item=>item.key===value)?.key || deliveryWorksheets[workspace][0].key;
export const resolveDeliveryProject = <T extends AgencyProject>(projects:T[],id:string):T|null => id ? projects.find(project=>project.id===id || project.slug===id)||null : projects.find(project=>project.status!=='completed')||projects[0]||null;
export const deliveryHref = (params:URLSearchParams,workspace:DeliveryWorkspace,worksheet:string,projectId?:string):string => {
  const next=new URLSearchParams(params);
  next.set('projects',workspace);next.set(deliveryParams[workspace].view,resolveDeliveryWorksheet(workspace,worksheet));
  const scope = projectId !== undefined ? projectId : next.get('projectContext') || next.get(deliveryParams[workspace].project);
  if(scope) { next.set(deliveryParams[workspace].project,scope); next.set('projectContext',scope); }
  else if(projectId!==undefined) {next.delete(deliveryParams[workspace].project); next.delete('projectContext');}
  return '/admin/projects?'+next.toString();
};
/** Presentation validity only; never repairs or persists a source date. */
export const validDeliveryDate = (value:string):boolean => {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00');
  return Number.isFinite(date.getTime()) && date.getFullYear()===Number(value.slice(0,4)) && date.getMonth()+1===Number(value.slice(5,7)) && date.getDate()===Number(value.slice(8,10));
};
export const hasTaskFlag = (task:ProjectTask) => (task.tags||[]).some(tag=>/^(blocked|blocker|blocked-by|waiting)$/i.test(tag));
export const taskDeliveryState = (task:ProjectTask):string => ({todo:'To do',in_progress:'In progress',review:'Review',done:'Done'})[task.status];
export type DeliveryRow = {id:string;title:string;kind:string;owner:string;date:string;state:string;detail?:string;task?:ProjectTask};
export const projectScheduleRows = (project:AgencyProject):DeliveryRow[] => [
  {id:'project-start',title:project.name,kind:'Project start',owner:project.teamLead,date:project.startDate,state:'Recorded start'},
  {id:'project-target',title:project.name,kind:'Project target',owner:project.teamLead,date:project.targetEndDate,state:'Target deadline'},
  ...project.milestones.map(item=>({id:'milestone-'+item.id,title:item.title,kind:'Milestone',owner:'Not recorded per milestone',date:item.dueDate,state:item.completed?'Completed':'Open'})),
  ...project.tasks.map(task=>({id:'task-'+task.id,title:task.title,kind:'Task',owner:task.assignedTo,date:task.dueDate,state:taskDeliveryState(task),task})),
].sort((a,b)=>(validDeliveryDate(a.date)?a.date:'9999-99-99').localeCompare(validDeliveryDate(b.date)?b.date:'9999-99-99')||a.title.localeCompare(b.title));
export const projectDeliverySignals = (project:AgencyProject,today:string):DeliveryRow[] => {
  const rows:DeliveryRow[]=[];
  if(project.status==='on_hold')rows.push({id:'project-hold',title:project.name,kind:'Project on hold',owner:project.teamLead,date:project.targetEndDate,state:'On hold',detail:'Inspect project notes and coordinate the next delivery decision.'});
  if(project.status!=='completed' && validDeliveryDate(project.targetEndDate) && project.targetEndDate<today)rows.push({id:'project-overdue',title:project.name,kind:'Overdue target',owner:project.teamLead,date:project.targetEndDate,state:'Open',detail:'A target date is not an actual completion date.'});
  for(const task of project.tasks){
    const base={title:task.title,owner:task.assignedTo,date:task.dueDate,state:taskDeliveryState(task),task};
    if(hasTaskFlag(task))rows.push({...base,id:'flag-'+task.id,kind:'Blocked / waiting',detail:task.description||'Inspect the recorded task brief and tags.'});
    if(task.status!=='done' && validDeliveryDate(task.dueDate) && task.dueDate<today)rows.push({...base,id:'due-'+task.id,kind:'Overdue task'});
    if(task.status==='review')rows.push({...base,id:'review-'+task.id,kind:'Task in review',detail:'Task stage; client acceptance is not recorded here.'});
    if(task.status!=='done' && !task.assignedTo.trim())rows.push({...base,id:'owner-'+task.id,kind:'Unassigned task'});
  }
  for(const item of project.milestones)if(!item.completed && validDeliveryDate(item.dueDate) && item.dueDate<today)rows.push({id:'milestone-'+item.id,title:item.title,kind:'Overdue milestone',owner:'Not recorded per milestone',date:item.dueDate,state:'Open'});
  return rows;
};

/** UI guidance only; no persisted service class, stage, approval or status is invented. */
export const projectServiceGuidance = (category: string | undefined) => {
  const normalized = String(category || '').trim().toLowerCase().replace(/\s+/g,' ');
  const creative = new Set(['creative','creative design','branding','graphic design','ui/ux','ui/ux design','motion graphics','2d animation','3d animation','photo & video','photography','videography','video production','video ads','content production','visual experience','campaign','design']);
  const it = new Set(['it','it development','technology','innovation development','development','web development','website development','custom website','corporate website','landing page','e-commerce','ecommerce','web application','web app','erp','crm','erp/crm','pos','inventory','it support','it support & infrastructure','mvp development','software development']);
  if (creative.has(normalized)) return {kind:'creative' as const,label:'Creative delivery',flow:['Brief','Production','Internal review','Client review / revisions','Delivery / publishing'],note:'Only saved tasks and reference links are connected. Version-specific feedback, client approval and confirmed publication require their own records.'};
  if (it.has(normalized)) return {kind:'it' as const,label:'IT development delivery',flow:['Discovery / scope','Backlog','Development','QA / UAT','Release / handover'],note:'Only saved tasks, milestones and technical references are connected. QA/UAT outcomes, release approval and deployments require their own recorded evidence.'};
  return {kind:'unclassified' as const,label:'Delivery context',flow:['Brief / scope','Assigned tasks','Recorded milestones','Review / handover'],note:'The recorded service category is not mapped to a single discipline here. Use the canonical project brief and tasks; do not infer a service or approval.'};
};
