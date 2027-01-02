import {getPostgresPool,withPostgresTransaction} from './postgres.ts';
import {isFinanceApprovalOwner} from './finance-owner-authority.ts';
import {postgresAuthRepository} from './postgres-repository.ts';
import {listFinanceReviewCenter} from './postgres-finance-review-center.ts';

export const LIVE_REMINDER_POLICY={timezone:'Asia/Jakarta',taskLookbackDays:30,taskAdvanceDays:3,salesLookbackDays:30,salesAdvanceHours:24,batchLimit:250} as const;
// Only durable, actionable in-app reminders. No external dispatch. Keys are
// bound to source/assignment/date/version, never to repeated polling runs.
export async function queueLiveReminders(){
 const db=getPostgresPool(),ownerId=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID?.trim();
 await withPostgresTransaction(async client=>{
  await client.query(`SELECT ams_enqueue_action_notice('task-deadline:'||r.id||':'||r.due||':'||r.state,r.assignee_user_id,CASE WHEN r.state='overdue' THEN 'Task overdue' ELSE 'Task deadline approaching' END,'Check the actual due date in your assigned work.','project','warning',CASE WHEN r.id~'^[A-Za-z0-9_-]{1,180}$' THEN '/admin/tasks?taskscope=my&focusTask='||r.id ELSE '/admin/tasks?taskscope=my' END)
    FROM (SELECT t.id,t.assignee_user_id,to_char(t.due_date,'YYYY-MM-DD') AS due,CASE WHEN t.due_date<(now() AT TIME ZONE '${LIVE_REMINDER_POLICY.timezone}')::date THEN 'overdue' ELSE 'due-soon' END AS state FROM tasks t JOIN users u ON u.id=t.assignee_user_id WHERE t.status<>'done' AND u.status='active' AND t.due_date BETWEEN ((now() AT TIME ZONE '${LIVE_REMINDER_POLICY.timezone}')::date-${LIVE_REMINDER_POLICY.taskLookbackDays}) AND ((now() AT TIME ZONE '${LIVE_REMINDER_POLICY.timezone}')::date+${LIVE_REMINDER_POLICY.taskAdvanceDays}) ORDER BY t.due_date,t.id LIMIT ${LIVE_REMINDER_POLICY.batchLimit}) r`);
  await client.query(`SELECT ams_enqueue_action_notice('sales-followup:'||r.id||':'||r.version||':'||r.state,r.assignee_user_id,CASE WHEN r.state='due' THEN 'Sales follow-up due' ELSE 'Sales follow-up approaching' END,'Review your scheduled follow-up in Sales and CRM.','lead','warning','/admin/sales?view=follow-ups') FROM (
    SELECT f.id,f.assignee_user_id,f.version,CASE WHEN f.scheduled_at<=now() THEN 'due' ELSE 'upcoming' END AS state FROM inbox_follow_ups f JOIN leads l ON l.id=f.lead_id JOIN users u ON u.id=f.assignee_user_id WHERE f.status='scheduled' AND l.metadata->>'type'='inquiry' AND u.status='active' AND (l.sales_owner_user_id=f.assignee_user_id OR u.stakeholder_type='Master' OR u.permissions->>'canManageCrm'='true') AND f.scheduled_at BETWEEN now()-interval '${LIVE_REMINDER_POLICY.salesLookbackDays} days' AND now()+interval '${LIVE_REMINDER_POLICY.salesAdvanceHours} hours' ORDER BY f.scheduled_at,f.id LIMIT ${LIVE_REMINDER_POLICY.batchLimit}) r`);
 });
 if(ownerId){
  const owner=await postgresAuthRepository.findUserById(ownerId);
  if(owner&&isFinanceApprovalOwner(owner)){
   const {items}=await listFinanceReviewCenter(ownerId);
   const eligible=items.filter(r=>r.eligible);await db.query("SELECT ams_enqueue_action_notice(k,$2,'Finance review required','A submitted record is waiting for your independent review.','approval','warning',dest) FROM unnest($1::text[],$3::text[]) AS q(k,dest)",[eligible.map(r=>'owner-review:'+r.kind+':'+r.id+':'+r.version),ownerId,eligible.map(r=>'/admin/dashboard?reviewKind='+encodeURIComponent(r.kind)+'&reviewId='+encodeURIComponent(r.id))]);
  }
 }
}
