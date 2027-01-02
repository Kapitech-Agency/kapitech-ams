export type TeamPreviewGroup = 'team' | 'people-ops' | 'vendors' | 'time';
export type TeamPreviewKey = 'availability-workload' | 'people-profiles' | 'employee-onboarding' | 'employee-offboarding' | 'employment-contracts' | 'leave-absence' | 'training-development' | 'performance-reviews' | 'people-reports' | 'contracts-rates' | 'engagement-status' | 'my-timesheet' | 'timesheet-control';

export const TEAM_PREVIEW_GROUPS: Record<TeamPreviewGroup,{label:string;path:string;keys:TeamPreviewKey[]}> = {
  team:{label:'Team & Capacity',path:'/admin/team',keys:['availability-workload']},
  'people-ops':{label:'People Operations',path:'/admin/team',keys:['people-profiles','employee-onboarding','employee-offboarding','employment-contracts','leave-absence','training-development','performance-reviews','people-reports']},
  vendors:{label:'Vendors & Freelancers',path:'/admin/vendors',keys:['contracts-rates','engagement-status']},
  time:{label:'Team & Capacity',path:'/admin/time-logs',keys:['my-timesheet','timesheet-control']}
};
export const TEAM_PREVIEW_LABELS:Record<TeamPreviewKey,string>={
  'availability-workload':'Availability & Workload','people-profiles':'People Profiles & Employment Details','employee-onboarding':'Employee Onboarding','employee-offboarding':'Employee Offboarding','employment-contracts':'Employment Contracts & Status','leave-absence':'Leave & Absence','training-development':'Training & Development','performance-reviews':'Performance Reviews','people-reports':'People Operations Reports','contracts-rates':'Contracts & Rates','engagement-status':'Engagement Status','my-timesheet':'My Timesheet','timesheet-control':'Timesheet Control'
};
export function teamPreviewUrl(key:TeamPreviewKey):string {
  const group=Object.values(TEAM_PREVIEW_GROUPS).find(group=>group.keys.includes(key));
  return (group?.path||'/admin/team')+'?preview='+key;
}
/** Preview routes are restricted to their already authorized parent module, never new backend access. */
export function getTeamPreviewWorksheet(pathname:string,search:string):{key:TeamPreviewKey;group:TeamPreviewGroup}|null{
  const value=new URLSearchParams(search).get('preview');
  for(const [group,definition] of Object.entries(TEAM_PREVIEW_GROUPS) as [TeamPreviewGroup,typeof TEAM_PREVIEW_GROUPS[TeamPreviewGroup]][]){
    if(pathname.replace(/\/+$/,'')===definition.path&&definition.keys.includes(value as TeamPreviewKey))return {key:value as TeamPreviewKey,group};
  }
  return null;
}
