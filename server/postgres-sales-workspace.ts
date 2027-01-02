import {recordedAcceptanceLateralSql} from './postgres-sales-acceptance-sql.ts';
import {getPostgresPool} from './postgres.ts';

export type SalesScope={kind:'management'}|{kind:'officer';userId:string}|{kind:'finance';clientIds:string[]};

// Read only explicitly commercial fields. No arbitrary lead metadata,
// applicant data, accounting ledger, document storage URLs or private HR data.
// A single statement gives a consistent dashboard snapshot across sources.
export async function salesWorkspace(scope:SalesScope,options:{view?:string;search?:string;status?:string;page?:number;pageSize?:number;sort?:string}={}){
 const kind=scope.kind,userId=scope.kind==='officer'?scope.userId:'',
  clients=scope.kind==='finance'?scope.clientIds:[];
 const view=options.view||'overview',search=options.search||'',status=options.status||'',page=options.page||1,pageSize=options.pageSize||50,sort=options.sort==='oldest'?'oldest':'newest';
 const {rows}=await getPostgresPool().query(`
 WITH inquiries AS (
 SELECT l.id,l.full_name AS "fullName",COALESCE(l.company,'') AS company,
 COALESCE(l.email,'') AS email,CASE WHEN $1<>'finance' THEN COALESCE(l.phone,'') END AS phone,CASE WHEN $1<>'finance' THEN l.message END AS message,l.status,l.source,l.created_at AS "createdAt",
 l.sales_owner_user_id AS "ownerId",u.name AS "ownerName",
 l.metadata->>'priority' AS priority,l.metadata->>'convertedClientId' AS "clientId",
 l.metadata->>'convertedDealId' AS "dealId",q.decision,q.need,q.scope,q.next_step AS "nextStep",
 COALESCE(q.version,0) AS "qualificationVersion"
 FROM leads l LEFT JOIN users u ON l.sales_owner_user_id=u.id
 LEFT JOIN inquiry_qualifications q ON q.lead_id=l.id
 WHERE lower(trim(COALESCE(l.metadata->>'type','')))='inquiry' AND
 ($1='management' OR ($1='officer' AND l.sales_owner_user_id=$2) OR
 ($1='finance' AND l.metadata->>'convertedClientId'=ANY($3::text[])))
 ), deals AS (
 SELECT d.id,d.title,d.client_id AS "clientId",d.company,d.client_name AS "clientName",
 d.stage,d.priority,d.value,d.expected_close_date AS "expectedCloseDate",d.owner,d.created_at AS "createdAt",d.updated_at AS "updatedAt"
 FROM crm_deals d WHERE $1='management' OR ($1='officer' AND EXISTS
 (SELECT 1 FROM inquiries i WHERE i."dealId"=d.id AND i."clientId"=d.client_id))
 OR ($1='finance' AND d.client_id=ANY($3::text[]))
 ), followups AS (
 SELECT f.id,f.lead_id AS "leadId",i."fullName" AS "leadName",i.company,f.assignee_user_id AS "assigneeId",
 u.name AS "assigneeName",f.scheduled_at AS "scheduledAt",f.note,f.status,f.outcome,f.version
 FROM inbox_follow_ups f JOIN inquiries i ON i.id=f.lead_id LEFT JOIN users u ON u.id=f.assignee_user_id
 WHERE $1<>'officer' OR f.assignee_user_id=$2
 ), quotations AS (
 SELECT p.id,p.proposal_number AS "proposalNumber",p.title,p.client_id AS "clientId",p.source_lead_id AS "sourceLeadId",
 c.name AS "clientName",p.status,p.currency,p.total,p.workflow_version AS version,p.created_at AS "createdAt",
 ($1='management' OR ($1='officer' AND p.workflow_created_by=$2)) AS "canSubmit"
 FROM proposals p JOIN clients c ON c.id=p.client_id
 WHERE $1='management' OR ($1='officer' AND EXISTS
 (SELECT 1 FROM inquiries i WHERE i.id=p.source_lead_id AND i."clientId"=p.client_id AND (p.deal_id IS NULL OR i."dealId"=p.deal_id)))
 OR ($1='finance' AND p.client_id=ANY($3::text[]))
 ), metric_events AS (
 -- Snapshot cohorts, not reconstructed historical balances. Only scoped records enter this CTE.
 SELECT 'inquiries' AS metric,"createdAt" AS event_at FROM inquiries
 UNION ALL SELECT 'qualified',q.qualified_at FROM inquiries i
 JOIN inquiry_qualifications q ON q.lead_id=i.id WHERE i.decision='qualified'
 UNION ALL SELECT 'openDeals',"createdAt" FROM deals WHERE stage NOT IN ('won','lost')
 UNION ALL SELECT 'overdue',"scheduledAt" FROM followups WHERE status='scheduled' AND "scheduledAt"<NOW()
 UNION ALL SELECT 'accepted',accepted.event_at FROM quotations q
 JOIN proposals p ON p.id=q.id
 LEFT JOIN ${recordedAcceptanceLateralSql} accepted ON true WHERE q.status='Accepted'
 ), calendar AS (
 SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS last_day
 ), metric_dates AS (
 SELECT metric,CASE WHEN isfinite(event_at) AND event_at<=now() THEN (event_at AT TIME ZONE 'Asia/Jakarta')::date END AS event_day
 FROM metric_events
 ), metric_keys(metric,comparable) AS (
 VALUES ('inquiries',true),('qualified',true),('openDeals',false),('overdue',false),('accepted',true)
 ), metric_totals AS (
 SELECT k.metric,k.comparable,count(*) FILTER (WHERE d.metric IS NOT NULL AND d.event_day IS NULL) AS missing,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-29 AND c.last_day)::int AS recent,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-59 AND c.last_day-30)::int AS previous,
 ARRAY[
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-29 AND c.last_day-24)::int,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-23 AND c.last_day-18)::int,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-17 AND c.last_day-12)::int,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-11 AND c.last_day-6)::int,
 count(*) FILTER (WHERE d.event_day BETWEEN c.last_day-5 AND c.last_day)::int
 ] AS series
 FROM metric_keys k CROSS JOIN calendar c LEFT JOIN metric_dates d ON d.metric=k.metric
 GROUP BY k.metric,k.comparable
 ), lead_list AS (SELECT * FROM inquiries WHERE $4<>'leads' OR
   (($5='' OR strpos(lower(concat_ws(' ',"fullName",company,email,status,"ownerName",decision)),lower($5))>0)
    AND ($6='' OR COALESCE(decision,status)=$6))),
 deal_list AS (SELECT * FROM deals WHERE $4<>'pipeline' OR
   (($5='' OR strpos(lower(concat_ws(' ',title,company,stage,owner)),lower($5))>0) AND ($6='' OR stage=$6))),
 followup_list AS (SELECT * FROM followups WHERE $4<>'follow-ups' OR
   (($5='' OR strpos(lower(concat_ws(' ',"leadName",company,"assigneeName",status,note)),lower($5))>0)
    AND ($6='' OR status=$6 OR ($6='overdue' AND status='scheduled' AND "scheduledAt"<NOW())))),
 quote_list AS (SELECT * FROM quotations WHERE $4<>'quotations' OR
   (($5='' OR strpos(lower(concat_ws(' ',"proposalNumber",title,"clientName",status)),lower($5))>0) AND ($6='' OR status=$6)))
 SELECT
 (SELECT jsonb_object_agg(metric,jsonb_build_object(
   'series',CASE WHEN missing=0 THEN series END,
   'recent',CASE WHEN missing=0 AND comparable THEN recent END,
   'previous',CASE WHEN missing=0 AND comparable THEN previous END
 )) FROM metric_totals) AS trends,
 (SELECT count(*)::int FROM inquiries) AS "leadCount",
 (SELECT count(*)::int FROM inquiries WHERE decision='qualified') AS "qualifiedCount",
 (SELECT count(*)::int FROM deals WHERE stage NOT IN ('won','lost')) AS "openDealCount",
 (SELECT count(*)::int FROM followups WHERE status='scheduled' AND "scheduledAt"<NOW()) AS "overdueCount",
 (SELECT count(*)::int FROM quotations WHERE status='Accepted') AS "acceptedQuoteCount",
 (SELECT count(*)::int FROM deals) AS "dealCount",
 (SELECT count(*)::int FROM followups) AS "followUpCount",
 (SELECT count(*)::int FROM quotations) AS "quoteCount",
 (SELECT count(*)::int FROM lead_list) AS "leadFiltered",
 (SELECT count(*)::int FROM deal_list) AS "dealFiltered",
 (SELECT count(*)::int FROM followup_list) AS "followUpFiltered",
 (SELECT count(*)::int FROM quote_list) AS "quoteFiltered",
 COALESCE((SELECT jsonb_object_agg(stage,n) FROM (SELECT stage,count(*)::int n FROM deals GROUP BY stage)t),'{}'::jsonb) AS "stageCounts",
 COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM lead_list ORDER BY CASE WHEN $9='oldest' THEN "createdAt" END ASC,CASE WHEN $9<>'oldest' THEN "createdAt" END DESC,id LIMIT $7 OFFSET CASE WHEN $4='leads' THEN $8 ELSE 0 END)s),'[]'::jsonb) AS leads,
 COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM deal_list ORDER BY CASE WHEN $9='oldest' THEN "createdAt" END ASC,CASE WHEN $9<>'oldest' THEN "createdAt" END DESC,id LIMIT $7 OFFSET CASE WHEN $4='pipeline' THEN $8 ELSE 0 END)s),'[]'::jsonb) AS deals,
 COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM followup_list ORDER BY CASE WHEN $4='overview' AND status='scheduled' THEN 0 ELSE 1 END,CASE WHEN $4='overview' OR $9='oldest' THEN "scheduledAt" END ASC,CASE WHEN $4<>'overview' AND $9<>'oldest' THEN "scheduledAt" END DESC,id LIMIT $7 OFFSET CASE WHEN $4='follow-ups' THEN $8 ELSE 0 END)s),'[]'::jsonb) AS "followUps",
 COALESCE((SELECT jsonb_agg(to_jsonb(s)) FROM (SELECT * FROM quote_list ORDER BY CASE WHEN $9='oldest' THEN "createdAt" END ASC,CASE WHEN $9<>'oldest' THEN "createdAt" END DESC,id LIMIT $7 OFFSET CASE WHEN $4='quotations' THEN $8 ELSE 0 END)s),'[]'::jsonb) AS quotations
 `,[kind,userId,clients,view,search,status,pageSize,(page-1)*pageSize,sort]);
 return rows[0];
}
