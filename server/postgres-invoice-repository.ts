import {consumeFinanceInputDraft,type FinanceInputBinding} from './postgres-finance-input-drafts.ts';
import {rejectManualMovementCollision} from './finance-bank-reference.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';
import { EXCEL_CHART_OF_ACCOUNTS } from '../src/lib/financeWorkbook.ts';
import {minorUnits,fromMinor,financeCalendarDate,validFinanceDay,financeToday} from './finance-minor-units.ts';

type Row = Record<string, any>;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const iso=(v:Date|string)=>v instanceof Date?v.toISOString():new Date(v).toISOString();
const date=financeCalendarDate;

function mapInvoice(row:Row, items:Row[], payments:Row[]):any {
  const metadata=obj(row.metadata);
  const slug=String(metadata.slug || String(row.invoice_number || row.id).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,''));
  const mappedPayments=payments.map(p=>({
    id:p.id, amount:Number(p.amount), date:date(p.paid_at), method:p.method,
    reference:p.reference||'', settlementAccountCode:obj(p.metadata).settlementAccountCode || undefined, recordedBy:obj(metadata.paymentUsers)[p.id] || obj(p.metadata).recordedBy || '',
    notes:obj(p.metadata).notes || ''
  }));
  const amountPaid=Number(row.amount_paid??0);
  const total=Number(row.total||0);
  let paymentLedgerReconciliationRequired=false;let balanceDue=Number(row.balance_due??0);
  try{const received=payments.reduce((s,p)=>s+minorUnits(p.amount),0),stored=minorUnits(row.amount_paid??0),gross=minorUnits(row.total??0);paymentLedgerReconciliationRequired=received!==stored||stored>gross||minorUnits(row.balance_due??0)!==gross-stored;balanceDue=fromMinor(Math.max(0,gross-stored));}catch{paymentLedgerReconciliationRequired=true;}
  return {...metadata,slug,id:row.id,invoiceNumber:row.invoice_number,proposalId:row.proposal_id??'',clientId:row.client_id??'',
    projectId:row.project_id??'',projectReconciliationRequired:Boolean(row.proposal_project_id&&row.proposal_project_id!==row.project_id),canonicalProposalProjectId:row.proposal_project_id??undefined,type:row.type||'invoice',items:items.map(i=>({
      id:i.id,description:i.description,quantity:Number(i.quantity),unitPrice:Number(i.unit_price),amount:Number(i.amount??Number(i.quantity)*Number(i.unit_price))
    })),subtotal:Number(row.subtotal||0),discountPercent:Number(row.discount_percent||0),
    discountAmount:Number(row.discount_amount||0),taxPercent:Number(row.tax_percent||0),taxAmount:Number(row.tax_amount||0),
    total,amountPaid,balanceDue,paymentLedgerReconciliationRequired,currency:row.currency,status:row.status,
    issueDate:date(row.issue_date),dueDate:date(row.due_date),notes:row.notes||'',paymentTerms:row.payment_terms||'',
    payments:mappedPayments,auditTrail:Array.isArray(metadata.auditTrail)?metadata.auditTrail:[],
    createdAt:iso(row.created_at),updatedAt:iso(row.updated_at)};
}
function metadata(i:any){const {id,invoiceNumber,proposalId,clientId,projectId,projectReconciliationRequired,canonicalProposalProjectId,paymentLedgerReconciliationRequired,type,items,subtotal,discountPercent,discountAmount,taxPercent,taxAmount,total,amountPaid,balanceDue,currency,status,issueDate,dueDate,notes,paymentTerms,payments,auditTrail,createdAt,updatedAt,...rest}=i;return {...rest,auditTrail};}

export class PostgresInvoiceRepository {
  private readonly writableStatuses = new Set(['draft','sent','overdue']);
  private async ensureFinancePeriodOpen(db:any,value:unknown):Promise<void>{
    const period=String(value||'').slice(0,7);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return;
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",['kapitech:finance-period:'+period]);
    const lock=await db.query("SELECT id FROM finance_workbook_records WHERE record_type='monthly-closing-lock' AND period_key=$1 AND archived_at IS NULL LIMIT 1",[period]);
    if(lock.rows[0]) throw new Error('FINANCE_PERIOD_CLOSED:'+period);
  }
  private async items(db:any,id:string){const r=await db.query('SELECT * FROM invoice_items WHERE invoice_id=$1 ORDER BY id ASC',[id]);return r.rows as Row[];}
  private async payments(db:any,id:string){const r=await db.query('SELECT * FROM invoice_payments WHERE invoice_id=$1 ORDER BY paid_at DESC, id DESC',[id]);return r.rows as Row[];}
  private validateFinancials(invoice:any):void {
    const items=Array.isArray(invoice.items)?invoice.items:[];
    if(items.length===0) throw new Error('INVOICE_ITEMS_REQUIRED');
    const itemSubtotal=items.reduce((sum:number,item:any)=>{
      const quantity=Number(item.quantity), unitPrice=Number(item.unitPrice), amount=Number(item.amount);
      const expected=Math.round(quantity*unitPrice*100)/100;
      if(!Number.isFinite(quantity)||quantity<=0||!Number.isFinite(unitPrice)||unitPrice<0||!Number.isFinite(amount)||amount<0||Math.abs(amount-expected)>0.01) throw new Error('INVALID_INVOICE_ITEM');
      return Math.round((sum+amount)*100)/100;
    },0);
    const subtotal=Math.round(Number(invoice.subtotal||0)*100)/100;
    const discountPercent=Number(invoice.discountPercent||0), taxPercent=Number(invoice.taxPercent||0);
    if(!Number.isFinite(subtotal)||subtotal<0||!Number.isFinite(discountPercent)||discountPercent<0||discountPercent>100||!Number.isFinite(taxPercent)||taxPercent<0||taxPercent>100) throw new Error('INVALID_INVOICE_TOTALS');
    const discountAmount=Math.round(subtotal*(discountPercent/100)*100)/100;
    const taxableSubtotal=Math.max(0,subtotal-discountAmount);
    const taxAmount=Math.round(taxableSubtotal*(taxPercent/100)*100)/100;
    const expectedTotal=taxableSubtotal+taxAmount;
    if(Math.abs(itemSubtotal-subtotal)>0.01||Math.abs(Number(invoice.discountAmount||0)-discountAmount)>0.01||Math.abs(Number(invoice.taxAmount||0)-taxAmount)>0.01||Math.abs(Number(invoice.total||0)-expectedTotal)>0.01) throw new Error('INVOICE_FINANCIAL_TOTAL_MISMATCH');
  }
  async list():Promise<any[]>{const db=getPostgresPool();const r=await db.query('SELECT i.*,q.project_id AS proposal_project_id FROM invoices i LEFT JOIN proposals q ON q.id=i.proposal_id ORDER BY i.created_at DESC');const ir=await db.query('SELECT * FROM invoice_items ORDER BY id ASC');const pr=await db.query('SELECT * FROM invoice_payments ORDER BY paid_at DESC, id DESC');const im=new Map<string,Row[]>(),pm=new Map<string,Row[]>();for(const x of ir.rows){const a=im.get(x.invoice_id)||[];a.push(x);im.set(x.invoice_id,a)}for(const x of pr.rows){const a=pm.get(x.invoice_id)||[];a.push(x);pm.set(x.invoice_id,a)}return r.rows.map((x:Row)=>mapInvoice(x,im.get(x.id)||[],pm.get(x.id)||[]));}
  async findById(id:string):Promise<any|null>{const db=getPostgresPool();const r=await db.query('SELECT i.*,q.project_id AS proposal_project_id FROM invoices i LEFT JOIN proposals q ON q.id=i.proposal_id WHERE i.id=$1',[id]);if(!r.rows[0])return null;return mapInvoice(r.rows[0],await this.items(db,id),await this.payments(db,id));}
  async create(i:any,audit?:AuditEntry,draft?:FinanceInputBinding):Promise<any>{return withPostgresTransaction(db=>consumeFinanceInputDraft(db,draft,id=>this.findByIdTx(db,id),async()=>{
      const requestedStatus = String(i.status || 'draft');
      if(!validFinanceDay(i.issueDate)||!validFinanceDay(i.dueDate)||i.dueDate<i.issueDate||requestedStatus!=='draft'&&i.issueDate>financeToday())throw Error('INVOICE_DATE_INVALID');
      if(!['IDR','USD'].includes(String(i.currency||'IDR')))throw Error('INVOICE_CURRENCY_INVALID');
      if (!this.writableStatuses.has(requestedStatus)) throw new Error('INVALID_INVOICE_STATUS');
      if(requestedStatus!=='draft') await this.ensureFinancePeriodOpen(db,i.issueDate);
      let resolvedClientId = i.clientId ? String(i.clientId) : null;
      const projectId = i.projectId ? String(i.projectId) : null;
      const invoiceItems = Array.isArray(i.items) ? i.items : [];
      const itemSubtotal = invoiceItems.reduce((sum: number, item: any) => {
        const quantity = Number(item.quantity);
        const unitPrice = Number(item.unitPrice);
        const amount = Number(item.amount ?? quantity * unitPrice);
        const expectedAmount = Math.round(quantity * unitPrice * 100) / 100;
        if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(amount) || amount < 0 || Math.abs(amount - expectedAmount) > 0.01) {
          throw new Error('INVALID_INVOICE_ITEM');
        }
        return Math.round((sum + amount) * 100) / 100;
      }, 0);
      if (invoiceItems.length === 0) throw new Error('INVOICE_ITEMS_REQUIRED');
      if (Math.abs(itemSubtotal - Number(i.subtotal || 0)) > 0.01) {
        throw new Error('INVOICE_ITEM_SUBTOTAL_MISMATCH');
      }
      const subtotal = Math.round(Number(i.subtotal || 0) * 100) / 100;
      const discountPercent = Math.max(0, Number(i.discountPercent || 0));
      const discountAmount = Math.round(subtotal * (discountPercent / 100) * 100) / 100;
      const taxableSubtotal = Math.max(0, subtotal - discountAmount);
      const taxPercent = Math.max(0, Number(i.taxPercent || 0));
      const taxAmount = Math.round(taxableSubtotal * (taxPercent / 100) * 100) / 100;
      const expectedTotal = taxableSubtotal + taxAmount;
      if (!Number.isFinite(discountPercent) || discountPercent > 100 || !Number.isFinite(taxPercent) || taxPercent > 100 ||
          Math.abs(Number(i.discountAmount || 0) - discountAmount) > 0.01 ||
          Math.abs(Number(i.taxAmount || 0) - taxAmount) > 0.01 ||
          Math.abs(Number(i.total || 0) - expectedTotal) > 0.01) {
        throw new Error('INVOICE_FINANCIAL_TOTAL_MISMATCH');
      }
      if (Number(i.total) < 0 || Number(i.subtotal || 0) < 0 || Number(i.discountAmount || 0) < 0 || Number(i.taxAmount || 0) < 0) {
        throw new Error('INVALID_INVOICE_TOTALS');
      }
      if (resolvedClientId) {
        const client = await db.query('SELECT id FROM clients WHERE id=$1 FOR SHARE',[resolvedClientId]);
        if (!client.rows[0]) throw new Error('Client not found.');
      }
      if (i.proposalId) {
        const proposal = await db.query('SELECT id, client_id, project_id FROM proposals WHERE id=$1 FOR SHARE',[String(i.proposalId)]);
        if (!proposal.rows[0]) throw new Error('Proposal not found.');
        const proposalClientId = proposal.rows[0].client_id ? String(proposal.rows[0].client_id) : null;
        const proposalProjectId = proposal.rows[0].project_id ? String(proposal.rows[0].project_id) : null;
        if (proposalClientId && resolvedClientId && proposalClientId !== resolvedClientId) throw new Error('Proposal does not belong to the selected client.');
        if (proposalProjectId && projectId && proposalProjectId !== projectId) throw new Error('Proposal does not belong to the selected project.');
        if (!resolvedClientId && proposalClientId) resolvedClientId = proposalClientId;
        if (!projectId && proposalProjectId) throw new Error('Proposal-linked invoice requires the proposal project linkage to be preserved.');
      }
      if (projectId) {
        const project = await db.query('SELECT id, client_id FROM projects WHERE id=$1 FOR SHARE',[projectId]);
        if (!project.rows[0]) throw new Error('Project not found.');
        const projectClientId = project.rows[0].client_id ? String(project.rows[0].client_id) : null;
        if (projectClientId && resolvedClientId && projectClientId !== resolvedClientId) {
          throw new Error('Project does not belong to the selected client.');
        }
        if (!resolvedClientId && projectClientId) resolvedClientId = projectClientId;
      }
      if(requestedStatus!=='draft'&&(!resolvedClientId||minorUnits(i.total)<=0))throw Error('INVOICE_ISSUE_REQUIRES_CLIENT_AND_TOTAL');
      await db.query('INSERT INTO invoices (id,proposal_id,invoice_number,client_id,project_id,type,subtotal,discount_percent,discount_amount,tax_percent,tax_amount,total,amount_paid,balance_due,currency,status,issue_date,due_date,notes,payment_terms,metadata,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)',[i.id,i.proposalId||null,i.invoiceNumber,resolvedClientId,projectId,i.type||'invoice',i.subtotal,i.discountPercent||0,i.discountAmount||0,i.taxPercent||0,i.taxAmount||0,i.total,0,i.total,i.currency||'IDR','draft',i.issueDate||null,i.dueDate||null,i.notes||null,i.paymentTerms||null,JSON.stringify(metadata(i)),i.createdAt,i.updatedAt]);for(const x of invoiceItems)await db.query('INSERT INTO invoice_items (id,invoice_id,description,quantity,unit_price,amount) VALUES ($1,$2,$3,$4,$5,$6)',[x.id,i.id,x.description,x.quantity,x.unitPrice,x.amount??Number(x.quantity)*Number(x.unitPrice)]);if(requestedStatus!=='draft')await db.query('UPDATE invoices SET status=$2 WHERE id=$1',[i.id,requestedStatus]);if(audit)await postgresAuditLogRepository.appendWithinTransaction(db,audit);return this.findByIdTx(db,i.id);},audit));}
  private async findByIdTx(db:any,id:string){const r=await db.query('SELECT i.*,q.project_id AS proposal_project_id FROM invoices i LEFT JOIN proposals q ON q.id=i.proposal_id WHERE i.id=$1',[id]);if(!r.rows[0])return null;return mapInvoice(r.rows[0],await this.items(db,id),await this.payments(db,id));}
  async update(id:string,patch:any,audit?:AuditEntry):Promise<any|null>{return withPostgresTransaction(async db=>{const r=await db.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE',[id]);if(!r.rows[0])return null;const current=mapInvoice(r.rows[0],await this.items(db,id),await this.payments(db,id));
      if(current.status!=='draft') await this.ensureFinancePeriodOpen(db,current.issueDate);
      const allowedStatuses=new Set(['draft','sent','overdue','partially_paid','paid','cancelled']);if(patch.status!==undefined&&!allowedStatuses.has(String(patch.status)))throw new Error('INVALID_INVOICE_STATUS');if(current.status==='cancelled'&&patch.status&&patch.status!=='cancelled')throw new Error('Cancelled invoices cannot be reopened.');
      if (patch.status === 'cancelled') throw new Error('INVOICE_CANCELLATION_REQUIRES_CANCEL_ENDPOINT');if(patch.updatedAt&&current.updatedAt!==patch.updatedAt)throw new Error('Invoice has been modified since it was loaded. Refresh and retry.');const next={...current,...patch,id,updatedAt:new Date().toISOString(),payments:current.payments};
      const postedLedger=await db.query("SELECT id FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND payload->>'sourceType'='invoice-issued' AND payload->>'sourceId'=$1 LIMIT 1 FOR SHARE",[String(id)+':issued']);
      if(postedLedger.rows[0]||current.status!=='draft'){
        const protectedFields=['invoiceNumber','type','clientId','projectId','subtotal','discountPercent','discountAmount','taxPercent','taxAmount','total','currency','issueDate'];
        const changed=protectedFields.some((key)=>JSON.stringify((next as any)[key]??null)!==JSON.stringify((current as any)[key]??null));
        const itemFingerprint=(items:any[])=>JSON.stringify((items||[]).map((item:any)=>({description:String(item.description||''),quantity:Number(item.quantity),unitPrice:Number(item.unitPrice),amount:Number(item.amount ?? (Number(item.quantity)*Number(item.unitPrice)))})));
        const itemsChanged=patch.items!==undefined&&itemFingerprint(next.items)!==itemFingerprint(current.items);
        if(changed||itemsChanged) throw new Error(postedLedger.rows[0]?'INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED':'ISSUED_INVOICE_IMMUTABLE');
      }
      if(current.status!=='draft'&&next.status==='draft')throw Error('ISSUED_INVOICE_IMMUTABLE');
      if(!validFinanceDay(next.issueDate)||!validFinanceDay(next.dueDate)||next.dueDate<next.issueDate||next.status!=='draft'&&next.issueDate>financeToday())throw Error('INVOICE_DATE_INVALID');
      if(String(next.status||'')!=='draft') await this.ensureFinancePeriodOpen(db,next.issueDate);
      let nextClientId = next.clientId ? String(next.clientId) : null;
      const nextProjectId = next.projectId ? String(next.projectId) : null;
      if (nextClientId) {
        const client = await db.query('SELECT id FROM clients WHERE id=$1 FOR SHARE',[nextClientId]);
        if (!client.rows[0]) throw new Error('Client not found.');
      }
      if (nextProjectId) {
        const project = await db.query('SELECT id, client_id FROM projects WHERE id=$1 FOR SHARE',[nextProjectId]);
        if (!project.rows[0]) throw new Error('Project not found.');
        const projectClientId = project.rows[0].client_id ? String(project.rows[0].client_id) : null;
        if (nextClientId && projectClientId && projectClientId !== nextClientId) {
          throw new Error('Project does not belong to the selected client.');
        }
        if (!nextClientId && projectClientId) nextClientId = projectClientId;
      }
      next.clientId=nextClientId; next.projectId=nextProjectId;
      if (current.proposalId && (String(nextClientId||'') !== String(current.clientId || '') || String(nextProjectId||'') !== String(current.projectId || ''))) throw new Error('PROPOSAL_LINKAGE_IMMUTABLE');
       if (current.payments.length > 0 && (String(nextClientId||'') !== String(current.clientId || '') || String(nextProjectId||'') !== String(current.projectId || ''))) throw new Error('PAID_INVOICE_LINKAGE_IMMUTABLE');
      if (current.payments.length > 0 && Number(next.total) !== Number(current.total)) throw new Error('PAID_INVOICE_TOTAL_IMMUTABLE');
      if (current.payments.length > 0) {
        const protectedFinancialFields = ['subtotal','discountPercent','discountAmount','taxPercent','taxAmount','currency'];
        if (protectedFinancialFields.some((key)=>patch[key]!==undefined && String(patch[key])!==String((current as any)[key]))) {
          throw new Error('PAID_INVOICE_FINANCIAL_FIELDS_IMMUTABLE');
        }
      }
      if (current.payments.length > 0 && patch.items !== undefined) {
        const currentItems = JSON.stringify(current.items.map((x:any)=>({id:x.id,description:x.description,quantity:Number(x.quantity),unitPrice:Number(x.unitPrice),amount:Number(x.amount)})));
        const normalizedNextItems = (next.items || []).map((x:any) => ({
          id: x.id, description: x.description, quantity: Number(x.quantity), unitPrice: Number(x.unitPrice),
          amount: Number(x.amount ?? (Number(x.quantity) * Number(x.unitPrice)))
        }));
        const nextItems = JSON.stringify(normalizedNextItems);
        if (currentItems !== nextItems) throw new Error('PAID_INVOICE_ITEMS_IMMUTABLE');
      }
      this.validateFinancials(next);
      if(next.status!=='draft'&&(!next.clientId||minorUnits(next.total)<=0))throw Error('INVOICE_ISSUE_REQUIRES_CLIENT_AND_TOTAL');
      const paid=fromMinor(next.payments.reduce((s:any,p:any)=>s+minorUnits(p.amount),0));if(Number(next.total)<paid)throw new Error('Invoice total cannot be lower than payments already recorded.');next.amountPaid=paid;next.balanceDue=fromMinor(Math.max(0,minorUnits(next.total)-minorUnits(paid)));if(patch.status==='paid'&&!(next.balanceDue===0&&next.total>0))throw new Error('Invoice can only be marked paid after the remaining balance is fully settled.');if(patch.status==='partially_paid'&&!(paid>0&&next.balanceDue>0))throw new Error('Invoice can only be partially paid when a payment has been recorded and a balance remains.');if(next.balanceDue<=0&&next.total>0)next.status='paid';else if(paid>0)next.status='partially_paid';if(patch.items!==undefined&&current.status==='draft'){await db.query('DELETE FROM invoice_items WHERE invoice_id=$1',[id]);for(const x of next.items||[])await db.query('INSERT INTO invoice_items (id,invoice_id,description,quantity,unit_price,amount) VALUES ($1,$2,$3,$4,$5,$6)',[x.id,id,x.description,x.quantity,x.unitPrice,x.amount??Number(x.quantity)*Number(x.unitPrice)])}await db.query('UPDATE invoices SET invoice_number=$2,client_id=$3,project_id=$4,type=$5,subtotal=$6,discount_percent=$7,discount_amount=$8,tax_percent=$9,tax_amount=$10,total=$11,amount_paid=$12,balance_due=$13,currency=$14,status=$15,issue_date=$16,due_date=$17,notes=$18,payment_terms=$19,metadata=$20,updated_at=$21 WHERE id=$1',[id,current.invoiceNumber,next.clientId||null,next.projectId||null,next.type,next.subtotal,next.discountPercent,next.discountAmount,next.taxPercent,next.taxAmount,next.total,paid,next.balanceDue,next.currency,next.status,next.issueDate||null,next.dueDate||null,next.notes||null,next.paymentTerms||null,JSON.stringify(metadata(next)),next.updatedAt]);if(audit)await postgresAuditLogRepository.appendWithinTransaction(db,audit);return this.findByIdTx(db,id);});}
  async recordPayment(id:string,payment:any,audit?:AuditEntry):Promise<any|null>{return withPostgresTransaction(async db=>{const r=await db.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE',[id]);if(!r.rows[0])return null;const current=mapInvoice(r.rows[0],await this.items(db,id),await this.payments(db,id));
    const authoritativePaid=current.payments.reduce((sum:any,p:any)=>sum+minorUnits(p.amount),0);
    const storedPaid=minorUnits(r.rows[0].amount_paid||0),totalMinor=minorUnits(r.rows[0].total);
    if(storedPaid!==authoritativePaid||authoritativePaid>totalMinor) throw new Error('INVOICE_PAYMENT_LEDGER_INCONSISTENT');
    const authoritativeBalance=Math.max(0,totalMinor-authoritativePaid);
    if (payment.idempotencyKey) {
      await db.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 9127341))',
        [`invoice-payment:${id}:${String(payment.idempotencyKey)}`]
      );
      const duplicate = await db.query("SELECT id,amount,method,paid_at,reference,metadata FROM invoice_payments WHERE invoice_id=$1 AND metadata->>'idempotencyKey'=$2 LIMIT 1",[id,String(payment.idempotencyKey)]);
      if (duplicate.rows[0]) {
        const duplicateMetadata=obj(duplicate.rows[0].metadata);
        const requestedFingerprint=JSON.stringify({
          amount: Math.round(Number(payment.amount)*100)/100,
          method: String(payment.method||''),
          date: String(payment.date||''),
          reference: String(payment.reference||''),
          notes: String(payment.notes||''),
          ...(String(payment.settlementAccountCode||'') ? { settlementAccountCode: String(payment.settlementAccountCode) } : {})
        });
        const storedFingerprint=String(duplicateMetadata.requestFingerprint||JSON.stringify({
          amount: Math.round(Number(duplicate.rows[0].amount)*100)/100,
          method: String(duplicate.rows[0].method||''),
          date: date(duplicate.rows[0].paid_at),
          reference: String(duplicate.rows[0].reference||''),
          notes: String(duplicateMetadata.notes||''),
          ...(String(duplicateMetadata.settlementAccountCode||'') ? { settlementAccountCode: String(duplicateMetadata.settlementAccountCode) } : {})
        }));
        if (storedFingerprint!==requestedFingerprint) throw new Error('IDEMPOTENCY_KEY_REUSE_CONFLICT');
        const replayed = await this.findByIdTx(db,id); return replayed ? { ...replayed, __idempotentReplay: true } : replayed;
      }
    }
    await this.ensureFinancePeriodOpen(db,payment.date);
    if(current.status==='cancelled')throw new Error('Cancelled invoices cannot receive payments.');
    if(!['sent','overdue','partially_paid','paid'].includes(current.status)||current.type!=='invoice')throw Error('INVOICE_NOT_ISSUED');
    if(!current.clientId)throw Error('INVOICE_CLIENT_LINK_REQUIRED');
    if(!validFinanceDay(payment.date)||payment.date<current.issueDate||payment.date>financeToday())throw Error('PAYMENT_ACTUAL_DATE_INVALID');
    const referenceKey=String(payment.reference||'').trim().toLowerCase();if(!referenceKey)throw Error('PAYMENT_REFERENCE_REQUIRED');
    await rejectManualMovementCollision(db,payment.reference);
    if((await db.query('SELECT id FROM invoice_payments WHERE invoice_id=$1 AND lower(trim(reference))=$2 LIMIT 1',[id,referenceKey])).rowCount)throw Error('INVOICE_PAYMENT_REFERENCE_DUPLICATE');
    if(!['bank_transfer','credit_card','cash','other'].includes(String(payment.method)))throw Error('PAYMENT_METHOD_INVALID');
    if(String(payment.method||'')==='other'){
      const settlementCode=String(payment.settlementAccountCode||'').trim();
      const defaultAccount=EXCEL_CHART_OF_ACCOUNTS.find((account)=>account.code===settlementCode&&account.active);
      const savedAccount=await db.query("SELECT payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND record_key=$1 AND archived_at IS NULL LIMIT 1",[settlementCode]);
      const saved=savedAccount.rows[0]?obj(savedAccount.rows[0].payload):{};
      if(!['1000','1010','1100','1200'].includes(settlementCode)||
        (savedAccount.rows[0] ? saved.active===false || String(saved.accountType||'')!=='Asset' : !defaultAccount || defaultAccount.type!=='Asset')) {
        throw new Error('An Other invoice receipt needs an active cash, bank, or clearing asset account.');
      }
    }
    const paymentMinor=minorUnits(payment.amount),paymentAmount=fromMinor(paymentMinor);
    if(paymentMinor<=0||paymentMinor>authoritativeBalance)throw new Error('Payment exceeds the current invoice balance.');
    const paymentMetadata={recordedBy:payment.recordedBy||payment.userId||'system',notes:payment.notes||'',idempotencyKey:payment.idempotencyKey||undefined,requestFingerprint:JSON.stringify({
      amount: Math.round(paymentAmount*100)/100,
      method: String(payment.method||''),
      date: String(payment.date||''),
      reference: String(payment.reference||''),
      notes: String(payment.notes||''),
      ...(String(payment.settlementAccountCode||'') ? { settlementAccountCode: String(payment.settlementAccountCode) } : {})
    }), ...(String(payment.settlementAccountCode||'') ? { settlementAccountCode: String(payment.settlementAccountCode) } : {})};
    await db.query(
      'INSERT INTO invoice_payments (id,invoice_id,amount,paid_at,method,reference,metadata,receipt_reference_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [payment.id,id,paymentAmount,payment.date,payment.method,payment.reference||null,JSON.stringify({ ...paymentMetadata, ...(String(payment.settlementAccountCode||'') ? { settlementAccountCode: String(payment.settlementAccountCode) } : {}) }),referenceKey]
    );
    const totalPaid=fromMinor(authoritativePaid+paymentMinor);
    const balance=fromMinor(totalMinor-authoritativePaid-paymentMinor);
    const status=balance<=0?'paid':'partially_paid';
    const auditTrail=[...current.auditTrail,{action:'payment_recorded',timestamp:new Date().toISOString(),user:payment.recordedBy||payment.userId||'system',note:payment.reference||payment.notes||''}];
    const updatedAt=new Date().toISOString();
    await db.query(
      'UPDATE invoices SET amount_paid=$2,balance_due=$3,status=$4,metadata=$5,updated_at=$6 WHERE id=$1',
      [id,totalPaid,balance,status,JSON.stringify({...metadata(current),auditTrail}),updatedAt]
    );
    if(current.clientId){
      const clientRow=await db.query('SELECT metadata FROM clients WHERE id=$1 FOR UPDATE',[current.clientId]);
      if(!clientRow.rows[0])throw new Error('Invoice client reference is invalid.');
      const clientMetadata=obj(clientRow.rows[0].metadata);
      const native=(await db.query('SELECT i.currency,COALESCE(SUM(p.amount),0)::text AS total FROM invoices i JOIN invoice_payments p ON p.invoice_id=i.id WHERE i.client_id=$1 GROUP BY i.currency',[current.clientId])).rows;
      const totalSpentByCurrency=Object.fromEntries(native.map(row=>[row.currency.trim(),Number(row.total)]));
      const nextSpend=totalSpentByCurrency.IDR||0;
      await db.query(
        'UPDATE clients SET metadata=$2,updated_at=$3 WHERE id=$1',
        [current.clientId,JSON.stringify({...clientMetadata,totalSpend:nextSpend,totalSpentByCurrency}),updatedAt]
      );
    }
    if(audit)await postgresAuditLogRepository.appendWithinTransaction(db,audit);return this.findByIdTx(db,id);});}
  async reconcileProject(id:string,audit:AuditEntry):Promise<any|null>{return withPostgresTransaction(async db=>{
    const ref=(await db.query('SELECT proposal_id FROM invoices WHERE id=$1',[id])).rows[0];if(!ref)return null;if(!ref.proposal_id)throw Error('INVOICE_PROPOSAL_LINK_REQUIRED');
    const q=(await db.query('SELECT id,project_id,client_id FROM proposals WHERE id=$1 FOR SHARE',[ref.proposal_id])).rows[0];const invoice=(await db.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE',[id])).rows[0];
    if(!q||!invoice||invoice.proposal_id!==q.id||!q.project_id||!q.client_id||invoice.client_id!==q.client_id||invoice.status==='cancelled')throw Error('INVOICE_PROJECT_RECONCILIATION_INVALID');
    const project=(await db.query('SELECT id,client_id FROM projects WHERE id=$1 FOR SHARE',[q.project_id])).rows[0];
    if(!project||project.client_id!==invoice.client_id||invoice.project_id&&invoice.project_id!==project.id)throw Error('INVOICE_PROJECT_RECONCILIATION_INVALID');
    if(invoice.project_id===project.id)return this.findByIdTx(db,id);
    const trail=Array.isArray(invoice.metadata?.auditTrail)?invoice.metadata.auditTrail:[];
    await db.query("UPDATE invoices SET project_id=$2,metadata=metadata||$3::jsonb,updated_at=NOW() WHERE id=$1",[id,project.id,JSON.stringify({auditTrail:[...trail,{action:'project_link_reconciled',timestamp:new Date().toISOString(),user:audit.actor,note:'Canonical accepted quotation project linked; amounts and posted journals unchanged.'}]})]);
    await postgresAuditLogRepository.appendWithinTransaction(db,{...audit,action:'INVOICE_PROJECT_RECONCILED',details:'Canonical invoice project linkage reconciled without changing financial values.'});return this.findByIdTx(db,id);
  });}
  async cancel(id:string,user:string,audit?:AuditEntry):Promise<any|null>{return withPostgresTransaction(async db=>{const r=await db.query('SELECT * FROM invoices WHERE id=$1 FOR UPDATE',[id]);if(!r.rows[0])return null;const current=mapInvoice(r.rows[0],await this.items(db,id),await this.payments(db,id));if(current.status==='cancelled')return current;
    if(current.status!=='draft') await this.ensureFinancePeriodOpen(db,current.issueDate);
    if(current.payments.length>0)throw new Error('INVOICE_WITH_PAYMENTS_CANNOT_BE_CANCELLED');
    const postedJournal=await db.query<Row>("SELECT id FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND payload->>'sourceType'='invoice-issued' AND payload->>'sourceId'=$1 LIMIT 1 FOR SHARE",[String(current.id)+':issued']);
    if(postedJournal.rows[0]) throw new Error('INVOICE_POSTED_LEDGER_REVERSAL_REQUIRED');const auditTrail=[...current.auditTrail,{action:'cancelled',timestamp:new Date().toISOString(),user}];await db.query('UPDATE invoices SET status=$2,metadata=$3,updated_at=$4 WHERE id=$1',[id,'cancelled',JSON.stringify({...metadata(current),auditTrail:auditTrail}),new Date().toISOString()]);if(audit)await postgresAuditLogRepository.appendWithinTransaction(db,audit);return this.findByIdTx(db,id);});}
  async delete(id:string,audit?:AuditEntry){return this.cancel(id,'system',audit);}
}
export const postgresInvoiceRepository=new PostgresInvoiceRepository();
