import React from 'react';
import { CustomSelect } from '../../ui/CustomSelect';

type TaskChoice={id:string;title:string;status:string};
type MilestoneChoice={id:string;title:string;dueDate:string};
export const TaskDependencyFields:React.FC<{tasks:TaskChoice[];milestones:MilestoneChoice[];taskId?:string;dependencyIds:string[];milestoneId:string;onDependencies:(ids:string[])=>void;onMilestone:(id:string)=>void;disabled?:boolean}>=p=><section className="min-w-0 space-y-3 rounded-card border border-line p-3" aria-label="Task dependencies and milestone">
 <div><h3 className="text-xs font-semibold text-fg">Delivery dependencies</h3><p className="mt-1 text-xs text-muted">Complete prerequisite tasks before work starts.</p></div>
 <label className="block space-y-1.5"><span className="text-xs text-muted">Milestone</span><CustomSelect stable value={p.milestoneId} onChange={p.onMilestone} disabled={p.disabled} aria-label="Milestone" options={[{value:'',label:'No milestone'},...p.milestones.map(m=>({value:m.id,label:m.title+' · '+m.dueDate}))]}/></label>
 <fieldset disabled={p.disabled} className="space-y-2"><legend className="mb-1.5 text-xs text-muted">Prerequisite tasks</legend>
 {p.tasks.filter(t=>t.id!==p.taskId).length?<div className="max-h-40 overflow-auto space-y-2">{p.tasks.filter(t=>t.id!==p.taskId).map(t=><label key={t.id} className="flex items-center gap-2 text-xs text-fg"><input type="checkbox" checked={p.dependencyIds.includes(t.id)} onChange={e=>p.onDependencies(e.target.checked?[...p.dependencyIds,t.id]:p.dependencyIds.filter(id=>id!==t.id))}/><span className="min-w-0 break-words">{t.title}</span><span className="ml-auto shrink-0 text-muted">{t.status==='done'?'Done':'Open'}</span></label>)}</div>:<p className="text-xs text-muted">No other task is available within this project.</p>}
 </fieldset>
 </section>;
