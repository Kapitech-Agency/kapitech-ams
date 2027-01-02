/** Native-currency financial presentation. Never posts or converts transactions. */
export const isIssuedInvoice=(record:{type?:unknown;status?:unknown})=>
  String(record.type||'invoice').toLowerCase()==='invoice'&&!['draft','cancelled','canceled','voided','deleted','rejected'].includes(String(record.status||'draft').toLowerCase());
export const isRecordedExpense=(record:{status?:unknown})=>!['voided','draft','pending','pending_review','rejected','cancelled','canceled','deleted'].includes(String(record.status||'').toLowerCase());
const amount=(v:unknown)=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
export function nativeInvoiceAmounts(record:any,today:string){
 const total=amount(record.total),payments=Array.isArray(record.payments)?record.payments:undefined;
 const paid=Math.min(total,payments?.length?payments.reduce((s:number,p:any)=>s+amount(p.amount),0):amount(record.amountPaid));
 const balance=Math.max(0,total-paid),issued=isIssuedInvoice(record),dueDate=String(record.dueDate||'').slice(0,10);
 const overdue=issued&&balance>0&&/^\d{4}-\d{2}-\d{2}$/.test(dueDate)&&dueDate<today;
 return {issued,total,paid,balance,overdue};
}
export const jakartaDate=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
