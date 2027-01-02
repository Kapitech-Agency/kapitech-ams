import {enqueueFinanceOwnerReview} from './finance-review-notification.ts';
import {hasFinanceReturn} from './postgres-finance-review-center.ts';
import {consumeFinanceInputDraft,type FinanceInputBinding} from './postgres-finance-input-drafts.ts';
import {rejectManualMovementCollision} from './finance-bank-reference.ts';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

import {minorUnits,fromMinor,financeCalendarDate,validFinanceDay,financeToday} from './finance-minor-units.ts';

type Row = Record<string, any>;
const iso=(v:any)=>!v?'':v instanceof Date?v.toISOString():String(v);
const dateValue=financeCalendarDate;
function mapExpense(row:Row):Record<string,any>{
  const metadata=row.metadata&&typeof row.metadata==='object'&&!Array.isArray(row.metadata)?row.metadata:{};
  const slug=String(metadata.slug || ((row.description || row.category || row.id) + '-' + dateValue(row.expense_date) + '-' + row.id).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,''));
  return {...metadata,slug,id:row.id,type:row.type,category:row.category,description:row.description,
    amount:Number(row.amount||0),currency:row.currency||'IDR',date:dateValue(row.expense_date),
    expenseDate:dateValue(row.expense_date),recurringInterval:row.recurring_interval??metadata.recurringInterval??'none',
    projectId:row.project_id??undefined,vendorId:row.vendor_id??metadata.vendorPayment?.vendorId??undefined,
    vendorContractId:row.vendor_contract_id??metadata.vendorPayment?.contractId??undefined,
    recordedByUserId:row.recorded_by_user_id??undefined,
    recordedBy:row.recorded_by||metadata.recordedBy||'',status:row.status||'posted',version:Number(row.version||1),
    reviewReturned:row.review_returned===true,approvalRequired:row.approval_workflow_required,approvedByUserId:row.approved_by_user_id??undefined,approvedAt:row.approved_at?iso(row.approved_at):undefined,evidenceReference:row.evidence_reference??undefined,
    archivedAt:row.archived_at?iso(row.archived_at):undefined,createdAt:iso(row.created_at)};
}
export class ExpenseNotFoundError extends Error{readonly code='EXPENSE_NOT_FOUND';}
export class ExpenseImmutableError extends Error{readonly code='EXPENSE_IMMUTABLE';}
export class ExpenseVersionConflictError extends Error{readonly code='EXPENSE_VERSION_CONFLICT';}
export class ExpenseProjectNotFoundError extends Error{readonly code='EXPENSE_PROJECT_NOT_FOUND';}
export class PostgresExpenseRepository{
  private async ensureFinancePeriodOpen(client:any,value:unknown):Promise<void>{
    const period=String(value||'').slice(0,7);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return;
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",['kapitech:finance-period:'+period]);
    const lock=await client.query("SELECT id FROM finance_workbook_records WHERE record_type='monthly-closing-lock' AND period_key=$1 AND archived_at IS NULL LIMIT 1",[period]);
    if(lock.rows[0]) throw new Error('FINANCE_PERIOD_CLOSED:'+period);
  }
  async list(){const r=await getPostgresPool().query<Row>("SELECT e.*,EXISTS(SELECT 1 FROM finance_review_returns r WHERE r.source_kind='expense' AND r.source_id=e.id AND r.source_version=e.version) AS review_returned FROM expenses e WHERE archived_at IS NULL AND status <> $1 ORDER BY expense_date DESC, created_at DESC",['voided']);return r.rows.map(mapExpense);}
  async findById(id:string){const r=await getPostgresPool().query<Row>("SELECT e.*,EXISTS(SELECT 1 FROM finance_review_returns r WHERE r.source_kind='expense' AND r.source_id=e.id AND r.source_version=e.version) AS review_returned FROM expenses e WHERE id=$1 LIMIT 1",[id]);return r.rows[0]?mapExpense(r.rows[0]):null;}
  async create(input:Record<string,any>, audit?: AuditEntry,draft?:FinanceInputBinding){
    const userId=String(input.recordedByUserId||''), amount=fromMinor(minorUnits(input.amount)), currency=String(input.currency||'IDR').toUpperCase();
    const expenseDate=String(input.date||input.expenseDate||'').slice(0,10), projectId=input.projectId?String(input.projectId):null;
    const vendorId=input.vendorId?String(input.vendorId):null, vendorContractId=input.vendorContractId?String(input.vendorContractId):null;
    const idempotencyKey=input.idempotencyKey?String(input.idempotencyKey).slice(0,100):null;
    if (vendorContractId && !vendorId) throw new Error('A vendor is required when a vendor contract is linked.');
    if(!userId||!validFinanceDay(expenseDate)||expenseDate>financeToday()||!/^[A-Z]{3}$/.test(currency)||!Number.isFinite(amount)||amount<=0) throw new Error('Valid user, date, currency, and positive expense amount are required.');
    if (String(input.metadata?.paymentStatus||input.paymentStatus||'unpaid')!=='unpaid'||input.metadata?.paidDate||input.paidDate||input.metadata?.payments?.length||input.payments?.length) throw Error('EXPENSE_REQUIRES_INDEPENDENT_APPROVAL_BEFORE_PAYMENT');
    if(input.vendorBillId||input.metadata?.vendorBillId)throw Error('USE_VENDOR_BILL_PAYMENT_REGISTER');
    const evidenceReference=String(input.evidenceReference||input.metadata?.evidenceReference||input.metadata?.receiptUrl||input.metadata?.vendorPayment?.reference||'').trim().slice(0,500);
    return withPostgresTransaction(client=>consumeFinanceInputDraft(client,draft,async id=>{const row=(await client.query('SELECT * FROM expenses WHERE id=$1',[id])).rows[0];return row?mapExpense(row):null;},async()=>{
      const fingerprintData: Record<string, unknown> = {
        type:String(input.type||'OpEx'),
        category:String(input.category||'General'),
        description:String(input.description||''),
        amount:Math.round(amount*100)/100,
        currency,
        date:expenseDate,
        projectId:projectId||'',
        recurringInterval:String(input.recurringInterval||'none'),
        paymentStatus:String(input.metadata?.paymentStatus||'unpaid'),
        paidDate:String(input.metadata?.paidDate||''),
        paymentMethod:String(input.metadata?.paymentMethod||'bank_transfer'),
        paymentAccountCode:String(input.metadata?.paymentAccountCode||'')
      };
      if (vendorId || vendorContractId) {
        fingerprintData.vendorId = vendorId || '';
        fingerprintData.vendorContractId = vendorContractId || '';
        const vendorPayment = input.metadata?.vendorPayment;
        if (vendorPayment && typeof vendorPayment === 'object') {
          fingerprintData.vendorPaymentReference = String(vendorPayment.reference || '');
          fingerprintData.vendorPaymentNotes = String(vendorPayment.notes || '');
        }
      }
      const legacyRequestFingerprint=JSON.stringify(fingerprintData);
      if(evidenceReference)fingerprintData.evidenceReference=evidenceReference;
      const requestFingerprint=JSON.stringify(fingerprintData);
      if(idempotencyKey){
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:expense-idempotency:' || $1 || ':' || $2, 0))",[userId,idempotencyKey]);
        const existing=await client.query<Row>('SELECT * FROM expenses WHERE recorded_by_user_id=$1 AND idempotency_key=$2 LIMIT 1',[userId,idempotencyKey]);
        if(existing.rows[0]){
          const existingMetadata=existing.rows[0].metadata&&typeof existing.rows[0].metadata==='object'&&!Array.isArray(existing.rows[0].metadata)?existing.rows[0].metadata:{};
          const storedFingerprint=String(existingMetadata.requestFingerprint||JSON.stringify({
            type:String(existing.rows[0].type||'OpEx'),
            category:String(existing.rows[0].category||'General'),
            description:String(existing.rows[0].description||''),
            amount:Math.round(Number(existing.rows[0].amount||0)*100)/100,
            currency:String(existing.rows[0].currency||'IDR'),
            date:dateValue(existing.rows[0].expense_date),
            projectId:existing.rows[0].project_id?String(existing.rows[0].project_id):'',
            recurringInterval:String(existing.rows[0].recurring_interval||'none')
          }));
          if(storedFingerprint!==requestFingerprint){
            const legacyFingerprint=JSON.stringify({
              type:String(existing.rows[0].type||'OpEx'),
              category:String(existing.rows[0].category||'General'),
              description:String(existing.rows[0].description||''),
              amount:Math.round(Number(existing.rows[0].amount||0)*100)/100,
              currency:String(existing.rows[0].currency||'IDR'),
              date:dateValue(existing.rows[0].expense_date),
              projectId:existing.rows[0].project_id?String(existing.rows[0].project_id):'',
              recurringInterval:String(existing.rows[0].recurring_interval||'none')
            });
            const settlementHasBeenRecorded=['paymentStatus','paidDate','paymentMethod','paymentAccountCode'].some((key)=>existingMetadata[key]!==undefined);
            const legacyDefaultReplay=!settlementHasBeenRecorded
              && String(input.metadata?.paymentStatus||'unpaid')==='unpaid'
              && !String(input.metadata?.paidDate||'')
              && String(input.metadata?.paymentMethod||'bank_transfer')==='bank_transfer'
              && !String(input.metadata?.paymentAccountCode||'');
            const requestedBase=JSON.stringify(Object.fromEntries(Object.entries(fingerprintData).slice(0,8)));
            if(!(!existing.rows[0].approval_workflow_required&&!evidenceReference&&((legacyDefaultReplay&&storedFingerprint===legacyFingerprint&&requestedBase===legacyFingerprint)||storedFingerprint===legacyRequestFingerprint))) throw new Error('EXPENSE_IDEMPOTENCY_KEY_REUSE_CONFLICT');
          }
          return { ...mapExpense(existing.rows[0]), __idempotentReplay: true };
        }
      }
      await this.ensureFinancePeriodOpen(client,expenseDate);
      if(projectId){const project=await client.query<Row>('SELECT id FROM projects WHERE id=$1 FOR SHARE',[projectId]);if(!project.rows[0])throw new ExpenseProjectNotFoundError('Project not found.');}
      if (vendorId) {
        const sourceReference=String(evidenceReference||'').trim().toLowerCase();
        if(sourceReference){
          await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['vendor-cost:'+vendorId+':'+sourceReference]);
          const bill=await client.query("SELECT id FROM finance_workbook_records WHERE record_type='vendor-bill' AND archived_at IS NULL AND payload->>'vendorId'=$1 AND lower(trim(payload->>'billNo'))=$2 LIMIT 1",[vendorId,sourceReference]);
          if(bill.rows[0])throw Error('USE_VENDOR_BILL_PAYMENT_REGISTER');
          const duplicate=await client.query("SELECT id FROM expenses WHERE vendor_id=$1 AND archived_at IS NULL AND status<>'voided' AND lower(trim(COALESCE(evidence_reference,metadata->'vendorPayment'->>'reference','')))=$2 LIMIT 1",[vendorId,sourceReference]);
          if(duplicate.rows[0])throw Error('VENDOR_EXPENSE_EVIDENCE_ALREADY_RECORDED');
        }
        const vendor = await client.query<Row>('SELECT id,metadata FROM vendors WHERE id = $1 FOR SHARE', [vendorId]);
        if (!vendor.rows[0]) throw new Error('VENDOR_NOT_FOUND');
        if(vendorContractId){
          const legacy=(Array.isArray(vendor.rows[0].metadata?.contracts)?vendor.rows[0].metadata.contracts:[]).find((c:any)=>String(c.id)===vendorContractId);
          const canonical=(await client.query<Row>('SELECT id,currency FROM vendor_rate_agreements WHERE id=$1 AND vendor_id=$2 FOR SHARE',[vendorContractId,vendorId])).rows[0];
          if((!legacy||String(legacy.currency||'IDR')!==currency)&&(!canonical||String(canonical.currency).trim()!==currency))throw Error('VENDOR_CONTRACT_CURRENCY_MISMATCH');
        }
      }
      const metadata={...(input.metadata&&typeof input.metadata==='object'?input.metadata:{}),slug:String(input.slug || ((input.description || input.category || input.id) + '-' + expenseDate + '-' + input.id).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')),recurringInterval:input.recurringInterval??'none',requestFingerprint,paymentStatus:'unpaid',payments:[]};
      const result=await client.query<Row>('INSERT INTO expenses (id,type,category,description,amount,currency,expense_date,recurring_interval,project_id,vendor_id,vendor_contract_id,recorded_by_user_id,recorded_by,status,version,idempotency_key,metadata,created_at,approval_workflow_required,evidence_reference) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,1,$15,$16,NOW(),true,$17) RETURNING *',
        [String(input.id),String(input.type||'OpEx'),String(input.category||'General'),String(input.description||''),Math.round(amount*100)/100,currency,expenseDate,String(input.recurringInterval||'none'),projectId,vendorId,vendorContractId,userId,String(input.recordedBy||''),'draft',idempotencyKey,JSON.stringify(metadata),evidenceReference||null]);
      await enqueueFinanceOwnerReview(client,'expense',String(result.rows[0].id),Number(result.rows[0].version),userId);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapExpense(result.rows[0]);
    },audit));
  }
  async approve(id:string,actorId:string,expectedVersion:number,evidence:unknown,audit?:AuditEntry){
    return withPostgresTransaction(async client=>{
      const row=(await client.query<Row>('SELECT * FROM expenses WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!row)throw new ExpenseNotFoundError('Expense not found.');
      if(row.status!=='draft'||row.archived_at)throw new ExpenseImmutableError('Only a pending expense can be approved.');
      if(!actorId||actorId===row.recorded_by_user_id)throw new ExpenseImmutableError('An independent reviewer must approve the expense.');
      if(!Number.isInteger(expectedVersion)||Number(row.version)!==expectedVersion)throw new ExpenseVersionConflictError('Expense changed; refresh before approval.');
      if(await hasFinanceReturn(client,'expense',id,expectedVersion))throw new ExpenseImmutableError('This version was returned; void and record a corrected expense.');
      const reference=String(evidence||row.evidence_reference||'').trim().slice(0,500);
      if(!reference)throw Error('EXPENSE_EVIDENCE_REFERENCE_REQUIRED');
      await this.ensureFinancePeriodOpen(client,row.expense_date);
      const result=await client.query<Row>("UPDATE expenses SET status='posted',approval_workflow_required=true,approved_by_user_id=$2,approved_at=NOW(),evidence_reference=$3,version=version+1 WHERE id=$1 RETURNING *",[id,actorId,reference]);
      if(audit)await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapExpense(result.rows[0]);
    });
  }
  async recordPayment(id:string,input:Record<string,any>,audit?:AuditEntry){
    return withPostgresTransaction(async client=>{
      const found=await client.query<Row>('SELECT * FROM expenses WHERE id=$1 FOR UPDATE',[id]);
      if(!found.rows[0]) throw new ExpenseNotFoundError('Expense not found.');
      const row=found.rows[0];
      if(row.status!=='posted'||row.archived_at) throw new ExpenseImmutableError('Only approved, active expenses can receive payments.');
      const amount=fromMinor(minorUnits(input.amount)), paymentDate=String(input.date||''), method=String(input.method||'').toLowerCase();
      if(amount<=0||!validFinanceDay(paymentDate)||paymentDate<dateValue(row.expense_date)||paymentDate>financeToday())throw Error('EXPENSE_PAYMENT_ACTUAL_DATE_INVALID');
      const reference=String(input.reference||'').trim().slice(0,160);
      if(!reference)throw Error('EXPENSE_PAYMENT_REFERENCE_REQUIRED');
      if(!['bank_transfer','credit_card','cash','other'].includes(method)) throw new Error('Payment method is not supported.');
      const metadata=row.metadata&&typeof row.metadata==='object'&&!Array.isArray(row.metadata)?row.metadata:{};
      const payments=Array.isArray(metadata.payments)?metadata.payments as Array<Record<string,any>>:[];
      const paymentId=String(input.id||'').trim();
      if(!paymentId) throw new Error('A unique expense payment ID is required.');
      const fingerprint=JSON.stringify({amount:Math.round(amount*100)/100,date:paymentDate,method,paymentAccountCode:String(input.paymentAccountCode||''),reference,notes:String(input.notes||'')});
      const duplicate=payments.find(payment=>String(payment.id||'')===paymentId);
      if(duplicate){
        const existingFingerprint=JSON.stringify({amount:Math.round(Number(duplicate.amount||0)*100)/100,date:dateValue(duplicate.date),method:String(duplicate.method||''),paymentAccountCode:String(duplicate.paymentAccountCode||''),reference:String(duplicate.reference||''),notes:String(duplicate.notes||'')});
        if(existingFingerprint!==fingerprint) throw new ExpenseVersionConflictError('Payment ID has already been used with different payment details.');
        return {...mapExpense(row),__idempotentReplay:true};
      }
      if(input.expectedVersion!=null&&Number(row.version)!==Number(input.expectedVersion))throw new ExpenseVersionConflictError('Expense changed; refresh before recording payment.');
      if(payments.some(p=>String(p.reference||'').trim().toLowerCase()===reference.toLowerCase()))throw new ExpenseVersionConflictError('Expense payment reference already recorded.');
      if(!payments.length&&['paid','partially_paid'].includes(String(metadata.paymentStatus)))throw new ExpenseImmutableError('Legacy settlement requires reconciliation before further payment.');
      const settledSoFar=payments.reduce((sum:number,payment)=>sum+minorUnits(payment.amount),0);
      if(settledSoFar+minorUnits(amount)>minorUnits(row.amount)) throw new ExpenseVersionConflictError('Total expense payments cannot exceed the recorded expense amount.');
      const paymentAccountCode=String(input.paymentAccountCode||'');
      if(['bank_transfer','cash'].includes(method)&&!['1000','1100','1200'].includes(paymentAccountCode)) throw new Error('Select the actual cash, bank or emergency-fund account used for this payment.');
      if(method==='credit_card'&&paymentAccountCode) throw new Error('Credit-card settlement uses Credit Card Payable and does not accept a cash-account code.');
      await this.ensureFinancePeriodOpen(client,paymentDate);
      if(paymentAccountCode==='1100')await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
      await rejectManualMovementCollision(client,reference);
      const payment={id:paymentId,amount:Math.round(amount*100)/100,date:paymentDate,method,paymentAccountCode:paymentAccountCode||undefined,reference,notes:String(input.notes||'').slice(0,500),recordedBy:String(input.recordedBy||'')};
      const nextPayments=[...payments,payment];
      const totalPaid=nextPayments.reduce((sum:number,p)=>sum+minorUnits(p.amount),0);
      const nextStatus=totalPaid===minorUnits(row.amount)?'paid':'partially_paid';
      const nextMetadata={...metadata,payments:nextPayments,paymentStatus:nextStatus,paidDate:paymentDate,paymentMethod:method,paymentAccountCode:payment.paymentAccountCode,paymentReference:payment.reference};
      const updated=await client.query<Row>('UPDATE expenses SET metadata=$2,version=version+1 WHERE id=$1 AND version=$3 RETURNING *',[id,JSON.stringify(nextMetadata),Number(row.version||1)]);
      if(!updated.rows[0]) throw new ExpenseVersionConflictError('Expense changed while recording payment. Refresh and retry.');
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapExpense(updated.rows[0]);
    });
  }
  async void(id:string,expectedVersion?:number,audit?: AuditEntry){
    return withPostgresTransaction(async client=>{
      const current=await client.query<Row>('SELECT * FROM expenses WHERE id=$1 FOR UPDATE',[id]);if(!current.rows[0])throw new ExpenseNotFoundError('Expense not found.');
      const row=current.rows[0];if(row.status==='voided'||row.archived_at)throw new ExpenseImmutableError('Expense is already voided.');
      if(row.metadata?.payments?.length||['paid','partially_paid'].includes(String(row.metadata?.paymentStatus)))throw new ExpenseImmutableError('Paid expenses require a controlled reversal, not void.');
      await this.ensureFinancePeriodOpen(client,row.expense_date);
      const postedJournal=await client.query<Row>("SELECT id FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND payload->>'sourceType'='expense' AND payload->>'sourceId'=$1 LIMIT 1 FOR SHARE",[String(row.id)]);
      if(postedJournal.rows[0]) throw new ExpenseImmutableError('EXPENSE_POSTED_LEDGER_REVERSAL_REQUIRED: create an approved reversal journal before voiding this expense.');
      if(expectedVersion!=null&&Number(row.version)!==Number(expectedVersion))throw new ExpenseVersionConflictError('Expense was modified by another user.');
      const result=await client.query<Row>('UPDATE expenses SET status=$2,archived_at=NOW(),version=version+1 WHERE id=$1 RETURNING *',[id,'voided']);
      if (audit) await postgresAuditLogRepository.appendWithinTransaction(client, audit);
      return mapExpense(result.rows[0]);
    });
  }
}
export const postgresExpenseRepository=new PostgresExpenseRepository();
