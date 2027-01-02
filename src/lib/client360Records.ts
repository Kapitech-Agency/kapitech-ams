import {formatNativeAmount} from './currency';
import {isIssuedInvoice} from './issuedInvoiceMetrics';
export type ClientLinkedRecordsState<T>={clientId?:string;status:'idle'|'loading'|'ready'|'restricted'|'error';records:T[]};
/** Never present a previous account's records or a newly restricted source, even during the render before the effect runs. */
export function scopedClientLinkedRecords<T>(state:ClientLinkedRecordsState<T>,clientId:string|undefined,allowed:boolean):ClientLinkedRecordsState<T>{
 if(!clientId)return {status:'idle',records:[]};
 if(!allowed)return {clientId,status:'restricted',records:[]};
 if(state.clientId!==clientId)return {clientId,status:'loading',records:[]};
 return state;
}
type InvoiceReference={type?:string;status?:string;currency?:string;total?:number};
export function linkedProjectCount(state:ClientLinkedRecordsState<unknown>):number|string{
 return state.status==='ready'?state.records.length:state.status==='restricted'?'Restricted':state.status==='error'?'Unavailable':'Loading…';
}
/** Source native currencies separately; exclude drafts and cancelled records, and never infer an amount from a missing source. */
export function linkedBilledValue(state:ClientLinkedRecordsState<InvoiceReference>):string{
 if(state.status!=='ready')return state.status==='restricted'?'Restricted':state.status==='error'?'Unavailable':'Loading…';
 const issued=state.records.filter(isIssuedInvoice);
 if(!issued.length)return 'No issued invoices';
 if(issued.some(row=>!['IDR','USD'].includes(String(row.currency))||typeof row.total!=='number'||!Number.isFinite(row.total)||row.total<0))return 'Unavailable';
 return (['IDR','USD'] as const).filter(code=>issued.some(row=>row.currency===code)).map(code=>formatNativeAmount(issued.filter(row=>row.currency===code).reduce((sum,row)=>sum+Number(row.total),0),code)).join(' · ');
}
