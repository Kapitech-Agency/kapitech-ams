import {getPostgresPool} from './postgres.ts';
import type {ProjectRecordScope} from './project-record-access.ts';
export type SearchPermissions={crm:boolean;clients:boolean;projects:boolean;finance:boolean;proposals:boolean};
export const SEARCH_RESULT_LIMIT=20;
export const SEARCH_QUERY_LIMIT=120;
/** Read-only projection; no full-register, invoice item, payment, or task hydration.
 * Project restrictions mirror the existing record access helpers; all input is parameterized.
 * strpos treats "%" and "_" literally, rather than as wildcard selectors. */
export async function postgresGlobalSearch(q:string,p:SearchPermissions,scope:ProjectRecordScope):Promise<any[]>{
 const {rows}=await getPostgresPool().query(`
 WITH projected AS (
  (SELECT 1 AS rank,'Lead' AS type,id,full_name||' ('||COALESCE(NULLIF(company,''),'Inquiry')||')' AS name,status,email AS owner,updated_at,created_at,'/admin/inbox' AS url,NULL::numeric AS total,NULL::text AS currency
   FROM leads WHERE $2 AND lower(trim(COALESCE(metadata->>'type','')))<>'career'
    AND EXISTS(SELECT 1 FROM unnest(ARRAY[full_name,company,email]) x WHERE strpos(lower(x),$1)>0)
   ORDER BY created_at DESC,id LIMIT 20)
  UNION ALL
  (SELECT 2,'Deal',id,COALESCE(NULLIF(title,''),company),stage,COALESCE(NULLIF(owner,''),metadata->>'owner','Unassigned'),updated_at,created_at,'/admin/crm',NULL,NULL
   FROM crm_deals WHERE $2 AND EXISTS(SELECT 1 FROM unnest(ARRAY[title,COALESCE(company,metadata->>'company'),COALESCE(client_name,metadata->>'clientName')]) x WHERE strpos(lower(x),$1)>0)
   ORDER BY created_at DESC,id LIMIT 20)
  UNION ALL
  (SELECT 3,'Client',id,COALESCE(NULLIF(metadata->>'companyName',''),NULLIF(company,''),NULLIF(metadata->>'clientName',''),name),
   CASE WHEN status IN ('completed','lead','inactive') THEN status WHEN status='on_hold' THEN 'inactive' WHEN status='prospect' THEN 'lead' ELSE 'active' END,email,updated_at,created_at,'/admin/clients',NULL,NULL
   FROM clients WHERE $3 AND EXISTS(SELECT 1 FROM unnest(ARRAY[metadata->>'companyName',company,metadata->>'clientName',name,email]) x WHERE strpos(lower(x),$1)>0)
   ORDER BY created_at DESC,id LIMIT 20)
  UNION ALL
  (SELECT 4,'Project',pr.id,COALESCE(NULLIF(pr.metadata->>'title',''),pr.name),pr.status,
   COALESCE(NULLIF(pr.metadata->>'clientCompany',''),CASE WHEN $7 THEN NULLIF(pr.metadata->>'client','') END,NULLIF(pr.metadata->>'teamLead',''),pr.owner),
   pr.updated_at,pr.created_at,'/admin/projects',NULL,NULL
   FROM projects pr WHERE $4 AND
    ($7 OR EXISTS(SELECT 1 FROM tasks t WHERE t.project_id=pr.id AND t.assignee_user_id=$8)
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(pr.metadata->'resourceAllocations')='array' THEN pr.metadata->'resourceAllocations' ELSE '[]'::jsonb END) a WHERE jsonb_typeof(a->'memberId')='string' AND a->>'memberId'=$8)
      OR (CASE WHEN COALESCE(NULLIF(pr.metadata->>'sourceContractId',''),NULLIF(NULLIF(pr.metadata->>'executionPlanVersion','0'),'')) IS NOT NULL
          THEN ((jsonb_typeof(pr.metadata->'teamLeadUserId')='string' AND pr.metadata->>'teamLeadUserId'=$8) OR (jsonb_typeof(pr.metadata->'teamMemberUserIds')='array' AND (pr.metadata->'teamMemberUserIds') ? $8))
          ELSE (lower(trim(CASE WHEN jsonb_typeof(pr.metadata->'teamLead')='string' THEN pr.metadata->>'teamLead' WHEN pr.metadata->'teamLead' IS NULL OR pr.metadata->'teamLead'='null'::jsonb THEN COALESCE(pr.owner,'') ELSE '' END))=ANY($9::text[]) OR (jsonb_typeof(pr.metadata->'owner')='string' AND lower(trim(pr.metadata->>'owner'))=ANY($9::text[]))
            OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(pr.metadata->'teamMembers')='array' THEN pr.metadata->'teamMembers' ELSE '[]'::jsonb END) m WHERE jsonb_typeof(m)='string' AND lower(trim(m#>>'{}'))=ANY($9::text[])))
          END))
    AND EXISTS(SELECT 1 FROM unnest(ARRAY[pr.metadata->>'title',pr.name,pr.metadata->>'clientCompany',CASE WHEN $7 THEN pr.metadata->>'client' END]) x WHERE strpos(lower(x),$1)>0)
   ORDER BY pr.created_at DESC,pr.id LIMIT 20)
  UNION ALL
  (SELECT 5,'Invoice',id,COALESCE(invoice_number,'')||' - '||COALESCE(NULLIF(metadata->>'clientCompany',''),metadata->>'clientName',''),status,NULL,updated_at,created_at,'/admin/invoicing',total,currency::text
   FROM invoices WHERE $5 AND EXISTS(SELECT 1 FROM unnest(ARRAY[invoice_number,metadata->>'clientName',metadata->>'clientCompany']) x WHERE strpos(lower(x),$1)>0)
   ORDER BY created_at DESC,id LIMIT 20)
  UNION ALL
  (SELECT 6,'Proposal',id,COALESCE(proposal_number,'')||' - '||title,status,owner,updated_at,created_at,'/admin/proposals',NULL,NULL
   FROM proposals WHERE $6 AND EXISTS(SELECT 1 FROM unnest(ARRAY[proposal_number,metadata->>'clientName',title]) x WHERE strpos(lower(x),$1)>0)
   ORDER BY created_at DESC,id LIMIT 20)
 )
 SELECT type,id,name,status,owner,updated_at,url,total,currency FROM projected ORDER BY rank,created_at DESC,id LIMIT 20
 `,[q,p.crm,p.clients,p.projects,p.finance,p.proposals,scope.all,scope.userId,scope.identities]);
 return rows.map(row=>({type:row.type,id:row.id,name:row.name,status:row.status,owner:row.type==='Invoice'?String(row.currency||'IDR')+' '+Number(row.total||0).toLocaleString():row.owner,lastUpdated:row.updated_at instanceof Date?row.updated_at.toISOString():row.updated_at,url:row.url}));
}
