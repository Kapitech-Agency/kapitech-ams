/** Presentation only: compare recorded amounts with an explicitly evidenced period.
 * Never infer a zero baseline from missing records or failed sources. */
export type KpiComparison = {direction:'up'|'down'|'flat';label:string;tone:'neutral'|'success'|'warning';text:string};
export function compareRecordedKpi(current:number|null, previous:number|null, periodLabel:string, formatDelta:(amount:number)=>string, directionMeaning:'higher-positive'|'higher-attention'|'neutral'='neutral'):KpiComparison|null{
  if(current===null||previous===null||!Number.isFinite(current)||!Number.isFinite(previous)||!periodLabel)return null;
  const delta=current-previous;
  const direction=delta>0?'up':delta<0?'down':'flat';
  const tone=direction==='flat'||directionMeaning==='neutral'?'neutral':directionMeaning==='higher-positive'?(direction==='up'?'success':'neutral'):(direction==='up'?'warning':'neutral');
  const sign=delta>0?'+':delta<0?'−':'';
  const text=delta===0?'0':previous===0?sign+formatDelta(Math.abs(delta)):sign+(Math.abs(delta)/Math.abs(previous)*100).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
  return {direction,label:'vs '+periodLabel,tone,text};
}

/** Chart only recorded dates, not inferred status transitions. A null or incomplete
 * source gives no series. A successfully loaded empty register is an observed zero
 * event count for the window, not an inferred historical balance. */
export function recentKpiSeries<T>(records: readonly T[] | null | undefined, getDate:(row:T)=>unknown, getValue:(row:T)=>number=()=>1, endDate?:string):number[]|undefined {
  if (!records) return undefined;
  const dateKey=(value:unknown):string|null=>{
    if(typeof value!=='string'||!value.trim())return null;
    if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
      const d=new Date(value+'T00:00:00Z');
      return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?value:null;
    }
    if(!/^\d{4}-\d{2}-\d{2}T/.test(value))return null;
    const d=new Date(value);
    return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(d):null;
  };
  const end=dateKey(endDate??new Date().toISOString());
  if(!end)return undefined;
  const endMs=Date.parse(end+'T00:00:00Z'), start=endMs-29*86400000;
  const buckets=Array<number>(5).fill(0);
  for(const row of records){
    const key=dateKey(getDate(row)), amount=getValue(row);
    if(!key||!Number.isFinite(amount))return undefined;
    const date=Date.parse(key+'T00:00:00Z');
    if(date>=start&&date<=endMs)buckets[Math.min(4,Math.floor((date-start)/(6*86400000)))]+=amount;
  }
  return buckets;
}
