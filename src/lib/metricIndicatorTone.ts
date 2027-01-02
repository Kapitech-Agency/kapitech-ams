/** Presentation-only semantic colors for KPI icons and real recorded series. */
export type MetricIndicatorTone='info'|'success'|'warning'|'danger'|'accent';
export function resolveMetricIndicatorTone(label:unknown,explicit?:string):MetricIndicatorTone{
 const classes=explicit||'';
 if(classes.includes('text-danger'))return 'danger';
 if(classes.includes('text-warning'))return 'warning';
 if(classes.includes('text-success'))return 'success';
 if(classes.includes('text-info')||classes.includes('text-series-3'))return 'info';
 if(classes.includes('text-accent'))return 'accent';
 const text=typeof label==='string'?label.toLowerCase():'';
 if(/\b(overdue|blocked|critical|conflict(?:ing|s)?|failed|unpatched|rejected|security risk|exceptions?)\b/.test(text))return 'danger';
 if(/\b(pending|awaiting|review|outstanding|commitment|liabilit(?:y|ies)|renewals? due|unreconciled|risk|expir(?:ed|ing|y)|absence|due soon|cash out|expenses?|burn)\b/.test(text))return 'warning';
 if(/\b(qualified|accepted|approved|completed|collected|paid|reconciled|posted|verified|healthy|vetted|applied|ready|billable|cash in|payments recorded|active accounts)\b/.test(text))return 'success';
 if(/\b(open deals|pipeline|in progress|active projects|tracked time|active contractors|project progress)\b/.test(text))return 'accent';
 return 'info';
}
export const metricIndicatorClass:Record<MetricIndicatorTone,string>={info:'text-info',success:'text-success',warning:'text-warning',danger:'text-danger',accent:'text-accent-text'};
export const metricIndicatorColor:Record<MetricIndicatorTone,string>={info:'var(--info)',success:'var(--success)',warning:'var(--warning)',danger:'var(--danger)',accent:'var(--accent)'};
