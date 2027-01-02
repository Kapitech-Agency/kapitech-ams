// Use recorded schedules and confirmed allocation, not assumptions about working hours.
export type ResourceAvailability='Available'|'Partial'|'Unavailable'|'Unknown';
export function resourceAvailability(row:{workMinutes:number|null;allocationPercent:number;approvedAbsence:boolean}):ResourceAvailability{
 if(row.approvedAbsence||row.workMinutes===0||row.allocationPercent>=100)return 'Unavailable';
 if(row.workMinutes===null||!Number.isFinite(row.workMinutes)||!Number.isFinite(row.allocationPercent))return 'Unknown';
 return row.allocationPercent>0?'Partial':'Available';
}
