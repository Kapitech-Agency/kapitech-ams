/** Project health is a recorded management assessment, not a progress-percentage guess.
 * Missing health is unknown; attributable schedule facts are independent evidence. */
export type RecordedProjectHealth='Good'|'At Risk'|'Delayed'|'Blocked';
export const recordedProjectHealth=(value:unknown):RecordedProjectHealth|undefined=>
  ['Good','At Risk','Delayed','Blocked'].includes(String(value))?value as RecordedProjectHealth:undefined;
export const hasRecordedProjectRisk=(value:unknown):boolean=>{
  const health=recordedProjectHealth(value);
  return health!==undefined&&health!=='Good';
};
export const projectHealthLabel=(value:unknown):string=>recordedProjectHealth(value)||'Not assessed';
