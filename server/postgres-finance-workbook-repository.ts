import {enqueueFinanceOwnerReview,workbookAwaitingReview} from './finance-review-notification.ts';
import {hasFinanceReturn} from './postgres-finance-review-center.ts';
import {consumeFinanceInputDraft,type FinanceInputBinding} from './postgres-finance-input-drafts.ts';
import {lockBankReference,rejectManualMovementCollision,rejectSourceSettlementCollision} from './finance-bank-reference.ts';
import {minorUnits,fromMinor,financeToday,financeCalendarDate} from './finance-minor-units.ts';
import { EXCEL_CHART_OF_ACCOUNTS, getVendorBillInstallmentSchedule, classifyWorkbookExpense, buildFinanceSourceJournalDrafts } from '../src/lib/financeWorkbook.ts';
import crypto from 'node:crypto';
import { getPostgresPool, withPostgresTransaction } from './postgres.ts';
import { postgresAuditLogRepository, type AuditEntry } from './postgres-audit-log-repository.ts';

export const FINANCE_WORKBOOK_RECORD_TYPES = [
  'chart-of-accounts', 'cash-bank-opening', 'cash-bank-transaction', 'petty-cash-voucher',
  'vendor-bill', 'vendor-bill-payment', 'operational-budget', 'project-finance', 'team-fee',
  'project-allocation', 'journal-entry', 'monthly-closing', 'cash-reconciliation', 'balance-sheet-opening', 'monthly-closing-lock'
] as const;
export type FinanceWorkbookRecordType = typeof FINANCE_WORKBOOK_RECORD_TYPES[number];
export type FinanceWorkbookRecord = {
  id: string; recordType: FinanceWorkbookRecordType; recordKey: string; periodKey?: string; projectId?: string;
  status: string; reviewReturned?:boolean; payload: Record<string, unknown>; version: number; createdByUserId?: string;
  updatedByUserId?: string; createdAt: string; updatedAt: string; archivedAt?: string;
};
type Row = Record<string, any>;
type Actor = { id: string; name: string; username: string; role: string };
export class FinanceWorkbookValidationError extends Error { readonly code = 'FINANCE_WORKBOOK_INVALID'; }
export class FinanceWorkbookNotFoundError extends Error { readonly code = 'FINANCE_WORKBOOK_NOT_FOUND'; }
export class FinanceWorkbookConflictError extends Error { readonly code = 'FINANCE_WORKBOOK_CONFLICT'; }
export class FinanceWorkbookPeriodClosedError extends Error { readonly code = 'FINANCE_WORKBOOK_PERIOD_CLOSED'; }

const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const txt = (v: unknown, n = 500): string => String(v ?? '').trim().slice(0, n);
const money = (v: unknown, label: string, allowZero = true): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 1_000_000_000_000) throw new FinanceWorkbookValidationError(label + ' must be a valid ' + (allowZero ? 'non-negative' : 'positive') + ' amount.');
  return Math.round(n * 100) / 100;
};
const exactMoney=(v:unknown,allowZero=false):number=>{try{const n=fromMinor(minorUnits(v));if((!allowZero&&n<=0)||n>1_000_000_000_000)throw Error('range');return n;}catch{throw new FinanceWorkbookValidationError('Use a positive amount with no more than two decimal places.');}};
const date = (v: unknown, label: string, optional = false): string => {
  const s = txt(v, 10);
  if (optional && !s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(new Date(s + 'T00:00:00Z').getTime()) || new Date(s + 'T00:00:00Z').toISOString().slice(0,10) !== s) throw new FinanceWorkbookValidationError(label + ' must use a real calendar date in YYYY-MM-DD format.');
  return s;
};
const month = (v: unknown): string => {
  const s = txt(v, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw new FinanceWorkbookValidationError('Period must use YYYY-MM.');
  return s;
};
const choice = (v: unknown, allowed: string[], label: string, fallback = ''): string => {
  const s = txt(v, 100) || fallback;
  if (!allowed.includes(s)) throw new FinanceWorkbookValidationError(label + ' must be one of: ' + allowed.join(', ') + '.');
  return s;
};
const periodOf = (s: string): string => s ? s.slice(0, 7) : '';
const timeNow = () => new Date().toISOString();
const uid = (prefix: string) => prefix + '_' + Date.now().toString(36) + '_' + crypto.randomBytes(5).toString('hex');
const keyText = (v: unknown): string => txt(v, 220).toLowerCase();

function mapRow(row: Row): FinanceWorkbookRecord {
  return {
    id: String(row.id), recordType: row.record_type as FinanceWorkbookRecordType, recordKey: String(row.record_key),
    periodKey: row.period_key ? String(row.period_key) : undefined, projectId: row.project_id ? String(row.project_id) : undefined,
    status: String(row.status || 'active'), reviewReturned:row.review_returned===true, payload: obj(row.payload), version: Number(row.version || 1),
    createdByUserId: row.created_by_user_id ? String(row.created_by_user_id) : undefined,
    updatedByUserId: row.updated_by_user_id ? String(row.updated_by_user_id) : undefined,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    archivedAt: row.archived_at ? (row.archived_at instanceof Date ? row.archived_at.toISOString() : String(row.archived_at)) : undefined
  };
}

function normalise(type: FinanceWorkbookRecordType, raw: unknown, approval = false): { payload: Record<string, unknown>; key: string; period?: string; project?: string; status: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new FinanceWorkbookValidationError('Payload must be a JSON object.');
  const v = obj(raw);
  let p: Record<string, unknown> = {};
  let key = '';
  let period = '';
  let project = txt(v.projectId, 160);
  let status = txt(v.status, 80) || 'active';
  switch (type) {
    case 'chart-of-accounts': {
      const code = txt(v.code, 4);
      if (!/^\d{4}$/.test(code) || !txt(v.name, 160)) throw new FinanceWorkbookValidationError('Four-digit account code and account name are required.');
      p = { code, name: txt(v.name,160), accountType: choice(v.accountType,['Asset','Liability','Equity','Revenue','Expense'],'Account type'), normalBalance: choice(v.normalBalance,['Debit','Credit'],'Normal balance'), description: txt(v.description,500), active: v.active !== false, ...(v.cashFlowClass?{cashFlowClass:choice(v.cashFlowClass,['operating','investing','financing'],'Cash flow classification')}:{}) };
      key = code; status = p.active ? 'active' : 'inactive'; break;
    }
    case 'cash-bank-opening': {
      const accountCode = choice(v.accountCode,['1000','1100','1200'],'Account code');
      const openingDate = date(v.openingDate,'Opening date');
      const evidenceReference=txt(v.evidenceReference,500);
      if(!evidenceReference||openingDate>financeToday())throw new FinanceWorkbookValidationError('Actual opening date and supporting evidence are required.');
      p = { accountCode, openingDate, openingBalance: exactMoney(v.openingBalance,true), evidenceReference,approvalRequired:true,notes: txt(v.notes,500) };
      key = accountCode; period = periodOf(openingDate); status = 'pending_review'; break;
    }
    case 'cash-bank-transaction': {
      const d = date(v.date,'Transaction date');
      const kind = choice(v.transactionKind,['manual','bank-to-petty-cash','petty-cash-to-bank','bank-to-emergency-fund','emergency-fund-to-bank','card-clearing-to-bank','bank-to-credit-card-payable'],'Transaction kind','manual');
      const accountCode = kind === 'card-clearing-to-bank'
        ? choice(v.accountCode,['1010'],'Card Settlement Clearing account')
        : choice(v.accountCode,['1000','1100','1200'],'Account code','1000');
      const counterpart = kind === 'manual' ? txt(v.counterpartAccountCode,4)
        : kind === 'card-clearing-to-bank' ? choice(v.counterpartAccountCode,['1000'],'Cash & Bank counterpart')
          : kind === 'bank-to-credit-card-payable' ? choice(v.counterpartAccountCode,['2200'],'Credit Card Payable counterpart')
            : choice(v.counterpartAccountCode,['1000','1100','1200'],'Counterpart account');
      if (kind === 'manual' && !/^\d{4}$/.test(counterpart)) throw new FinanceWorkbookValidationError('Manual cash adjustments require a four-digit counterpart account.');
      if (counterpart && counterpart === accountCode) throw new FinanceWorkbookValidationError('Cash movements must use two different accounts.');
      const direction = choice(v.direction,['in','out'],'Direction');
      if (kind !== 'manual') {
        const expected: Record<string,string[]> = {
          'bank-to-petty-cash':['1000','1100','out'], 'petty-cash-to-bank':['1100','1000','out'],
          'bank-to-emergency-fund':['1000','1200','out'], 'emergency-fund-to-bank':['1200','1000','out'],
          'card-clearing-to-bank':['1010','1000','out'], 'bank-to-credit-card-payable':['1000','2200','out']
        };
        const rule = expected[kind];
        if (accountCode !== rule[0] || counterpart !== rule[1] || direction !== rule[2]) throw new FinanceWorkbookValidationError('Account and direction do not match the transfer type.');
      }
      const reference = txt(v.reference,160);
      if(!reference||d>financeToday())throw new FinanceWorkbookValidationError('Actual movement date and payment/adjustment reference are required.');
      const description = txt(v.description,300);
      if (!description) throw new FinanceWorkbookValidationError('Transaction description is required.');
      p = { date: d, reference, description, accountCode, counterpartAccountCode: counterpart, transactionKind: kind, direction, amount: exactMoney(v.amount), evidenceReference:txt(v.evidenceReference,500)||reference, immutableMovement:true, category: txt(v.category,120)||'Manual movement', projectId: project, notes: txt(v.notes,500) };
      key = reference.toLowerCase(); period = periodOf(d); status = 'posted'; break;
    }
    case 'petty-cash-voucher': {
      const d = date(v.date,'Voucher date');
      const voucherNo = txt(v.voucherNo,100) || uid('PCV');
      const description = txt(v.description,300), custodian = txt(v.custodian,160);
      if (!description || !custodian) throw new FinanceWorkbookValidationError('Voucher description and custodian are required.');
      const direction = choice(v.direction,['in','out'],'Direction');
      const value = exactMoney(v.amount);
      const evidenceReference=txt(v.evidenceReference,500),counterpartAccountCode=txt(v.counterpartAccountCode,4);
      if(d>financeToday()||!evidenceReference||!/^\d{4}$/.test(counterpartAccountCode)||['1000','1010','1100','1200','2200'].includes(counterpartAccountCode))throw new FinanceWorkbookValidationError('Actual voucher date, evidence and non-cash counterpart are required. Record transfers in Cash & Bank.');
      status = choice(v.status,['pending','approved','rejected','posted'],'Voucher status','pending');
      if (!approval && status !== 'pending') throw new FinanceWorkbookValidationError('New vouchers must start as pending approval.');
      if (direction === 'out' && value > 100000 && status === 'posted' && !txt(v.approvedBy,160)) throw new FinanceWorkbookValidationError('Expense above Rp100.000 needs management approval before posting.');
      p = { date:d, voucherNo, description, custodian, direction, amount:value,evidenceReference,counterpartAccountCode,approvalRequired:true, status, notes:txt(v.notes,600), projectId:project };
      key = voucherNo; period = periodOf(d); break;
    }
    case 'vendor-bill': {
      const billNo = txt(v.billNo,100), vendorName = txt(v.vendorName,200),vendorId=txt(v.vendorId,160);
      if (!billNo || !vendorName || !vendorId) throw new FinanceWorkbookValidationError('Bill number and linked vendor are required.');
      const billDate = date(v.billDate,'Bill date'), dueDate = date(v.dueDate,'Due date');
      if (billDate>financeToday()||dueDate < billDate) throw new FinanceWorkbookValidationError('Due date cannot precede bill date.');
      const currency = (txt(v.currency,3)||'IDR').toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) throw new FinanceWorkbookValidationError('Currency must be a three-letter ISO currency code.');
      const expenseAccountCode = txt(v.expenseAccountCode,4) || (project ? '5100' : '');
      if (expenseAccountCode && !/^\d{4}$/.test(expenseAccountCode)) throw new FinanceWorkbookValidationError('Vendor bill expense account must be a four-digit account code.');
      if (!project && !expenseAccountCode) throw new FinanceWorkbookValidationError('An expense account is required for vendor bills that are not linked to an AMS project.');
      const suppliedDates=Array.isArray(v.installmentDueDates)?v.installmentDueDates:[];
      const installmentDueDates=[1,2,3].map((n)=>date(v['installment'+n+'DueDate']??suppliedDates[n-1],'Payment '+n+' due date',true));
      const suppliedSchedule=Array.isArray(v.paymentSchedule)?v.paymentSchedule:[100,0,0];
      const paymentSchedule=[1,2,3].map(n=>Number(v['installment'+n+'Percent']??suppliedSchedule[n-1]));
      if(paymentSchedule.some(n=>!Number.isFinite(n)||n<0||n>100||Math.abs(Math.round(n*100)-n*100)>1e-6)||Math.round(paymentSchedule.reduce((a,b)=>a+b,0)*100)!==10000)throw new FinanceWorkbookValidationError('Installment percentages must total 100%. Use zero for unused stages.');
      if (installmentDueDates.some((due) => due && due < billDate)) throw new FinanceWorkbookValidationError('Installment due dates cannot precede the vendor bill date.');
      p = { billNo, vendorId, vendorName, projectId:project, projectName:txt(v.projectName,200), expenseAccountCode, billDate, dueDate, installmentDueDates, currency, total:exactMoney(v.total), paymentSchedule, evidenceReference:txt(v.evidenceReference,500),approvalRequired:true,approvalState:'pending_review', notes:txt(v.notes,600) };
      if(Number(p.total)<=0)throw new FinanceWorkbookValidationError('Bill amount must be positive.');
      key = vendorId+':'+billNo.toLowerCase(); period = periodOf(billDate); status = 'pending_review'; break;
    }
    case 'vendor-bill-payment': {
      const billId = txt(v.billId,160), paidDate = date(v.paidDate,'Payment date');
      if (!billId) throw new FinanceWorkbookValidationError('Vendor bill is required.');
      const rawInstallment = txt(v.installmentNumber,60);
      const installmentMatch = rawInstallment.match(/^([123])(?:\s|$)/);
      if (rawInstallment && !/^unassigned\b/i.test(rawInstallment) && !installmentMatch) {
        throw new FinanceWorkbookValidationError('Choose a scheduled payment or Unassigned / FIFO.');
      }
      const installmentNumber = installmentMatch ? Number(installmentMatch[1]) : undefined;
      const reference = txt(v.reference,160);
      if(!reference||paidDate>financeToday())throw new FinanceWorkbookValidationError('A real payment reference and actual payment date are required.');
      const method = choice(v.method,['bank_transfer','credit_card','cash','other'],'Payment method','bank_transfer');
      const settlementAccountCode = txt(v.settlementAccountCode,4);
      if (settlementAccountCode && !['1000','1100','1200','2200'].includes(settlementAccountCode)) throw new FinanceWorkbookValidationError('Settlement account must be Cash & Bank, Petty Cash Reserve, Emergency Fund, or Credit Card Payable.');
      if (method==='credit_card'&&settlementAccountCode&&settlementAccountCode!=='2200'||method!=='credit_card'&&settlementAccountCode==='2200'&&method!=='other')throw new FinanceWorkbookValidationError('Settlement account does not match payment method.');
      if (method === 'other' && !settlementAccountCode) throw new FinanceWorkbookValidationError('Select the actual settlement account when the payment method is Other.');
      p = { billId, ...(installmentNumber ? { installmentNumber } : {}), paidDate, amount:exactMoney(v.amount), method, ...(settlementAccountCode ? { settlementAccountCode } : {}), reference, notes:txt(v.notes,500), projectId:project };
      if(Number(p.amount)<=0)throw new FinanceWorkbookValidationError('Payment amount must be positive.');
      key = reference.toLowerCase(); period = periodOf(paidDate); status = 'posted'; break;
    }
    case 'operational-budget': {
      const m = month(v.month), category = txt(v.category,160);
      if (!category) throw new FinanceWorkbookValidationError('Budget category is required.');
      p = { month:m, category, budgetAmount:null, proposedBudgetAmount:exactMoney(v.budgetAmount,true), reviewRequired:true,pic:txt(v.pic,160), notes:txt(v.notes,500), projectId:project };
      key = m + '|' + keyText(category) + '|' + (project || 'company'); period = m;status='pending_review'; break;
    }
    case 'project-finance': {
      const projectName = txt(v.projectName,200);
      if (!project) throw new FinanceWorkbookValidationError('Link an AMS project with an independently signed SOW.');
      const startDate = date(v.startDate,'Start date',true), endDate = date(v.endDate,'End date',true);
      if (startDate && endDate && endDate < startDate) throw new FinanceWorkbookValidationError('End date cannot precede start date.');
      p = { projectId:project, projectName, clientName:txt(v.clientName,200), pic:txt(v.pic,160), contractValue:0, vendorCommitment:money(v.vendorCommitment,'Vendor commitment'), otherObligations:money(v.otherObligations,'Other obligations'), projectStatus:txt(v.projectStatus,60)||'Active', startDate, endDate, notes:txt(v.notes,600) };
      key = project || keyText(projectName); period = startDate ? periodOf(startDate) : ''; status = String(p.projectStatus); break;
    }
    case 'team-fee': {
      const memberUserId=txt(v.memberUserId,160);
      if(!project||!memberUserId)throw new FinanceWorkbookValidationError('Select an actual project and assigned team member.');
      const dueDate=date(v.dueDate,'Due date',true),paymentReference=txt(v.paymentReference,120);
      if(!paymentReference)throw new FinanceWorkbookValidationError('Team Fee needs a milestone/reference so separate installments cannot overwrite one another.');
      const requestedStatus=choice(v.paymentStatus,['planned','pending','paid'],'Payment status','planned');
      status=requestedStatus==='paid'?'pending':requestedStatus;
      p={projectId:project,memberUserId,role:txt(v.role,120),feeAmount:exactMoney(v.feeAmount),dueDate,paymentReference,linkedExpenseId:txt(v.linkedExpenseId,160),paymentStatus:status,requestedStatus,sourceLinkRequired:true,notes:txt(v.notes,500)};
      key=project+'|'+memberUserId+'|'+keyText(paymentReference);period=dueDate?periodOf(dueDate):'';break;
    }
    case 'project-allocation': {
      const projectName = txt(v.projectName,200);
      if (!project && !projectName) throw new FinanceWorkbookValidationError('Project is required.');
      const contractValue = money(v.contractValue??0,'Contract value'), vendorCost = money(v.vendorCost??0,'Vendor commitment'), otherObligations = money(v.otherObligations??0,'Other obligations'), teamFeeAmount = money(v.teamFeeAmount??0,'Team fee total');
      const pettyPct = Number(v.pettyCashPercent ?? 10), emergencyPct = Number(v.emergencyPercent ?? 10), rewardPct = Number(v.teamRewardPercent ?? 10);
      if (![pettyPct,emergencyPct,rewardPct].every(n=>Number.isFinite(n)&&n>=0&&n<=100) || pettyPct+emergencyPct+rewardPct>100) throw new FinanceWorkbookValidationError('Allocation percentages must be between 0 and 100 and cannot total more than 100%.');
      const net = Math.round((contractValue-vendorCost-otherObligations-teamFeeAmount)*100)/100;
      const distributableProfit = Math.max(0,net);
      const petty = Math.round(distributableProfit*pettyPct)/100;
      const emergency = Math.round(distributableProfit*emergencyPct)/100;
      const reward = Math.round(distributableProfit*rewardPct)/100;
      const emergencyStatus = choice(v.emergencyStatus,['Reserved','Used','Released','Not allocated'],'Emergency fund status','Reserved');
      const salesReward = Math.round(reward*0.5*100)/100;
      const vendorPicReward = Math.round(reward*0.25*100)/100;
      const managementReward = Math.round((reward-salesReward-vendorPicReward)*100)/100;
      p = { projectId:project, projectName, contractValue, vendorCost, otherObligations, netProjectProfit:net, pettyCashPercent:pettyPct, emergencyPercent:emergencyPct, teamRewardPercent:rewardPct, pettyCashReserve:petty, emergencyFund:emergency, teamReward:reward, salesReward, vendorPicReward, managementReward, teamFeeAmount, companyOperationalFund:Math.round((distributableProfit-petty-emergency-reward)*100)/100, emergencyStatus, notes:txt(v.notes,600) };
      key = project || keyText(projectName); status = emergencyStatus; break;
    }
    case 'journal-entry': {
      const d = date(v.date,'Journal date'), reference = txt(v.reference,160), description = txt(v.description,300);
      if (!reference || !description || d>financeToday()) throw new FinanceWorkbookValidationError('Actual journal date, reference and description are required.');
      const rawLines = Array.isArray(v.lines) ? v.lines.slice(0,100) : [];
      if (rawLines.length < 2) throw new FinanceWorkbookValidationError('A journal entry requires at least two lines.');
      let debits = 0, credits = 0;
      const lines = rawLines.map((rawLine,index) => {
        const line = obj(rawLine), code = txt(line.accountCode,4);
        if (!/^\d{4}$/.test(code)) throw new FinanceWorkbookValidationError('Journal line ' + (index+1) + ' must use a four-digit account code.');
        const debit=exactMoney(line.debit,true),credit=exactMoney(line.credit,true);
        if ((debit>0&&credit>0)||(debit===0&&credit===0)) throw new FinanceWorkbookValidationError('Each journal line needs one positive debit or credit amount.');
        debits += minorUnits(debit); credits += minorUnits(credit);
        return { accountCode:code, accountName:txt(line.accountName,160), debit, credit, notes:txt(line.notes,400) };
      });
      if(debits!==credits)throw new FinanceWorkbookValidationError('Journal entry must balance: total debit must equal total credit to the cent.');
      debits=fromMinor(debits);credits=fromMinor(credits);
      if (debits!==credits) throw new FinanceWorkbookValidationError('Journal entry must balance: total debit must equal total credit.');
      status = choice(v.status,['draft','posted'],'Journal status','draft');
      if (status === 'posted' && !approval) throw new FinanceWorkbookValidationError('A journal must be approved before posting.');
      const sourceType = txt(v.sourceType, 40);
      const sourceId = txt(v.sourceId, 160);
      const allowedSourceTypes = ['invoice-issued', 'invoice-payment', 'expense', 'expense-payment', 'cash-bank-transfer', 'vendor-bill-issued', 'vendor-bill-payment', 'cash-bank-opening', 'balance-sheet-opening'];
      if ((sourceType && !sourceId) || (!sourceType && sourceId)) {
        throw new FinanceWorkbookValidationError('Journal source type and source ID must be supplied together.');
      }
      if (sourceType && !allowedSourceTypes.includes(sourceType)) {
        throw new FinanceWorkbookValidationError('Journal source type is not supported.');
      }
      const relatedSourceId = txt(v.relatedSourceId, 160);
      const requiresRelatedJournal = sourceType === 'invoice-payment' || sourceType === 'vendor-bill-payment' || sourceType === 'expense-payment';
      if (requiresRelatedJournal && !relatedSourceId) {
        throw new FinanceWorkbookValidationError('A source-linked receipt/payment journal must include its prerequisite journal source ID.');
      }
      if (relatedSourceId && !requiresRelatedJournal) {
        throw new FinanceWorkbookValidationError('Only client receipt, expense payment and vendor payment journals may reference a prerequisite journal.');
      }
      p = {
        date:d, reference, description, projectId:project, lines, debitTotal:debits, creditTotal:credits,exactJournalControl:true,
        notes:txt(v.notes,600), status,
        ...(sourceType && sourceId ? { sourceType, sourceId } : {}),
        ...(relatedSourceId ? { relatedSourceId } : {})
      };
      key = sourceType && sourceId ? 'source:' + sourceType + ':' + sourceId : reference;
      period = periodOf(d); break;
    }
    case 'monthly-closing': {
      const m = month(v.period), checklistItem = txt(v.checklistItem,200);
      if (!checklistItem) throw new FinanceWorkbookValidationError('Checklist item is required.');
      status = choice(v.status,['Open','In Progress','Done','Blocked'],'Checklist status','Open');
      if(status==='Done'&&!approval)throw new FinanceWorkbookValidationError('Closing control must be independently approved.');
      p = { period:m, checklistItem, status, pic:txt(v.pic,160), date:date(v.date,'Checklist date',true), notes:txt(v.notes,500) };
      key = m + '|' + keyText(checklistItem); period = m; break;
    }
    case 'cash-reconciliation': {
      const reconciliationMonth = month(v.reconciliationMonth);
      const accountCode = choice(v.accountCode,['1000','1010','1100','1200'],'Cash/bank account');
      const statementDate = date(v.statementDate,'Statement or count date');
      const monthEnd = new Date(Date.UTC(Number(reconciliationMonth.slice(0,4)),Number(reconciliationMonth.slice(5,7)),0)).toISOString().slice(0,10);
      if(statementDate!==monthEnd) throw new FinanceWorkbookValidationError('Cash reconciliation must use the final calendar day of its reporting month ('+monthEnd+').');
      if(statementDate>financeToday()) throw new FinanceWorkbookValidationError('Cash reconciliation cannot be completed before the statement or count date has occurred.');
      const statementReference = txt(v.statementReference,160);
      if(!statementReference) throw new FinanceWorkbookValidationError('Bank, processor or cash-count reference is required for reconciliation evidence.');
      p = { reconciliationMonth, accountCode, statementDate, statementBalance:exactMoney(v.statementBalance,true), approvalRequired:true,statementReference, notes:txt(v.notes,500) };
      key = reconciliationMonth+'|'+accountCode; period = reconciliationMonth; status = 'pending_review'; break;
    }
    case 'balance-sheet-opening': {
      const code = txt(v.accountCode,4);
      if (!/^\d{4}$/.test(code) || ['1000','1100','1200','3200'].includes(code)) throw new FinanceWorkbookValidationError('Opening balance must use an eligible non-cash Asset, Liability or Equity account. Use Cash & Bank Opening for 1000, 1100 or 1200.');
      const asOfDate = date(v.asOfDate,'Opening balance date');
      p = { accountCode:code, counterpartAccountCode:'3200', asOfDate, openingAmount:money(v.openingAmount,'Opening amount'), side:choice(v.side,['Debit','Credit'],'Balance side'), notes:txt(v.notes,500) };
      key = asOfDate + '|' + code; period = periodOf(asOfDate); break;
    }
    case 'monthly-closing-lock': {
      const m = month(v.period);
      if (!approval) throw new FinanceWorkbookValidationError('Period locks are only created through the closing workflow.');
      p = { period:m, closedBy:txt(v.closedBy,160), closedAt:txt(v.closedAt,40)||timeNow(), notes:txt(v.notes,500) };
      key = m; period = m; status = 'closed'; break;
    }
    default: throw new FinanceWorkbookValidationError('Unsupported Finance workbook record type.');
  }
  return { payload:p, key, period:period||undefined, project:project||undefined, status };
}

export class PostgresFinanceWorkbookRepository {
  private async ensureInvoiceJournalSource(client:any,payload:Record<string,unknown>){
    const type=String(payload.sourceType||'');
    if(type==='expense'||type==='expense-payment'){
      const expenseId=String(type==='expense'?payload.sourceId||'':payload.relatedSourceId||'');
      const expense=(await client.query("SELECT id,project_id,currency,status,archived_at,vendor_id,metadata FROM expenses WHERE id=$1 FOR SHARE",[expenseId])).rows[0];
      if(!expense||expense.status!=='posted'||expense.archived_at||expense.currency.trim()!=='IDR'||expense.vendor_id||expense.metadata?.vendorPayment)throw new FinanceWorkbookConflictError('Expense source is not an approved direct IDR expense.');
      if(String(payload.projectId||'')!==String(expense.project_id||''))throw new FinanceWorkbookConflictError('Journal must use the expense project linkage.');
      return;
    }
    if(type==='cash-bank-transfer'){
      const movement=(await client.query("SELECT status FROM finance_workbook_records WHERE record_type='cash-bank-transaction' AND id=$1 AND archived_at IS NULL FOR SHARE",[String(payload.sourceId||'')])).rows[0];
      if(!movement||movement.status!=='posted')throw new FinanceWorkbookConflictError('Cash movement source must exist and be recorded.');
      return;
    }
    if(type==='cash-bank-opening'){
      const opening=(await client.query("SELECT status,payload FROM finance_workbook_records WHERE record_type='cash-bank-opening' AND id=$1 AND archived_at IS NULL FOR SHARE",[String(payload.sourceId||'')])).rows[0];
      if(!opening||opening.status!=='active')throw new FinanceWorkbookConflictError('Opening balance must be independently approved first.');
      return;
    }
    if(type==='vendor-bill-issued'||type==='vendor-bill-payment'){
      const billId=String(type==='vendor-bill-issued'?payload.sourceId||'':payload.relatedSourceId||'');
      const bill=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type='vendor-bill' AND id=$1 AND archived_at IS NULL FOR SHARE",[billId])).rows[0];
      if(!bill||bill.status!=='open'||String(bill.payload?.currency||'IDR')!=='IDR')throw new FinanceWorkbookConflictError('Vendor bill journal requires an approved IDR bill.');
      if(String(payload.projectId||'')!==String(bill.project_id||''))throw new FinanceWorkbookConflictError('Journal project must match the bill.');
      return;
    }
    if(type!=='invoice-issued'&&type!=='invoice-payment')return;
    const source=String(type==='invoice-payment'?payload.relatedSourceId||'':payload.sourceId||'');
    if(!source.endsWith(':issued'))throw new FinanceWorkbookConflictError('Invoice journal source is invalid.');
    const id=source.slice(0,-7);
    const invoice=(await client.query('SELECT i.id,i.client_id,i.project_id,i.currency,i.status,i.type,(i.amount_paid=COALESCE((SELECT SUM(p.amount) FROM invoice_payments p WHERE p.invoice_id=i.id),0) AND i.balance_due=i.total-i.amount_paid) AS receipt_reconciled,q.project_id AS canonical_project FROM invoices i LEFT JOIN proposals q ON q.id=i.proposal_id WHERE i.id=$1 FOR SHARE OF i',[id])).rows[0];
    if(!invoice||invoice.type!=='invoice'||!['sent','overdue','partially_paid','paid'].includes(invoice.status)||invoice.currency.trim()!=='IDR'||!invoice.client_id)throw new FinanceWorkbookConflictError('Invoice source is not an issued, linked IDR invoice.');
    if(!invoice.receipt_reconciled)throw new FinanceWorkbookConflictError('Reconcile invoice payments and balances before creating or posting a journal.');
    if(invoice.canonical_project&&invoice.project_id!==invoice.canonical_project)throw new FinanceWorkbookConflictError('Reconcile the invoice project with the accepted quotation before creating or posting a journal.');
    if(String(payload.projectId||'')!==String(invoice.project_id||''))throw new FinanceWorkbookConflictError('Journal must use the canonical invoice project linkage.');
  }
  private journalLinesKey(lines:unknown):string{
    if(!Array.isArray(lines)||lines.length<2)throw new FinanceWorkbookValidationError('A journal needs at least two lines.');
    const normalized=lines.map((l:any)=>({accountCode:String(l.accountCode),debit:minorUnits(l.debit),credit:minorUnits(l.credit)}));
    if(normalized.some(l=>(l.debit>0)===(l.credit>0))||normalized.reduce((s,l)=>s+l.debit,0)!==normalized.reduce((s,l)=>s+l.credit,0))throw new FinanceWorkbookValidationError('Journal entry must balance exactly to the cent.');
    return JSON.stringify(normalized.sort((a,b)=>a.accountCode.localeCompare(b.accountCode)||a.debit-b.debit||a.credit-b.credit));
  }
  private async ensureCanonicalJournalSource(client:any,payload:Record<string,unknown>){
    const type=String(payload.sourceType||'');if(!type)return;
    const sourceId=String(payload.sourceId||''),related=String(payload.relatedSourceId||'');
    const invoices:any[]=[],expenses:any[]=[],transfers:any[]=[],bills:any[]=[],payments:any[]=[],openings:any[]=[];
    if(type==='invoice-issued'||type==='invoice-payment'){
      const invoiceId=(type==='invoice-issued'?sourceId:related).slice(0,-7);
      const invoice=(await client.query("SELECT * FROM invoices WHERE id=$1 FOR SHARE",[invoiceId])).rows[0];
      if(!invoice)throw new FinanceWorkbookConflictError('Invoice source missing.');
      const receiptRows=(await client.query("SELECT * FROM invoice_payments WHERE invoice_id=$1 ORDER BY paid_at DESC,id DESC",[invoiceId])).rows;
      invoices.push({id:invoice.id,invoiceNumber:invoice.invoice_number,clientId:invoice.client_id,type:invoice.type,status:invoice.status,currency:String(invoice.currency).trim(),issueDate:financeCalendarDate(invoice.issue_date),projectId:invoice.project_id,total:Number(invoice.total),taxAmount:Number(invoice.tax_amount),amountPaid:Number(invoice.amount_paid),payments:receiptRows.map((p:Row)=>({id:p.id,date:financeCalendarDate(p.paid_at),amount:Number(p.amount),method:p.method,reference:p.reference,settlementAccountCode:p.metadata?.settlementAccountCode}))});
    }else if(type==='expense'||type==='expense-payment'){
      const expenseId=type==='expense'?sourceId:related;
      const e=(await client.query("SELECT * FROM expenses WHERE id=$1 AND status='posted' AND archived_at IS NULL FOR SHARE",[expenseId])).rows[0];if(!e)throw new FinanceWorkbookConflictError('Expense source unavailable.');
      expenses.push({...e.metadata,id:e.id,status:e.status,type:e.type,category:e.category,description:e.description,projectId:e.project_id,vendorId:e.vendor_id,vendorContractId:e.vendor_contract_id,currency:String(e.currency).trim(),date:financeCalendarDate(e.expense_date),amount:Number(e.amount),metadata:e.metadata});
    }else{
      const recordType=type==='vendor-bill-issued'?'vendor-bill':type==='cash-bank-transfer'?'cash-bank-transaction':type;
      const source=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type=$1 AND id=$2 AND archived_at IS NULL FOR SHARE",[recordType,sourceId])).rows[0];
      if(!source)throw new FinanceWorkbookConflictError('Journal source record unavailable.');
      const record=mapRow(source);
      if(recordType==='vendor-bill'){if(record.status!=='open')throw new FinanceWorkbookConflictError('Bill is not approved.');bills.push(record);}
      else if(recordType==='vendor-bill-payment'){
        const b=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type='vendor-bill' AND id=$1 AND status='open' AND archived_at IS NULL FOR SHARE",[String(record.payload.billId)])).rows[0];
        if(!b)throw new FinanceWorkbookConflictError('Payment bill missing or not approved.');bills.push(mapRow(b));payments.push(record);
      }else if(recordType==='cash-bank-transaction')transfers.push(record);
      else openings.push(record);
    }
    const accounts=(await client.query("SELECT record_key,payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND archived_at IS NULL")).rows.map((r:Row)=>({code:String(r.payload.code||r.record_key),name:r.payload.name,accountType:r.payload.accountType,active:r.payload.active!==false}));
    const plan=buildFinanceSourceJournalDrafts(invoices,expenses,transfers,bills,payments,accounts,openings);
    const expected=plan.drafts.find(d=>d.sourceType===type&&d.sourceId===sourceId);
    if(!expected||String(expected.date)!==String(payload.date)||String(expected.projectId||'')!==String(payload.projectId||'')||String(expected.relatedSourceId||'')!==related||this.journalLinesKey(expected.lines)!==this.journalLinesKey(payload.lines))throw new FinanceWorkbookConflictError('Journal date, linkage or amounts/accounts differ against canonical source. Regenerate the draft.');
  }
  isRecordType(v: unknown): v is FinanceWorkbookRecordType { return FINANCE_WORKBOOK_RECORD_TYPES.includes(String(v) as FinanceWorkbookRecordType); }
  private async ensurePeriodOpen(client: { query: (sql:string, values?:unknown[])=>Promise<any> }, period?: string): Promise<void> {
    if (!period) return;
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",['kapitech:finance-period:'+period]);
    const r = await client.query("SELECT id FROM finance_workbook_records WHERE record_type='monthly-closing-lock' AND period_key=$1 AND archived_at IS NULL LIMIT 1",[period]);
    if (r.rows[0]) throw new FinanceWorkbookPeriodClosedError('Finance period ' + period + ' is closed.');
  }
  private async cashLedgerSnapshot(client:any,account:string,asOf:string):Promise<{balanceMinor:number;hash:string;count:number}>{
    const journals=(await client.query("SELECT id,version,payload FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND payload->>'date'<=$1 ORDER BY id",[asOf])).rows;
    let balanceMinor=0;const relevant=[];
    for(const journal of journals){
      const lines=Array.isArray(journal.payload?.lines)?journal.payload.lines.filter((line:any)=>String(line.accountCode)===account):[];
      if(!lines.length)continue;
      const normalized=lines.map((line:any)=>({debit:minorUnits(line.debit||0),credit:minorUnits(line.credit||0)}));
      for(const line of normalized)balanceMinor+=line.debit-line.credit;
      relevant.push({id:journal.id,version:journal.version,date:journal.payload.date,lines:normalized});
    }
    return {balanceMinor,hash:crypto.createHash('sha256').update(JSON.stringify(relevant)).digest('hex'),count:relevant.length};
  }
  async list(type: FinanceWorkbookRecordType, filters: { period?:string; projectId?:string; includeArchived?:boolean } = {}): Promise<FinanceWorkbookRecord[]> {
    const where = ['record_type=$1']; const values:unknown[]=[type];
    if (!filters.includeArchived) where.push('archived_at IS NULL');
    if (filters.period) { values.push(filters.period); where.push('period_key=$'+values.length); }
    if (filters.projectId) { values.push(filters.projectId); where.push('project_id=$'+values.length); }
    const result = await getPostgresPool().query<Row>('SELECT w.*,EXISTS(SELECT 1 FROM finance_review_returns r WHERE r.source_kind=w.record_type AND r.source_id=w.id AND r.source_version=w.version) AS review_returned FROM finance_workbook_records w WHERE '+where.join(' AND ')+' ORDER BY updated_at DESC, created_at DESC',values);
    const rows = result.rows.map(mapRow);
    if(type==='project-finance'||type==='project-allocation'){
      return Promise.all(rows.map(async record=>{
        try{
          if(!record.projectId)throw Error('Missing project');
          const f=await this.projectForecast(getPostgresPool(),record.projectId);
          if(type==='project-finance')return {...record,payload:{...record.payload,...f}};
          if(f.forecastProfit===null||record.payload.forecastFingerprint!==f.forecastFingerprint)return {...record,status:'review_required',payload:{...record.payload,forecastStale:true,netProjectProfit:null,pettyCashReserve:null,emergencyFund:null,teamReward:null,companyOperationalFund:null}};
          return record;
        }catch{return {...record,payload:{...record.payload,forecastStale:true,forecastProfit:null,netProjectProfit:null,pettyCashReserve:null,emergencyFund:null,teamReward:null,companyOperationalFund:null}};}
      }));
    }
    if(type==='team-fee'){
      return Promise.all(rows.map(async record=>{
        if(!record.payload.sourceLinkRequired)return {...record,payload:{...record.payload,legacyUnverified:true}};
        if(!record.payload.linkedExpenseId)return record;
        const expense=(await getPostgresPool().query("SELECT id,status,project_id,metadata,amount FROM expenses WHERE id=$1 AND archived_at IS NULL",[String(record.payload.linkedExpenseId)])).rows[0];
        if(!expense||expense.status!=='posted'||expense.project_id!==record.projectId||minorUnits(expense.amount)!==minorUnits(record.payload.feeAmount))return {...record,status:'reconciliation_required',payload:{...record.payload,paymentStatus:'reconciliation_required'}};
        const payments=Array.isArray(expense.metadata?.payments)?expense.metadata.payments:[];
        const paid=payments.reduce((n:number,p:any)=>n+minorUnits(p.amount),0),state=paid===minorUnits(expense.amount)?'paid':'pending';
        return {...record,status:state,payload:{...record.payload,paymentStatus:state,paidAmount:fromMinor(paid),paidDate:state==='paid'?payments.map((p:any)=>String(p.date||'')).sort().at(-1):''}};
      }));
    }
    if(type==='cash-reconciliation'){
      return Promise.all(rows.map(async record=>{
        const snapshot=await this.cashLedgerSnapshot(getPostgresPool(),String(record.payload.accountCode),String(record.payload.statementDate));
        const valid=record.status==='verified'&&record.payload.ledgerSnapshot===snapshot.hash&&snapshot.balanceMinor===minorUnits(record.payload.statementBalance);
        return {...record,status:valid?'verified':record.status==='verified'?'stale':record.status,payload:{...record.payload,verificationState:valid?'verified':record.status==='verified'?'stale':'unverified',ledgerBalance:snapshot.balanceMinor/100}};
      }));
    }
    if (type==='vendor-bill') {
      const paymentRows = await getPostgresPool().query<Row>("SELECT id,payload FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL");
      const paymentsByBill = new Map<string, Array<Record<string, any>>>();
      for (const row of paymentRows.rows) {
        const payment = obj(row.payload);
        const billId = String(payment.billId || '');
        if (!billId) continue;
        const items = paymentsByBill.get(billId) || [];
        items.push({ ...payment, id: row.id });
        paymentsByBill.set(billId, items);
      }
      return rows.map(bill => {
        const total = Number(bill.payload.total || 0);
        const billPayments = paymentsByBill.get(bill.id) || [];
        const rawPaid = billPayments.reduce((sum, payment) => sum + minorUnits(payment.amount), 0);
        const totalMinor=minorUnits(total),amountPaid=fromMinor(rawPaid);
        const due = String(bill.payload.dueDate || '');
        const paymentStatus = bill.status==='pending_review'?'Pending approval':rawPaid>totalMinor?'Overpaid': rawPaid === totalMinor && totalMinor > 0
          ? 'Paid'
          : amountPaid > 0
            ? 'Partially Paid'
            : due < financeToday()
              ? 'Overdue'
              : 'Unpaid';
        const schedulePercentages = Array.isArray(bill.payload.paymentSchedule) ? bill.payload.paymentSchedule as number[] : undefined;
        const installments = getVendorBillInstallmentSchedule(
          total,
          billPayments.map((payment) => ({
            id: payment.id,
            amount: payment.amount,
            installmentNumber: payment.installmentNumber,
            paidDate: payment.paidDate
          })),
          schedulePercentages
        );
        const next = installments.find((installment) => installment.outstanding > 0);
        return {
          ...bill,
          payload: {
            ...bill.payload,
            paidAmount: amountPaid,
            outstanding: fromMinor(Math.max(0,totalMinor-rawPaid)),
            paymentStatus,
            installments,
            nextPayment: next ? 'Payment ' + next.number + ' - ' + next.percentage + '%' : 'Complete'
          }
        };
      });
    }
    return rows;
  }
  private async ensureJournalAccountsActive(client:any,payload:Record<string,any>):Promise<void>{
    const lines=Array.isArray(payload.lines)?payload.lines as Array<Record<string,unknown>>:[];
    const codes=[...new Set(lines.map((line)=>String(line.accountCode||'').trim()).filter(Boolean))];
    const accounts=new Map<string,{active:boolean}>(EXCEL_CHART_OF_ACCOUNTS.map((account)=>[account.code,{active:account.active}] as const));
    const result=await client.query("SELECT record_key,payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND archived_at IS NULL");
    for(const row of result.rows){
      const account=obj(row.payload);
      const code=String(account.code||row.record_key||'').trim();
      if(!code) continue;
      accounts.set(code,{active:account.active!==false});
    }
    const invalid=codes.filter((code)=>!accounts.has(code)||accounts.get(code)?.active!==true);
    if(invalid.length) throw new FinanceWorkbookValidationError('Journal account code(s) are missing or inactive in Chart of Accounts: '+invalid.join(', ')+'. Add/activate the account before saving the journal.');
  }
  async projectCostRollup(projectId:string,client:any=getPostgresPool()){
    const expenses=(await client.query("SELECT * FROM expenses WHERE project_id=$1 AND status='posted' AND archived_at IS NULL",[projectId])).rows;
    const sources=(await client.query("SELECT * FROM finance_workbook_records WHERE project_id=$1 AND archived_at IS NULL AND record_type IN ('vendor-bill','cash-bank-transaction','petty-cash-voucher','team-fee')",[projectId])).rows;
    const bills=sources.filter((r:Row)=>r.record_type==='vendor-bill'&&r.status==='open');
    const native:Record<string,number>={},issues:string[]=[];let vendorMinor=0,feeMinor=0,otherMinor=0,plannedFeeMinor=0;
    const countedExpenseIds=new Set<string>();
    const add=(currency:string,amount:unknown,kind:'vendor'|'fee'|'other')=>{
      const c=String(currency||'IDR').trim(),value=minorUnits(amount);
      native[c]=(native[c]||0)+value;
      if(c==='IDR'){if(kind==='vendor')vendorMinor+=value;else if(kind==='fee')feeMinor+=value;else otherMinor+=value;}
    };
    for(const bill of bills)add(String(bill.payload.currency||'IDR'),bill.payload.total,'vendor');
    for(const expense of expenses){
      const ref=String(expense.evidence_reference||expense.metadata?.vendorPayment?.reference||'').trim().toLowerCase();
      if(expense.vendor_id&&ref&&bills.some((b:Row)=>String(b.payload.vendorId)===expense.vendor_id&&String(b.payload.billNo||'').trim().toLowerCase()===ref)){issues.push('Legacy direct expense duplicates a vendor bill reference.');continue;}
      if(expense.vendor_id&&!ref)issues.push('Vendor expense has no verifiable source reference.');
      const kind=classifyWorkbookExpense({category:expense.category,description:expense.description,type:expense.type,projectId,vendorId:expense.vendor_id});
      countedExpenseIds.add(String(expense.id));
      add(expense.currency,expense.amount,kind==='projectTeamFee'?'fee':expense.vendor_id||kind==='directProjectCost'&&/vendor|freelancer/i.test(String(expense.category)+' '+String(expense.description))?'vendor':'other');
    }
    const accountRows=(await client.query("SELECT record_key,payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND archived_at IS NULL")).rows;
    const accountTypes=new Map(EXCEL_CHART_OF_ACCOUNTS.map(a=>[a.code,a.type]));for(const row of accountRows)if(row.payload?.active!==false)accountTypes.set(String(row.record_key),String(row.payload?.accountType) as any);
    for(const record of sources.filter((r:Row)=>r.record_type==='cash-bank-transaction'&&r.status==='posted')){
      const p=record.payload||{};
      if(p.transactionKind!=='manual'||p.direction!=='out'||accountTypes.get(String(p.counterpartAccountCode))!=='Expense')continue;
      const ref=String(p.reference||'').trim().toLowerCase();
      if(ref&&expenses.some((e:Row)=>String(e.metadata?.paymentReference||'').trim().toLowerCase()===ref||(Array.isArray(e.metadata?.payments)&&e.metadata.payments.some((pay:any)=>String(pay.reference||'').trim().toLowerCase()===ref)))){issues.push('Legacy cash movement duplicates expense settlement evidence.');continue;}
      add('IDR',p.amount,String(p.counterpartAccountCode)==='5400'?'fee':String(p.counterpartAccountCode)==='5100'?'vendor':'other');
    }
    for(const row of sources.filter((r:Row)=>r.record_type==='petty-cash-voucher'&&r.status==='posted'))if(!row.payload?.movementId)issues.push('Legacy petty cash voucher needs a linked accounting movement.');
    for(const fee of sources.filter((r:Row)=>r.record_type==='team-fee')){
      const p=fee.payload||{};
      if(p.sourceLinkRequired!==true){issues.push('Legacy team fee needs member and expense verification.');continue;}
      if(p.linkedExpenseId){if(!countedExpenseIds.has(String(p.linkedExpenseId)))issues.push('Team fee expense linkage requires review.');}
      else plannedFeeMinor+=minorUnits(p.feeAmount);
    }
    if(Object.keys(native).some(c=>c!=='IDR'&&native[c]>0))issues.push('Project includes foreign-currency costs; verified FX basis required for IDR forecast.');
    const times=(await client.query(`SELECT COALESCE(sum(round(t.hours*60)),0)::text AS minutes FROM time_logs t
      JOIN timesheets s ON s.user_id=t.user_id AND s.week_start=date_trunc('week',t.logged_at AT TIME ZONE 'Asia/Jakarta')::date
      WHERE t.project_id=$1 AND s.status IN ('approved','locked')`,[projectId])).rows[0];
    return {actualCostsByCurrency:Object.fromEntries(Object.entries(native).map(([c,n])=>[c,fromMinor(n)])),vendorActual:fromMinor(vendorMinor),teamFeeActual:fromMinor(feeMinor),otherActual:fromMinor(otherMinor),unlinkedTeamFeeCommitment:fromMinor(plannedFeeMinor),approvedTimeMinutes:Number(times?.minutes||0),forecastIssues:[...new Set(issues)]};
  }
  private async projectForecast(client:any,projectId:string){
    const saved=(await client.query("SELECT payload FROM finance_workbook_records WHERE record_type='project-finance' AND project_id=$1 AND archived_at IS NULL",[projectId])).rows[0];
    if(!saved)throw new FinanceWorkbookValidationError('Configure verified Project Finance before allocation.');
    const p={...saved.payload};await this.deriveProjectContract(client,p);
    const rollup=await this.projectCostRollup(projectId,client);
    const vendorCost=Math.max(Number(p.vendorCommitment||0),rollup.vendorActual),otherObligations=Math.max(Number(p.otherObligations||0),rollup.otherActual);
    const teamFeeAmount=fromMinor(minorUnits(rollup.teamFeeActual)+minorUnits(rollup.unlinkedTeamFeeCommitment));
    const net=(minorUnits(p.contractValue)-minorUnits(vendorCost)-minorUnits(otherObligations)-minorUnits(teamFeeAmount))/100;
    const summary={projectId,projectName:p.projectName,sourceContractId:p.sourceContractId,contractValue:p.contractValue,vendorCost,otherObligations,teamFeeAmount,forecastProfit:rollup.forecastIssues.length?null:net,...rollup};
    return {...summary,forecastFingerprint:crypto.createHash('sha256').update(JSON.stringify(summary)).digest('hex')};
  }
  private async enforceProjectAllocation(client:any,n:{payload:Record<string,unknown>;key:string;project?:string;status:string}){
    if(!n.project)throw new FinanceWorkbookValidationError('Select an actual AMS project.');
    const f=await this.projectForecast(client,n.project);
    if(f.forecastProfit===null)throw new FinanceWorkbookConflictError('Resolve forecast inputs before allocation: '+f.forecastIssues.join(' · '));
    const derived=normalise('project-allocation',{...n.payload,...f});
    n.payload={...derived.payload,sourceContractId:f.sourceContractId,forecastFingerprint:f.forecastFingerprint,forecastBasis:'contract less current commitments and recorded costs',forecastOnly:true};
    n.status=derived.status;
  }
  private async ensureTeamFeeSource(client:any,payload:Record<string,unknown>,excludeId=''){
    const project=(await client.query("SELECT id,name,metadata FROM projects WHERE id=$1 FOR SHARE",[String(payload.projectId)])).rows[0];
    if(!project)throw new FinanceWorkbookValidationError('Project not found.');
    const m=project.metadata||{},memberId=String(payload.memberUserId);
    const assigned=new Set([m.teamLeadUserId,...(Array.isArray(m.teamMemberUserIds)?m.teamMemberUserIds:[]),...(Array.isArray(m.resourceAllocations)?m.resourceAllocations.map((r:any)=>r.memberId):[])].filter(Boolean));
    if(!assigned.has(memberId))throw new FinanceWorkbookValidationError('Team member is not canonically assigned to this project.');
    const member=(await client.query("SELECT id,name,role FROM users WHERE id=$1 AND status='active' FOR SHARE",[memberId])).rows[0];
    if(!member)throw new FinanceWorkbookValidationError('Assigned team member is unavailable.');
    payload.projectName=project.name;payload.memberName=member.name;payload.role=member.role;
    const expenseId=String(payload.linkedExpenseId||'');
    let status=String(payload.paymentStatus||'planned');
    if(expenseId){
      const expense=(await client.query("SELECT * FROM expenses WHERE id=$1 AND archived_at IS NULL FOR UPDATE",[expenseId])).rows[0];
      if(!expense||expense.status!=='posted'||expense.project_id!==project.id||String(expense.currency).trim()!=='IDR'||expense.vendor_id||
       classifyWorkbookExpense({category:expense.category,description:expense.description,type:expense.type,projectId:project.id})!=='projectTeamFee'||minorUnits(expense.amount)!==minorUnits(payload.feeAmount)||
       String(expense.evidence_reference||'').trim().toLowerCase()!==String(payload.paymentReference||'').trim().toLowerCase())throw new FinanceWorkbookValidationError('Link an approved IDR Team Fee expense with the same project, amount and milestone evidence reference.');
      const duplicate=(await client.query("SELECT id FROM finance_workbook_records WHERE record_type='team-fee' AND archived_at IS NULL AND payload->>'linkedExpenseId'=$1 AND id<>$2 LIMIT 1",[expenseId,excludeId])).rows[0];
      if(duplicate)throw new FinanceWorkbookConflictError('Expense already linked to another team fee milestone.');
      const payments=Array.isArray(expense.metadata?.payments)?expense.metadata.payments:[];
      const paid=payments.reduce((sum:number,p:any)=>sum+minorUnits(p.amount),0);
      status=paid===minorUnits(expense.amount)?'paid':'pending';
      payload.paidDate=status==='paid'?payments.map((p:any)=>String(p.date||'')).sort().at(-1):'';
      payload.paidAmount=fromMinor(paid);
    }else if(payload.requestedStatus==='paid')throw new FinanceWorkbookValidationError('Paid status requires a linked settled expense.');
    if(payload.requestedStatus==='paid'&&status!=='paid')throw new FinanceWorkbookValidationError('Linked expense must be fully settled before marking a team fee paid.');
    delete payload.requestedStatus;payload.paymentStatus=status;return status;
  }
  private async deriveProjectContract(client:any,payload:Record<string,unknown>){
    const projectId=String(payload.projectId||'');
    const row=(await client.query(`SELECT p.id,p.name,p.status,p.metadata,cl.name AS client_name,cl.company,
      c.id AS contract_id,c.contract_number,c.contract_value,c.currency,c.source_proposal_id,q.total,q.tax,q.currency AS quotation_currency
      FROM projects p JOIN clients cl ON cl.id=p.client_id
      JOIN client_contracts c ON c.project_id=p.id AND c.client_id=p.client_id
      JOIN client_onboarding_records o ON o.contract_id=c.id AND o.project_id=p.id AND o.status='handed_off'
      JOIN client_contract_signoffs s ON s.contract_id=c.id
      JOIN document_file_objects f ON f.storage_key=s.storage_key AND f.storage_version=s.storage_version AND f.content_sha256=s.content_sha256 AND f.storage_sha256=s.storage_sha256 AND f.state IN ('ready','retired')
      JOIN proposals q ON q.id=c.source_proposal_id AND q.client_id=p.client_id AND q.status='Accepted'
      WHERE p.id=$1 AND c.status IN ('signed','active') AND c.contract_type='sow' FOR SHARE OF p,c,q,o,s,f`,[projectId])).rows;
    if(row.length!==1)throw new FinanceWorkbookValidationError('A unique signed SOW and reviewed onboarding are required for Project Finance.');
    const c=row[0],currency=String(c.currency).trim(),gross=minorUnits(c.contract_value),tax=minorUnits(c.tax);
    if(currency!==String(c.quotation_currency).trim()||gross!==minorUnits(c.total)||tax>gross)throw new FinanceWorkbookConflictError('Contract and accepted quotation require reconciliation.');
    if(currency!=='IDR')throw new FinanceWorkbookValidationError('The signed SOW currency is '+currency+'. An approved FX basis is required before any IDR conversion.');
    Object.assign(payload,{projectId,projectName:c.name,clientName:c.company||c.client_name,projectStatus:c.status,sourceContractId:c.contract_id,sourceContractNumber:c.contract_number,sourceProposalId:c.source_proposal_id,contractCurrency:currency,contractGross:fromMinor(gross),contractTax:fromMinor(tax),contractValue:fromMinor(gross-tax),contractSourceVerified:true});
  }
  private async ensureMovementAccounts(client:any,payload:Record<string,unknown>){
    const codes=[String(payload.accountCode||'1100'),String(payload.counterpartAccountCode||'')];
    const accounts=await client.query("SELECT record_key,payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND archived_at IS NULL AND record_key=ANY($1)",[codes]);
    for(const code of codes){
      const saved=accounts.rows.find((r:Row)=>r.record_key===code),standard=EXCEL_CHART_OF_ACCOUNTS.find(a=>a.code===code);
      if(saved?saved.payload?.active===false:!standard?.active)throw new FinanceWorkbookValidationError('Movement accounts must be active.');
    }
  }
  private async ensureMovementReference(client:any,payload:Record<string,unknown>):Promise<FinanceWorkbookRecord|null>{
    const key=await lockBankReference(client,payload.reference);
    const duplicate=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type='cash-bank-transaction' AND archived_at IS NULL AND lower(trim(payload->>'reference'))=$1 LIMIT 1",[key])).rows[0];
    if(duplicate){
      const fields=['date','reference','description','accountCode','counterpartAccountCode','transactionKind','direction','amount','projectId','voucherId','evidenceReference'];
      if(fields.every(k=>String(duplicate.payload[k]??'')===String(payload[k]??'')))return mapRow(duplicate);
      throw new FinanceWorkbookConflictError('Movement reference already used with different details.');
    }
    try{await rejectSourceSettlementCollision(client,key);}catch{throw new FinanceWorkbookConflictError('Reference already recorded in the invoice, expense or supplier payment register.');}
    return null;
  }
  private async ensureVendorBillIdentity(client:any,payload:Record<string,unknown>,excludeId=''){
    const vendorId=String(payload.vendorId||'');
    const vendor=(await client.query("SELECT id,name,metadata FROM vendors WHERE id=$1 AND status='active' FOR SHARE",[vendorId])).rows[0];
    if(!vendor)throw new FinanceWorkbookValidationError('Select an active linked vendor.');
    payload.vendorName=String(vendor.metadata?.companyName||vendor.name);
    if(payload.projectId){
      const project=(await client.query("SELECT id FROM projects WHERE id=$1 FOR SHARE",[String(payload.projectId)])).rows[0];
      if(!project)throw new FinanceWorkbookValidationError('Linked project not found.');
    }
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['vendor-cost:'+vendorId+':'+String(payload.billNo).trim().toLowerCase()]);
    const duplicate=(await client.query("SELECT id FROM finance_workbook_records WHERE record_type='vendor-bill' AND archived_at IS NULL AND payload->>'vendorId'=$1 AND lower(trim(payload->>'billNo'))=lower(trim($2)) AND id<>$3 LIMIT 1",[vendorId,String(payload.billNo),excludeId])).rows[0];
    if(duplicate)throw new FinanceWorkbookConflictError('This vendor bill number is already recorded.');
    const expense=(await client.query("SELECT id FROM expenses WHERE vendor_id=$1 AND status<>'voided' AND archived_at IS NULL AND lower(trim(COALESCE(evidence_reference,metadata->'vendorPayment'->>'reference','')))=lower(trim($2)) LIMIT 1",[vendorId,String(payload.billNo)])).rows[0];
    if(expense)throw new FinanceWorkbookConflictError('This vendor obligation is already recorded as a direct expense. Review the source before creating a bill.');
  }
  private async ensureVendorBillExpenseAccountActive(client:any,payload:Record<string,any>):Promise<void>{
    const code=String(payload.expenseAccountCode|| (payload.projectId?'5100':'')).trim();
    if(!/^\d{4}$/.test(code)) throw new FinanceWorkbookValidationError('Vendor bills require an active Expense account classification.');
    const standard=EXCEL_CHART_OF_ACCOUNTS.find((account)=>account.code===code&&account.active);
    const result=await client.query("SELECT payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND record_key=$1 AND archived_at IS NULL LIMIT 1",[code]);
    const persisted=result.rows[0]?obj(result.rows[0].payload):{};
    if(result.rows[0]&&persisted.active===false) throw new FinanceWorkbookValidationError('Vendor bill Expense account '+code+' is inactive.');
    const accountType=result.rows[0]?String(persisted.accountType||''):String(standard?.type||'');
    if(accountType!=='Expense') throw new FinanceWorkbookValidationError('Vendor bill account '+code+' must be an active Expense account.');
  }
  private async ensureOpeningBalanceAccountActive(client:any,payload:Record<string,any>):Promise<void>{
    const code=String(payload.accountCode||'').trim();
    if(!/^\d{4}$/.test(code)||['1000','1100','1200','3200'].includes(code)) throw new FinanceWorkbookValidationError('Opening balance must use an eligible non-cash Asset, Liability or Equity account.');
    const standard=EXCEL_CHART_OF_ACCOUNTS.find((account)=>account.code===code&&account.active);
    const result=await client.query("SELECT payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND record_key=$1 AND archived_at IS NULL LIMIT 1",[code]);
    const persisted=result.rows[0]?obj(result.rows[0].payload):{};
    if(result.rows[0]&&persisted.active===false) throw new FinanceWorkbookValidationError('Opening balance account '+code+' is inactive.');
    const accountType=result.rows[0]?String(persisted.accountType||''):String(standard?.type||'');
    if(!['Asset','Liability','Equity'].includes(accountType)) throw new FinanceWorkbookValidationError('Opening balance account '+code+' must be an active Asset, Liability or Equity account.');
  }
  private async ensurePostedSourceImmutable(client:any,type:FinanceWorkbookRecordType,id:string,current:Record<string,any>,next:Record<string,any>):Promise<void>{
    const sourceMap:Partial<Record<FinanceWorkbookRecordType,{sourceType:string;fields:string[]}>>={
      'cash-bank-opening':{sourceType:'cash-bank-opening',fields:['accountCode','openingDate','openingBalance']},
      'balance-sheet-opening':{sourceType:'balance-sheet-opening',fields:['accountCode','asOfDate','openingAmount','side']},
      'cash-bank-transaction':{sourceType:'cash-bank-transfer',fields:['transactionKind','accountCode','counterpartAccountCode','direction','date','amount','reference','description','projectId']},
      'vendor-bill':{sourceType:'vendor-bill-issued',fields:['billNo','vendorId','vendorName','projectId','billDate','total','currency','expenseAccountCode']},
      'vendor-bill-payment':{sourceType:'vendor-bill-payment',fields:['billId','paidDate','amount','method','reference','installmentNumber']}
    };
    const rule=sourceMap[type];
    if(!rule) return;
    const posted=await client.query("SELECT id FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND payload->>'sourceType'=$1 AND payload->>'sourceId'=$2 LIMIT 1 FOR SHARE",[rule.sourceType,id]);
    if(!posted.rows[0]) return;
    const changed=rule.fields.filter((key)=>JSON.stringify(current[key]??null)!==JSON.stringify(next[key]??null));
    if(changed.length) throw new FinanceWorkbookConflictError('This Finance source is linked to a posted General Journal entry. Accounting fields cannot be changed ('+changed.join(', ')+'); create and approve a reversal or adjustment journal instead.');
  }
  async get(type: FinanceWorkbookRecordType,id:string):Promise<FinanceWorkbookRecord|null> {
    const result=await getPostgresPool().query<Row>('SELECT * FROM finance_workbook_records WHERE record_type=$1 AND id=$2 AND archived_at IS NULL LIMIT 1',[type,id]);
    return result.rows[0]?mapRow(result.rows[0]):null;
  }
  async create(type:FinanceWorkbookRecordType,raw:unknown,actor:Actor,audit?:AuditEntry,approval=false,draft?:FinanceInputBinding):Promise<FinanceWorkbookRecord>{
    if(type==='monthly-closing-lock') throw new FinanceWorkbookValidationError('Use the close-period workflow to lock a month.');
    const n=normalise(type,raw,approval);
    const id=type==='chart-of-accounts'?'coa-'+n.key:uid(type.replace(/-/g,''));
    return withPostgresTransaction(client=>consumeFinanceInputDraft(client,draft,async id=>{const row=(await client.query('SELECT * FROM finance_workbook_records WHERE id=$1 AND record_type=$2',[id,type])).rows[0];return row?mapRow(row):null;},async()=>{
      await this.ensurePeriodOpen(client,n.period);
      if(type==='project-finance')await this.deriveProjectContract(client,n.payload);
      if(type==='team-fee')n.status=await this.ensureTeamFeeSource(client,n.payload);
      if(type==='project-allocation')await this.enforceProjectAllocation(client,n);
      if(type==='operational-budget'){
        if(n.project&&!(await client.query('SELECT id FROM projects WHERE id=$1 FOR SHARE',[n.project])).rows[0])throw new FinanceWorkbookValidationError('Budget project not found.');
        n.payload.submittedByUserId=actor.id;n.payload.submittedAt=timeNow();n.payload.reviewHistory=[{action:'submitted',actorId:actor.id,proposedAmount:n.payload.proposedBudgetAmount,at:timeNow()}];
      }
      if(type==='cash-bank-transaction'){
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
        await this.ensureMovementAccounts(client,n.payload);
        const replay=await this.ensureMovementReference(client,n.payload);if(replay)return replay;
      }
      if(type==='petty-cash-voucher')await this.ensureMovementAccounts(client,n.payload);
      if(type==='journal-entry'){await this.ensureJournalAccountsActive(client,n.payload);await this.ensureInvoiceJournalSource(client,n.payload);await this.ensureCanonicalJournalSource(client,n.payload);}
      if(type==='vendor-bill'){
        await this.ensureVendorBillExpenseAccountActive(client,n.payload);
        await this.ensureVendorBillIdentity(client,n.payload);
      }
      if(type==='balance-sheet-opening') await this.ensureOpeningBalanceAccountActive(client,n.payload);
      if(type==='vendor-bill-payment'){
        const bill=await client.query<Row>("SELECT * FROM finance_workbook_records WHERE record_type='vendor-bill' AND id=$1 AND archived_at IS NULL FOR UPDATE",[String(n.payload.billId)]);
        if(!bill.rows[0]) throw new FinanceWorkbookNotFoundError('Vendor bill was not found.');
        const paid=await client.query<Row>("SELECT * FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL AND payload->>'billId'=$1",[String(n.payload.billId)]);
        const billPayload = obj(bill.rows[0].payload);
        if(bill.rows[0].status!=='open')throw new FinanceWorkbookConflictError('Vendor bill must be independently approved before settlement.');
        if(String(n.payload.paidDate)<String(billPayload.billDate))throw new FinanceWorkbookValidationError('Payment date cannot precede the bill date.');
        if(n.project&&n.project!==bill.rows[0].project_id)throw new FinanceWorkbookValidationError('Payment project must match the bill project.');
        n.project=bill.rows[0].project_id||undefined;n.payload.projectId=n.project||'';n.payload.currency=billPayload.currency;
        const duplicate=paid.rows.find((row:Row)=>String(obj(row.payload).reference||'').trim().toLowerCase()===String(n.payload.reference).trim().toLowerCase());
        if(duplicate){
          const existing=obj(duplicate.payload);
          const fields=['billId','paidDate','amount','method','settlementAccountCode','installmentNumber','reference','notes'];
          if(fields.every(k=>String(existing[k]??'')===String(n.payload[k]??'')))return mapRow(duplicate);
          throw new FinanceWorkbookConflictError('Vendor bill payment reference already recorded with different details.');
        }
        if(String(n.payload.settlementAccountCode||'')==='1100'||n.payload.method==='cash')await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
        try{await rejectManualMovementCollision(client,n.payload.reference);}catch{throw new FinanceWorkbookConflictError('Reference already recorded as a cash movement.');}
        const currentPaid=paid.rows.reduce((s:number,r:Row)=>s+minorUnits(obj(r.payload).amount),0), total=Number(billPayload.total||0);
        const paymentAmount = Number(n.payload.amount)||0;
        if(currentPaid+minorUnits(paymentAmount)>minorUnits(total)) throw new FinanceWorkbookConflictError('Vendor bill payments cannot exceed the bill amount.');
        const installmentNumber = Number(n.payload.installmentNumber||0);
        if ([1,2,3].includes(installmentNumber)) {
          const schedule = getVendorBillInstallmentSchedule(
            total,
            paid.rows.map((row:Row) => {
              const payment = obj(row.payload);
              return {
                id: row.id,
                amount: payment.amount,
                installmentNumber: payment.installmentNumber,
                paidDate: payment.paidDate
              };
            }),
            Array.isArray(billPayload.paymentSchedule) ? billPayload.paymentSchedule as number[] : undefined
          );
          const installment = schedule.find((item)=>item.number===installmentNumber);
          if (!installment || minorUnits(paymentAmount)>minorUnits(installment.outstanding)) {
            throw new FinanceWorkbookConflictError(
              'Payment exceeds the outstanding amount for Payment ' + installmentNumber +
              '. Remaining installment balance: ' + Number(installment?.outstanding||0).toLocaleString('id-ID') + '.'
            );
          }
        }
      }
      if(type==='journal-entry'||type==='balance-sheet-opening'){
        const acc=await client.query<Row>("SELECT payload FROM finance_workbook_records WHERE record_type='chart-of-accounts' AND status='active' AND archived_at IS NULL");
        const active=new Set(acc.rows.map((r:Row)=>String(obj(r.payload).code||'')));
        const codes=type==='journal-entry' ? (n.payload.lines as Array<Record<string,unknown>>).map((line)=>String(line.accountCode)) : [String(n.payload.accountCode||'')];
        for(const code of codes) if(!active.has(code)) throw new FinanceWorkbookValidationError('Finance record references an account that is not active.');
      }
      const result=await client.query<Row>(
        'INSERT INTO finance_workbook_records (id,record_type,record_key,period_key,project_id,status,payload,version,created_by_user_id,updated_by_user_id) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,1,$8,$8) RETURNING *',
        [id,type,n.key,n.period||null,n.project||null,n.status,JSON.stringify(n.payload),actor.id]
      );
      if(workbookAwaitingReview(type,n.status))await enqueueFinanceOwnerReview(client,type,id,Number(result.rows[0].version),String(n.payload.submittedByUserId||result.rows[0].created_by_user_id||actor.id));
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(result.rows[0]);
    },audit));
  }
  async update(type:FinanceWorkbookRecordType,id:string,raw:unknown,version:number,actor:Actor,audit?:AuditEntry):Promise<FinanceWorkbookRecord>{
    const current=await this.get(type,id);
    if(!current) throw new FinanceWorkbookNotFoundError('Finance workbook record was not found.');
    if(!Number.isInteger(version)||version!==current.version) throw new FinanceWorkbookConflictError('Record changed since it was loaded. Refresh and retry.');
    if(type==='chart-of-accounts'&&txt(obj(raw).code,4)!==String(current.payload.code)) throw new FinanceWorkbookValidationError('Account codes cannot be changed after creation.');
    if(type==='journal-entry'&&(current.status==='posted'||current.payload.reversalOfJournalId)) throw new FinanceWorkbookConflictError('Posted journal entries cannot be edited. Reversal drafts also retain their exact original lines.');
    if(type==='monthly-closing-lock') throw new FinanceWorkbookConflictError('Closed periods cannot be edited.');
    if(type==='cash-bank-transaction'&&current.payload.immutableMovement===true||type==='petty-cash-voucher'&&current.status!=='pending')throw new FinanceWorkbookConflictError('Recorded movements and approved vouchers are immutable; use an approved adjustment.');
    if(type==='cash-bank-opening'&&current.status!=='pending_review')throw new FinanceWorkbookConflictError('Approved opening balance is immutable; use an approved adjustment.');
    if(type==='vendor-bill-payment'||type==='vendor-bill'&&current.status!=='pending_review')throw new FinanceWorkbookConflictError('Approved bills and recorded payments cannot be edited; use a controlled adjustment.');
    const n=normalise(type,raw);
    if(type==='journal-entry'&&n.status==='posted'&&current.status!=='posted') throw new FinanceWorkbookValidationError('Journals must be posted through the approval endpoint.');
    if(type==='petty-cash-voucher'&&n.payload.status!==current.payload.status&&['approved','posted'].includes(String(n.payload.status))) throw new FinanceWorkbookValidationError('Voucher approval must use the management approval endpoint.');
    if(type==='monthly-closing'&&n.payload.status==='Done'&&current.payload.status!=='Done') throw new FinanceWorkbookValidationError('Closing control sign-off must use the approval endpoint.');
    return withPostgresTransaction(async client=>{
      await this.ensurePeriodOpen(client,current.periodKey);
      await this.ensurePeriodOpen(client,n.period);
      await this.ensurePostedSourceImmutable(client,type,id,current.payload,n.payload);
      if(type==='project-allocation'){
        if(current.projectId&&n.project!==current.projectId)throw new FinanceWorkbookConflictError('Allocation project is immutable.');
        await this.enforceProjectAllocation(client,n);
      }
      if(type==='team-fee'){
        if(current.payload.sourceLinkRequired===true&&n.key!==current.recordKey)throw new FinanceWorkbookConflictError('Team fee milestone identity cannot change.');
        if(current.status==='paid'||current.payload.linkedExpenseId)throw new FinanceWorkbookConflictError('Linked team fee requires a controlled adjustment.');
        n.status=await this.ensureTeamFeeSource(client,n.payload,id);
      }
      if(type==='operational-budget'){
        if(n.key!==current.recordKey)throw new FinanceWorkbookConflictError('Budget period, category and project are immutable. Create a new scoped budget line.');
        const previous=Array.isArray(current.payload.reviewHistory)?current.payload.reviewHistory:[];
        Object.assign(n.payload,{budgetAmount:current.payload.budgetAmount??null,approvedByUserId:current.payload.approvedByUserId,approvedAt:current.payload.approvedAt,submittedByUserId:actor.id,submittedAt:timeNow(),reviewHistory:[...previous,{action:'revision_submitted',actorId:actor.id,previousAmount:current.payload.budgetAmount??null,proposedAmount:n.payload.proposedBudgetAmount,at:timeNow()}]});
      }
      if(type==='project-finance'){if(n.project!==current.projectId&&current.projectId)throw new FinanceWorkbookConflictError('Project linkage cannot change after configuration.');await this.deriveProjectContract(client,n.payload);}
      if(type==='journal-entry'){await this.ensureJournalAccountsActive(client,n.payload);await this.ensureInvoiceJournalSource(client,n.payload);await this.ensureCanonicalJournalSource(client,n.payload);}
      if(type==='vendor-bill'){await this.ensureVendorBillExpenseAccountActive(client,n.payload);await this.ensureVendorBillIdentity(client,n.payload,id);}
      if(type==='balance-sheet-opening') await this.ensureOpeningBalanceAccountActive(client,n.payload);
      if(type==='chart-of-accounts' && (n.payload.active===false || String(n.payload.accountType||'')!==String(current.payload.accountType||'') || String(n.payload.cashFlowClass||'')!==String(current.payload.cashFlowClass||''))) {
        const code=String(n.payload.code||current.recordKey||'');
        const referenced=await client.query("SELECT id FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted' AND archived_at IS NULL AND EXISTS (SELECT 1 FROM jsonb_array_elements(payload->'lines') AS line WHERE line->>'accountCode'=$1) LIMIT 1 FOR SHARE",[code]);
        if(referenced.rows[0]) throw new FinanceWorkbookConflictError('This account is referenced by posted journals. Its type cannot change and it cannot be deactivated; use an approved reclassification journal and a new account instead.');
      }
      if(type==='vendor-bill'){
        const lockedBill=await client.query<Row>("SELECT id FROM finance_workbook_records WHERE record_type='vendor-bill' AND id=$1 AND archived_at IS NULL FOR UPDATE",[id]);
        if(!lockedBill.rows[0]) throw new FinanceWorkbookNotFoundError('Vendor bill was not found.');
        const linkedPayments=await client.query<Row>("SELECT payload FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL AND payload->>'billId'=$1 FOR UPDATE",[id]);
        const paidTotal=linkedPayments.rows.reduce((sum:number,row:Row)=>sum+Number(obj(row.payload).amount||0),0);
        if(paidTotal>Number(n.payload.total||0)+0.01) throw new FinanceWorkbookConflictError('Bill total cannot be reduced below its linked payments. Record an approved adjustment or correct the payments first.');
      }
      const result=await client.query<Row>(
        'UPDATE finance_workbook_records SET record_key=$3,period_key=$4,project_id=$5,status=$6,payload=$7::jsonb,version=version+1,updated_by_user_id=$8,updated_at=NOW() WHERE record_type=$1 AND id=$2 AND version=$9 AND archived_at IS NULL RETURNING *',
        [type,id,n.key,n.period||null,n.project||null,n.status,JSON.stringify(n.payload),actor.id,version]
      );
      if(!result.rows[0]) throw new FinanceWorkbookConflictError('Record changed. Refresh and retry.');
      if(workbookAwaitingReview(type,n.status))await enqueueFinanceOwnerReview(client,type,id,Number(result.rows[0].version),String(n.payload.submittedByUserId||result.rows[0].created_by_user_id||actor.id));
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(result.rows[0]);
    });
  }
  async createReversal(originalId:string,raw:unknown,actor:Actor,audit?:AuditEntry){
    const body=obj(raw),day=date(body.date,'Reversal date'),reason=txt(body.reason,500);
    if(!reason||day>financeToday())throw new FinanceWorkbookValidationError('Actual reversal date and reason are required.');
    return withPostgresTransaction(async client=>{
      await this.ensurePeriodOpen(client,periodOf(day));
      const original=(await client.query("SELECT * FROM finance_workbook_records WHERE id=$1 AND record_type='journal-entry' AND status='posted' AND archived_at IS NULL FOR SHARE",[originalId])).rows[0];
      if(!original||original.payload?.reversalOfJournalId)throw new FinanceWorkbookConflictError('Select an original posted journal.');
      if(day<String(original.payload.date))throw new FinanceWorkbookValidationError('Reversal date cannot precede original journal.');
      const existing=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type='journal-entry' AND archived_at IS NULL AND payload->>'reversalOfJournalId'=$1",[originalId])).rows[0];
      if(existing)throw new FinanceWorkbookConflictError('A reversal already exists for the original journal.');
      this.journalLinesKey(original.payload.lines);
      const lines=original.payload.lines.map((l:any)=>({...l,debit:l.credit,credit:l.debit,notes:'Reversal of '+String(original.payload.reference)}));
      const n=normalise('journal-entry',{date:day,reference:'REV-'+originalId,description:'Reversal · '+String(original.payload.description||''),projectId:original.project_id||'',notes:reason,lines,status:'draft'});
      n.payload.reversalOfJournalId=originalId;n.payload.reversalReason=reason;
      await this.ensureJournalAccountsActive(client,n.payload);
      const result=await client.query<Row>("INSERT INTO finance_workbook_records(id,record_type,record_key,period_key,project_id,status,payload,version,created_by_user_id,updated_by_user_id) VALUES($1,'journal-entry',$2,$3,$4,'draft',$5::jsonb,1,$6,$6) RETURNING *",[uid('reversal'),n.key,n.period,original.project_id,JSON.stringify(n.payload),actor.id]);
      await enqueueFinanceOwnerReview(client,'journal-entry',String(result.rows[0].id),Number(result.rows[0].version),actor.id);
      if(audit)await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(result.rows[0]);
    });
  }
  async approve(type:FinanceWorkbookRecordType,id:string,actor:Actor,audit?:AuditEntry,notes='',expectedVersion?:number):Promise<FinanceWorkbookRecord>{
    return withPostgresTransaction(async client=>{
      const found=await client.query<Row>('SELECT * FROM finance_workbook_records WHERE record_type=$1 AND id=$2 AND archived_at IS NULL FOR UPDATE',[type,id]);
      if(!found.rows[0]) throw new FinanceWorkbookNotFoundError('Finance workbook record was not found.');
      const current=mapRow(found.rows[0]); await this.ensurePeriodOpen(client,current.periodKey);
      if(expectedVersion!==undefined&&(!Number.isInteger(expectedVersion)||expectedVersion!==current.version))throw new FinanceWorkbookConflictError('Record changed; reopen the latest version before approval.');
      if(await hasFinanceReturn(client,type,id,current.version))throw new FinanceWorkbookConflictError('This version was returned; save a corrected version before approval.');
       if (['journal-entry','petty-cash-voucher','monthly-closing','vendor-bill','cash-bank-opening','cash-reconciliation'].includes(type)) {
         if (!current.createdByUserId) {
           throw new FinanceWorkbookConflictError('Maker-checker control cannot verify who created this record. Do not approve it until its creator metadata is restored or an auditable replacement record has been created.');
         }
         if (current.createdByUserId === actor.id || (current.status==='pending_review'||type==='journal-entry'||type==='monthly-closing')&&current.updatedByUserId===actor.id) {
           throw new FinanceWorkbookConflictError('Maker-checker control: the record creator cannot approve or post their own Finance record. Ask another authorized Finance user.');
         }
       }
      let payload:Record<string,unknown>; let status:string;
      if(type==='operational-budget'){
        if(current.status!=='pending_review'||current.version!==expectedVersion)throw new FinanceWorkbookConflictError('Budget revision changed; refresh before approval.');
        const submitter=String(current.payload.submittedByUserId||'');
        if(!submitter||submitter===actor.id)throw new FinanceWorkbookConflictError('Independent reviewer must approve the submitted budget revision.');
        const approved=exactMoney(current.payload.proposedBudgetAmount,true);
        payload={...current.payload,budgetAmount:approved,proposedBudgetAmount:null,approvedByUserId:actor.id,approvedAt:timeNow(),approvalNotes:txt(notes,500),reviewHistory:[...(Array.isArray(current.payload.reviewHistory)?current.payload.reviewHistory:[]),{action:'approved',actorId:actor.id,previousAmount:current.payload.budgetAmount??null,approvedAmount:approved,at:timeNow()}]};status='approved';
      }else if(type==='cash-bank-opening'){
        if(current.status!=='pending_review'||current.version!==expectedVersion)throw new FinanceWorkbookConflictError('Opening balance changed or has already been reviewed.');
        if(!txt(current.payload.evidenceReference,500))throw new FinanceWorkbookValidationError('Opening evidence is required.');
        payload={...current.payload,approvedByUserId:actor.id,approvedBy:actor.name||actor.username,approvedAt:timeNow(),approvalNotes:txt(notes,500)};status='active';
      }else if(type==='cash-reconciliation'){
        if(current.version!==expectedVersion)throw new FinanceWorkbookConflictError('Reconciliation evidence changed; refresh.');
        if(!txt(current.payload.statementReference,160))throw new FinanceWorkbookValidationError('Statement reference required.');
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
        const snapshot=await this.cashLedgerSnapshot(client,String(current.payload.accountCode),String(current.payload.statementDate));
        if(snapshot.count===0)throw new FinanceWorkbookConflictError('No posted GL evidence for this account.');
        if(snapshot.balanceMinor!==minorUnits(current.payload.statementBalance))throw new FinanceWorkbookConflictError('Statement differs against posted GL, including a one-cent variance.');
        payload={...current.payload,approvalRequired:true,approvedByUserId:actor.id,approvedBy:actor.name||actor.username,approvedAt:timeNow(),approvalNotes:txt(notes,500),ledgerSnapshot:snapshot.hash,ledgerBalance:snapshot.balanceMinor/100};status='verified';
      }else if(type==='vendor-bill'){
        if(current.status!=='pending_review'||current.version!==expectedVersion)throw new FinanceWorkbookConflictError('Bill changed or is no longer pending; refresh before approval.');
        const evidence=txt(current.payload.evidenceReference,500);
        if(!evidence)throw new FinanceWorkbookValidationError('Vendor bill evidence reference is required.');
        await this.ensureVendorBillExpenseAccountActive(client,current.payload);
        await this.ensureVendorBillIdentity(client,current.payload,id);
        payload={...current.payload,approvalState:'approved',approvedByUserId:actor.id,approvedBy:actor.name||actor.username,approvedAt:timeNow(),approvalNotes:txt(notes,500)};status='open';
      }else if(type==='petty-cash-voucher'){
        if(current.payload.status!=='pending') throw new FinanceWorkbookConflictError('Only pending petty cash vouchers can be approved.');
        if(!txt(current.payload.evidenceReference,500)||!txt(current.payload.counterpartAccountCode,4))throw new FinanceWorkbookValidationError('Voucher needs supporting evidence and account mapping.');
        if(current.updatedByUserId===actor.id)throw new FinanceWorkbookConflictError('Independent reviewer must not edit the voucher being approved.');
        await this.ensureMovementAccounts(client,current.payload);
        payload={...current.payload,status:'approved',approvedByUserId:actor.id,approvedBy:actor.name||actor.username,approvedAt:timeNow(),approvalNotes:txt(notes,500)}; status='approved';
      } else if(type==='journal-entry'){
        if(current.status==='posted') throw new FinanceWorkbookConflictError('Journal is already posted.');
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
        await this.ensureJournalAccountsActive(client,current.payload);
        await this.ensureInvoiceJournalSource(client,current.payload);
        await this.ensureCanonicalJournalSource(client,current.payload);
        this.journalLinesKey(current.payload.lines);
        if(current.payload.reversalOfJournalId){
          const original=(await client.query("SELECT * FROM finance_workbook_records WHERE record_type='journal-entry' AND id=$1 AND status='posted' AND archived_at IS NULL FOR SHARE",[String(current.payload.reversalOfJournalId)])).rows[0];
          if(!original||current.payload.sourceType||current.projectId!== (original.project_id||undefined)||String(current.payload.date)<String(original.payload.date)||this.journalLinesKey(original.payload.lines.map((l:any)=>({...l,debit:l.credit,credit:l.debit})))!==this.journalLinesKey(current.payload.lines))throw new FinanceWorkbookConflictError('Reversal evidence or original journal no longer matches.');
        }
        const sourceType = String(current.payload.sourceType || '');
        const dependencyType = sourceType === 'invoice-payment'
          ? 'invoice-issued'
          : sourceType === 'vendor-bill-payment'
            ? 'vendor-bill-issued'
            : sourceType === 'expense-payment'
              ? 'expense'
              : '';
        if (dependencyType) {
          const relatedSourceId = String(current.payload.relatedSourceId || '');
          if (!relatedSourceId) {
            throw new FinanceWorkbookValidationError('Source-linked receipt/payment journal is missing its prerequisite source reference.');
          }
          const dependency = await client.query<Row>(
            "SELECT status FROM finance_workbook_records WHERE record_type='journal-entry' AND record_key=$1 AND archived_at IS NULL FOR UPDATE",
            ['source:' + dependencyType + ':' + relatedSourceId]
          );
          if (!dependency.rows[0] || String(dependency.rows[0].status) !== 'posted') {
            throw new FinanceWorkbookConflictError(
              dependencyType === 'invoice-issued'
                ? 'Cannot post this client receipt until the linked invoice-issued journal is posted.'
                : dependencyType === 'expense'
                  ? 'Cannot post this expense payment until the linked expense accrual is posted.'
                  : 'Cannot post this vendor payment until the linked vendor-bill-issued journal is posted.'
            );
          }
        }
        const lines=current.payload.lines as Array<Record<string,unknown>>;
        const debitTotal=fromMinor(lines.reduce((sum,l)=>sum+minorUnits(l.debit),0)),creditTotal=fromMinor(lines.reduce((sum,l)=>sum+minorUnits(l.credit),0));
        payload={...current.payload,lines,debitTotal,creditTotal,exactJournalControl:true,status:'posted',approvedByUserId:actor.id,approvedBy:actor.name||actor.username,postedAt:timeNow(),approvalNotes:txt(notes,500)}; status='posted';
      } else if(type==='monthly-closing'){
        if(current.payload.status==='Done') return current;
        payload={...current.payload,status:'Done',date:String(current.payload.date||financeToday()),approvedByUserId:actor.id,approvedBy:actor.name||actor.username,approvedAt:timeNow(),approvalNotes:txt(notes,500)}; status='Done';
      } else throw new FinanceWorkbookValidationError('This record type does not support approval.');
      const updated=await client.query<Row>('UPDATE finance_workbook_records SET status=$2,payload=$3::jsonb,version=version+1,updated_by_user_id=$4,updated_at=NOW() WHERE id=$1 AND version=$5 RETURNING *',[id,status,JSON.stringify(payload),actor.id,current.version]);
      if(!updated.rows[0]) throw new FinanceWorkbookConflictError('Record changed during approval.');
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(updated.rows[0]);
    });
  }
  async postPettyCashVoucher(id:string,actor:Actor,audit?:AuditEntry,notes=''):Promise<FinanceWorkbookRecord>{
    return withPostgresTransaction(async client=>{
      const found=await client.query<Row>("SELECT * FROM finance_workbook_records WHERE record_type='petty-cash-voucher' AND id=$1 AND archived_at IS NULL FOR UPDATE",[id]);
      if(!found.rows[0]) throw new FinanceWorkbookNotFoundError('Petty cash voucher was not found.');
      const current=mapRow(found.rows[0]);
      await this.ensurePeriodOpen(client,current.periodKey);
      if(current.payload.status!=='approved') throw new FinanceWorkbookConflictError('Only an approved petty cash voucher can be posted.');
      if(!current.createdByUserId||current.createdByUserId===actor.id||!current.payload.approvedByUserId||current.payload.approvedByUserId===current.createdByUserId)throw new FinanceWorkbookConflictError('Voucher requires independent approval and posting.');
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
      const actualDate=String(current.payload.date),amount=minorUnits(current.payload.amount);
      const opening=(await client.query("SELECT id,payload FROM finance_workbook_records WHERE record_type='cash-bank-opening' AND record_key='1100' AND status='active' AND archived_at IS NULL LIMIT 1")).rows[0];
      if(!opening||String(opening.payload.openingDate)>actualDate)throw new FinanceWorkbookConflictError('Approve the petty cash opening balance first.');
      if(current.payload.direction==='out'){
        const snapshot=await this.cashLedgerSnapshot(client,'1100',actualDate);
        const rows=(await client.query("SELECT m.payload FROM finance_workbook_records m WHERE m.record_type='cash-bank-transaction' AND m.status='posted' AND m.archived_at IS NULL AND m.payload->>'date'<=$1 AND ((m.payload->>'accountCode'='1100' AND m.payload->>'direction'='out') OR (m.payload->>'counterpartAccountCode'='1100' AND m.payload->>'direction'='in')) AND NOT EXISTS(SELECT 1 FROM finance_workbook_records j WHERE j.record_type='journal-entry' AND j.status='posted' AND j.archived_at IS NULL AND j.payload->>'sourceType'='cash-bank-transfer' AND j.payload->>'sourceId'=m.id)",[actualDate])).rows;
        const unsettled=(await client.query(`SELECT p->>'amount' AS amount FROM expenses e CROSS JOIN jsonb_array_elements(CASE WHEN jsonb_typeof(e.metadata->'payments')='array' THEN e.metadata->'payments' ELSE '[]'::jsonb END) AS p
          WHERE e.status='posted' AND e.archived_at IS NULL AND e.currency='IDR' AND p->>'date'<=$1 AND p->>'paymentAccountCode'='1100'
          AND NOT EXISTS(SELECT 1 FROM finance_workbook_records j WHERE j.record_type='journal-entry' AND j.status='posted' AND j.archived_at IS NULL AND j.payload->>'sourceType'='expense-payment' AND j.payload->>'sourceId'=left(e.id||':payment:'||(p->>'id'),160))
          UNION ALL SELECT m.payload->>'amount' FROM finance_workbook_records m JOIN finance_workbook_records b ON b.id=m.payload->>'billId' AND b.record_type='vendor-bill'
          WHERE m.record_type='vendor-bill-payment' AND m.status='posted' AND m.archived_at IS NULL AND b.payload->>'currency'='IDR' AND m.payload->>'paidDate'<=$1 AND (m.payload->>'settlementAccountCode'='1100' OR m.payload->>'method'='cash' AND COALESCE(m.payload->>'settlementAccountCode','')='')
          AND NOT EXISTS(SELECT 1 FROM finance_workbook_records j WHERE j.record_type='journal-entry' AND j.status='posted' AND j.archived_at IS NULL AND j.payload->>'sourceType'='vendor-bill-payment' AND j.payload->>'sourceId'=m.id)`,[actualDate])).rows;
        const reserved=rows.reduce((sum:number,r:Row)=>sum+minorUnits(r.payload.amount),0)+unsettled.reduce((sum:number,r:Row)=>sum+minorUnits(r.amount),0);
        if(snapshot.balanceMinor-reserved<amount)throw new FinanceWorkbookConflictError('Insufficient verified petty cash balance after recorded but unposted cash outflows.');
      }
      const movementPayload={date:actualDate,reference:String(current.payload.evidenceReference),description:String(current.payload.description),accountCode:'1100',counterpartAccountCode:String(current.payload.counterpartAccountCode),transactionKind:'manual',direction:String(current.payload.direction),amount:fromMinor(amount),category:'Petty cash voucher',projectId:current.projectId||'',notes:String(current.payload.notes||''),voucherId:id,evidenceReference:String(current.payload.evidenceReference),immutableMovement:true};
      await this.ensureMovementAccounts(client,movementPayload);
      const replay=await this.ensureMovementReference(client,movementPayload);if(replay)throw new FinanceWorkbookConflictError('Voucher movement already recorded.');
      const movementId=uid('cashvoucher');
      await client.query("INSERT INTO finance_workbook_records(id,record_type,record_key,period_key,project_id,status,payload,version,created_by_user_id,updated_by_user_id) VALUES($1,'cash-bank-transaction',$2,$3,$4,'posted',$5::jsonb,1,$6,$6)",[movementId,String(movementPayload.reference).trim().toLowerCase(),current.periodKey,current.projectId||null,JSON.stringify(movementPayload),actor.id]);
      const payload={...current.payload,status:'posted',movementId,postedByUserId:actor.id,postedBy:actor.name||actor.username,postedAt:timeNow(),postingNotes:txt(notes,500)};
      const updated=await client.query<Row>("UPDATE finance_workbook_records SET status='posted',payload=$2::jsonb,version=version+1,updated_by_user_id=$3,updated_at=NOW() WHERE id=$1 AND version=$4 AND archived_at IS NULL RETURNING *",[id,JSON.stringify(payload),actor.id,current.version]);
      if(!updated.rows[0]) throw new FinanceWorkbookConflictError('Petty cash voucher changed during posting.');
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(updated.rows[0]);
    });
  }
  async closePeriod(periodValue:string,actor:Actor,audit?:AuditEntry,sourcePreflight?:()=>Promise<string[]>):Promise<FinanceWorkbookRecord>{
    const period=month(periodValue);
    return withPostgresTransaction(async client=>{
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",['kapitech:finance-period:'+period]);
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('kapitech:cash-ledger',0))");
      if(sourcePreflight){const sourceIssues=await sourcePreflight();if(sourceIssues.length)throw new FinanceWorkbookConflictError('Cannot close '+period+' until source journals are resolved: '+sourceIssues.slice(0,6).join(' · ')+(sourceIssues.length>6?' · and '+(sourceIssues.length-6)+' more.':'.'));}
      const prior=await client.query<Row>("SELECT id FROM finance_workbook_records WHERE record_type='monthly-closing-lock' AND period_key=$1 AND archived_at IS NULL FOR UPDATE",[period]);
      if(prior.rows[0]) throw new FinanceWorkbookConflictError('Finance period is already closed.');
      const rows=await client.query<Row>("SELECT payload FROM finance_workbook_records WHERE record_type='monthly-closing' AND period_key=$1 AND archived_at IS NULL",[period]);
      const byName=new Map(rows.rows.map((r:Row)=>[keyText(obj(r.payload).checklistItem),obj(r.payload)]));
      const required=['all revenue recorded','all expenses recorded','cash & bank reconciled','receivables reviewed','payables reviewed','project margins reviewed','journal balanced','p&l reviewed','cash flow reviewed','balance sheet reviewed','management approval'];
      const open=required.filter(label=>String(byName.get(label)?.status||'')!=='Done'||!String(byName.get(label)?.approvedByUserId||''));
      if(open.length) throw new FinanceWorkbookConflictError('Cannot close '+period+'. Complete: '+open.join(', ')+'.');
      const pending=await client.query("SELECT id FROM expenses WHERE status='draft' AND archived_at IS NULL AND expense_date<=($1||'-01')::date+interval '1 month'-interval '1 day' UNION ALL SELECT id FROM finance_workbook_records WHERE archived_at IS NULL AND period_key<=$1 AND ((record_type IN ('vendor-bill','cash-bank-opening','cash-reconciliation','operational-budget') AND status='pending_review') OR (record_type='petty-cash-voucher' AND status IN ('pending','approved'))) LIMIT 1",[period]);
      if(pending.rows[0])throw new FinanceWorkbookConflictError('Pending source approval remains within or before the closing period.');
      const draftJournals=await client.query<Row>("SELECT id,record_key,payload FROM finance_workbook_records WHERE record_type='journal-entry' AND period_key=$1 AND status='draft' AND archived_at IS NULL",[period]);
      if(draftJournals.rows.length) throw new FinanceWorkbookConflictError('Cannot close '+period+' while '+draftJournals.rows.length+' journal draft(s) remain. Post valid entries or archive rejected drafts after review.');
      const journals=await client.query<Row>("SELECT payload FROM finance_workbook_records WHERE record_type='journal-entry' AND period_key=$1 AND status='posted' AND archived_at IS NULL",[period]);
      for(const row of journals.rows){const p=obj(row.payload);this.journalLinesKey(p.lines);if(minorUnits(p.debitTotal||0)!==minorUnits(p.creditTotal||0))throw new FinanceWorkbookConflictError('Cannot close the period because a posted journal is unbalanced.');}
      const payload={period,closedBy:actor.name||actor.username,closedAt:timeNow(),notes:''};
      const result=await client.query<Row>("INSERT INTO finance_workbook_records (id,record_type,record_key,period_key,status,payload,version,created_by_user_id,updated_by_user_id) VALUES ($1,'monthly-closing-lock',$2,$2,'closed',$3::jsonb,1,$4,$4) RETURNING *",[uid('periodlock'),period,JSON.stringify(payload),actor.id]);
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(result.rows[0]);
    });
  }
  async archive(type:FinanceWorkbookRecordType,id:string,version:number,actor:Actor,audit?:AuditEntry):Promise<FinanceWorkbookRecord>{
    return withPostgresTransaction(async client=>{
      const found=await client.query<Row>('SELECT * FROM finance_workbook_records WHERE record_type=$1 AND id=$2 AND archived_at IS NULL FOR UPDATE',[type,id]);
      if(!found.rows[0]) throw new FinanceWorkbookNotFoundError('Finance workbook record was not found.');
      const current=mapRow(found.rows[0]);
      if(current.version!==version) throw new FinanceWorkbookConflictError('Record changed. Refresh and retry.');
      if(type==='team-fee'&&current.payload.linkedExpenseId)throw new FinanceWorkbookConflictError('Linked team fee requires a controlled adjustment.');
      if(type==='operational-budget'&&current.payload.budgetAmount!==null&&current.payload.budgetAmount!==undefined)throw new FinanceWorkbookConflictError('Effective budget must be revised and reviewed, not archived.');
      if(type==='cash-bank-transaction'&&current.payload.immutableMovement===true||type==='petty-cash-voucher'&&current.status==='posted')throw new FinanceWorkbookConflictError('Recorded cash movement requires a controlled adjustment.');
      if(type==='cash-bank-opening'&&current.status==='active'||type==='cash-reconciliation'&&current.status==='verified')throw new FinanceWorkbookConflictError('Verified cash evidence cannot be archived. Use an approved adjustment or new review.');
      if(type==='vendor-bill-payment'||type==='vendor-bill'&&current.status==='open')throw new FinanceWorkbookConflictError('Approved bills and recorded payments require a controlled adjustment.');
      if(['chart-of-accounts','monthly-closing-lock'].includes(type) || (type==='journal-entry' && current.status==='posted')) throw new FinanceWorkbookConflictError('Posted journals and protected master/control records cannot be deleted; use an approved accounting adjustment.');
      if(type==='vendor-bill'){
        const linked=await client.query<Row>("SELECT id FROM finance_workbook_records WHERE record_type='vendor-bill-payment' AND archived_at IS NULL AND payload->>'billId'=$1 LIMIT 1",[id]);
        if(linked.rows[0]) throw new FinanceWorkbookConflictError('A vendor bill with recorded payments cannot be archived. Record an approved adjustment instead.');
      }
      await this.ensurePeriodOpen(client,current.periodKey);
      const result=await client.query<Row>('UPDATE finance_workbook_records SET archived_at=NOW(),version=version+1,updated_by_user_id=$3,updated_at=NOW() WHERE id=$1 AND version=$2 RETURNING *',[id,version,actor.id]);
      if(!result.rows[0]) throw new FinanceWorkbookConflictError('Record changed. Refresh and retry.');
      if(audit) await postgresAuditLogRepository.appendWithinTransaction(client,audit);
      return mapRow(result.rows[0]);
    });
  }
}
export const postgresFinanceWorkbookRepository = new PostgresFinanceWorkbookRepository();
