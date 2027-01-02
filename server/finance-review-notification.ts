import type {PoolClient} from 'pg';
/** Canonical pending version, same event key as recovery reminder scanner. */
export async function enqueueFinanceOwnerReview(client:PoolClient,kind:string,id:string,version:number,makerId:string){
 const owner=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID?.trim();
 if(!owner||!makerId||owner===makerId)return;
 await client.query(`SELECT ams_enqueue_action_notice($1,id,'Finance review required','A submitted record is waiting for your independent review.','approval','warning',$3) FROM users WHERE id=$2 AND status='active' AND stakeholder_type='Master' AND access_level='Super Admin' AND business_role='CEO'`,['owner-review:'+kind+':'+id+':'+version,owner,'/admin/dashboard?reviewKind='+encodeURIComponent(kind)+'&reviewId='+encodeURIComponent(id)]);
}
export function workbookAwaitingReview(kind:string,status:string):boolean{
 return ['vendor-bill','cash-bank-opening','cash-reconciliation','operational-budget'].includes(kind)?status==='pending_review':kind==='journal-entry'?status==='draft':kind==='petty-cash-voucher'?status==='pending':kind==='monthly-closing'?['Open','In Progress','Blocked'].includes(status):false;
}
