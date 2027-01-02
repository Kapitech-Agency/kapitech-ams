import {explicitTaxPercent} from '../../lib/commercialTax';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import {FinanceGuideHeader,FinanceGuideButtons,FinanceStep,useFinanceGuide} from '../../components/admin/finance/FinanceGuide';
import {FinanceInputDraftShelf,useFinanceInputDraft} from '../../components/admin/finance/FinanceInputDraftShelf';
import {isRecordedExpense} from '../../lib/issuedInvoiceMetrics';
import {getAdminSession} from '../../lib/adminAuth';
import { useReferenceCurrency } from '../../components/admin/ReferenceCurrencyControls';
import { appendReferenceEquivalent } from '../../lib/displayExchangeRates';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import { TrendChart } from '../../components/charts/DashboardCharts';
import { DropdownPortal } from '../../components/ui/DropdownPortal';
import { FinanceWorksheetSections } from '../../components/admin/finance/FinanceWorksheetSections';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowDown, Check, CheckCircle2, Copy, BadgeCheck, BarChart3, Clock3, Download, Edit3, Eye, FileText, Hourglass, Plus, Receipt, RefreshCw, Send, MoreHorizontal, ShieldCheck, Trash2, TrendingUp, WalletCards, X } from 'lucide-react';
import { AgencyExpense, AgencyInvoice, InvoiceLineItem, InvoiceStatus, computeInvoiceTotals, computeFinancialMetrics, getMonthlyCashFlowSeries, slugifyFinance } from '../../lib/financeStore';
import { AgencyVendor } from '../../lib/vendorStore';
import { CurrencyCode, CURRENCY_EVENT, getActiveCurrency, setActiveCurrency, formatNativeAmount } from '../../lib/currency';
import { useLanguage } from '../../lib/LanguageContext';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { CustomDatePicker } from '../../components/ui/CustomDatePicker';
import { Drawer } from '../../components/ui/Drawer';
import { Modal } from '../../components/ui/Modal';
import { InvoiceStatusDropdown } from '../../components/ui/InvoiceStatusDropdown';
import { hasAdminPermission } from '../../lib/adminAuth';
import { api,apiRequest } from '../../lib/apiClient';
import { AdminMetricCard, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { AdminDataTableShell, AdminModuleNotice, AdminPanel } from '../../components/admin/AdminModulePrimitives';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { DashboardControl, DashboardFilterGroup } from '../../components/admin/DashboardControls';
import { FinanceRecordSurface } from '../../components/admin/finance/FinanceRecordSurface';
import { ProfileIdentity } from '../../components/admin/ProfileIdentity';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { FINANCE_INVOICE_TEMPLATES, FINANCE_QUOTATION_TEMPLATES, printFinanceDocument } from '../../lib/financeDocumentTemplates';


type SortKey = 'updated' | 'due' | 'oldest' | 'amount_high' | 'amount_low' | 'invoice';
type LedgerPeriod = 'reporting-quarter' | 'all';
type FinanceClient = {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
};
type FinanceProject = {
  id: string;
  name: string;
  clientName?: string;
  clientCompany?: string;
  clientEmail?: string;
  clientId?: string;
};

type FinanceExpense = AgencyExpense & {
  currency?: CurrencyCode;
  projectId?: string;
  status?: string;
  version?: number;
  recordedByUserId?: string;
  evidenceReference?: string;
  reviewReturned?:boolean;
};

type VendorPaymentStatus = 'scheduled' | 'partial' | 'paid' | 'overdue';

type VendorPaymentRecord = {
  id: string;
  slug: string;
  vendor: AgencyVendor;
  contract: AgencyVendor['contracts'][number];
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: VendorPaymentStatus;
};

const vendorPaymentStatusLabel: Record<VendorPaymentStatus, string> = {
  scheduled: 'Scheduled',
  partial: 'Partially paid',
  paid: 'Paid',
  overdue: 'Overdue'
};

const vendorPaymentStatusTone: Record<VendorPaymentStatus, string> = {
  scheduled: 'bg-info/10 text-info border-info/20',
  partial: 'bg-warning/10 text-warning border-warning/20',
  paid: 'bg-success/10 text-success border-success/20',
  overdue: 'bg-danger/10 text-danger border-danger/20'
};

const vendorPaymentFormatDate = (value: string) => {
  if (!value) return 'Not set';
  const parsed = new Date(value + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatFinanceTableDate = (value: string) => {
  if (!value) return 'Not set';
  const parsed = new Date(value + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatQuotationValidity = (value: string) => {
  const days = getDaysUntilDue(value);
  if (days < 0) return Math.abs(days) + ' days expired';
  if (days === 0) return 'Expires today';
  if (days === 1) return 'Expires tomorrow';
  if (days <= 7) return days + ' days left';
  return 'Valid';
};

const vendorPaymentDueDate = (contract: AgencyVendor['contracts'][number]) => {
  if (contract.endDate) return contract.endDate;
  const start = new Date(contract.startDate + 'T00:00:00');
  if (Number.isNaN(start.getTime())) return new Date().toISOString().slice(0, 10);
  start.setDate(start.getDate() + (contract.rateType === 'monthly_retainer' ? 30 : 14));
  return start.toISOString().slice(0, 10);
};

const vendorPaymentExpenseMeta = (expense: FinanceExpense) => {
  const record = expense as FinanceExpense & {
    vendorId?: string;
    vendorContractId?: string;
    vendorPayment?: { vendorId?: string; contractId?: string; contractTitle?: string; reference?: string; notes?: string };
    metadata?: { vendorPayment?: { vendorId?: string; contractId?: string; contractTitle?: string; reference?: string; notes?: string } };
  };
  const structured = record.vendorPayment || record.metadata?.vendorPayment;
  const legacy = expense.description.match(/^\[VENDOR_PAYMENT\]\|([^|]+)\|([^|]+)\|(.*?)(?:\|REF:([^|]*))?(?:\|NOTE:(.*))?$/);
  const vendorId = record.vendorId || structured?.vendorId || legacy?.[1];
  const contractId = record.vendorContractId || structured?.contractId || legacy?.[2];
  if (!vendorId || !contractId) return null;
  return {
    vendorId,
    contractId,
    title: structured?.contractTitle || legacy?.[3] || expense.description,
    reference: structured?.reference || legacy?.[4] || '',
    notes: structured?.notes || legacy?.[5] || ''
  };
};

type ServerMetrics = {
  currency: CurrencyCode;
  totalRevenueCollected: number;
  totalBilled: number;
  totalOutstanding: number;
  totalExpense: number;
  netProfit: number;
  profitMargin: string;
  operatingMargin?: string;
  totalInvoicesCount: number;
  paidCount: number;
  partiallyPaidCount: number;
  overdueCount: number;
  draftCount: number;
};

const createInvoiceNumber = (): string => {
  const bytes = typeof crypto !== 'undefined' && crypto.getRandomValues
    ? crypto.getRandomValues(new Uint32Array(1))[0]
    : Math.floor(Math.random() * 0xffffffff);
  return `INV-KAPI-${new Date().getFullYear()}-${1000 + (bytes % 9000)}`;
};

const getDateInputValue = (offsetDays = 0): string => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const getQuarterRange = (value: string | Date) => {
  const date = value instanceof Date ? new Date(value) : new Date(String(value) + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return null;
  const quarter = Math.floor(date.getMonth() / 3);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return {
    start: new Date(date.getFullYear(), quarter * 3, 1),
    end: new Date(date.getFullYear(), quarter * 3 + 3, 0),
    label: 'Q' + (quarter + 1) + ' ' + date.getFullYear() + ' (' + months[quarter * 3] + '-' + months[quarter * 3 + 2] + ')'
  };
};

const isInQuarter = (value: string, range: ReturnType<typeof getQuarterRange>) => {
  if (!range) return false;
  const date = new Date(value + 'T00:00:00');
  return !Number.isNaN(date.getTime()) && date >= range.start && date <= range.end;
};

const getDaysUntilDue = (value: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(value + 'T00:00:00');
  if (Number.isNaN(due.getTime())) return 9999;
  return Math.ceil((due.getTime() - today.getTime()) / 86400000);
};

const isPastDueInvoice = (invoice: AgencyInvoice) => {
  if (invoice.status === 'paid' || invoice.status === 'cancelled' || invoice.status === 'draft') return false;
  const days = getDaysUntilDue(invoice.dueDate);
  return days < 0;
};

const isDueSoonInvoice = (invoice: AgencyInvoice) => {
  const days = getDaysUntilDue(invoice.dueDate);
  return !isPastDueInvoice(invoice) && invoice.status !== 'paid' && invoice.status !== 'cancelled' && days >= 0 && days <= 7;
};

type FinanceIncomeRow = {
  id: string;
  slug: string;
  invoiceId: string;
  invoiceNumber: string;
  clientCompany: string;
  date: string;
  amount: number;
  currency: CurrencyCode;
  method?: string;
  reference?: string;
};

const isRetainerInvoice = (invoice: AgencyInvoice) =>
  /retainer/i.test(
    [invoice.paymentTerms, invoice.notes, ...invoice.items.map((item) => item.description)]
      .filter(Boolean)
      .join(' ')
  );

const getInvoiceCollectedInRange = (invoice: AgencyInvoice, start: Date, end: Date) => {
  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  if (payments.length) {
    return payments.reduce((sum, payment) => {
      const date = new Date(String(payment.date || '') + 'T00:00:00');
      return !Number.isNaN(date.getTime()) && date >= start && date <= end
        ? sum + (Number(payment.amount) || 0)
        : sum;
    }, 0);
  }

  if (invoice.paidDate) {
    const paidDate = new Date(invoice.paidDate + 'T00:00:00');
    return !Number.isNaN(paidDate.getTime()) && paidDate >= start && paidDate <= end
      ? Number(invoice.amountPaid || invoice.total || 0)
      : 0;
  }

  return 0;
};

const getInvoiceCollectedTotal = (invoice: AgencyInvoice) => {
  const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
  if (payments.length) {
    return payments.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
  }
  return Number(invoice.amountPaid || 0);
};

const getPreviousQuarter = (range: ReturnType<typeof getQuarterRange>) => {
  if (!range) return null;
  return getQuarterRange(new Date(range.start.getFullYear(), range.start.getMonth() - 1, 15));
};

const formatNativeFinanceCardAmount = (amount: number, currency: CurrencyCode) => {
  if (!Number.isFinite(amount)) return '—';
  const prefix = currency === 'USD' ? '$ ' : 'Rp ';
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const millions = amount / 1_000_000;
    return prefix + millions.toLocaleString('en-US', { maximumFractionDigits: 0 }) + 'M';
  }
  if (abs >= 1_000) {
    return prefix + Math.round(amount / 1_000).toLocaleString('en-US') + 'K';
  }
  return prefix + Math.round(amount).toLocaleString('en-US');
};

const emptyLineItem = (): InvoiceLineItem => ({
  id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'line-' + Date.now(),
  description: '',
  quantity: 1,
  unitPrice: 0,
  amount: 0
});

const actionClass = 'inline-flex h-9 min-h-9 items-center justify-center gap-1.5 rounded-control border border-line bg-panel px-3 text-xs font-medium text-muted transition-colors hover:bg-bg hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50';
const primaryClass = 'inline-flex h-9 min-h-9 items-center justify-center gap-1.5 rounded-control bg-accent px-3.5 text-xs font-semibold text-white transition-colors hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50';
const fieldClass = 'h-9 min-h-9 w-full rounded-control border border-line bg-bg px-3 text-xs text-fg outline-none transition-colors placeholder:text-muted focus:border-accent';

const statusLabel: Record<InvoiceStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  partially_paid: 'Partially paid',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled'
};

const statusTone: Record<InvoiceStatus, string> = {
  draft: 'bg-bg text-muted border-line',
  sent: 'bg-info/10 text-info border-info/20',
  partially_paid: 'bg-warning/10 text-warning border-warning/20',
  paid: 'bg-success/10 text-success border-success/20',
  overdue: 'bg-danger/10 text-danger border-danger/20',
  cancelled: 'bg-danger/10 text-danger border-danger/20'
};

type FinanceQuotationStatus = 'draft' | 'review' | 'approved' | 'sent' | 'accepted' | 'rejected';
type PaymentFilter = 'all' | 'unpaid' | 'partial' | 'paid';
type DueFilter = 'all' | 'due_soon' | 'overdue' | 'later';
type QuotationSort = 'newest' | 'oldest' | 'value_high' | 'value_low' | 'valid_until';

type FinanceQuotation = {
  id: string;
  slug: string;
  quotationNumber: string;
  title: string;
  clientName: string;
  clientCompany: string;
  total: number;
  currency: CurrencyCode;
  status: FinanceQuotationStatus;
  validUntil: string;
  createdAt: string;
  owner: string;
  invoiceId?: string;
  clientId?:string;sourceLeadId?:string;workflowVersion:number;workflowCreatedBy?:string;recordedSentReference?:string;customerOutcomeReference?:string;workflowReviewedBy?:string;
  items?: InvoiceLineItem[];
  discountPercent?: number;
  taxPercent?: number;
  paymentTerms?: string;
  notes?: string;
};

const normalizeFinanceQuotationStatus = (value: unknown): FinanceQuotationStatus => {
  switch (String(value || '').trim().toLowerCase()) {
    case 'review':
    case 'internal review':
    case 'internal_review':
      return 'review';
    case 'approved':
      return 'approved';
    case 'sent':
      return 'sent';
    case 'accepted':
      return 'accepted';
    case 'rejected':
      return 'rejected';
    default:
      return 'draft';
  }
};

const normalizeFinanceQuotation = (raw: any): FinanceQuotation => ({
  id: String(raw?.id || ''),
  slug: slugifyFinance(raw?.slug || raw?.quotationNumber || raw?.proposalNumber || ((raw?.clientCompany || raw?.company || 'quotation') + '-' + (raw?.title || raw?.id || 'record'))),
  quotationNumber: String(raw?.proposalNumber || raw?.quotationNumber || ''),
  title: String(raw?.title || 'Untitled quotation'),
  clientName: String(raw?.clientName || raw?.name || ''),
  clientCompany: String(raw?.clientCompany || raw?.company || ''),
  total: Number(raw?.total) || Number(raw?.subtotal) || 0,
  currency: raw?.currency === 'USD' ? 'USD' : 'IDR',
  status: normalizeFinanceQuotationStatus(raw?.status),
  validUntil: String(raw?.validUntil || raw?.validityPeriod || ''),
  createdAt: String(raw?.createdAt || raw?.createdDate || ''),
  owner: String(raw?.owner || 'Finance'),
  invoiceId: raw?.invoiceId || raw?.invoice?.id || undefined,
  clientId:raw?.clientId||'',sourceLeadId:raw?.sourceLeadId||'',workflowVersion:Number(raw?.workflowVersion||0),workflowCreatedBy:raw?.workflowCreatedBy,recordedSentReference:raw?.recordedSentReference,customerOutcomeReference:raw?.customerOutcomeReference,workflowReviewedBy:raw?.workflowReviewedBy,
  items: Array.isArray(raw?.items) ? raw.items.map((item: any, index: number) => ({
    id: String(item?.id || 'quotation-item-' + index),
    slug: slugifyFinance(item?.slug || String(raw?.slug || raw?.quotationNumber || 'quotation') + '-' + String(item?.description || item?.id || index)),
    description: String(item?.description || ''),
    quantity: Number(item?.quantity) || 1,
    unitPrice: Number(item?.unitPrice) || Number(item?.amount) || 0,
    amount: Number(item?.amount) || ((Number(item?.quantity) || 1) * (Number(item?.unitPrice) || 0))
  })) : [],
  discountPercent: Number(raw?.discountPercent) || 0,
  taxPercent: Number(raw?.taxPercent) || 0,
  paymentTerms: String(raw?.paymentTerms || ''),
  notes: String(raw?.notes || '')
});

const StatusBadge = ({ status }: { status: InvoiceStatus }) => (
  <span className={'inline-flex items-center gap-1.5 rounded-badge border px-2 py-1 text-[11px] font-semibold ' + statusTone[status]}>
    {status === 'paid' ? <CheckCircle2 size={12} /> : status === 'overdue' ? <AlertCircle size={12} /> : status === 'partially_paid' ? <WalletCards size={12} /> : status === 'cancelled' ? <X size={12} /> : <FileText size={12} />}
    {statusLabel[status]}
  </span>
);

const quotationStatusTone: Record<FinanceQuotationStatus, string> = {
  draft: 'bg-bg text-muted border-line',
  review: 'bg-warning/10 text-warning border-warning/20',
  approved: 'bg-accent/10 text-accent-text border-accent/20',
  sent: 'bg-info/10 text-info border-info/20',
  accepted: 'bg-success/10 text-success border-success/20',
  rejected: 'bg-danger/10 text-danger border-danger/20'
};

const QuotationStatusBadge = ({ status }: { status: FinanceQuotationStatus }) => {
  const icon = status === 'approved' ? <BadgeCheck size={12} /> : status === 'accepted' ? <CheckCircle2 size={12} /> : status === 'sent' ? <Send size={12} /> : status === 'review' ? <Clock3 size={12} /> : status === 'rejected' ? <AlertCircle size={12} /> : <FileText size={12} />;
  const label: Record<FinanceQuotationStatus, string> = {
    draft: 'Draft',
    review: 'Internal Review',
    approved: 'Approved',
    sent: 'Sent',
    accepted: 'Accepted',
    rejected: 'Rejected'
  };
  return (
    <span className={'inline-flex items-center gap-1.5 rounded-badge border px-2 py-1 text-[11px] font-semibold ' + quotationStatusTone[status]}>
      {icon}
      {label[status]}
    </span>
  );
};

const EmptyState = ({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) => <DashboardEmptyState icon={<Receipt size={18} />} eyebrow="Finance" title={title} description={description} action={action} />;

type FinanceChartPoint = {
  label: string;
  inflow: number;
  outflow: number;
  net: number;
  retainerTarget: number;
};


const FinanceCashFlowChart: React.FC<{
  data: FinanceChartPoint[];
  currency: CurrencyCode;
  ariaLabel: string;
}> = ({ data, currency, ariaLabel }) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  if (!data.length) return null;
  const width = 760, height = 340, left = 64, right = 18, top = 20, bottom = 42;
  const innerWidth = width - left - right, innerHeight = height - top - bottom;
  const values = data.flatMap((point) => [point.inflow, point.outflow, point.net]);
  const minValue = Math.min(0, ...values);
  const maxValue = Math.max(1, ...values);
  const range = Math.max(1, maxValue - minValue);
  const x = (index: number) => left + (data.length === 1 ? innerWidth / 2 : (index / (data.length - 1)) * innerWidth);
  const y = (value: number) => top + ((maxValue - value) / range) * innerHeight;

  const buildSmoothPath = (key: 'inflow' | 'outflow' | 'net') => {
    const points = data.map((point, index) => ({ x: x(index), y: y(point[key]) }));
    if (!points.length) return '';
    if (points.length === 1) return 'M ' + points[0].x + ' ' + points[0].y;

    const slopes = points.slice(0, -1).map((point, index) => {
      const next = points[index + 1];
      const dx = next.x - point.x;
      return dx === 0 ? 0 : (next.y - point.y) / dx;
    });

    const tangents = points.map((_point, index) => {
      if (index === 0) return slopes[0];
      if (index === points.length - 1) return slopes[slopes.length - 1];

      const previous = slopes[index - 1];
      const next = slopes[index];
      if (previous === 0 || next === 0 || previous * next <= 0) return 0;

      const dxPrevious = points[index].x - points[index - 1].x;
      const dxNext = points[index + 1].x - points[index].x;
      return ((dxPrevious + dxNext) / ((dxPrevious / previous) + (dxNext / next)));
    });

    let path = 'M ' + points[0].x + ' ' + points[0].y;
    for (let index = 0; index < points.length - 1; index += 1) {
      const current = points[index];
      const next = points[index + 1];
      const dx = next.x - current.x;
      const controlOneX = current.x + dx / 3;
      const controlTwoX = next.x - dx / 3;
      const controlOneY = current.y + tangents[index] * dx / 3;
      const controlTwoY = next.y - tangents[index + 1] * dx / 3;
      path += ' C ' + controlOneX + ' ' + controlOneY + ', ' + controlTwoX + ' ' + controlTwoY + ', ' + next.x + ' ' + next.y;
    }
    return path;
  };

  const line = (key: 'inflow' | 'outflow' | 'net') => buildSmoothPath(key);
  const area = (key: 'inflow' | 'net') => {
    const linePath = buildSmoothPath(key);
    if (!linePath) return '';
    const firstX = x(0);
    const lastX = x(data.length - 1);
    const zeroY = y(0);
    return linePath + ' L ' + lastX + ' ' + zeroY + ' L ' + firstX + ' ' + zeroY + ' Z';
  };

  const pickIndexFromPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const relativeX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    const svgX = relativeX * width;
    const rawIndex = data.length <= 1 ? 0 : ((svgX - left) / innerWidth) * (data.length - 1);
    const nextIndex = Math.max(0, Math.min(data.length - 1, Math.round(rawIndex)));
    setActiveIndex(nextIndex);
  };
  const latest = data[data.length - 1];
  const collected = data.reduce((sum, point) => sum + point.inflow, 0);
  const burn = data.reduce((sum, point) => sum + point.outflow, 0);
  const net = collected - burn;
  const coverage = latest.outflow > 0 ? (latest.inflow / latest.outflow) * 100 : null;
  const tooltipLeft = activeIndex === null ? 50 : Math.max(14, Math.min(86, (x(activeIndex) / width) * 100));
  return (
    <div className="min-w-0" role="img" aria-label={ariaLabel}>
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'Cash collected', value: latest.inflow, tone: 'text-success' },
          { label: 'Operating burn', value: latest.outflow, tone: 'text-series-3' },
          { label: 'Net cash', value: latest.net, tone: latest.net >= 0 ? 'text-success' : 'text-danger' }
        ].map((item) => (
          <div key={item.label} className="rounded-control border border-line bg-bg px-3 py-2.5">
            <p className="truncate text-[10px] font-medium text-muted">{item.label}</p>
            <p className={'mt-1 truncate text-sm font-semibold tabular-nums ' + item.tone}>{formatNativeAmount(item.value, currency, true)}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-card border border-line/80 bg-bg/30 p-2 sm:p-3">
        <div className="relative h-[clamp(270px,34vw,380px)] w-full">
          <svg viewBox={'0 0 ' + width + ' ' + height} className={'h-full w-full ' + (dragging ? 'cursor-grabbing' : 'cursor-crosshair')} preserveAspectRatio="none"
            onPointerDown={(event) => {
              setDragging(true);
              event.currentTarget.setPointerCapture(event.pointerId);
              pickIndexFromPointer(event);
            }}
            onPointerMove={(event) => {
              if (dragging || event.pointerType === 'mouse') pickIndexFromPointer(event);
            }}
            onPointerUp={(event) => {
              setDragging(false);
              if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => setDragging(false)}
            onPointerLeave={() => {
              if (!dragging) setActiveIndex(null);
            }}>
            <defs>
              <linearGradient id="finance-inflow-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--series-1)" stopOpacity="0.18"/><stop offset="100%" stopColor="var(--series-1)" stopOpacity="0"/></linearGradient>
              <linearGradient id="finance-net-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--success)" stopOpacity="0.14"/><stop offset="100%" stopColor="var(--success)" stopOpacity="0"/></linearGradient>
            </defs>
            {[0, .25, .5, .75, 1].map((ratio) => <g key={ratio}><line x1={left} x2={width - right} y1={top + ratio * innerHeight} y2={top + ratio * innerHeight} stroke="var(--line)" strokeWidth="1"/><text x={left - 8} y={top + ratio * innerHeight + 4} textAnchor="end" fontSize="9" fill="var(--muted)">{formatNativeAmount(maxValue - ratio * range, currency, true)}</text></g>)}
            <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeWidth="1.4" strokeDasharray="4 4"/>
            <path d={area('inflow')} fill="url(#finance-inflow-fill)"/>
            <path d={area('net')} fill="url(#finance-net-fill)"/>
            <path d={line('inflow')} fill="none" stroke="var(--series-1)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
            <path d={line('outflow')} fill="none" stroke="var(--series-3)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
            <path d={line('net')} fill="none" stroke="var(--success)" strokeWidth="2.2" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round"/>
            {data.map((point, index) => <g key={point.label} onMouseEnter={() => setActiveIndex(index)} onFocus={() => setActiveIndex(index)} tabIndex={0} aria-label={`${point.label}: collected ${formatNativeAmount(point.inflow, currency, true)}, operating burn ${formatNativeAmount(point.outflow, currency, true)}, net ${formatNativeAmount(point.net, currency, true)}`}><line x1={x(index)} x2={x(index)} y1={top} y2={top + innerHeight} stroke={activeIndex === index ? 'var(--series-4)' : 'transparent'} strokeDasharray="4 4"/><circle cx={x(index)} cy={y(point.inflow)} r={activeIndex === index ? 4.8 : 3} fill="var(--series-1)"/><circle cx={x(index)} cy={y(point.outflow)} r={activeIndex === index ? 4.4 : 2.5} fill="var(--series-3)"/><circle cx={x(index)} cy={y(point.net)} r={activeIndex === index ? 4.4 : 2.5} fill="var(--success)"/></g>)}
          </svg>
          {activeIndex !== null && data[activeIndex] && <div className="pointer-events-none absolute top-3 z-10 w-[210px] -translate-x-1/2 rounded-control border border-line bg-panel px-3 py-2.5 text-[11px]" style={{ left: tooltipLeft + '%' }}><p className="font-semibold text-fg">{data[activeIndex].label}</p><div className="mt-2 space-y-1.5 text-muted"><div className="flex justify-between gap-3"><span>Collected</span><span className="tabular-nums text-success">{formatNativeAmount(data[activeIndex].inflow, currency, true)}</span></div><div className="flex justify-between gap-3"><span>Operating burn</span><span className="tabular-nums text-fg">{formatNativeAmount(data[activeIndex].outflow, currency, true)}</span></div><div className="flex justify-between gap-3"><span>Net cash</span><span className={'tabular-nums ' + (data[activeIndex].net >= 0 ? 'text-success' : 'text-danger')}>{formatNativeAmount(data[activeIndex].net, currency, true)}</span></div></div></div>}
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(68px,1fr))] gap-2 border-t border-line pt-2 text-[10px] tabular-nums text-muted">{data.map((point) => <span key={point.label} className="truncate text-center">{point.label}</span>)}</div>
      </div>
      <div className="mt-3 flex flex-col gap-2 text-[10px] text-muted sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-x-4 gap-y-1.5"><span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-accent"/>Cash collected</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-series-3"/>Operating burn</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-4 rounded-full bg-success"/>Net cash</span></div>
        <span className="tabular-nums text-fg">6-month net {formatNativeAmount(net, currency, true)} · {coverage === null ? '—' : coverage.toFixed(0) + '%'} coverage latest</span>
      </div>
      <p className="mt-2 text-[10px] leading-4 text-muted">Collected = actual payments received. Burn = recorded expenses. Net cash = collected minus burn.</p>
    </div>
  );
};
const FinanceMetricCard: React.FC<React.ComponentProps<typeof AdminMetricCard>> = (props) => <AdminMetricCard {...props} valueLayout="stacked" />;

type EmbeddedFinanceView = 'invoices' | 'receivables' | 'income-expenses' | 'vendor-payments' | 'quotations';
type AdminInvoicingProps = {
  /** Reuse the existing transactional invoice/expense flows from a Finance worksheet. */
  embeddedView: EmbeddedFinanceView;
  /** Lock the embedded transaction ledger to one worksheet workflow. */
  embeddedIncomeExpenseMode?: 'income' | 'expenses';
  headerCreateAction?: boolean;
};
export const AdminInvoicing: React.FC<AdminInvoicingProps> = ({ embeddedView, embeddedIncomeExpenseMode, headerCreateAction = false }) => {
  const reference = useReferenceCurrency();
  const formatFinanceCardAmount = (amount: number, currency: CurrencyCode) => {
    const native = formatNativeFinanceCardAmount(amount,currency);
    return embeddedView ? appendReferenceEquivalent(native,amount,currency,reference.currency,reference.snapshot) : native;
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedClientId = String(searchParams.get('clientId') || '').trim();
  const hasClientContextParameter = searchParams.has('clientId');
  const requestedInvoiceAction = searchParams.get('action');
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled } = useReportingPeriod();
  const { language } = useLanguage();
  const isProposalWorkspace = embeddedView === 'quotations';
  const canManageInvoices = hasAdminPermission('canManageInvoices');
  const canManageProposals = getAdminSession()?.user.accessLevel!=='Admin' && (hasAdminPermission('canManageCrm') || canManageInvoices);
  const canApproveProposals = getAdminSession()?.user.financeApprovalOwner===true;
  const canViewFinancials = hasAdminPermission('canViewFinancials') || (isProposalWorkspace && canManageProposals);
  const canCreateInvoice = canManageInvoices;
  const canDeleteInvoice = canManageInvoices;

  const billingWorkspace = ['quotations', 'invoices', 'receivables'].includes(embeddedView);
  const expenseWorkspace = embeddedView === 'income-expenses' && embeddedIncomeExpenseMode === 'expenses';
  const supplierPaymentWorkspace = embeddedView === 'vendor-payments';
  const localRecordCurrency = billingWorkspace || expenseWorkspace || supplierPaymentWorkspace;
  const recordCurrencyKey = billingWorkspace ? 'ams-billing-record-currency' : 'ams-expense-record-currency';
  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    if (!localRecordCurrency) return getActiveCurrency();
    try { return sessionStorage.getItem(recordCurrencyKey) === 'USD' ? 'USD' : 'IDR'; }
    catch { return 'IDR'; }
  });
  const selectBillingRecordCurrency = (value: string) => {
    const next = value === 'USD' ? 'USD' : 'IDR';
    if (next !== currency && isProposalWorkspace) setQuotations([]);
    setCurrency(next);
    try { sessionStorage.setItem(recordCurrencyKey, next); } catch { /* UI preference only */ }
  };
  const embedded = true;
  const embeddedReceivablesOnly = embeddedView === 'receivables';
  const clientContextId = embeddedReceivablesOnly ? requestedClientId : '';

  useEffect(() => {
    if (!embeddedReceivablesOnly || !hasClientContextParameter || requestedClientId) return;
    const next = new URLSearchParams(searchParams);
    next.delete('clientId');
    setSearchParams(next, { replace: true });
  }, [embeddedReceivablesOnly, hasClientContextParameter, requestedClientId, searchParams, setSearchParams]);

  const clearClientContext = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('clientId');
    setSearchParams(next, { replace: true });
  };

  const financeView: string = useMemo(
    () => embeddedView === 'receivables' ? 'invoices' : embeddedView,
    [embeddedView]
  );
  const [invoices, setInvoices] = useState<AgencyInvoice[]>([]);
  const [expenses, setExpenses] = useState<FinanceExpense[]>([]);
  const [clients, setClients] = useState<FinanceClient[]>([]);
  const [projects, setProjects] = useState<FinanceProject[]>([]);
  const [vendors, setVendors] = useState<AgencyVendor[]>([]);
  const [serverMetrics, setServerMetrics] = useState<ServerMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const invoiceSourceUnavailable = sourceErrors.some((message) => message.startsWith('Invoices:'));
  const expenseSourceUnavailable = sourceErrors.some((message) => message.startsWith('Expenses:'));
  const vendorSourceUnavailable = sourceErrors.some((message) => message.startsWith('Vendors:'));
  const invoiceSourceBlocked = loading || refreshing || invoiceSourceUnavailable;
  const expenseSourceBlocked = loading || refreshing || expenseSourceUnavailable;
  const vendorSourceBlocked = loading || refreshing || vendorSourceUnavailable;
  const sourceUnavailableMessage = (label: string) => loading || refreshing
    ? (language === 'id' ? 'Data Finance sedang dimuat ulang. Tunggu hingga selesai sebelum melanjutkan.' : 'Finance data is refreshing. Wait until it finishes before continuing.')
    : language === 'id'
      ? `Sumber data ${label} belum berhasil dimuat. Muat ulang sebelum melanjutkan.`
      : `${label} data could not be loaded. Refresh before continuing.`;
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null);
  const noticeTimerRef = React.useRef<number | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState<SortKey>('updated');
  const [ledgerPeriod, setLedgerPeriod] = useState<LedgerPeriod>(embeddedView ? 'all' : 'reporting-quarter');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [dueFilter, setDueFilter] = useState<DueFilter>('all');
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [columnVisibility, setColumnVisibility] = useState<Record<string, boolean>>({
    client: true,
    timeline: true,
    billing: true,
    status: true,
    actions: true
  });
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseTypeFilter, setExpenseTypeFilter] = useState('all');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('all');
  const [expensePeriodFilter, setExpensePeriodFilter] = useState<'all' | '30d' | '90d' | 'ytd'>('all');
  const [expenseDetail, setExpenseDetail] = useState<FinanceExpense | null>(null);
  const [expensePaymentDrawer, setExpensePaymentDrawer] = useState<FinanceExpense | null>(null);
  const [savingExpensePayment, setSavingExpensePayment] = useState(false);
  const [expenseSettlementAmount, setExpenseSettlementAmount] = useState(0);
  const [expenseSettlementDate, setExpenseSettlementDate] = useState(getDateInputValue());
  const [expenseSettlementMethod, setExpenseSettlementMethod] = useState<'bank_transfer' | 'credit_card' | 'cash' | 'other'>('bank_transfer');
  const [expenseSettlementAccount, setExpenseSettlementAccount] = useState<'1000' | '1100' | '1200'>('1000');
  const [expenseSettlementReference, setExpenseSettlementReference] = useState('');
  const [expenseSettlementNotes, setExpenseSettlementNotes] = useState('');
  const [expenseSettlementId, setExpenseSettlementId] = useState('');
  const [expenseSort, setExpenseSort] = useState<'date_desc' | 'date_asc' | 'amount_high' | 'amount_low'>('date_desc');
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicePageSize, setInvoicePageSize] = useState(10);
  const [expensePage, setExpensePage] = useState(1);
  const [expensePageSize, setExpensePageSize] = useState(10);

  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const createInvoiceActionHandled = React.useRef(false);
  const [invoiceTemplateKey, setInvoiceTemplateKey] = useState('blank');
  const [editingInvoice, setEditingInvoice] = useState<AgencyInvoice | null>(null);
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [invoiceCurrency, setInvoiceCurrency] = useState<CurrencyCode>(currency);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceLineItem[]>([emptyLineItem()]);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [taxPercent, setTaxPercent] = useState<number|null>(null);
  const [invoiceStatus, setInvoiceStatus] = useState<InvoiceStatus>('draft');
  const [issueDate, setIssueDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [savingExpense, setSavingExpense] = useState(false);
  const [expenseType, setExpenseType] = useState<'OpEx' | 'CapEx' | 'Rentals'>('OpEx');
  const [expenseCategory, setExpenseCategory] = useState<AgencyExpense['category']>('Software & Cloud');
  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseAmount, setExpenseAmount] = useState(0);
  const [expenseDate, setExpenseDate] = useState(getDateInputValue());
  const [expenseProjectId, setExpenseProjectId] = useState('');
  const [expenseRecurringInterval, setExpenseRecurringInterval] = useState<AgencyExpense['recurringInterval']>('none');
  const [expenseReceiptUrl, setExpenseReceiptUrl] = useState('');
  const [expenseIdempotencyKey, setExpenseIdempotencyKey] = useState('');
  const invoiceGuide=useFinanceGuide(invoiceModalOpen,editingInvoice?.id||'new');
  const expenseGuide=useFinanceGuide(expenseModalOpen);
  const invoiceGuideSteps=['Invoice & client','Billable scope','Review terms'];
  const expenseGuideSteps=['Expense details','Review & submit'];
  const invoiceInputDraft=useFinanceInputDraft(invoiceModalOpen,'invoice',Boolean(editingInvoice));
  const expenseInputDraft=useFinanceInputDraft(expenseModalOpen,'expense',false);
  const rawInvoiceInput=()=>({invoiceNumber,clientId,clientName,clientCompany,clientEmail,clientPhone,projectId,items:invoiceItems,discountPercent,taxPercent,currency:invoiceCurrency,status:'draft',issueDate,dueDate,paymentTerms,notes:invoiceNotes});
  const rawExpenseInput=()=>({type:expenseType,category:expenseCategory,description:expenseDescription,amount:expenseAmount,date:expenseDate,projectId:expenseProjectId,currency,recurringInterval:expenseRecurringInterval,receiptUrl:expenseReceiptUrl,paymentStatus:'unpaid',idempotencyKey:expenseIdempotencyKey});
  const restoreInvoiceInput=(p:Record<string,any>)=>{setInvoiceNumber(String(p.invoiceNumber||''));setClientId(String(p.clientId||''));setClientName(String(p.clientName||''));setClientCompany(String(p.clientCompany||''));setClientEmail(String(p.clientEmail||''));setClientPhone(String(p.clientPhone||''));setProjectId(String(p.projectId||''));setInvoiceCurrency(p.currency==='USD'?'USD':'IDR');setInvoiceItems(Array.isArray(p.items)&&p.items.length?p.items:[emptyLineItem()]);setDiscountPercent(Number(p.discountPercent)||0);setTaxPercent(explicitTaxPercent(p.taxPercent));setInvoiceStatus('draft');setIssueDate(String(p.issueDate||''));setDueDate(String(p.dueDate||''));setPaymentTerms(String(p.paymentTerms||''));setInvoiceNotes(String(p.notes||''));setInvoiceDirty(false);};
  const restoreExpenseInput=(p:Record<string,any>)=>{setExpenseType(['OpEx','CapEx','Rentals'].includes(p.type)?p.type:'OpEx');setExpenseCategory(p.category||'Software & Cloud');setExpenseDescription(String(p.description||''));setExpenseAmount(Number(p.amount)||0);setExpenseDate(String(p.date||getDateInputValue()));setExpenseProjectId(String(p.projectId||''));setCurrency(p.currency==='USD'?'USD':'IDR');setExpenseRecurringInterval(p.recurringInterval||'none');setExpenseReceiptUrl(String(p.receiptUrl||''));setExpenseIdempotencyKey(String(p.idempotencyKey||''));setExpenseDirty(false);};


  const [paymentInvoice, setPaymentInvoice] = useState<AgencyInvoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'credit_card' | 'cash' | 'other'>('bank_transfer');
  const [paymentSettlementAccount, setPaymentSettlementAccount] = useState<'1000' | '1010' | '1100' | '1200'>('1000');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(getDateInputValue());
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);
  const paymentGuide=useFinanceGuide(Boolean(paymentInvoice),paymentInvoice?.id||'');
  const expensePaymentGuide=useFinanceGuide(Boolean(expensePaymentDrawer),expensePaymentDrawer?.id||'');
  const settlementGuideSteps=['Payment evidence','Review & record'];
  const [updatingInvoiceId, setUpdatingInvoiceId] = useState<string | null>(null);

  const [detailInvoice, setDetailInvoice] = useState<AgencyInvoice | null>(null);
  const [reminderInvoice, setReminderInvoice] = useState<AgencyInvoice | null>(null);
  const [dunningOpen, setDunningOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ type: 'invoice' | 'expense'; id: string; label: string } | null>(null);
  const [confirmingAction, setConfirmingAction] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState<'invoice' | 'expense' | 'payment' | 'quotation' | null>(null);
  const [pendingPaymentInvoice, setPendingPaymentInvoice] = useState<AgencyInvoice | null>(null);
  const [invoiceDirty, setInvoiceDirty] = useState(false);
  const [expenseDirty, setExpenseDirty] = useState(false);
  const [paymentDirty, setPaymentDirty] = useState(false);
  const loadRequestId = React.useRef(0);

  const [incomeExpenseMode, setIncomeExpenseMode] = useState<'income' | 'expenses'>(embeddedIncomeExpenseMode || 'income');
  const [incomeSearch, setIncomeSearch] = useState('');
  const [incomePage, setIncomePage] = useState(1);
  const [incomePageSize, setIncomePageSize] = useState(10);
  const [quotationPage, setQuotationPage] = useState(1);
  const [quotationPageSize, setQuotationPageSize] = useState(10);
  const [vendorPaymentPage, setVendorPaymentPage] = useState(1);
  const [vendorPaymentPageSize, setVendorPaymentPageSize] = useState(10);
  const [retainerPage, setRetainerPage] = useState(1);
  const [retainerPageSize, setRetainerPageSize] = useState(10);
  const [quotations, setQuotations] = useState<FinanceQuotation[]>([]);
  const [quotationLoading, setQuotationLoading] = useState(true);
  const [quotationError, setQuotationError] = useState<string | null>(null);
  const [quotationSearch, setQuotationSearch] = useState('');
  const [quotationStatusFilter, setQuotationStatusFilter] = useState<'all' | FinanceQuotationStatus>('all');
  const [quotationSort, setQuotationSort] = useState<QuotationSort>('newest');
  const [quotationActionMenu, setQuotationActionMenu] = useState<string | null>(null);
  const quotationActionAnchor = React.useRef<HTMLElement | null>(null);
  const quotationRequestId = React.useRef(0);
  const quotationRequestPending = React.useRef(false);
  const [quotationModalOpen, setQuotationModalOpen] = useState(false);
  const [quotationTemplateKey, setQuotationTemplateKey] = useState('blank');
  const [quotationDetail, setQuotationDetail] = useState<FinanceQuotation | null>(null);
  const [editingQuotation, setEditingQuotation] = useState<FinanceQuotation | null>(null);
  const [quotationSaving, setQuotationSaving] = useState(false);
  const [quotationDirty, setQuotationDirty] = useState(false);
  const [quotationTitle, setQuotationTitle] = useState('');
  const [quotationClientName, setQuotationClientName] = useState('');
  const [quotationClientId,setQuotationClientId]=useState('');
  const [quotationSourceLeadId,setQuotationSourceLeadId]=useState('');
  const [quotationEvidence,setQuotationEvidence]=useState('');
  useEffect(()=>{setQuotationEvidence('');},[quotationDetail?.id]);
  const quotationRequestKey=React.useRef('');
  const [quotationClientCompany, setQuotationClientCompany] = useState('');
  const [quotationCurrency, setQuotationCurrency] = useState<CurrencyCode>(currency);
  const [quotationItems, setQuotationItems] = useState<InvoiceLineItem[]>([emptyLineItem()]);
  const [quotationDiscountPercent, setQuotationDiscountPercent] = useState(0);
  const [quotationTaxPercent, setQuotationTaxPercent] = useState<number|null>(null);
  const [quotationValidUntil, setQuotationValidUntil] = useState(getDateInputValue(30));
  const [quotationPaymentTerms, setQuotationPaymentTerms] = useState('Bank Transfer Net 14');
  const [quotationNotes, setQuotationNotes] = useState('');
  const [quotationStatus, setQuotationStatus] = useState<FinanceQuotationStatus>('draft');

  const [vendorPaymentSearch, setVendorPaymentSearch] = useState('');
  const [vendorPaymentStatusFilter, setVendorPaymentStatusFilter] = useState<VendorPaymentStatus | 'all'>('all');
  const [vendorPaymentVendorFilter, setVendorPaymentVendorFilter] = useState('all');
  const [vendorPaymentSort, setVendorPaymentSort] = useState<'due_asc' | 'due_desc' | 'amount_high' | 'amount_low'>('due_asc');
  const [vendorPaymentModalOpen, setVendorPaymentModalOpen] = useState(false);
  const [vendorPaymentDetail, setVendorPaymentDetail] = useState<VendorPaymentRecord | null>(null);
  const [vendorPaymentVendorId, setVendorPaymentVendorId] = useState('');
  const [vendorPaymentContractId, setVendorPaymentContractId] = useState('');
  const [vendorPaymentAmount, setVendorPaymentAmount] = useState(0);
  const [vendorPaymentDate, setVendorPaymentDate] = useState(getDateInputValue());
  const [vendorPaymentReference, setVendorPaymentReference] = useState('');
  const [vendorPaymentNotes, setVendorPaymentNotes] = useState('');
  const [savingVendorPayment, setSavingVendorPayment] = useState(false);
  const vendorPaymentGuide=useFinanceGuide(vendorPaymentModalOpen);
  const [vendorPaymentIdempotencyKey, setVendorPaymentIdempotencyKey] = useState('');

  const dismissNotice = () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  };

  const showNotice = (tone: 'success' | 'danger', message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice({ tone, message });
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 3500);
  };

  useEffect(() => () => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
  }, []);

  const loadData = async (silent = false) => {
    const requestId = ++loadRequestId.current;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [invoiceRes, expenseRes, metricsRes, clientRes, projectRes, vendorRes] = await Promise.all([
        api.finance.getInvoices(),
        api.finance.getExpenses(),
        api.finance.getMetrics(currency),
        api.clients.getAll(),
        api.projects.getAll(),
        api.vendors.getAll()
      ]);

      const invoiceSourceAvailable = invoiceRes.success && Array.isArray(invoiceRes.data?.invoices);
      const expenseSourceAvailable = expenseRes.success && Array.isArray(expenseRes.data?.expenses);
      const metricsSourceAvailable = metricsRes.success && Boolean(metricsRes.data?.metrics);
      const clientsSourceAvailable = clientRes.success && Array.isArray(clientRes.data?.clients);
      const projectsSourceAvailable = projectRes.success && Array.isArray(projectRes.data?.projects);
      const vendorsSourceAvailable = vendorRes.success && Array.isArray(vendorRes.data?.vendors);

      const apiInvoices = invoiceSourceAvailable ? invoiceRes.data!.invoices as AgencyInvoice[] : [];
      const apiExpenses = expenseSourceAvailable ? expenseRes.data!.expenses as FinanceExpense[] : [];

      // A failed source is not an authoritative empty result. Keep its last successful
      // records visible while the source-level warning tells the operator to retry.
      const nextInvoices = invoiceSourceAvailable ? apiInvoices : invoices;
      const nextExpenses = expenseSourceAvailable ? apiExpenses : expenses;

      if (requestId !== loadRequestId.current) return;

      const sourceFailures = [
        !invoiceSourceAvailable ? `Invoices: ${invoiceRes.error || 'The source returned an unexpected response.'}` : null,
        !expenseSourceAvailable ? `Expenses: ${expenseRes.error || 'The source returned an unexpected response.'}` : null,
        !metricsSourceAvailable ? `Financial metrics: ${metricsRes.error || 'The source returned an unexpected response.'}` : null,
        !clientsSourceAvailable ? `Clients: ${clientRes.error || 'The source returned an unexpected response.'}` : null,
        !projectsSourceAvailable ? `Projects: ${projectRes.error || 'The source returned an unexpected response.'}` : null,
        !vendorsSourceAvailable ? `Vendors: ${vendorRes.error || 'The source returned an unexpected response.'}` : null,
      ].filter((message): message is string => Boolean(message));
      setSourceErrors(sourceFailures);
      setError(sourceFailures.length
        ? `Some Finance data sources could not be loaded. Displayed records and totals may be incomplete. ${sourceFailures.join(' ')} Retry before relying on these values.`
        : null);

      setInvoices(nextInvoices);
      setExpenses(nextExpenses);

      if (!metricsSourceAvailable && invoiceSourceAvailable && expenseSourceAvailable) {
        const currencyScopedInvoices=nextInvoices.filter(invoice=>invoice.currency===currency);
        const currencyScopedExpenses=nextExpenses.filter(expense=>(expense.currency||'IDR')===currency);
        const derived = computeFinancialMetrics(currencyScopedInvoices, currencyScopedExpenses);
        setServerMetrics({
          currency,
          totalRevenueCollected: derived.totalPaidRevenue,
          totalBilled: derived.totalBilled,
          totalOutstanding: derived.totalOutstanding,
          totalExpense: derived.totalExpenses,
          netProfit: derived.netOperatingProfit,
          profitMargin: String(derived.netMarginPercent),
          operatingMargin: String(derived.netMarginPercent),
          totalInvoicesCount: derived.totalInvoicesCount,
          paidCount: derived.paidCount,
          partiallyPaidCount: derived.partiallyPaidCount,
          overdueCount: derived.overdueCount,
          draftCount: currencyScopedInvoices.filter((invoice) => invoice.status === 'draft').length
        });
      } else if (metricsRes.success && metricsRes.data?.metrics) {
        setServerMetrics(metricsRes.data.metrics as ServerMetrics);
      }

      if (clientsSourceAvailable) {
        setClients(clientRes.data!.clients as FinanceClient[]);
      }
      if (projectsSourceAvailable) {
        setProjects(projectRes.data!.projects as FinanceProject[]);
      }
      if (vendorsSourceAvailable) {
        const serverVendors = vendorRes.data!.vendors as AgencyVendor[];
        setVendors(serverVendors);
      }
    } catch (err) {
      if (requestId === loadRequestId.current) {
        const message = err instanceof Error ? err.message : 'Financial data is temporarily unavailable.';
        setSourceErrors([
          `Invoices: ${message}`,
          `Expenses: ${message}`,
          `Financial metrics: ${message}`,
          `Clients: ${message}`,
          `Projects: ${message}`,
          `Vendors: ${message}`
        ]);
        setError(message);
      }
    } finally {
      if (requestId === loadRequestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const isUnknownFinanceMutationOutcome = (response: { success: boolean; status?: number }) =>
    !response.success && (response.status === undefined || response.status >= 500);

  const loadQuotations = async (quiet = false) => {
    if (quiet && quotationRequestPending.current) return;
    const requestId = ++quotationRequestId.current;
    quotationRequestPending.current = true;
    if (!quiet) setQuotationLoading(true);
    try {
      const result = await api.proposals.getAll();
      if (requestId !== quotationRequestId.current) return;
      if (!result.success || !Array.isArray(result.data?.proposals)) {
        setQuotationError(result.error || 'Quotation records could not be loaded. Previously loaded quotations are kept.');
        return;
      }
      const normalizedQuotations = result.data.proposals
        .map(normalizeFinanceQuotation)
        .filter((quotation) => quotation.currency === currency);
      setQuotationError(null);
      setQuotations(normalizedQuotations);
      setQuotationDetail(current => current ? normalizedQuotations.find(item => item.id === current.id) || null : null);
    } catch (error) {
      if (requestId === quotationRequestId.current) setQuotationError((error instanceof Error ? error.message : 'Quotation records could not be loaded.') + ' Previously loaded quotations are kept.');
    } finally {
      if (requestId === quotationRequestId.current) { quotationRequestPending.current = false; setQuotationLoading(false); }
    }
  };

  useEffect(() => {
    if (isProposalWorkspace || !canViewFinancials) {
      setLoading(false);
      return;
    }
    void loadData();
  }, [canViewFinancials, currency, isProposalWorkspace]);

  useEffect(() => {
    void loadQuotations();
  }, [currency]);

  useEffect(() => {
    if (localRecordCurrency) return;
    const handleCurrencyChange = (event: Event) => {
      const detail = (event as CustomEvent<{ currency?: CurrencyCode }>).detail;
      if (detail?.currency) setCurrency(detail.currency);
    };
    window.addEventListener(CURRENCY_EVENT, handleCurrencyChange);
    return () => window.removeEventListener(CURRENCY_EVENT, handleCurrencyChange);
  }, [localRecordCurrency]);

  useLiveRefresh(['finance','sales','clients','projects'],()=>isProposalWorkspace?loadQuotations(true):loadData(true),{defer:()=>!canViewFinancials||Boolean(quotationModalOpen||invoiceModalOpen||paymentInvoice||quotationDetail||detailInvoice||expenseModalOpen||expenseDetail||expensePaymentDrawer||vendorPaymentModalOpen||vendorPaymentDetail||confirmAction||discardPrompt||loading||savingExpense),minInterval:2500});


  const currencyInvoices = useMemo(
    () => invoices.filter((invoice) => invoice.currency === currency),
    [invoices, currency]
  );

  const allCurrencyExpenses = useMemo(
    () => expenses.filter((expense) => (expense.currency || 'IDR') === currency),
    [expenses, currency]
  );

  const currencyExpenses=useMemo(()=>allCurrencyExpenses.filter(isRecordedExpense),[allCurrencyExpenses]);
  const [expenseApprovalEvidence,setExpenseApprovalEvidence]=useState('');
  const [approvingExpense,setApprovingExpense]=useState(false);
  const projectsById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
    [projects]
  );

  const vendorPaymentRecords = useMemo<VendorPaymentRecord[]>(() => {
    const paymentExpenses = currencyExpenses.filter((expense) => (
      expense.category === 'Salaries & Contractors' && vendorPaymentExpenseMeta(expense)
    ));

    return vendors.flatMap((vendor) => vendor.contracts
      .filter((contract) => contract.status !== 'terminated' && contract.currency === currency)
      .map((contract) => {
        const matchingExpenses = paymentExpenses.filter((expense) => {
          const meta = vendorPaymentExpenseMeta(expense);
          return meta?.vendorId === vendor.id && meta?.contractId === contract.id;
        });
        const paidAmount = matchingExpenses.reduce((sum, expense) => sum + (expense.payments?.length?expense.payments.reduce((paid,p)=>paid+Number(p.amount||0),0):expense.paymentStatus==='paid'?Number(expense.amount||0):0), 0);
        const amount = Number(contract.rateAmount || 0);
        const dueDate = vendorPaymentDueDate(contract);
        const dueDays = getDaysUntilDue(dueDate);
        const status: VendorPaymentStatus = paidAmount >= amount && amount > 0
          ? 'paid'
          : paidAmount > 0
            ? 'partial'
            : dueDays < 0
              ? 'overdue'
              : 'scheduled';

        return {
          id: vendor.id + ':' + contract.id,
          slug: slugifyFinance((vendor.companyName || vendor.name) + '-' + contract.title + '-' + dueDate),
          vendor, contract, dueDate, amount, paidAmount, status
        };
      }));
  }, [vendors, currencyExpenses, currency]);

  const filteredVendorPayments = useMemo(() => {
    const query = vendorPaymentSearch.trim().toLowerCase();
    const rows = vendorPaymentRecords.filter((row) => {
      const haystack = [row.vendor.name, row.vendor.companyName || '', row.vendor.primaryCategory, row.contract.title, row.contract.rateType].join(' ').toLowerCase();
      return matchesDate(row.dueDate)
        && (!query || haystack.includes(query))
        && (vendorPaymentStatusFilter === 'all' || row.status === vendorPaymentStatusFilter)
        && (vendorPaymentVendorFilter === 'all' || row.vendor.id === vendorPaymentVendorFilter);
    });
    return [...rows].sort((a, b) => {
      if (vendorPaymentSort === 'amount_high') return b.amount - a.amount;
      if (vendorPaymentSort === 'amount_low') return a.amount - b.amount;
      const aTime = new Date(a.dueDate + 'T00:00:00').getTime();
      const bTime = new Date(b.dueDate + 'T00:00:00').getTime();
      return vendorPaymentSort === 'due_desc' ? bTime - aTime : aTime - bTime;
    });
  }, [vendorPaymentRecords, vendorPaymentSearch, vendorPaymentStatusFilter, vendorPaymentVendorFilter, vendorPaymentSort, matchesDate]);

  const vendorPaymentPageCount = Math.max(1, Math.ceil(filteredVendorPayments.length / vendorPaymentPageSize));
  const paginatedVendorPayments = filteredVendorPayments.slice((vendorPaymentPage - 1) * vendorPaymentPageSize, vendorPaymentPage * vendorPaymentPageSize);

  const vendorPaymentMetrics = useMemo(() => ({
    scheduled: vendorPaymentRecords.filter((row) => row.status === 'scheduled').length,
    overdue: vendorPaymentRecords.filter((row) => row.status === 'overdue').length,
    paid: vendorPaymentRecords.filter((row) => row.status === 'paid').reduce((sum, row) => sum + row.paidAmount, 0),
    outstanding: vendorPaymentRecords.reduce((sum, row) => sum + Math.max(0, row.amount - row.paidAmount), 0)
  }), [vendorPaymentRecords]);

  const derivedMetrics = useMemo(
    () => computeFinancialMetrics(currencyInvoices, currencyExpenses),
    [currencyInvoices, currencyExpenses]
  );

  const cashFlow = useMemo(
    () => getMonthlyCashFlowSeries(currencyInvoices, currencyExpenses),
    [currencyInvoices, currencyExpenses]
  );

  const reportingQuarter = useMemo(() => getQuarterRange(new Date()), []);

  const currentYear = new Date().getFullYear();
  const yearStart = new Date(currentYear, 0, 1);
  const yearEnd = new Date(currentYear, 11, 31, 23, 59, 59, 999);

  const ytdInvoiced = useMemo(
    () => currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .filter((invoice) => {
        const date = new Date(invoice.issueDate + 'T00:00:00');
        return !Number.isNaN(date.getTime()) && date >= yearStart && date <= yearEnd;
      })
      .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
    [currencyInvoices, currentYear]
  );

  const ytdCollected = useMemo(
    () => currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .reduce((sum, invoice) => sum + getInvoiceCollectedInRange(invoice, yearStart, yearEnd), 0),
    [currencyInvoices, currentYear]
  );

  const ytdExpenses = useMemo(
    () => currencyExpenses.reduce((sum, expense) => {
      const date = new Date(String(expense.date || '') + 'T00:00:00');
      return !Number.isNaN(date.getTime()) && date >= yearStart && date <= yearEnd
        ? sum + Number(expense.amount || 0)
        : sum;
    }, 0),
    [currencyExpenses, currentYear]
  );

  const ytdNetCash = ytdCollected - ytdExpenses;
  const ytdCollectionRate = ytdInvoiced > 0 ? (ytdCollected / ytdInvoiced) * 100 : 0;

  const retainerInvoices = useMemo(
    () => currencyInvoices.filter((invoice) => !['draft', 'cancelled'].includes(invoice.status) && isRetainerInvoice(invoice)),
    [currencyInvoices]
  );

  const retainerLedgerInvoices = useMemo(() => {
    return retainerInvoices.filter((invoice) => matchesDate(invoice.issueDate || invoice.createdAt));
  }, [retainerInvoices, matchesDate]);
  const retainerPageCount = Math.max(1, Math.ceil(retainerLedgerInvoices.length / retainerPageSize));
  const paginatedRetainerLedgerInvoices = retainerLedgerInvoices.slice((retainerPage - 1) * retainerPageSize, retainerPage * retainerPageSize);

  const financeChartData = useMemo(
    () => cashFlow.map((point) => {
      const target = retainerInvoices
        .filter((invoice) => {
          const date = new Date(invoice.issueDate + 'T00:00:00');
          return !Number.isNaN(date.getTime()) && date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }) === point.month;
        })
        .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0);

      return { ...point, label: point.month, retainerTarget: target };
    }),
    [cashFlow, retainerInvoices]
  );

  const hasTrendData = financeChartData.some(
    (point) => point.net !== 0 || point.outflow !== 0 || point.retainerTarget !== 0
  );

  const quarterInvoices = useMemo(
    () => reportingQuarter
      ? currencyInvoices.filter((invoice) => isInQuarter(invoice.issueDate, reportingQuarter))
      : [],
    [currencyInvoices, reportingQuarter]
  );

  const quarterCollected = useMemo(
    () => {
      if (!reportingQuarter) return 0;
      const end = new Date(reportingQuarter.end);
      end.setHours(23, 59, 59, 999);
      return quarterInvoices
        .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
        .reduce((sum, invoice) => sum + getInvoiceCollectedInRange(invoice, reportingQuarter.start, end), 0);
    },
    [quarterInvoices, reportingQuarter]
  );

  const quarterExpenses = useMemo(
    () => reportingQuarter
      ? currencyExpenses
        .filter((expense) => isInQuarter(expense.date, reportingQuarter) && expense.type !== 'CapEx')
        .reduce((sum, expense) => sum + Number(expense.amount || 0), 0)
      : 0,
    [currencyExpenses, reportingQuarter]
  );

  const quarterNetCash = quarterCollected - quarterExpenses;
  const quarterMargin = quarterCollected > 0 ? (quarterNetCash / quarterCollected) * 100 : 0;

  const taxProvision = useMemo(
    () => currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .reduce((sum, invoice) => sum + Number(invoice.taxAmount || 0), 0),
    [currencyInvoices]
  );

  const taxCollected = useMemo(
    () => currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .reduce((sum, invoice) => {
        const collected = getInvoiceCollectedTotal(invoice);
        const paidRatio = invoice.total > 0 ? Math.min(1, collected / Number(invoice.total)) : 0;
        return sum + Number(invoice.taxAmount || 0) * paidRatio;
      }, 0),
    [currencyInvoices]
  );

  const taxOutstanding = Math.max(0, taxProvision - taxCollected);

  const retainerBilled = useMemo(
    () => retainerInvoices.reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
    [retainerInvoices]
  );

  const retainerCollected = useMemo(
    () => retainerInvoices.reduce((sum, invoice) => sum + getInvoiceCollectedTotal(invoice), 0),
    [retainerInvoices]
  );

  const quarterExpenseCategories = useMemo(() => {
    const totals = new Map<string, number>();
    currencyExpenses
      .filter((expense) => reportingQuarter && isInQuarter(expense.date, reportingQuarter))
      .forEach((expense) => {
        const key = expense.category || 'Other';
        totals.set(key, (totals.get(key) || 0) + Number(expense.amount || 0));
      });
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [currencyExpenses, reportingQuarter]);

  const quarterStatusRows = useMemo(() => (
    ['paid', 'sent', 'partially_paid', 'overdue', 'draft'] as InvoiceStatus[]
  ).map((status) => ({
    status,
    count: quarterInvoices.filter((invoice) => invoice.status === status).length
  })), [quarterInvoices]);

  const ledgerInvoices = useMemo(
    () => ledgerPeriod === 'all'
      ? currencyInvoices
      : currencyInvoices.filter((invoice) => isInQuarter(invoice.issueDate, reportingQuarter)),
    [currencyInvoices, ledgerPeriod, reportingQuarter]
  );
  const clientContextName = clientContextId
    ? clients.find((client) => String(client.id) === clientContextId)?.company
      || clients.find((client) => String(client.id) === clientContextId)?.name
      || clientContextId
    : '';

  const filteredInvoices = useMemo(() => {
    const query = search.trim().toLowerCase();
    const result = ledgerInvoices.filter((invoice) => {
      const balance = Math.max(0, Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0))));
      const collected = Math.max(0, Number(invoice.total || 0) - balance);
      const paymentState: PaymentFilter = balance <= 0 || invoice.status === 'paid' ? 'paid' : collected > 0 ? 'partial' : 'unpaid';
      const dueState: DueFilter = isPastDueInvoice(invoice) ? 'overdue' : isDueSoonInvoice(invoice) ? 'due_soon' : 'later';
      const searchable = [invoice.invoiceNumber, invoice.clientName, invoice.clientCompany, invoice.clientEmail, projectsById.get(invoice.projectId)?.name || ''].join(' ').toLowerCase();
      const hasOpenReceivable = invoice.status !== 'draft' && invoice.status !== 'cancelled' && balance > 0.009;
      return matchesDate(invoice.issueDate || invoice.createdAt)
        && (!embeddedReceivablesOnly || hasOpenReceivable)
        && (!clientContextId || String(invoice.clientId || '').trim() === clientContextId)
        && (!query || searchable.includes(query))
        && (statusFilter === 'all' || (statusFilter === 'due_soon' ? isDueSoonInvoice(invoice) : invoice.status === statusFilter))
        && (paymentFilter === 'all' || paymentState === paymentFilter)
        && (dueFilter === 'all' || dueState === dueFilter);
    });
    return [...result].sort((a, b) => {
      if (sort === 'amount_high') return b.total - a.total;
      if (sort === 'amount_low') return a.total - b.total;
      if (sort === 'due') return String(a.dueDate).localeCompare(String(b.dueDate));
      if (sort === 'oldest') return String(a.updatedAt || '').localeCompare(String(b.updatedAt || ''));
      if (sort === 'invoice') return a.invoiceNumber.localeCompare(b.invoiceNumber);
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }, [ledgerInvoices, search, statusFilter, paymentFilter, dueFilter, sort, projectsById, embeddedReceivablesOnly, clientContextId, matchesDate]);

  useEffect(() => {
    setInvoicePage(1);
  }, [search, statusFilter, paymentFilter, dueFilter, sort, currency, reportPeriodValue, reportPeriodEnabled, clientContextId]);

  useEffect(() => {
    setExpensePage(1);
  }, [expenseSearch, expenseTypeFilter, expenseCategoryFilter, expensePeriodFilter, expenseSort, currency, reportPeriodValue, reportPeriodEnabled]);

  const paginatedInvoices = useMemo(() => {
    const start = (invoicePage - 1) * invoicePageSize;
    return filteredInvoices.slice(start, start + invoicePageSize);
  }, [filteredInvoices, invoicePage, invoicePageSize]);

  const invoicePageCount = Math.max(1, Math.ceil(filteredInvoices.length / invoicePageSize));

  useEffect(() => {
    setInvoicePage((page) => Math.min(page, invoicePageCount));
  }, [invoicePageCount]);
  useEffect(() => { setVendorPaymentPage((page) => Math.min(page, vendorPaymentPageCount)); }, [vendorPaymentPageCount]);
  useEffect(() => { setVendorPaymentPage(1); }, [vendorPaymentSearch, vendorPaymentStatusFilter, vendorPaymentVendorFilter, vendorPaymentSort, currency, reportPeriodValue, reportPeriodEnabled]);
  useEffect(() => { setRetainerPage((page) => Math.min(page, retainerPageCount)); }, [retainerPageCount]);
  useEffect(() => { setRetainerPage(1); }, [currency, reportPeriodValue, reportPeriodEnabled, matchesDate]);

  const actionRequiredInvoices = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return currencyInvoices
      .filter((invoice) => !['paid', 'cancelled', 'draft'].includes(invoice.status))
      .map((invoice) => {
        const due = new Date(invoice.dueDate + 'T00:00:00');
        const daysUntilDue = Math.ceil((due.getTime() - today.getTime()) / 86400000);
        return { invoice, daysUntilDue };
      })
      .filter(({ invoice, daysUntilDue }) => daysUntilDue <= 7 || isPastDueInvoice(invoice))
      .sort((a, b) => a.daysUntilDue - b.daysUntilDue);
  }, [currencyInvoices]);

  const invoiceStatusCounts = useMemo(() => (['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'cancelled'] as InvoiceStatus[]).map((status) => ({
    status,
    count: ledgerInvoices.filter((invoice) => invoice.status === status).length
  })), [ledgerInvoices]);

  const dueSoonCount = useMemo(() => ledgerInvoices.filter(isDueSoonInvoice).length, [ledgerInvoices]);

  const incomeRows = useMemo<FinanceIncomeRow[]>(() => {
    const rows: FinanceIncomeRow[] = [];
    currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .forEach((invoice) => {
        const payments = Array.isArray(invoice.payments) ? invoice.payments : [];
        if (payments.length) {
          payments.forEach((payment) => {
            const date = String(payment.date || '');
            if (!date) return;
            rows.push({
              id: String(payment.id || invoice.id + '-' + date),
              slug: slugifyFinance((invoice.slug || invoice.invoiceNumber) + '-payment-' + (payment.id || date)),
              invoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              clientCompany: invoice.clientCompany || invoice.clientName,
              date,
              amount: Number(payment.amount) || 0,
              currency: invoice.currency,
              method: String(payment.method || 'Other'),
              reference: String(payment.reference || '')
            });
          });
        } else if (invoice.paidDate && Number(invoice.amountPaid || 0) > 0) {
          rows.push({
            id: invoice.id + '-paid',
            slug: slugifyFinance((invoice.slug || invoice.invoiceNumber) + '-paid-' + invoice.paidDate),
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            clientCompany: invoice.clientCompany || invoice.clientName,
            date: invoice.paidDate,
            amount: Number(invoice.amountPaid || 0),
            currency: invoice.currency,
            method: 'Recorded payment',
            reference: ''
          });
        }
      });
    const query = incomeSearch.trim().toLowerCase();
    return rows
      .filter((row) => matchesDate(row.date))
      .filter((row) => !query || [row.invoiceNumber, row.clientCompany, row.date].join(' ').toLowerCase().includes(query))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [currencyInvoices, incomeSearch, matchesDate]);

  const paginatedIncomeRows = useMemo(() => {
    const start = (incomePage - 1) * incomePageSize;
    return incomeRows.slice(start, start + incomePageSize);
  }, [incomeRows, incomePage, incomePageSize]);
  const incomePageCount = Math.max(1, Math.ceil(incomeRows.length / incomePageSize));

  useEffect(() => {
    setIncomePage(1);
  }, [incomeSearch, currency, reportPeriodValue, reportPeriodEnabled]);

  useEffect(() => {
    setIncomePage(1);
    setExpensePage(1);
  }, [incomeExpenseMode, currency]);

  useEffect(() => {
    setIncomePage((page) => Math.min(page, incomePageCount));
  }, [incomePageCount]);

  const filteredExpenses = useMemo(() => {
    const query = expenseSearch.trim().toLowerCase();
    const result = allCurrencyExpenses.filter((expense) => {
      const linkedVendor = vendors.find((vendor) => vendor.id === expense.vendorId);
      const searchable = [
        expense.description,
        expense.category,
        expense.type || 'OpEx',
        expense.recordedByUsername,
        expense.date,
        linkedVendor?.companyName,
        linkedVendor?.name
      ].join(' ').toLowerCase();
      const matchesSearch = !query || searchable.includes(query);
      const matchesType = expenseTypeFilter === 'all' || (expense.type || 'OpEx') === expenseTypeFilter;
      const matchesCategory = expenseCategoryFilter === 'all' || expense.category === expenseCategoryFilter;
      const matchesGlobalPeriod = matchesDate(expense.date);
      const expenseDateValue = new Date(String(expense.date || '') + 'T00:00:00');
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      const periodStart =
        expensePeriodFilter === '30d'
          ? new Date(today.getTime() - 30 * 86400000)
          : expensePeriodFilter === '90d'
            ? new Date(today.getTime() - 90 * 86400000)
            : expensePeriodFilter === 'ytd'
              ? new Date(today.getFullYear(), 0, 1)
              : null;
      const matchesPeriod = !periodStart || (!Number.isNaN(expenseDateValue.getTime()) && expenseDateValue >= periodStart && expenseDateValue <= today);
      return matchesSearch && matchesType && matchesCategory && matchesPeriod && matchesGlobalPeriod;
    });

    return [...result].sort((a, b) => {
      if (expenseSort === 'amount_high') return Number(b.amount) - Number(a.amount);
      if (expenseSort === 'amount_low') return Number(a.amount) - Number(b.amount);
      if (expenseSort === 'date_asc') return String(a.date || '').localeCompare(String(b.date || ''));
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
  }, [allCurrencyExpenses, expenseSearch, expenseTypeFilter, expenseCategoryFilter, expensePeriodFilter, expenseSort, matchesDate]);

  const paginatedExpenses = useMemo(() => {
    const start = (expensePage - 1) * expensePageSize;
    return filteredExpenses.slice(start, start + expensePageSize);
  }, [filteredExpenses, expensePage, expensePageSize]);
  const expensePageCount = Math.max(1, Math.ceil(filteredExpenses.length / expensePageSize));

  useEffect(() => {
    setExpensePage((page) => Math.min(page, expensePageCount));
  }, [expensePageCount]);

  useEffect(() => {
    setExpensePage(1);
  }, [expenseSearch, expenseTypeFilter, expenseCategoryFilter, expensePeriodFilter, expenseSort]);

  const invoiceTotals = useMemo(
    () => computeInvoiceTotals(invoiceItems, taxPercent??0, discountPercent),
    [invoiceItems, taxPercent, discountPercent]
  );

  const invoiceBillingLocked = Boolean(
    editingInvoice
    && ((editingInvoice.payments?.length ?? 0) > 0 || Number(editingInvoice.amountPaid || 0) > 0)
  );

  const resetInvoiceForm = () => {
    setInvoiceDirty(false);
    setInvoiceTemplateKey('blank');
    setEditingInvoice(null);
    setInvoiceNumber(createInvoiceNumber());
    setClientId('');
    setProjectId('');
    setClientName('');
    setClientCompany('');
    setClientEmail('');
    setClientPhone('');
    setInvoiceCurrency(currency);
    setInvoiceItems([emptyLineItem()]);
    setDiscountPercent(0);
    setTaxPercent(null);
    setInvoiceStatus('draft');
    setIssueDate(getDateInputValue());
    setDueDate(getDateInputValue(14));
    setPaymentTerms('');
    setInvoiceNotes('');
  };

  const openCreateInvoice = () => {
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    resetInvoiceForm();
    setInvoiceModalOpen(true);
  };

  useEffect(() => {
    if (requestedInvoiceAction !== 'create-invoice') {
      createInvoiceActionHandled.current = false;
      return;
    }
    if (
      createInvoiceActionHandled.current
      || (embeddedView !== 'receivables' && embeddedView !== 'invoices')
      || !canManageInvoices
      || loading
      || refreshing
    ) return;

    createInvoiceActionHandled.current = true;
    openCreateInvoice();
    const next = new URLSearchParams(searchParams);
    next.delete('action');
    setSearchParams(next, { replace: true });
  }, [requestedInvoiceAction, embeddedView, canManageInvoices, loading, refreshing, openCreateInvoice, searchParams, setSearchParams]);

  const applyInvoiceTemplate = () => {
    const template = FINANCE_INVOICE_TEMPLATES.find((item) => item.key === invoiceTemplateKey);
    if (!template) return;
    setInvoiceDirty(true);
    setInvoiceItems(template.lineItems.length
      ? template.lineItems.map((line, index) => ({
          ...emptyLineItem(),
          id: 'invoice-template-' + template.key + '-' + index + '-' + Date.now(),
          description: line.description,
          quantity: line.quantity,
          unitPrice: 0,
          amount: 0
        }))
      : [emptyLineItem()]);
    if (template.paymentTerms) setPaymentTerms(template.paymentTerms);
    if (!editingInvoice && template.title) setInvoiceNotes('');
    showNotice('success', 'Invoice template applied. Review all prices, tax, dates, and payment terms before issuing.');
  };

  const printInvoiceDraft = () => {
    if(explicitTaxPercent(taxPercent)===null){showNotice('danger','Record the applicable tax percentage before printing.');return;}
    const totals = computeInvoiceTotals(invoiceItems, Number(taxPercent) || 0, Number(discountPercent) || 0);
    const printed = printFinanceDocument({
      kind: 'invoice',
      documentNumber: invoiceNumber || 'DRAFT-' + new Date().getFullYear(),
      title: invoiceItems.length === 1 ? invoiceItems[0].description : (projects.find((project) => project.id === projectId)?.name || 'Project billing'),
      clientName,
      clientCompany,
      clientEmail,
      clientPhone,
      projectName: projects.find((project) => project.id === projectId)?.name,
      currency: invoiceCurrency,
      issueDate,
      dueDate,
      status: invoiceStatus,
      items: invoiceItems.map((line) => ({ ...line, amount: Number(line.quantity || 0) * Number(line.unitPrice || 0) })),
      subtotal: totals.subtotal,
      discountPercent,
      discountAmount: totals.discountAmount,
      taxPercent: taxPercent??undefined,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paymentTerms,
      notes: invoiceNotes
    });
    if (!printed) showNotice('danger', 'The print window was blocked. Allow pop-ups for AMS, then try again.');
  };

  const requestCloseInvoice = () => {
    if (savingInvoice) return;
    if (invoiceDirty) {
      setInvoiceModalOpen(false);
      setDiscardPrompt('invoice');
      return;
    }
    setInvoiceModalOpen(false);
    setInvoiceDirty(false);
  };

  const requestCloseExpense = () => {
    if (savingExpense) return;
    if (expenseDirty) {
      setExpenseModalOpen(false);
      setDiscardPrompt('expense');
      return;
    }
    setExpenseModalOpen(false);
    setExpenseDirty(false);
  };

  const requestClosePayment = () => {
    if (savingPayment) return;
    if (paymentDirty) {
      setPendingPaymentInvoice(paymentInvoice);
      setPaymentInvoice(null);
      setDiscardPrompt('payment');
      return;
    }
    setPaymentInvoice(null);
    setPaymentDirty(false);
  };

  const cancelDiscardPrompt = () => {
    const target = discardPrompt;
    setDiscardPrompt(null);
    if (target === 'invoice') setInvoiceModalOpen(true);
    if (target === 'quotation') setQuotationModalOpen(true);
    if (target === 'expense') setExpenseModalOpen(true);
    if (target === 'payment') {
      setPaymentInvoice(pendingPaymentInvoice);
      setPendingPaymentInvoice(null);
    }
  };

  const confirmDiscardPrompt = () => {
    const target = discardPrompt;
    setDiscardPrompt(null);
    if (target === 'invoice') setInvoiceDirty(false);
    if (target === 'quotation') resetQuotationForm();
    if (target === 'expense') {
      setExpenseDirty(false);
      setExpenseIdempotencyKey('');
    }
    if (target === 'payment') {
      setPaymentDirty(false);
      setPaymentIdempotencyKey('');
      setPendingPaymentInvoice(null);
    }
  };

  const openExpenseModal = () => {
    if (expenseSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('expense'));
      return;
    }
    setExpenseDirty(false);
    setExpenseType('OpEx');
    setExpenseCategory('Software & Cloud');
    setExpenseDescription('');
    setExpenseAmount(0);
    setExpenseDate(getDateInputValue());

    setExpenseProjectId('');
    setExpenseRecurringInterval('none');
    setExpenseReceiptUrl('');
    setExpenseIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `expense-${Date.now()}-${Math.random().toString(16).slice(2)}`
    );
    setExpenseModalOpen(true);
  };

  const openEditInvoice = (invoice: AgencyInvoice) => {
    setInvoiceTemplateKey('blank');
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    setInvoiceDirty(false);
    setEditingInvoice(invoice);
    setInvoiceNumber(invoice.invoiceNumber);
    setClientId(String((invoice as AgencyInvoice & { clientId?: string }).clientId || ''));
    setProjectId(invoice.projectId || '');
    setClientName(invoice.clientName || '');
    setClientCompany(invoice.clientCompany || '');
    setClientEmail(invoice.clientEmail || '');
    setClientPhone(invoice.clientPhone || '');
    setInvoiceCurrency(invoice.currency);
    setInvoiceItems(invoice.items.length ? invoice.items.map((item) => ({ ...item })) : [emptyLineItem()]);
    setDiscountPercent(Number(invoice.discountPercent || 0));
    setTaxPercent(explicitTaxPercent(invoice.taxPercent));
    setInvoiceStatus(invoice.status);
    setIssueDate(invoice.issueDate || '');
    setDueDate(invoice.dueDate || '');
    setPaymentTerms(invoice.paymentTerms || '');
    setInvoiceNotes(invoice.notes || '');
    setInvoiceModalOpen(true);
  };

  const selectClient = (id: string) => {
    setInvoiceDirty(true);
    setClientId(id);
    const client = clients.find((item) => item.id === id);
    if (!client) return;
    setClientName(client.name);
    setClientCompany(client.company);
    setClientEmail(client.email);
    setClientPhone(client.phone);
  };

  const selectProject = (id: string) => {
    setInvoiceDirty(true);
    setProjectId(id);
    const project = projects.find((item) => item.id === id);
    if (!project) return;

    if (project.clientId) {
      const client = clients.find((item) => item.id === project.clientId);
      setClientId(project.clientId);
      setClientName(client?.name || project.clientName || '');
      setClientCompany(client?.company || project.clientCompany || '');
      setClientEmail(client?.email || project.clientEmail || '');
      setClientPhone(client?.phone || '');
      return;
    }

    setClientId('');
    if (!clientName) setClientName(project.clientName || '');
    if (!clientCompany) setClientCompany(project.clientCompany || '');
    if (!clientEmail) setClientEmail(project.clientEmail || '');
  };

  const updateLineItem = (index: number, patch: Partial<InvoiceLineItem>) => {
    setInvoiceDirty(true);
    setInvoiceItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, ...patch };
      const quantity = Math.max(0, Number(next.quantity) || 0);
      const unitPrice = Math.max(0, Number(next.unitPrice) || 0);
      return { ...next, quantity, unitPrice, amount: Math.round(quantity * unitPrice * 100) / 100 };
    }));
  };

  const handleSaveInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    if (!canManageInvoices || savingInvoice) return;

    const invalidLineItem = invoiceItems.some((item) => (
      !item.description.trim()
      || !Number.isFinite(Number(item.quantity))
      || Number(item.quantity) <= 0
      || !Number.isFinite(Number(item.unitPrice))
      || Number(item.unitPrice) < 0
    ));

    if (invalidLineItem) {
      showNotice('danger', language === 'id'
        ? 'Setiap line item harus memiliki deskripsi, jumlah valid, dan harga satuan yang valid.'
        : 'Every line item must have a description, a valid quantity, and a valid unit price.');
      return;
    }

    const validItems = invoiceItems.map((item, index) => ({
      ...item,
      slug: item.slug || slugifyFinance((invoiceNumber.trim() || clientCompany.trim() || 'invoice') + '-item-' + (index + 1)),
      description: item.description.trim(),
      quantity: Number(item.quantity),
      unitPrice: Number(item.unitPrice),
      amount: Math.round(Number(item.quantity) * Number(item.unitPrice) * 100) / 100
    }));

    const numericTax = explicitTaxPercent(taxPercent);
    const numericDiscount = Number(discountPercent);
    const parsedIssueDate = issueDate ? new Date(`${issueDate}T00:00:00`) : null;
    const parsedDueDate = dueDate ? new Date(`${dueDate}T00:00:00`) : null;

    if (!clientName.trim() || !clientCompany.trim() || validItems.length === 0) {
      showNotice('danger', language === 'id' ? 'Klien, perusahaan, dan minimal satu line item wajib diisi.' : 'Client, company, and at least one line item are required.');
      return;
    }

    if (numericTax===null || !Number.isFinite(numericDiscount) || numericDiscount < 0 || numericDiscount > 100) {
      showNotice('danger', language === 'id' ? 'Masukkan tarif pajak yang sesuai secara eksplisit (0–100%) dan diskon yang valid.' : 'Enter the applicable tax rate explicitly (0–100%) and a valid discount.');
      return;
    }

    if ((parsedIssueDate && Number.isNaN(parsedIssueDate.getTime())) || (parsedDueDate && Number.isNaN(parsedDueDate.getTime()))) {
      showNotice('danger', language === 'id' ? 'Tanggal invoice tidak valid.' : 'Invoice dates are invalid.');
      return;
    }

    if (parsedIssueDate && parsedDueDate && parsedDueDate < parsedIssueDate) {
      showNotice('danger', language === 'id' ? 'Tanggal jatuh tempo tidak boleh sebelum tanggal invoice.' : 'Due date cannot be earlier than the invoice date.');
      return;
    }

    setSavingInvoice(true);
    try {
      const payload = {
        slug: editingInvoice?.slug || slugifyFinance(invoiceNumber.trim() || clientCompany.trim() || ('invoice-' + Date.now())),
        invoiceNumber: invoiceNumber.trim() || undefined,
        clientId: clientId || undefined,
        clientName: clientName.trim(),
        clientCompany: clientCompany.trim(),
        clientEmail: clientEmail.trim(),
        clientPhone: clientPhone.trim(),
        projectId: projectId || undefined,
        items: validItems,
        taxPercent: numericTax,
        discountPercent: Math.min(100, Math.max(0, Number(discountPercent) || 0)),
        currency: invoiceCurrency,
        status: invoiceStatus === 'partially_paid' || invoiceStatus === 'paid' || invoiceStatus === 'cancelled' ? (editingInvoice?.status || 'draft') : invoiceStatus,
        issueDate: issueDate || undefined,
        dueDate: dueDate || undefined,
        paymentTerms: paymentTerms.trim(),
        notes: invoiceNotes.trim(),
        updatedAt: editingInvoice?.updatedAt
      };


      const result = editingInvoice
        ? await api.finance.updateInvoice(editingInvoice.id, payload)
        : await (async()=>{const financeDraft=await invoiceInputDraft.save({...payload,status:'draft'},true);return api.finance.createInvoice({financeDraft});})();

      if (!result.success || !result.data?.invoice) {
        if (isUnknownFinanceMutationOutcome(result) || (result.success && !result.data?.invoice)) {
          await loadData(true);
          setInvoiceModalOpen(false);
          setInvoiceDirty(false);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil penyimpanan invoice belum dapat dipastikan.' : 'The invoice save result could not be confirmed.')) + (language === 'id'
            ? ' Daftar invoice sudah dimuat ulang. Periksa apakah invoice tersimpan sebelum mencoba lagi.'
            : ' The invoice list was refreshed. Check whether the invoice exists before trying again.'));
          return;
        }
        if (result.status === 409) {
          await loadData(true);
          throw new Error(language === 'id'
            ? 'Invoice tidak tersimpan karena state finansial berubah. Daftar terbaru sudah dimuat; periksa kembali draft ini sebelum mencoba lagi.'
            : 'The invoice was not saved because its financial state changed. The latest list is refreshed; review this draft before trying again.');
        }
        throw new Error(result.error || 'Invoice could not be saved.');
      }
      setInvoiceModalOpen(false);
      setInvoiceDirty(false);
      if (billingWorkspace && invoiceCurrency !== currency) selectBillingRecordCurrency(invoiceCurrency);
      showNotice('success', language === 'id' ? 'Invoice berhasil disimpan.' : 'Invoice saved successfully.');
      await loadData(true);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Invoice could not be saved.');
    } finally {
      setSavingInvoice(false);
    }
  };

  const updateInvoiceStatus = async (invoice: AgencyInvoice, nextStatus: InvoiceStatus) => {
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    if (!canManageInvoices || updatingInvoiceId || invoice.status === nextStatus || nextStatus === 'cancelled') return;
    setUpdatingInvoiceId(invoice.id);
    try {
      const result = await api.finance.updateInvoice(invoice.id, { status: nextStatus, updatedAt: invoice.updatedAt });
      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil perubahan status invoice belum dapat dipastikan.' : 'Invoice status outcome could not be confirmed.')) + (language === 'id'
            ? ' Data keuangan sudah dimuat ulang. Periksa status invoice sebelum mengulangi tindakan.'
            : ' Finance data was refreshed. Inspect the invoice status before repeating the action.'));
          return;
        }
        showNotice(
          'danger',
          result.status === 409
            ? (language === 'id' ? 'Status invoice berubah di server. Data terbaru dimuat ulang; coba lagi dari state terbaru.' : 'This invoice changed on the server. The latest data was reloaded; retry from the current state.')
            : (result.error || 'Invoice status could not be updated.')
        );
        if (result.status === 409) await loadData(true);
        return;
      }
      showNotice('success', language === 'id' ? 'Status invoice diperbarui.' : 'Invoice status updated.');
      await loadData(true);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Invoice status could not be updated.');
    } finally {
      setUpdatingInvoiceId(null);
    }
  };

  const openPayment = (invoice: AgencyInvoice) => {
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    setPaymentDirty(false);
    const balance = Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0)));
    setPaymentInvoice(invoice);
    setPaymentAmount(Math.max(0, balance));
    setPaymentMethod('bank_transfer');
    setPaymentSettlementAccount('1000');
    setPaymentReference('');
    setPaymentDate(getDateInputValue());
    setPaymentNotes('');
    setPaymentIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `payment-${invoice.id}-${Date.now()}-${Math.random().toString(16).slice(2)}`
    );
  };

  const handlePayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (invoiceSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('invoice'));
      return;
    }
    if (!paymentInvoice || !canManageInvoices || savingPayment) return;
    if(!paymentReference.trim()||paymentInvoice.status==='draft'||paymentDate<paymentInvoice.issueDate){showNotice('danger','Record the transaction reference and actual receipt date on or after issuance. Draft invoices cannot receive payments.');return;}
    const balance = Number(paymentInvoice.balanceDue ?? (paymentInvoice.total - (paymentInvoice.amountPaid || 0)));
    const amount = Number(paymentAmount);
    const normalizedPaymentDate = new Date(`${paymentDate}T00:00:00`);
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      showNotice('danger', language === 'id' ? 'Nominal pembayaran harus lebih dari 0 dan tidak boleh melebihi sisa tagihan.' : 'Payment must be greater than 0 and cannot exceed the remaining balance.');
      return;
    }

    if (Number.isNaN(normalizedPaymentDate.getTime()) || normalizedPaymentDate > today) {
      showNotice('danger', language === 'id' ? 'Tanggal pembayaran tidak boleh kosong atau berada di masa depan.' : 'Payment date must be valid and cannot be in the future.');
      return;
    }
    if (paymentMethod === 'other' && !['1000','1010','1100','1200'].includes(paymentSettlementAccount)) {
      showNotice('danger', language === 'id' ? 'Pilih akun penyelesaian yang benar untuk pembayaran Other.' : 'Select the actual settlement account for an Other payment.');
      return;
    }

    setSavingPayment(true);
    try {
      const result = await api.finance.payInvoice(paymentInvoice.id, {
        amount,
        date: paymentDate,
        method: paymentMethod,
        settlementAccountCode: paymentMethod === 'other' ? paymentSettlementAccount : undefined,
        reference: paymentReference.trim(),
        notes: paymentNotes.trim(),
        idempotencyKey: paymentIdempotencyKey
      });
      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil pembayaran belum dapat dipastikan.' : 'The payment result could not be confirmed.')) + (language === 'id'
            ? ' Form dan kunci idempotensi dipertahankan. Jangan ubah detail pembayaran sebelum memeriksa saldo invoice terbaru.'
            : ' The payment form and idempotency key are preserved. Do not change the payment details before checking the latest invoice balance.'));
          return;
        }
        if (result.status === 409) {
          await loadData(true);
          throw new Error(language === 'id'
            ? 'Pembayaran tidak dicatat karena saldo atau state invoice berubah. Data terbaru sudah dimuat; buka kembali pembayaran dari invoice terbaru.'
            : 'The payment was not recorded because the invoice balance or state changed. The latest data is refreshed; reopen payment from the current invoice.');
        }
        throw new Error(result.error || 'Payment could not be recorded.');
      }
      setPaymentInvoice(null);
      setPaymentIdempotencyKey('');
      setPaymentDirty(false);
      showNotice('success', result.data?.replayed
        ? (language === 'id' ? 'Pembayaran sebelumnya sudah tercatat; data disinkronkan.' : 'That payment was already recorded; the finance data has been synchronized.')
        : (language === 'id' ? 'Pembayaran berhasil dicatat.' : 'Payment recorded successfully.'));
      await loadData(true);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Payment could not be recorded.');
    } finally {
      setSavingPayment(false);
    }
  };

  const getExpensePayments = (expense: FinanceExpense) => {
    const metadata = (expense as any).metadata && typeof (expense as any).metadata === 'object'
      ? (expense as any).metadata as Record<string, unknown>
      : {};
    const typedRows = Array.isArray((expense as any).payments)
      ? (expense as any).payments
      : Array.isArray(metadata.payments) ? metadata.payments : [];
    const rows = typedRows as Array<{ id: string; amount: number; date: string; method?: string; paymentAccountCode?: string; reference?: string; notes?: string; recordedBy?: string }>;
    if (rows.length) return rows;
    if (String(expense.paymentStatus || metadata.paymentStatus || '').toLowerCase() === 'paid' && (expense.paidDate || metadata.paidDate)) {
      return [{
        id: String(expense.id) + '-payment',
        amount: Number(expense.amount) || 0,
        date: String(expense.paidDate || (expense as any).metadata?.paidDate || ''),
        method: String(expense.paymentMethod || (expense as any).metadata?.paymentMethod || ''),
        paymentAccountCode: String(expense.paymentAccountCode || (expense as any).metadata?.paymentAccountCode || ''),
        reference: String((expense as any).paymentReference || (expense as any).metadata?.paymentReference || '')
      }];
    }
    return [];
  };
  const getExpensePaidAmount = (expense: FinanceExpense) =>
    Math.min(Number(expense.amount) || 0, getExpensePayments(expense).reduce((sum, payment) => sum + Math.max(0, Number(payment.amount) || 0), 0));
  const openExpensePayment = (expense: FinanceExpense) => {
    if (expenseSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('expense'));
      return;
    }
    const remaining = Math.max(0, Number(expense.amount || 0) - getExpensePaidAmount(expense));
    if (remaining <= 0 || !canManageInvoices || !isRecordedExpense(expense)) return;
    setExpenseDetail(null);
    setExpensePaymentDrawer(expense);
    setExpenseSettlementAmount(remaining);
    setExpenseSettlementDate(getDateInputValue());
    setExpenseSettlementMethod('bank_transfer');
    setExpenseSettlementAccount('1000');
    setExpenseSettlementReference('');
    setExpenseSettlementNotes('');
    setExpenseSettlementId(typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : 'expense-payment-' + expense.id + '-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  };

  const handleExpensePayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (expenseSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('expense'));
      return;
    }
    const expense = expensePaymentDrawer;
    if (!expense || !canManageInvoices || savingExpensePayment || !isRecordedExpense(expense)) return;
    if(!expenseSettlementReference.trim()){showNotice('danger','Payment reference is required.');return;}
    const amount = Number(expenseSettlementAmount);
    const outstanding = Math.max(0, Number(expense.amount || 0) - getExpensePaidAmount(expense));
    const selectedDate = new Date(expenseSettlementDate + 'T00:00:00');
    const today = new Date(); today.setHours(23, 59, 59, 999);
    if (!Number.isFinite(amount) || amount <= 0 || Math.round(amount*100) > Math.round(outstanding*100)) {
      showNotice('danger', language === 'id' ? 'Nominal pelunasan harus lebih dari 0 dan tidak boleh melebihi sisa kewajiban.' : 'Payment must be positive and cannot exceed the remaining expense balance.');
      return;
    }
    if (!expenseSettlementDate || Number.isNaN(selectedDate.getTime()) || selectedDate > today || expenseSettlementDate < expense.date) {
      showNotice('danger', language === 'id' ? 'Tanggal pelunasan harus valid dan tidak boleh di masa depan.' : 'Actual payment date must be valid and cannot be in the future.');
      return;
    }
    if (['bank_transfer','cash'].includes(expenseSettlementMethod) && !expenseSettlementAccount) {
      showNotice('danger', language === 'id' ? 'Pilih akun kas atau bank yang benar-benar digunakan.' : 'Select the actual cash or bank account used.');
      return;
    }
    setSavingExpensePayment(true);
    try {
      const payment = {
        id: expenseSettlementId,
        amount,
        date: expenseSettlementDate,
        method: expenseSettlementMethod,
        paymentAccountCode: ['bank_transfer','cash'].includes(expenseSettlementMethod) ? expenseSettlementAccount : undefined,
        reference: expenseSettlementReference.trim(),
        notes: expenseSettlementNotes.trim(),
        version: expense.version
      };
      const result = await api.finance.recordExpensePayment(expense.id, payment);
      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil pelunasan pengeluaran belum dapat dipastikan.' : 'Expense payment outcome could not be confirmed.')) + (language === 'id'
            ? ' Form dan ID pelunasan dipertahankan. Periksa saldo pengeluaran sebelum mengubah atau mengirim ulang pembayaran.'
            : ' The payment form and idempotency ID are preserved. Check the expense balance before changing or resubmitting this payment.'));
          return;
        }
        if (result.status === 409) await loadData(true);
        throw new Error(result.error || 'Expense payment could not be recorded.');
      }
      setExpensePaymentDrawer(null);
      setExpenseSettlementId('');
      if (result.data?.expense) setExpenseDetail(result.data.expense as FinanceExpense);
      showNotice('success', result.data?.replayed
        ? (language === 'id' ? 'Pelunasan ini sudah tercatat; data disinkronkan.' : 'This payment was already recorded; data has been synchronized.')
        : (language === 'id' ? 'Pelunasan berhasil dicatat.' : 'Expense payment recorded successfully.'));
      await loadData(true);
    } catch (error) {
      showNotice('danger', error instanceof Error ? error.message : 'Expense payment could not be recorded.');
    } finally {
      setSavingExpensePayment(false);
    }
  };

  const handleSaveExpense = async (event: React.FormEvent) => {
    event.preventDefault();
    if (expenseSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage('expense'));
      return;
    }
    if (!canManageInvoices || savingExpense) return;
    const amount = Number(expenseAmount);
    const normalizedExpenseDate = new Date(`${expenseDate}T00:00:00`);
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    if (!expenseDescription.trim() || !Number.isFinite(amount) || amount <= 0) {
      showNotice('danger', language === 'id' ? 'Deskripsi dan nominal pengeluaran wajib diisi.' : 'Description and a valid expense amount are required.');
      return;
    }

    if (Number.isNaN(normalizedExpenseDate.getTime()) || normalizedExpenseDate > today) {
      showNotice('danger', language === 'id' ? 'Tanggal pengeluaran harus valid dan tidak boleh berada di masa depan.' : 'Expense date must be valid and cannot be in the future.');
      return;
    }
    setSavingExpense(true);
    try {
      const expensePayload={
        slug: slugifyFinance(expenseDescription.trim() + '-' + expenseDate),
        type: expenseType,
        category: expenseCategory,
        description: expenseDescription.trim(),
        amount,
        date: expenseDate,
        paymentStatus: 'unpaid',
        currency,
        projectId: expenseProjectId || undefined,
        recurringInterval: expenseRecurringInterval,
        receiptUrl: expenseReceiptUrl.trim(),
        idempotencyKey: expenseIdempotencyKey
      };
      const financeDraft=await expenseInputDraft.save(expensePayload,true);
      const result=await api.finance.createExpense({financeDraft});
      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil penyimpanan pengeluaran belum dapat dipastikan.' : 'Expense save result could not be confirmed.')) + (language === 'id'
            ? ' Form dan kunci idempotensi dipertahankan. Periksa daftar pengeluaran sebelum mengubah atau mengirim ulang catatan ini.'
            : ' The form and idempotency key are preserved. Check the expense list before changing or resubmitting this record.'));
          return;
        }
        throw new Error(result.error || 'Expense could not be saved.');
      }
      setExpenseModalOpen(false);
      setExpenseIdempotencyKey('');
      setExpenseDirty(false);
      setExpenseDescription('');
      setExpenseAmount(0);
      showNotice('success', language === 'id' ? 'Pengeluaran berhasil dicatat.' : 'Expense recorded successfully.');
      await loadData(true);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Expense could not be saved.');
    } finally {
      setSavingExpense(false);
    }
  };

  const confirmDelete = async () => {
    if (!confirmAction || confirmingAction) return;
    const sourceUnavailable = confirmAction.type === 'invoice' ? invoiceSourceBlocked : expenseSourceBlocked;
    if (sourceUnavailable) {
      showNotice('danger', sourceUnavailableMessage(confirmAction.type === 'invoice' ? 'invoice' : 'expense'));
      setConfirmAction(null);
      return;
    }
    setConfirmingAction(true);
    try {
      const result = confirmAction.type === 'invoice'
        ? await api.finance.deleteInvoice(confirmAction.id)
        : await api.finance.deleteExpense(
            confirmAction.id,
            (expenses.find((expense) => expense.id === confirmAction.id) as FinanceExpense | undefined)?.version
          );

      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          setConfirmAction(null);
          showNotice('danger', (result.error || (language === 'id' ? 'Hasil penghapusan belum dapat dipastikan.' : 'The delete result could not be confirmed.')) + (language === 'id'
            ? ' Data terbaru sudah dimuat. Periksa record sebelum mencoba menghapus lagi.'
            : ' The latest data was refreshed. Inspect the record before attempting deletion again.'));
          return;
        }
        if (result.status === 409) {
          await loadData(true);
        }
        showNotice(
          'danger',
          result.status === 409
            ? (language === 'id' ? 'Data finansial berubah di server. Data terbaru sudah dimuat; periksa kembali sebelum mencoba lagi.' : 'This financial record changed on the server. The latest data is refreshed; review it before trying again.')
            : (result.error || 'Action could not be completed.')
        );
      } else {
        showNotice('success', confirmAction.type === 'invoice'
          ? (language === 'id' ? 'Invoice dibatalkan.' : 'Invoice cancelled.')
          : (language === 'id' ? 'Pengeluaran dibatalkan.' : 'Expense voided.'));
        await loadData(true);
      }
      setConfirmAction(null);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Action could not be completed.');
      setConfirmAction(null);
    } finally {
      setConfirmingAction(false);
    }
  };

  const openPrintPreview = (invoice: AgencyInvoice) => setDetailInvoice(invoice);

  const statusOptions = [
    { value: 'all', label: language === 'id' ? 'Semua status' : 'All statuses' },
    { value: 'draft', label: 'Draft' },
    { value: 'sent', label: 'Sent' },
    { value: 'partially_paid', label: language === 'id' ? 'Sebagian dibayar' : 'Partially paid' },
    { value: 'paid', label: language === 'id' ? 'Lunas' : 'Paid' },
    { value: 'overdue', label: language === 'id' ? 'Jatuh tempo' : 'Overdue' },
    { value: 'cancelled', label: language === 'id' ? 'Dibatalkan' : 'Cancelled' }
  ];

  const sortOptions = [
    { value: 'updated', label: language === 'id' ? 'Terakhir diperbarui' : 'Recently updated' },
    { value: 'due', label: language === 'id' ? 'Jatuh tempo' : 'Due date' },
    { value: 'oldest', label: language === 'id' ? 'Terlama diperbarui' : 'Oldest updated' },
    { value: 'amount_high', label: language === 'id' ? 'Nominal tertinggi' : 'Highest amount' },
    { value: 'amount_low', label: language === 'id' ? 'Nominal terendah' : 'Lowest amount' },
    { value: 'invoice', label: language === 'id' ? 'Nomor invoice' : 'Invoice number' }
  ];

  const expenseTypeOptions = [
    { value: 'all', label: language === 'id' ? 'Semua tipe' : 'All types' },
    { value: 'OpEx', label: 'OpEx' },
    { value: 'CapEx', label: 'CapEx' },
    { value: 'Rentals', label: 'Rentals' }
  ];

  const expenseCategoryOptions = [
    { value: 'all', label: language === 'id' ? 'Semua kategori' : 'All categories' },
    ...['Software & Cloud', 'Salaries & Contractors', 'Office & Hardware', 'Office & Rentals', 'Marketing & Ads', 'Legal & Admin', 'CapEx Equipment']
      .map((value) => ({ value, label: value }))
  ];

  const expensePeriodOptions = [
    { value: 'all', label: language === 'id' ? 'Semua periode' : 'All periods' },
    { value: '30d', label: language === 'id' ? '30 hari terakhir' : 'Last 30 days' },
    { value: '90d', label: language === 'id' ? '90 hari terakhir' : 'Last 90 days' },
    { value: 'ytd', label: 'YTD' }
  ];

  const agingBuckets = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets = [
      { key: 'current', label: 'Current / not yet overdue', tone: 'success' as const, amount: 0, count: 0 },
      { key: 'days-1-30', label: '1–30 days overdue', tone: 'warning' as const, amount: 0, count: 0 },
      { key: 'days-31-60', label: '31–60 days overdue', tone: 'warning' as const, amount: 0, count: 0 },
      { key: 'days-61-90', label: '61–90 days overdue', tone: 'danger' as const, amount: 0, count: 0 },
      { key: 'days-90-plus', label: '90+ days overdue', tone: 'danger' as const, amount: 0, count: 0 },
      { key: 'date-missing', label: 'Due date missing or invalid', tone: 'neutral' as const, amount: 0, count: 0 }
    ];

    currencyInvoices
      .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .forEach((invoice) => {
        const rawBalance = Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0)));
        const balance = Number.isFinite(rawBalance) ? Math.max(0, rawBalance) : 0;
        if (balance <= 0.009) return;

        const dueDateValue = String(invoice.dueDate || '').slice(0, 10);
        const dueParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDateValue);
        const due = dueParts
          ? new Date(Number(dueParts[1]), Number(dueParts[2]) - 1, Number(dueParts[3]))
          : null;
        const hasValidDueDate = Boolean(
          dueParts
          && due
          && due.getFullYear() === Number(dueParts[1])
          && due.getMonth() + 1 === Number(dueParts[2])
          && due.getDate() === Number(dueParts[3])
        );

        let bucket = buckets[5];
        if (hasValidDueDate && due) {
          const daysSinceDue = Math.floor((today.getTime() - due.getTime()) / 86400000);
          bucket = daysSinceDue <= 0
            ? buckets[0]
            : daysSinceDue <= 30
              ? buckets[1]
              : daysSinceDue <= 60
                ? buckets[2]
                : daysSinceDue <= 90
                  ? buckets[3]
                  : buckets[4];
        }
        bucket.amount += balance;
        bucket.count += 1;
      });

    const total = buckets.reduce((sum, bucket) => sum + bucket.amount, 0);
    return buckets.map((bucket) => ({
      ...bucket,
      percent: total > 0 ? Math.round((bucket.amount / total) * 1000) / 10 : 0
    }));
  }, [currencyInvoices]);

  const receivableAgingTotals = agingBuckets.reduce((totals, bucket) => ({
    balance: totals.balance + bucket.amount,
    count: totals.count + bucket.count,
    overdueBalance: totals.overdueBalance + (bucket.tone === 'warning' || bucket.tone === 'danger' ? bucket.amount : 0),
    overdueCount: totals.overdueCount + (bucket.tone === 'warning' || bucket.tone === 'danger' ? bucket.count : 0)
  }), { balance: 0, count: 0, overdueBalance: 0, overdueCount: 0 });

  const overdueBalance = useMemo(
    () => currencyInvoices
      .filter(isPastDueInvoice)
      .reduce((sum, invoice) => sum + Math.max(0, Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0)))), 0),
    [currencyInvoices]
  );

  const previousQuarter = useMemo(() => getPreviousQuarter(reportingQuarter), [reportingQuarter]);

  const previousQuarterTotal = useMemo(
    () => currencyInvoices
      .filter((invoice) => isInQuarter(invoice.issueDate, previousQuarter) && invoice.status !== 'draft' && invoice.status !== 'cancelled')
      .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
    [currencyInvoices, previousQuarter]
  );

  const currentQuarterTotal = useMemo(
    () => quarterInvoices
      .filter((invoice) => invoice.status !== 'draft' && invoice.status !== 'cancelled')
      .reduce((sum, invoice) => sum + Number(invoice.total || 0), 0),
    [quarterInvoices]
  );

  const quarterChangePercent = previousQuarterTotal > 0
    ? ((currentQuarterTotal - previousQuarterTotal) / previousQuarterTotal) * 100
    : null;

  const pendingInvoiceCount = useMemo(
    () => currencyInvoices.filter((invoice) => {
      const balance = Math.max(0, Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0))));
      return invoice.status !== 'paid' && invoice.status !== 'cancelled' && balance > 0;
    }).length,
    [currencyInvoices]
  );

  const criticalOverdueCount = useMemo(
    () => currencyInvoices.filter((invoice) => isPastDueInvoice(invoice) && getDaysUntilDue(invoice.dueDate) < -60).length,
    [currencyInvoices]
  );

  const overdueInvoiceCount = useMemo(
    () => currencyInvoices.filter(isPastDueInvoice).length,
    [currencyInvoices]
  );

  const operatingMarginValue = serverMetrics ? Number.parseFloat(serverMetrics.operatingMargin ?? serverMetrics.profitMargin) : NaN;
  const operatingMarginHealthy = Number.isFinite(operatingMarginValue) && operatingMarginValue >= 35;

  const openVendorPaymentModal = (record?: VendorPaymentRecord) => {
    const vendor = record?.vendor || vendors.find((item) => item.contracts.some((contract) => contract.currency === currency)) || vendors[0];
    const contract = record?.contract || vendor?.contracts.find((item) => item.status === 'active' && item.currency === currency) || vendor?.contracts.find((item) => item.currency === currency);
    setVendorPaymentVendorId(vendor?.id || '');
    setVendorPaymentContractId(contract?.id || '');
    setVendorPaymentAmount(record ? Math.max(0, record.amount - record.paidAmount) : Number(contract?.rateAmount || 0));
    setVendorPaymentDate(getDateInputValue());
    setVendorPaymentReference('');
    setVendorPaymentNotes('');
    setVendorPaymentIdempotencyKey(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'vendor-payment-' + Date.now());
    setVendorPaymentDetail(null);
    setVendorPaymentModalOpen(true);
  };

  const selectedVendorForPayment = vendors.find((vendor) => vendor.id === vendorPaymentVendorId) || null;
  const selectedVendorContracts = selectedVendorForPayment?.contracts.filter((contract) => contract.status !== 'terminated' && contract.currency === currency) || [];

  const handleSaveVendorPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (expenseSourceBlocked || vendorSourceBlocked) {
      showNotice('danger', sourceUnavailableMessage(expenseSourceUnavailable ? 'expense' : 'vendor'));
      return;
    }
    if (!canManageInvoices || savingVendorPayment) return;
    const vendor = vendors.find((item) => item.id === vendorPaymentVendorId);
    const contract = vendor?.contracts.find((item) => item.id === vendorPaymentContractId);
    const amount = Number(vendorPaymentAmount);
    const normalizedDate = new Date(vendorPaymentDate + 'T00:00:00');

    if (!vendor || !contract) {
      showNotice('danger', 'Select a vendor and contract.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      showNotice('danger', 'Enter a valid payment amount.');
      return;
    }
    if (Number.isNaN(normalizedDate.getTime()) || normalizedDate > new Date()) {
      showNotice('danger', 'Payment date must be valid and cannot be in the future.');
      return;
    }

    setSavingVendorPayment(true);
    try {
      const cleanReference = vendorPaymentReference.trim();
      const cleanNotes = vendorPaymentNotes.trim();
      const description = 'Vendor payment: ' + (vendor.companyName || vendor.name) + ' · ' + contract.title;
      const result = await api.finance.createExpense({
        type: 'OpEx',
        category: 'Salaries & Contractors',
        description,
        amount,
        date: vendorPaymentDate,
        currency,
        idempotencyKey: vendorPaymentIdempotencyKey,
        metadata: {
          vendorPayment: {
            vendorId: vendor.id,
            contractId: contract.id,
            reference: cleanReference,
            notes: cleanNotes
          }
        }
      });
      if (!result.success) {
        if (isUnknownFinanceMutationOutcome(result)) {
          await loadData(true);
          showNotice('danger', (result.error || 'Vendor payment result could not be confirmed.') + ' The idempotency key is preserved. Inspect the vendor payment list before changing or resubmitting this payment.');
          return;
        }
        throw new Error(result.error || 'Vendor payment could not be recorded.');
      }
      setVendorPaymentModalOpen(false);
      setVendorPaymentIdempotencyKey('');
      showNotice('success', language === 'id' ? 'Biaya vendor diajukan untuk persetujuan independen.' : 'Vendor expense submitted for independent approval.');
      await loadData(true);
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Vendor payment could not be recorded.');
    } finally {
      setSavingVendorPayment(false);
    }
  };

  const exportVendorPaymentsCsv = () => {
    const csv = [
      ['Vendor', 'Company', 'Contract', 'Due date', 'Amount', 'Paid', 'Outstanding', 'Status'],
      ...filteredVendorPayments.map((row) => [
        row.vendor.name, row.vendor.companyName || '', row.contract.title, row.dueDate, row.amount, row.paidAmount,
        Math.max(0, row.amount - row.paidAmount), vendorPaymentStatusLabel[row.status]
      ])
    ].map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-vendor-payments.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'Vendor payment CSV berhasil diekspor.' : 'Vendor payment CSV exported successfully.');
  };

  const getQuotationStatusOptions = (status: FinanceQuotationStatus) => [{value:status,label:quotationStatusLabel(status)}];

  const quotationStatusLabel = (status: FinanceQuotationStatus) => {
    const labels: Record<FinanceQuotationStatus, string> = {
      draft: 'Draft',
      review: 'Internal Review',
      approved: 'Approved',
      sent: 'Sent',
      accepted: 'Accepted',
      rejected: 'Rejected'
    };
    return labels[status];
  };

  const filteredQuotations = useMemo(() => {
    const query = quotationSearch.trim().toLowerCase();
    return quotations
      .filter((quotation) => {
        const searchable = [quotation.quotationNumber, quotation.title, quotation.clientName, quotation.clientCompany, quotation.owner].join(' ').toLowerCase();
        return matchesDate(quotation.createdAt || quotation.validUntil) && (!query || searchable.includes(query)) && (quotationStatusFilter === 'all' || quotation.status === quotationStatusFilter);
      })
      .sort((a,b) => quotationSort === 'oldest'
        ? String(a.createdAt).localeCompare(String(b.createdAt))
        : quotationSort === 'value_high'
          ? b.total - a.total
          : quotationSort === 'value_low'
            ? a.total - b.total
            : quotationSort === 'valid_until'
              ? String(a.validUntil).localeCompare(String(b.validUntil))
              : String(b.createdAt).localeCompare(String(a.createdAt)));
  }, [quotations, quotationSearch, quotationStatusFilter, quotationSort, matchesDate]);

  const quotationPageCount = Math.max(1, Math.ceil(filteredQuotations.length / quotationPageSize));
  const paginatedQuotations = filteredQuotations.slice((quotationPage - 1) * quotationPageSize, quotationPage * quotationPageSize);
  useEffect(() => { setQuotationPage((page) => Math.min(page, quotationPageCount)); }, [quotationPageCount]);

  const quotationMetrics = useMemo(() => ({
    total: quotations.length,
    active: quotations.filter((quotation) => ['draft', 'review', 'approved', 'sent'].includes(quotation.status)).length,
    approved: quotations.filter((quotation) => quotation.status === 'approved' && !quotation.invoiceId).length,
    accepted: quotations.filter((quotation) => quotation.status === 'accepted').length,
    expiring: quotations.filter((quotation) => ['draft', 'review', 'approved', 'sent'].includes(quotation.status) && getDaysUntilDue(quotation.validUntil) >= 0 && getDaysUntilDue(quotation.validUntil) <= 7).length,
    value: quotations.filter((quotation) => quotation.status !== 'rejected').reduce((sum, quotation) => sum + quotation.total, 0)
  }), [quotations]);

  const quotationPreviewTotals = useMemo(
    () => computeInvoiceTotals(quotationItems, Number(quotationTaxPercent) || 0, Number(quotationDiscountPercent) || 0),
    [quotationItems, quotationTaxPercent, quotationDiscountPercent]
  );

  const updateQuotationItem = (index: number, patch: Partial<InvoiceLineItem>) => {
    setQuotationItems((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const next = { ...item, ...patch };
      return { ...next, amount: Math.max(0, Number(next.quantity) || 0) * Math.max(0, Number(next.unitPrice) || 0) };
    }));
  };

  const addQuotationItem = () => setQuotationItems((current) => [...current, emptyLineItem()]);
  const removeQuotationItem = (index: number) => setQuotationItems((current) => current.length > 1 ? current.filter((_, itemIndex) => itemIndex !== index) : current);

  const resetQuotationForm = () => {
    setQuotationDirty(false);
    setEditingQuotation(null);
    setQuotationTemplateKey('blank');
    setQuotationTitle('');
    setQuotationClientName('');
    setQuotationClientCompany('');
    setQuotationClientId('');setQuotationSourceLeadId('');quotationRequestKey.current='prop_'+crypto.randomUUID().replaceAll('-','');
    setQuotationCurrency(currency);
    setQuotationItems([emptyLineItem()]);
    setQuotationDiscountPercent(0);
    setQuotationTaxPercent(null);
    setQuotationValidUntil(getDateInputValue(30));
    setQuotationPaymentTerms('Bank Transfer Net 14');
    setQuotationNotes('');
    setQuotationStatus('draft');
  };

  const requestCloseQuotation = () => {
    if (quotationSaving) return;
    setQuotationModalOpen(false);
    if (quotationDirty) setDiscardPrompt('quotation');
    else resetQuotationForm();
  };
  const openCreateQuotation = () => {
    if (quotationLoading || quotationError) { showNotice('danger', 'Reload quotation records before creating a new quotation.'); return; }
    resetQuotationForm();
    setQuotationModalOpen(true);
  };

  const createQuotationActionHandled = React.useRef(false);
  useEffect(()=>{
    if(requestedInvoiceAction!=='create-quotation'){createQuotationActionHandled.current=false;return;}
    if(createQuotationActionHandled.current || embeddedView!=='quotations' || !canManageProposals || loading || quotationLoading) return;
    createQuotationActionHandled.current=true;
    openCreateQuotation();
    const linked=clients.find(c=>c.id===requestedClientId);if(linked){setQuotationClientId(linked.id);setQuotationClientName(linked.name);setQuotationClientCompany(linked.company);}
    setQuotationSourceLeadId(searchParams.get('leadId')||'');
    const next=new URLSearchParams(searchParams);next.delete('action');next.delete('leadId');setSearchParams(next,{replace:true});
  },[requestedInvoiceAction,embeddedView,canManageProposals,loading,quotationLoading,searchParams,setSearchParams]);

  const applyQuotationTemplate = () => {
    const template = FINANCE_QUOTATION_TEMPLATES.find((item) => item.key === quotationTemplateKey);
    if (!template) return;
    setQuotationDirty(true);
    setQuotationTitle(template.title);
    setQuotationItems(template.lineItems.length
      ? template.lineItems.map((line, index) => ({
          ...emptyLineItem(),
          id: 'quotation-template-' + template.key + '-' + index + '-' + Date.now(),
          description: line.description,
          quantity: line.quantity,
          unitPrice: 0,
          amount: 0
        }))
      : [emptyLineItem()]);
    setQuotationDiscountPercent(0);
    if (template.paymentTerms) setQuotationPaymentTerms(template.paymentTerms);
    if (template.validityDays) setQuotationValidUntil(getDateInputValue(template.validityDays));
    showNotice('success', 'Quotation template applied. Complete pricing and review scope, tax, validity, and terms before sending.');
  };

  const printQuotationDraft = () => {
    if(explicitTaxPercent(quotationTaxPercent)===null){showNotice('danger','Record the applicable tax percentage before printing.');return;}
    const totals = computeInvoiceTotals(quotationItems, Number(quotationTaxPercent) || 0, Number(quotationDiscountPercent) || 0);
    const draftNumber = editingQuotation?.quotationNumber || ('DRAFT-QTN-' + new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14));
    const printed = printFinanceDocument({
      kind: 'quotation',
      documentNumber: draftNumber,
      title: quotationTitle,
      clientName: quotationClientName,
      clientCompany: quotationClientCompany,
      currency: quotationCurrency,
      issueDate: getDateInputValue(),
      validUntil: quotationValidUntil,
      status: quotationStatusLabel(quotationStatus),
      items: quotationItems.map((line) => ({ ...line, amount: Number(line.quantity || 0) * Number(line.unitPrice || 0) })),
      subtotal: totals.subtotal,
      discountPercent: quotationDiscountPercent,
      discountAmount: totals.discountAmount,
      taxPercent: quotationTaxPercent??undefined,
      taxAmount: totals.taxAmount,
      total: totals.total,
      paymentTerms: quotationPaymentTerms,
      notes: quotationNotes
    });
    if (!printed) showNotice('danger', 'The print window was blocked. Allow pop-ups for AMS, then try again.');
  };

  const printSavedQuotation = (quotation: FinanceQuotation) => {
    const items = quotation.items?.length ? quotation.items : [{ ...emptyLineItem(), description: quotation.title, quantity: 1, unitPrice: quotation.total, amount: quotation.total }];
    const totals = computeInvoiceTotals(items, Number(quotation.taxPercent) || 0, Number(quotation.discountPercent) || 0);
    const printed = printFinanceDocument({
      kind: 'quotation',
      documentNumber: quotation.quotationNumber || quotation.id,
      title: quotation.title,
      clientName: quotation.clientName,
      clientCompany: quotation.clientCompany,
      currency: quotation.currency,
      issueDate: quotation.createdAt,
      validUntil: quotation.validUntil,
      status: quotationStatusLabel(quotation.status),
      items,
      subtotal: totals.subtotal,
      discountPercent: quotation.discountPercent,
      discountAmount: totals.discountAmount,
      taxPercent: quotation.taxPercent,
      taxAmount: totals.taxAmount,
      total: quotation.total || totals.total,
      paymentTerms: quotation.paymentTerms,
      notes: quotation.notes
    });
    if (!printed) showNotice('danger', 'The print window was blocked. Allow pop-ups for AMS, then try again.');
  };

  const openEditQuotation = (quotation: FinanceQuotation) => {
    if(quotation.status!=='draft'||!quotation.workflowVersion){showNotice('danger','Only a current quotation draft can be edited.');return;}
    setQuotationDirty(false);
    setQuotationTemplateKey('blank');
    setEditingQuotation(quotation);
    setQuotationClientId(quotation.clientId||'');setQuotationSourceLeadId(quotation.sourceLeadId||'');
    setQuotationTitle(quotation.title);
    setQuotationClientName(quotation.clientName);
    setQuotationClientCompany(quotation.clientCompany);
    setQuotationCurrency(quotation.currency);
    setQuotationItems(quotation.items?.length ? quotation.items.map((item) => ({ ...item })) : [{ ...emptyLineItem(), description: quotation.title, unitPrice: quotation.total, amount: quotation.total }]);
    setQuotationDiscountPercent(Number(quotation.discountPercent || 0));
    setQuotationTaxPercent(explicitTaxPercent(quotation.taxPercent));
    setQuotationValidUntil(quotation.validUntil);
    setQuotationPaymentTerms(quotation.paymentTerms || 'Bank Transfer Net 14');
    setQuotationNotes(quotation.notes || '');
    setQuotationStatus(quotation.status);
    setQuotationModalOpen(true);
  };

  const saveQuotation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canManageProposals || quotationSaving) return;

    const validQuotationItems = quotationItems
      .map((item) => ({ ...item, description: item.description.trim(), quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0, amount: (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) }))
      .filter((item) => item.description && item.quantity > 0 && item.unitPrice > 0);

    if (!quotationTitle.trim() || !quotationClientId || validQuotationItems.length === 0) {
      showNotice('danger', language === 'id'
        ? 'Judul, klien, perusahaan, dan nominal quotation wajib diisi.'
        : 'Quotation title, client, company, and a valid amount are required.');
      return;
    }

    if (editingQuotation && quotationStatus !== editingQuotation.status && !getQuotationStatusOptions(editingQuotation.status).some((option) => option.value === quotationStatus)) {
      showNotice('danger', language === 'id' ? 'Perubahan status quotation tidak mengikuti alur approval.' : 'That quotation status change is not allowed by the approval workflow.');
      return;
    }

    const selectedTax=explicitTaxPercent(quotationTaxPercent);
    if(selectedTax===null){showNotice('danger','Enter the applicable tax percentage (0–100%) before saving.');return;}
    setQuotationSaving(true);
    const quotationSlug = editingQuotation?.slug || slugifyFinance(quotationClientCompany.trim() + '-' + quotationTitle.trim());
    const payload = {
      slug: quotationSlug,
      clientId:quotationClientId,sourceLeadId:quotationSourceLeadId||undefined,requestId:quotationRequestKey.current||undefined,expectedVersion:editingQuotation?.workflowVersion,
      title: quotationTitle.trim(),
      clientName: quotationClientName.trim(),
      company: quotationClientCompany.trim(),
      currency: quotationCurrency,
      validityPeriod: quotationValidUntil,
      taxPercent: selectedTax,
      discount: Math.round(Number(quotationPreviewTotals.discountAmount) || 0),
      paymentTerms: quotationPaymentTerms.trim(),
      notes: quotationNotes.trim(),
      items: validQuotationItems.map((item, index) => ({
        id: item.id || 'quotation-item-' + Date.now() + '-' + index,
        slug: item.slug || slugifyFinance(quotationSlug + '-' + item.description + '-' + index),
        description: item.description,
        quantity: item.quantity,
        unitPrice: Math.round(item.unitPrice),
        amount: Math.round(item.amount)
      })),
      ...(editingQuotation ? { status: quotationStatusLabel(quotationStatus) } : {})
    };

    try {
      const response = editingQuotation
        ? await api.proposals.update(editingQuotation.id, payload)
        : await api.proposals.create(payload);

      if (!response.success || !response.data?.proposal) {
        if (isUnknownFinanceMutationOutcome(response) || (response.success && !response.data?.proposal)) {
          await loadQuotations();
          setQuotationModalOpen(false);
          resetQuotationForm();
          showNotice('danger', (response.error || 'Quotation save result could not be confirmed.') + ' The quotation list was refreshed. Inspect it before creating or saving this quotation again.');
          return;
        }
        throw new Error(response.error || 'Quotation could not be saved.');
      }

      const normalized = normalizeFinanceQuotation(response.data.proposal);
      setQuotations((current) => editingQuotation
        ? current.map((item) => item.id === normalized.id ? normalized : item)
        : [normalized, ...current]);
      setQuotationModalOpen(false);
      if (normalized.currency !== currency) selectBillingRecordCurrency(normalized.currency);
      resetQuotationForm();
      showNotice('success', editingQuotation ? 'Quotation updated.' : 'Quotation created.');
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Quotation could not be saved.');
    } finally {
      setQuotationSaving(false);
    }
  };

  const updateQuotationStatus = async (quotation: FinanceQuotation, status: FinanceQuotationStatus) => {
    if (!canManageProposals || quotation.status === status || !quotation.workflowVersion) return;
    const action=status==='review'?'submit':status==='approved'?'approve':status==='sent'?'record_sent':status==='accepted'?'accept':status==='rejected'?'reject':'return';
    if(['record_sent','accept','reject','return'].includes(action)&&!quotationEvidence.trim()){showNotice('danger','Record a delivery, customer decision or review reason reference first.');return;}

    try {
      const response = await api.proposals.transition(quotation.id,{action,version:quotation.workflowVersion,reference:quotationEvidence.trim()});
      if (!response.success || !response.data?.proposal) {
        if (isUnknownFinanceMutationOutcome(response) || (response.success && !response.data?.proposal)) {
          await loadQuotations();
          showNotice('danger', (response.error || 'Quotation status result could not be confirmed.') + ' The canonical quotation list was refreshed; inspect the current status before retrying.');
          return;
        }
        throw new Error(response.error || 'Quotation status could not be updated.');
      }
      const normalized = normalizeFinanceQuotation(response.data.proposal);
      setQuotations((current) => current.map((item) => item.id === normalized.id ? normalized : item));
      setQuotationDetail((current) => current?.id === normalized.id ? normalized : current);
      setQuotationEvidence('');showNotice('success', 'Quotation status updated.');
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Quotation status could not be updated.');
    }
  };

  const createQuotationSow=async(quotation:FinanceQuotation)=>{
    if(!canManageProposals||quotation.status!=='accepted'||!quotation.customerOutcomeReference)return;
    try{const response=await api.contracts.fromQuotation(quotation.id);if(!response.success||!response.data?.contract){showNotice('danger',response.error||'SOW creation could not be confirmed. Review Contracts & Agreements before retrying.');return;}
    showNotice('success','SOW '+response.data.contract.contractNumber+(response.data.replayed?' already linked.':' created. Review the agreement in Clients.'));}catch{showNotice('danger','SOW creation could not be confirmed. Review Contracts & Agreements before retrying.');}
  };

  const deleteQuotation = async (quotation: FinanceQuotation) => {
    if (!canManageProposals) return;

    try {
      const response = await api.proposals.delete(quotation.id);
      if (!response.success) {
        if (isUnknownFinanceMutationOutcome(response)) {
          await loadQuotations();
          showNotice('danger', (response.error || 'Quotation deletion result could not be confirmed.') + ' The canonical quotation list was refreshed; inspect it before retrying deletion.');
          return;
        }
        throw new Error(response.error || 'Quotation could not be deleted.');
      }
      setQuotations((current) => current.filter((item) => item.id !== quotation.id));
      if (quotationDetail?.id === quotation.id) setQuotationDetail(null);
      showNotice('success', 'Quotation deleted.');
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Quotation could not be deleted.');
    }
  };

  const convertQuotationToInvoice = async (quotation: FinanceQuotation) => {
    if (!canManageInvoices || quotation.invoiceId || quotation.status !== 'accepted' || !quotation.workflowVersion || !quotation.customerOutcomeReference) return;

    try {
      const response = await api.proposals.convertToInvoice(quotation.id);
      if (!response.success || !response.data?.invoice) {
        if (isUnknownFinanceMutationOutcome(response) || (response.success && !response.data?.invoice)) {
          await Promise.all([loadData(true), loadQuotations()]);
          showNotice('danger', (response.error || 'Quotation conversion result could not be confirmed.') + ' Invoice and quotation sources were refreshed. Inspect both records before retrying the conversion.');
          return;
        }
        throw new Error(response.error || 'Quotation could not be converted to an invoice.');
      }
      const updatedQuotation = { ...quotation, status: 'accepted' as FinanceQuotationStatus, invoiceId: response.data?.invoice?.id || quotation.invoiceId };
      setQuotations((current) => current.map((item) => item.id === quotation.id ? updatedQuotation : item));
      setQuotationDetail((current) => current?.id === quotation.id ? updatedQuotation : current);
      await loadData(true);
      showNotice('success', 'Quotation converted to invoice ' + response.data.invoice.invoiceNumber + '.');
    } catch (err) {
      showNotice('danger', err instanceof Error ? err.message : 'Quotation could not be converted to an invoice.');
    }
  };

  const exportQuotationsCsv = () => {
    const rows = filteredQuotations.map((quotation) => [
      quotation.quotationNumber,
      quotation.title,
      quotation.clientCompany,
      quotation.clientName,
      quotation.currency,
      quotation.total,
      quotation.status,
      quotation.validUntil,
      quotation.owner
    ]);
    const csv = [['Quotation #', 'Title', 'Company', 'Contact', 'Currency', 'Total', 'Status', 'Valid Until', 'Owner'], ...rows]
      .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-finance-quotations.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'CSV quotation berhasil diekspor.' : 'Quotation CSV exported successfully.');
  };

  const exportTaxCsv = () => {
    const headers = ['Invoice #', 'Client', 'Issue Date', 'Currency', 'Taxable Base', 'Tax Rate', 'Tax Provision', 'Tax Collected'];
    const rows = currencyInvoices
       .filter((invoice) => !['draft', 'cancelled'].includes(invoice.status))
      .map((invoice) => {
        const paidRatio = invoice.total > 0 ? Math.min(1, getInvoiceCollectedTotal(invoice) / Number(invoice.total)) : 0;
        return [
          invoice.invoiceNumber,
          invoice.clientCompany || invoice.clientName,
          invoice.issueDate,
          invoice.currency,
          invoice.subtotal,
          invoice.taxPercent,
          invoice.taxAmount,
          Number(invoice.taxAmount || 0) * paidRatio
        ];
      });
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-finance-tax.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'CSV pajak berhasil diekspor.' : 'Tax CSV exported successfully.');
  };

  const exportReportCsv = () => {
    const rows = financeChartData.map((point) => [point.label, point.inflow, point.outflow, point.net, point.retainerTarget]);
    const csv = [['Period', 'Billing Inflow', 'Operational Burn', 'Net Inflow', 'Retainer Target'], ...rows]
      .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-finance-report.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'Laporan finansial berhasil diekspor.' : 'Financial report CSV exported successfully.');
  };

  const exportExpensesCsv = () => {
    const headers = ['Expense', 'Type', 'Category', 'Project', 'Date', 'Currency', 'Amount', 'Recurring', 'Receipt'];
    const rows = filteredExpenses.map((expense) => [
      expense.description,
      expense.type || 'OpEx',
      expense.category,
      projectsById.get(expense.projectId || '')?.name || '',
      expense.date,
      expense.currency || currency,
      expense.amount,
      expense.recurringInterval || 'none',
      expense.receiptUrl || ''
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
      .join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-finance-expenses.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'CSV expense berhasil diekspor.' : 'Expense CSV exported successfully.');
  };

  const exportInvoicesCsv = () => {
    const headers = ['Invoice #', 'Client', 'Project', 'Issue Date', 'Due Date', 'Currency', 'Total', 'Balance Due', 'Status'];
    const rows = filteredInvoices.map((invoice) => [
      invoice.invoiceNumber,
      invoice.clientCompany || invoice.clientName,
      projectsById.get(invoice.projectId)?.name || '',
      invoice.issueDate,
      invoice.dueDate,
      invoice.currency,
      invoice.total,
      Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0))),
      invoice.status
    ]);

    const csv = [headers, ...rows]
      .map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kapitech-finance-invoices.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showNotice('success', language === 'id' ? 'CSV invoice berhasil diekspor.' : 'Invoice CSV exported successfully.');
  };

  if (!canViewFinancials) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <section className="w-full max-w-xl rounded-card border border-line bg-panel p-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-control border border-danger/30 bg-danger/10 text-danger">
            <ShieldCheck size={22} />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-fg">{language === 'id' ? 'Akses finansial terbatas' : 'Financial access restricted'}</h1>
          <p className="mt-2 text-xs leading-5 text-muted">
            {language === 'id' ? 'Akun Anda tidak memiliki izin untuk melihat data Finance & Invoicing.' : 'Your account does not have permission to view Finance & Invoicing data.'}
          </p>
        </section>
      </div>
    );
  }

  const billingMetricsUnavailable = loading || invoiceSourceUnavailable;
  const billingMetricValue = (value: number) => billingMetricsUnavailable ? '—' : formatFinanceCardAmount(value,currency);
  const invoiceSummary = embeddedReceivablesOnly ? null : (
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <FinanceMetricCard label="Quarter billed" value={billingMetricValue(currentQuarterTotal)} context={billingMetricsUnavailable ? 'Source unavailable' : quarterChangePercent===null?'Current quarter':(quarterChangePercent>=0?'+':'')+quarterChangePercent.toFixed(1)+'% vs previous quarter'} icon={<Receipt size={15}/>}/>
      <FinanceMetricCard label="Collected YTD" value={billingMetricValue(ytdCollected)} context={billingMetricsUnavailable ? 'Source unavailable' : ytdInvoiced>0 ? ytdCollectionRate.toFixed(1)+'% collection rate' : 'No billed value for rate'} icon={<WalletCards size={15} className="text-success"/>} toneClassName="text-success"/>
      <FinanceMetricCard label="Outstanding" value={billingMetricValue(derivedMetrics.totalOutstanding)} context={billingMetricsUnavailable ? 'Source unavailable' : pendingInvoiceCount+' open invoices'} icon={<Hourglass size={15} className="text-warning"/>} toneClassName="text-warning"/>
      <FinanceMetricCard label="Overdue" value={billingMetricValue(overdueBalance)} context={billingMetricsUnavailable ? 'Source unavailable' : criticalOverdueCount+' invoices need attention'} icon={<AlertCircle size={15} className="text-danger"/>} toneClassName="text-danger"/>
    </section>
  );

  const trendUnavailable = invoiceSourceUnavailable || expenseSourceUnavailable;
  const cashFlowChart = hasTrendData && !trendUnavailable ? (
    <FinanceCashFlowChart data={financeChartData} currency={currency} ariaLabel="Cash collected, recorded expenses, and net cash" />
  ) : (
    <TrendChart
      data={financeChartData.map(point => ({ label: point.label, primary: 0, secondary: 0, tertiary: 0 }))}
      primaryLabel="Cash collected"
      secondaryLabel="Recorded expenses"
      tertiaryLabel="Net cash"
      presentation="maven"
      ariaLabel="Cash flow chart"
      emptyState={<EmptyState
        title={trendUnavailable ? 'Cash flow data unavailable' : 'No cash flow activity'}
        description={trendUnavailable ? 'Refresh Finance to reload invoices and expenses.' : 'Recorded payments and expenses will appear here.'}
      />}
    />
  );

  const billingControls = (section: string) => <>
    <CustomSelect aria-label="Transaction currency" value={currency} onChange={selectBillingRecordCurrency}
      options={[{value:'IDR',label:'Records: IDR'},{value:'USD',label:'Records: USD'}]} stable className="min-w-[124px]" />
    {(section === 'register' || embeddedView === 'invoices') && <AdminComponentPeriodControl scopeLabel={isProposalWorkspace ? 'Created dates' : section === 'review' ? 'Retainer issue dates' : 'Invoice issue dates'} matchDesktopWidth />}
  </>;
  const expenseRecordCurrencyControl = <CustomSelect aria-label="Transaction currency" value={currency} onChange={selectBillingRecordCurrency} options={[{value:'IDR',label:'Records: IDR'},{value:'USD',label:'Records: USD'}]} stable className="min-w-[124px]" />;
  const currencyFilter = (
    <AdminFilterField label="Currency">
      <DashboardFilterGroup ariaLabel="Finance currency" value={currency} onChange={value => localRecordCurrency ? selectBillingRecordCurrency(value) : setActiveCurrency(value as CurrencyCode)} options={[{value:'IDR',label:'IDR'},{value:'USD',label:'USD'}]} />
    </AdminFilterField>
  );

  return (
    <div className="min-w-0 space-y-5">

      {notice && (
        <div className="fixed right-4 top-[68px] z-[60] w-[min(420px,calc(100vw-32px))]" aria-live="polite" aria-atomic="true">
          <AdminModuleNotice tone={notice.tone === 'success' ? 'success' : 'danger'} onDismiss={dismissNotice} className="bg-panel">
            {notice.message}
          </AdminModuleNotice>
        </div>
      )}

      {error && (
        <AdminModuleNotice tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{error}</p>
            <DashboardControl variant="action" size="compact" onClick={() => void loadData(true)}>Retry</DashboardControl>
          </div>
        </AdminModuleNotice>
      )}
      {financeView === 'quotations' && quotationError && (
        <AdminModuleNotice tone="danger">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{quotationError}</p>
            <DashboardControl variant="action" size="compact" onClick={() => void loadQuotations()}>Retry quotations</DashboardControl>
          </div>
        </AdminModuleNotice>
      )}

      {(loading || (financeView === 'quotations' && quotationLoading)) ? (
        <div className="space-y-4" aria-label="Loading finance">
          {embedded ? <AdminPanel title="Loading finance register" className="ams-operational-panel ams-overview-panel" bodyClassName="p-4">
            <div className="h-9 rounded-control animate-pulse bg-line/60" />
            <div className="mt-4 space-y-3">{Array.from({length:3},(_,index)=><div key={index} className="h-11 rounded-control animate-pulse bg-line/50" />)}</div>
          </AdminPanel> : <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="h-[82px] animate-pulse rounded-card border border-line bg-panel" />)}</div>
          <div className="grid gap-5 xl:grid-cols-3"><div className="h-80 animate-pulse rounded-card border border-line bg-panel xl:col-span-2"/><div className="h-80 animate-pulse rounded-card border border-line bg-panel"/></div>
          <div className="h-72 animate-pulse rounded-card border border-line bg-panel"/>
          </>}
        </div>
      ) : financeView === 'quotations' ? (
        <div className="space-y-5">
          <FinanceWorksheetSections label="Quotation workspace" controls={billingControls} sections={[
            { key: 'register', label: 'Quotation register', content: <>
<><AdminPanel className="ams-operational-panel ams-overview-panel" title={<>Quotation register</>} description={<>Track scope, validity, approval and conversion to invoices.</>} actions={<div className="flex flex-wrap items-center gap-2">
          {quotationError && <DashboardControl variant="action" size="compact" className="ams-dashboard-card-action" icon={<RefreshCw size={14}/>} onClick={() => void loadQuotations()} disabled={quotationLoading}>Retry quotations</DashboardControl>}
          {quotations.length > 0 && <span className="rounded-badge border border-line bg-bg px-2 py-1 text-xs font-medium text-muted">{filteredQuotations.length} visible</span>}
          {canManageProposals && !headerCreateAction && (
            <DashboardControl onClick={openCreateQuotation} variant="primary" size="compact" className="ams-dashboard-card-action" icon={<Plus size={14}/>}>
              New quotation
            </DashboardControl>
          )}
        </div>} slug="finance-records-section" featureSlug="finance-records-section">
{(quotationLoading || quotationError || quotations.length>0) && <AdminFilterToolbar slug="finance-records-section-filters" searchValue={quotationSearch} onSearchChange={setQuotationSearch} searchLabel="Search quotations" searchPlaceholder="Search quotation or client" activeFilterCount={Number(quotationStatusFilter !== 'all')} onReset={() => { setQuotationSearch(''); setQuotationStatusFilter('all'); }} columns={3} compactFields><AdminFilterField label="Status"><CustomSelect stable value={quotationStatusFilter} onChange={(value)=>setQuotationStatusFilter(value as typeof quotationStatusFilter)} options={[{value:'all',label:'All statuses'},{value:'draft',label:'Draft'},{value:'review',label:'Internal review'},{value:'approved',label:'Approved'},{value:'sent',label:'Sent'},{value:'accepted',label:'Accepted'},{value:'rejected',label:'Rejected'}]} className="min-w-0" triggerClassName="min-w-0" aria-label="Quotation status filter"/></AdminFilterField>
<AdminFilterField label="Sort"><CustomSelect stable value={quotationSort} onChange={(value)=>setQuotationSort(value as QuotationSort)} options={[{value:'newest',label:'Newest'},{value:'oldest',label:'Oldest'},{value:'value_high',label:'Highest value'},{value:'value_low',label:'Lowest value'},{value:'valid_until',label:'Valid until'}]} className="min-w-0" triggerClassName="min-w-0" aria-label="Quotation sort"/></AdminFilterField></AdminFilterToolbar>}
<AdminDataTableShell embedded>
  <div className="min-w-0">{filteredQuotations.length===0?<div className="p-4"><EmptyState title={quotationError ? 'Quotation data unavailable' : quotations.length === 0 ? 'No quotations yet' : 'No matching quotations'} description={quotationError ? 'Retry quotations before relying on this list.' : quotations.length === 0 ? 'Create a quotation to record the scope, deliverables and commercial terms.' : 'Adjust the search, status filter, or reporting period.'} action={!headerCreateAction && !quotationLoading && !quotationError && quotations.length===0 && canManageProposals ? <DashboardControl onClick={openCreateQuotation} variant="action" icon={<Plus size={15}/>}>New quotation</DashboardControl> : undefined}/></div>:<FinanceRecordSurface caption="Quotation ledger"><table className="ams-finance-table min-w-[1180px] border-separate border-spacing-0 text-xs">
<thead className="sticky top-0 z-10">
<tr>
  <th className="w-[25%]">Quotation</th>
  <th className="w-[23%]">Client</th>
  <th className="w-[14%] text-right">Value</th>
  <th className="w-[12%]">Created</th>
  <th className="w-[14%]">Valid until</th>
  <th className="w-[12%]">Status</th>
  <th className="w-[10%]">Owner</th>
  <th className="w-[56px] text-right">Actions</th>
</tr></thead>
<tbody>
{paginatedQuotations.map((quotation)=>{
  const validityDays = getDaysUntilDue(quotation.validUntil);
  const canConvert = canManageInvoices && quotation.status === "accepted" && !quotation.invoiceId && Boolean(quotation.customerOutcomeReference);
  return <tr key={quotation.id}>
    <td>
      <button type="button" onClick={()=>setQuotationDetail(quotation)} className="font-semibold tabular-nums text-fg hover:text-accent-text">{quotation.quotationNumber}</button>
      <p className="mt-1 max-w-[340px] truncate font-medium text-fg">{quotation.title}</p>
      <p className="mt-1 text-[10px] text-muted">{quotation.items?.length ? quotation.items.length + " line " + (quotation.items.length === 1 ? "item" : "items") : "Commercial scope"}</p>
    </td>
    <td>
      <p className="truncate font-medium text-fg">{quotation.clientCompany || quotation.clientName}</p>
      <p className="mt-1 truncate text-[11px] text-muted">{quotation.clientName}</p>
    </td>
    <td className="text-right">
      <p className="font-semibold tabular-nums text-fg">{formatNativeAmount(quotation.total,quotation.currency,true)}</p>
      <p className="mt-1 text-[10px] text-muted">{quotation.currency}</p>
    </td>
    <td className="tabular-nums text-muted">{formatFinanceTableDate(quotation.createdAt)}</td>
    <td>
      <p className={"tabular-nums " + (validityDays < 0 ? "text-danger" : validityDays <= 7 ? "text-warning" : "text-fg")}>{formatFinanceTableDate(quotation.validUntil)}</p>
      <p className="mt-1 text-[10px] text-muted">{formatQuotationValidity(quotation.validUntil)}</p>
    </td>
    <td><QuotationStatusBadge status={quotation.status}/></td>
    <td>
      <span className="truncate text-xs text-fg">{quotation.owner || "Finance"}</span>
      {quotation.invoiceId&&<p className="mt-1 text-[10px] text-success">Invoice linked</p>}
    </td>
    <td>
      <div className="relative flex justify-end">
        <button type="button" onClick={event=>{quotationActionAnchor.current=event.currentTarget;setQuotationActionMenu(current=>current===quotation.id?null:quotation.id);}} aria-expanded={quotationActionMenu===quotation.id} aria-haspopup="menu" className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" aria-label={"Quotation actions for " + quotation.quotationNumber} title="Quotation actions"><MoreHorizontal size={14}/></button>
        {quotationActionMenu===quotation.id&&<DropdownPortal open anchorRef={quotationActionAnchor} onClose={()=>setQuotationActionMenu(null)} align="right" stableGeometry className="w-48 rounded-card border border-line bg-panel p-1.5"><div role="menu">
          <button type="button" role="menuitem" onClick={()=>{setQuotationDetail(quotation);setQuotationActionMenu(null);}} className="flex w-full items-center gap-2 rounded-control px-3 py-2.5 text-left text-xs text-muted hover:bg-bg hover:text-fg"><Eye size={14}/>View quotation</button>
          {canManageProposals&&quotation.status==='draft'&&quotation.workflowVersion>0&&<button type="button" role="menuitem" onClick={()=>{openEditQuotation(quotation);setQuotationActionMenu(null);}} className="flex w-full items-center gap-2 rounded-control px-3 py-2.5 text-left text-xs text-muted hover:bg-bg hover:text-fg"><Edit3 size={14}/>Edit quotation</button>}
          {canConvert&&<button type="button" role="menuitem" onClick={()=>{void convertQuotationToInvoice(quotation);setQuotationActionMenu(null);}} className="flex w-full items-center gap-2 rounded-control px-3 py-2.5 text-left text-xs text-muted hover:bg-bg hover:text-fg"><Receipt size={14}/>Convert to invoice</button>}
          {canManageProposals&&quotation.status==='draft'&&<button type="button" role="menuitem" onClick={()=>{void deleteQuotation(quotation);setQuotationActionMenu(null);}} className="flex w-full items-center gap-2 rounded-control px-3 py-2.5 text-left text-xs text-danger hover:bg-danger/10"><Trash2 size={14}/>Delete quotation</button>}
        </div></DropdownPortal>}
      </div>
    </td>
  </tr>
})}

</tbody></table></FinanceRecordSurface>}</div>{filteredQuotations.length > 0 && <AdminTablePagination total={filteredQuotations.length} page={quotationPage} pageSize={quotationPageSize} onPageChange={setQuotationPage} onPageSizeChange={setQuotationPageSize} itemLabel="quotations" slug="finance-quotations-pagination" />}</AdminDataTableShell></AdminPanel></>
            </> },
            { key: 'pipeline', label: 'Pipeline review', content: <>
{quotationError || quotations.length === 0 ? (
  <AdminPanel className="ams-operational-panel ams-overview-panel" title="Pipeline stages">
    <DashboardEmptyState inset eyebrow="Client Billing"
      title={quotationError ? 'Quotation pipeline unavailable' : 'No quotations in the pipeline'}
      description={quotationError ? 'Refresh the quotation source before relying on pipeline totals.' : 'Create a quotation in the register to start tracking its progress.'}
      action={quotationError ? <DashboardControl variant="action" onClick={() => void loadQuotations()}>Retry quotations</DashboardControl> : undefined}
    />
  </AdminPanel>
) : <>
<section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"><FinanceMetricCard label="Total quotations" value={quotationMetrics.total} context="All records"  icon={<FileText size={15}/>}/><FinanceMetricCard label="Active pipeline" value={quotationMetrics.active} context="Draft through sent"  icon={<Clock3 size={15}/>}/><FinanceMetricCard label="Pipeline value" value={formatFinanceCardAmount(quotationMetrics.value,currency)} context="Records returned by the Finance service"  icon={<WalletCards size={15} />}/><FinanceMetricCard label="Accepted" value={quotationMetrics.accepted} context={quotationMetrics.approved+' approved ready to convert'}  icon={<CheckCircle2 size={15} className="text-success"/>} toneClassName="text-success"/></section>
<AdminPanel className="ams-operational-panel ams-overview-panel" title="Pipeline stages" description="Count and value by stage."><div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{(['draft','review','approved','sent','accepted','rejected'] as FinanceQuotationStatus[]).map((status)=>{const count=quotations.filter((q)=>q.status===status).length;const value=quotations.filter((q)=>q.status===status).reduce((sum,q)=>sum+q.total,0);return <div key={status} className="rounded-control border border-line bg-bg px-3 py-3"><div className="flex justify-between text-xs"><span className="font-medium text-fg">{quotationStatusLabel(status)}</span><span className="tabular-nums font-semibold">{count}</span></div><p className="mt-1 text-[10px] tabular-nums text-muted">{formatNativeAmount(value,currency,true)}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel"><div className="h-full rounded-full bg-series-3" style={{width:(quotationMetrics.value>0?Math.min(100,value/quotationMetrics.value*100):0)+'%'}}/></div></div>})}</div></AdminPanel>
</>}
            </> },
          ]} />
        </div>
      ) : financeView === 'income-expenses' ? (
        <div className="min-w-0 space-y-4">
          <>{!embeddedIncomeExpenseMode && <DashboardFilterGroup ariaLabel="Ledger type" value={incomeExpenseMode} onChange={value => setIncomeExpenseMode(value as typeof incomeExpenseMode)} options={[{value:'income',label:'Income'},{value:'expenses',label:'Expenses'}]} />}{incomeExpenseMode === 'expenses' && <AdminFilterToolbar slug="finance-income-expenses-ledger-filters" searchValue={expenseSearch} onSearchChange={setExpenseSearch} searchLabel="Search expenses" searchPlaceholder="Search expense or supplier" activeFilterCount={[expenseTypeFilter, expenseCategoryFilter, expensePeriodFilter].filter(value => value !== 'all').length} onReset={() => { setExpenseSearch(''); setExpenseTypeFilter('all'); setExpenseCategoryFilter('all'); setExpensePeriodFilter('all'); }} columns={4} compactFields actions={<>{expenseRecordCurrencyControl}<AdminComponentPeriodControl scopeLabel="Expense dates" matchDesktopWidth /></>}><AdminFilterField label="Type"><CustomSelect value={expenseTypeFilter} onChange={setExpenseTypeFilter} options={expenseTypeOptions} triggerClassName="w-full" aria-label="Expense type filter"/></AdminFilterField>
<AdminFilterField label="Category"><CustomSelect value={expenseCategoryFilter} onChange={setExpenseCategoryFilter} options={expenseCategoryOptions} triggerClassName="w-full" aria-label="Expense category filter"/></AdminFilterField>
<AdminFilterField label="Period"><CustomSelect value={expensePeriodFilter} onChange={(value) => setExpensePeriodFilter(value as typeof expensePeriodFilter)} options={expensePeriodOptions} triggerClassName="w-full" aria-label="Expense period filter"/></AdminFilterField>
<AdminFilterField label="Sort"><CustomSelect value={expenseSort} onChange={(value) => setExpenseSort(value as typeof expenseSort)} options={[{value:'date_desc',label:'Newest'},{value:'date_asc',label:'Oldest'},{value:'amount_high',label:'Highest amount'},{value:'amount_low',label:'Lowest amount'}]} triggerClassName="w-full" aria-label="Expense sort"/></AdminFilterField></AdminFilterToolbar>}
<AdminPanel className="ams-operational-panel ams-overview-panel" title={<>{incomeExpenseMode === 'expenses' ? 'Expense ledger' : 'Income & expenses ledger'}</>} description={<>{incomeExpenseMode === 'expenses' ? 'Record direct costs and their settlement status. Supplier bills and their payments belong in Supplier Bills.' : 'Review collected income and recorded operating spend from the same finance workspace.'}</>} actions={incomeExpenseMode === 'expenses' ? (<div className="flex flex-wrap items-center gap-2">
<DashboardControl onClick={exportExpensesCsv} disabled={expenseSourceBlocked || !filteredExpenses.length} variant="action" size="compact" className="ams-dashboard-card-action" icon={<Download size={14}/>}>Export CSV</DashboardControl>
{canManageInvoices && <DashboardControl onClick={openExpenseModal} disabled={expenseSourceBlocked} variant="primary" size="compact" className="ams-dashboard-card-action" icon={<Plus size={14}/>}>Record expense</DashboardControl>}</div>) : undefined} slug="finance-income-expenses-ledger" featureSlug="finance-income-expenses-ledger">
{incomeExpenseMode === 'income' && (invoiceSourceBlocked || invoices.length>0) && <AdminFilterToolbar searchValue={incomeSearch} onSearchChange={setIncomeSearch} searchLabel="Search income" searchPlaceholder="Search invoice or client" activeFilterCount={0} onReset={() => setIncomeSearch('')}>{currencyFilter}</AdminFilterToolbar>}
<AdminDataTableShell embedded>

  {incomeExpenseMode === 'income' ? (
    <div className="space-y-0">
      <div className="min-w-0">
        {incomeRows.length === 0 ? (
          <div className="p-4"><EmptyState title="No income recorded" description="Recorded payments will appear here."/></div>
        ) : (
          <FinanceRecordSurface caption="Received payments"><table className="ams-finance-table min-w-[900px] border-separate border-spacing-0 text-xs">
            <thead><tr><th className="w-[22%]">Payment</th><th className="w-[27%]">Client</th><th className="w-[13%]">Received</th><th className="w-[18%]">Method</th><th className="w-[15%] text-right">Amount</th><th className="w-[48px] text-right">Action</th></tr></thead>
            <tbody>
              {paginatedIncomeRows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <button type="button" onClick={() => { const invoice = currencyInvoices.find((item) => item.id === row.invoiceId); if (invoice) openPrintPreview(invoice); }} className="font-semibold tabular-nums text-xs text-fg hover:text-accent-text">{row.invoiceNumber}</button>
                    <p className="mt-1 text-[10px] text-muted">{row.reference || "Recorded payment"}</p>
                  </td>
                  <td><p className="truncate text-xs font-medium text-fg">{row.clientCompany}</p><p className="mt-1 text-[10px] text-muted">{row.invoiceNumber}</p></td>
                  <td className="tabular-nums text-muted">{formatFinanceTableDate(row.date)}</td>
                  <td><p className="text-xs text-fg capitalize">{String(row.method || "Other").replace("_"," ")}</p><p className="mt-1 text-[10px] text-muted">Collected income</p></td>
                  <td className="text-right"><p className="text-xs font-semibold tabular-nums text-success">{formatNativeAmount(row.amount, row.currency, true)}</p></td>
                  <td><div className="flex justify-end"><button type="button" onClick={() => { const invoice = currencyInvoices.find((item) => item.id === row.invoiceId); if (invoice) openPrintPreview(invoice); }} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" aria-label="View payment invoice" title="View invoice"><Eye size={14}/></button></div></td>
                </tr>
              ))}
            </tbody>
          </table></FinanceRecordSurface>
        )}
      </div>
      <AdminTablePagination total={incomeRows.length} page={incomePage} pageSize={incomePageSize} onPageChange={setIncomePage} onPageSizeChange={setIncomePageSize} itemLabel="payments" slug="finance-income-pagination" />
    </div>
  ) : (
    <div className="space-y-0">
      <div className="min-w-0">
        {filteredExpenses.length === 0 ? (
          <DashboardEmptyState inset eyebrow="Finance" icon={<Receipt size={18}/>} title={loading ? 'Loading expenses…' : expenseSourceUnavailable ? 'Expense data unavailable' : currencyExpenses.length === 0 ? 'No expenses in ' + currency : 'No matching expenses'} description={loading ? 'Loading the latest expense records.' : expenseSourceUnavailable ? 'The expense source could not be loaded. Retry before relying on this list.' : currencyExpenses.length===0 ? 'Record direct operating or project expenses in their original currency.' : 'Adjust the search or filters.'}/>
        ) : (
          <FinanceRecordSurface caption="Expense ledger"><table className="ams-finance-table ams-expense-priority-table min-w-[1080px] border-separate border-spacing-0 text-xs">
            <thead><tr><th>Expense</th><th className="text-right">Amount</th><th>Date</th><th>Payment status</th><th>Supplier</th><th>Category</th><th>Project</th><th>Schedule</th><th className="w-[88px] text-right">Actions</th></tr></thead>
            <tbody>
              {paginatedExpenses.map((expense) => {
                const vendor = expense.vendorId ? vendors.find((item) => item.id === expense.vendorId) : undefined;
                const supplierLabel = !expense.vendorId
                  ? 'Unlinked'
                  : vendor
                    ? vendor.companyName || vendor.name
                    : vendorSourceBlocked
                      ? 'Vendor data unavailable'
                      : 'Linked vendor unavailable';
                const paymentStatusLabel = expense.status==='draft'?(expense.reviewReturned?'Returned for correction':'Pending approval'):expense.paymentStatus === 'paid'
                  ? 'Paid'
                  : expense.paymentStatus === 'partially_paid'
                    ? 'Partially paid'
                    : expense.paymentStatus === 'unpaid'
                      ? 'Unpaid'
                      : 'Not recorded';
                const paymentStatusTone = expense.paymentStatus === 'paid'
                  ? 'border-success/30 bg-success/10 text-success'
                  : expense.paymentStatus === 'partially_paid'
                    ? 'border-warning/30 bg-warning/10 text-warning'
                    : 'border-line bg-bg text-muted';
                return (
                <tr key={expense.id}>
                  <td>
                    <button type="button" onClick={() => {setExpenseApprovalEvidence(expense.evidenceReference||expense.receiptUrl||'');setExpenseDetail(expense);}} className="text-left">
                      <p className="max-w-[330px] truncate text-xs font-medium text-fg hover:text-accent-text">{expense.description}</p>
                      <p className="mt-1 text-[10px] text-muted">{expense.recordedByUsername || "Unknown user"} · {expense.type || "OpEx"}</p>
                    </button>
                  </td>
                  <td className="text-right"><span className="text-xs font-semibold tabular-nums text-fg">{formatNativeAmount(expense.amount, expense.currency || currency, true)}</span></td>
                  <td className="tabular-nums text-muted">{formatFinanceTableDate(expense.date)}</td>
                  <td><span className={'inline-flex whitespace-nowrap rounded-badge border px-2 py-1 text-[10px] font-semibold ' + paymentStatusTone}>{paymentStatusLabel}</span></td>
                  <td>
                    <p className="max-w-[220px] truncate text-xs font-medium text-fg">{supplierLabel}</p>
                    <p className="mt-1 text-[10px] text-muted">{vendor ? (vendor.companyName && vendor.companyName !== vendor.name ? vendor.name : 'Supplier record') : expense.vendorId ? 'Saved vendor reference' : 'No supplier link recorded'}</p>
                  </td>
                  <td><p className="text-xs text-fg">{expense.category}</p><p className="mt-1 text-[10px] text-muted">{expense.receiptUrl ? "Receipt attached" : "No receipt"}</p></td>
                  <td><span className="text-xs text-fg">{projectsById.get(expense.projectId || "")?.name || "Unassigned"}</span></td>
                  <td><p className="text-xs text-fg">{expense.recurringInterval && expense.recurringInterval !== "none" ? expense.recurringInterval : "One-time"}</p><p className="mt-1 text-[10px] text-muted">{expense.recurringInterval && expense.recurringInterval !== "none" ? "Recurring" : "Single charge"}</p></td>
                  <td><div className="ams-table-actions"><button type="button" onClick={()=>{setExpenseApprovalEvidence(expense.evidenceReference||expense.receiptUrl||'');setExpenseDetail(expense);}} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-panel-hover hover:text-fg" aria-label={'Open expense '+expense.description} title="Open expense"><Eye size={14}/></button>{canManageInvoices&&getExpensePaidAmount(expense)===0&&<button type="button" onClick={() => setConfirmAction({ type: "expense", id: expense.id, label: expense.description })} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger" aria-label="Void expense" title="Void expense"><Trash2 size={14}/></button>}</div></td>
                </tr>
                );
              })}
            </tbody>
          </table></FinanceRecordSurface>
        )}
      </div>
      {filteredExpenses.length > 0 && <AdminTablePagination total={filteredExpenses.length} page={expensePage} pageSize={expensePageSize} onPageChange={setExpensePage} onPageSizeChange={setExpensePageSize} itemLabel="expenses" slug="finance-expenses-pagination" />}
    </div>
  )}
</AdminDataTableShell></AdminPanel>
{incomeExpenseMode === 'expenses' ? (expenseSourceBlocked || currencyExpenses.length === 0 ? null : (
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <FinanceMetricCard label="Expenses YTD" value={formatFinanceCardAmount(ytdExpenses,currency)} context="Recorded expense date in the current year" icon={<ArrowDown size={15}/>}  />
              <FinanceMetricCard label="Expense records" value={currencyExpenses.filter((expense) => String(expense.date || '').slice(0,4) === String(currentYear)).length} context="Current year · selected currency" icon={<FileText size={15}/>} />
              <FinanceMetricCard label="Average expense" value={formatFinanceCardAmount(currencyExpenses.length ? currencyExpenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0) / currencyExpenses.length : 0,currency)} context="Across loaded expense records" icon={<WalletCards size={15}/>} />
              <FinanceMetricCard label="Recurring expenses" value={currencyExpenses.filter((expense) => expense.recurringInterval && expense.recurringInterval !== 'none').length} context="Scheduled cadence recorded" icon={<RefreshCw size={15}/>} />
            </section>
          )) : (
            <section className="grid grid-cols-2 gap-3 xl:grid-cols-4"><FinanceMetricCard label="Income YTD" value={formatFinanceCardAmount(ytdCollected,currency)} context={ytdCollectionRate.toFixed(1)+'% collected vs issued'} sparkline={hasTrendData?financeChartData.map((point) => point.inflow):undefined} sparklineLabel="Recorded monthly cash flow" icon={<WalletCards size={15} className="text-success"/>} toneClassName="text-success"/><FinanceMetricCard label="Invoiced YTD" value={formatFinanceCardAmount(ytdInvoiced,currency)} context="Issued billings"  icon={<Receipt size={15}/>}/><FinanceMetricCard label="Expenses YTD" value={formatFinanceCardAmount(ytdExpenses,currency)} context={currencyExpenses.length+' expense records'} sparkline={hasTrendData?financeChartData.map((point) => point.outflow):undefined} sparklineLabel="Recorded monthly expenses" icon={<ArrowDown size={15}/>}/><FinanceMetricCard label="Net cash YTD" value={formatFinanceCardAmount(ytdNetCash,currency)} context="Collected less expenses" sparkline={hasTrendData?financeChartData.map((point) => point.net):undefined} sparklineLabel="Recorded monthly net cash" icon={<TrendingUp size={15}/>} toneClassName={ytdNetCash>=0?'text-success':'text-danger'}/></section>
          )}
          </>
        </div>
      ) : financeView === 'vendor-payments' ? (
        <div className="min-w-0 space-y-4">
          <><AdminFilterToolbar slug="finance-vendor-payments-ledger-filters" searchValue={vendorPaymentSearch} onSearchChange={setVendorPaymentSearch} searchLabel="Search vendor payments" searchPlaceholder="Search vendor, company or contract" activeFilterCount={[vendorPaymentVendorFilter, vendorPaymentStatusFilter].filter(value => value !== 'all').length} onReset={() => { setVendorPaymentSearch(''); setVendorPaymentStatusFilter('all'); setVendorPaymentVendorFilter('all'); }} columns={3} compactFields actions={<>{expenseRecordCurrencyControl}<AdminComponentPeriodControl scopeLabel="Contract due dates" matchDesktopWidth /></>}><AdminFilterField label="Supplier"><CustomSelect value={vendorPaymentVendorFilter} onChange={setVendorPaymentVendorFilter} options={[{value:'all',label:'All vendors'}, ...vendors.map((vendor) => ({value:vendor.id,label:vendor.name}))]} triggerClassName="w-full" aria-label="Vendor"/></AdminFilterField>
<AdminFilterField label="Payment status"><CustomSelect value={vendorPaymentStatusFilter} onChange={(value) => setVendorPaymentStatusFilter(value as VendorPaymentStatus | 'all')} options={[{value:'all',label:'All payment states'},{value:'scheduled',label:'Scheduled'},{value:'partial',label:'Partially paid'},{value:'paid',label:'Paid'},{value:'overdue',label:'Overdue'}]} triggerClassName="w-full" aria-label="Payment status"/></AdminFilterField>
<AdminFilterField label="Sort"><CustomSelect value={vendorPaymentSort} onChange={(value) => setVendorPaymentSort(value as typeof vendorPaymentSort)} options={[{value:'due_asc',label:'Due soonest'},{value:'due_desc',label:'Due latest'},{value:'amount_high',label:'Highest amount'},{value:'amount_low',label:'Lowest amount'}]} triggerClassName="w-full" aria-label="Sort"/></AdminFilterField></AdminFilterToolbar><AdminPanel className="ams-operational-panel ams-overview-panel" title={<>Contract-linked vendor payments</>} description={<>Track payments against vendor contracts separately from bill settlements in the Accounts Payable register.</>} actions={<div className="flex flex-wrap items-center gap-2">
                    <DashboardControl onClick={exportVendorPaymentsCsv} disabled={expenseSourceBlocked || vendorSourceBlocked || !filteredVendorPayments.length} variant="action" size="compact" className="ams-dashboard-card-action" icon={<Download size={14}/>}>Export CSV</DashboardControl>
                    {canManageInvoices && <DashboardControl onClick={() => openVendorPaymentModal()} disabled={expenseSourceBlocked || vendorSourceBlocked || vendorPaymentRecords.length === 0} variant="primary" size="compact" className="ams-dashboard-card-action" icon={<Plus size={14}/>}>Record payment</DashboardControl>}
                  </div>} slug="finance-vendor-payments-ledger" featureSlug="finance-vendor-payments-ledger"><AdminDataTableShell embedded>


            <div className="min-w-0">
              {filteredVendorPayments.length === 0 ? (
                <DashboardEmptyState inset eyebrow="Finance" icon={<Receipt size={18}/>}
                    title={loading ? 'Loading contract payments…' : expenseSourceUnavailable || vendorSourceUnavailable ? 'Contract payment sources unavailable' : 'No matching contract payments'}
                    description={loading ? 'Loading suppliers and recorded payments.' : expenseSourceUnavailable || vendorSourceUnavailable ? 'Retry the affected source before relying on these amounts.' : vendors.length ? 'No contracts match the current filters or currency.' : 'Add a supplier and contract before recording contract-linked payments.'}
                  />
              ) : (
                <FinanceRecordSurface caption="Vendor contract payments"><table className="ams-finance-table min-w-[1120px] border-separate border-spacing-0 text-xs">
                  <thead><tr><th className="w-[23%]">Vendor / contract</th><th className="w-[12%]">Due date</th><th className="w-[13%] text-right">Amount</th><th className="w-[13%] text-right">Paid</th><th className="w-[13%] text-right">Outstanding</th><th className="w-[12%]">Status</th><th className="w-[48px] text-right">Action</th></tr></thead>
                  <tbody>
                    {paginatedVendorPayments.map((row) => (
                      <tr key={row.id} className="group cursor-pointer hover:bg-bg" onClick={() => setVendorPaymentDetail(row)}>
                        <td>
                          <p className="font-medium text-fg">{row.vendor.companyName || row.vendor.name}</p>
                          <p className="mt-1 text-[10px] text-muted">{row.contract.title} · {row.vendor.name}</p>
                        </td>
                        <td><p className="tabular-nums text-fg">{vendorPaymentFormatDate(row.dueDate)}</p><p className="mt-1 text-[10px] text-muted">{row.status === 'overdue' ? Math.abs(getDaysUntilDue(row.dueDate)) + ' days overdue' : getDaysUntilDue(row.dueDate) === 0 ? 'Due today' : getDaysUntilDue(row.dueDate) > 0 ? 'Due in ' + getDaysUntilDue(row.dueDate) + ' days' : 'Past due'}</p></td>
                        <td className="text-right"><span className="font-semibold tabular-nums text-fg">{formatNativeAmount(row.amount, currency, true)}</span></td>
                        <td className="text-right"><span className="font-semibold tabular-nums text-success">{formatNativeAmount(row.paidAmount, currency, true)}</span></td>
                        <td className="text-right"><span className={"font-semibold tabular-nums " + (row.amount - row.paidAmount > 0 ? "text-warning" : "text-success")}>{formatNativeAmount(Math.max(0,row.amount-row.paidAmount), currency, true)}</span></td>
                        <td><span className={'inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + vendorPaymentStatusTone[row.status]}>{vendorPaymentStatusLabel[row.status]}</span></td>
                        <td onClick={(event) => event.stopPropagation()}>
                          <div className="flex justify-end gap-1.5">
                            <button type="button" className="ams-table-action" onClick={() => setVendorPaymentDetail(row)}>View</button>
                            {canManageInvoices && row.status !== 'paid' && <button type="button" className="ams-table-action" data-primary="true" onClick={() => openVendorPaymentModal(row)}>Pay</button>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table></FinanceRecordSurface>
              )}
            </div>
            {filteredVendorPayments.length > 0 && <AdminTablePagination total={filteredVendorPayments.length} page={vendorPaymentPage} pageSize={vendorPaymentPageSize} onPageChange={setVendorPaymentPage} onPageSizeChange={setVendorPaymentPageSize} itemLabel="vendor payments" slug="finance-vendor-payments-pagination" />}
          </AdminDataTableShell></AdminPanel>
          <section className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <FinanceMetricCard label="Scheduled" value={loading || expenseSourceUnavailable || vendorSourceUnavailable ? "—" : String(vendorPaymentMetrics.scheduled)} context="Upcoming vendor payments" icon={<Clock3 size={15}/>} />
            <FinanceMetricCard label="Overdue" value={loading || expenseSourceUnavailable || vendorSourceUnavailable ? "—" : String(vendorPaymentMetrics.overdue)} context="Payments past due" icon={<AlertCircle size={15} className="text-danger"/>} toneClassName="text-danger" />
            <FinanceMetricCard label="Paid" value={loading || expenseSourceUnavailable || vendorSourceUnavailable ? "—" : formatFinanceCardAmount(vendorPaymentMetrics.paid, currency)} context="Fully paid contracts · all dates" icon={<CheckCircle2 size={15} className="text-success"/>} toneClassName="text-success" />
            <FinanceMetricCard label="Outstanding" value={loading || expenseSourceUnavailable || vendorSourceUnavailable ? "—" : formatFinanceCardAmount(vendorPaymentMetrics.outstanding, currency)} context="Remaining obligations" icon={<WalletCards size={15} className="text-warning"/>} toneClassName="text-warning" />
          </section>
          </>
        </div>
      ) : financeView === 'tax-retainers' ? (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4"><FinanceMetricCard label="Tax provision" value={formatFinanceCardAmount(taxProvision,currency)} context="Tax across issued invoices"  icon={<Receipt size={15}/>}/><FinanceMetricCard label="Tax collected" value={formatFinanceCardAmount(taxCollected,currency)} context={(taxProvision>0?((taxCollected/taxProvision)*100).toFixed(1):'0.0')+'% of provision'} icon={<BadgeCheck size={15} className="text-success"/>} toneClassName="text-success"/><FinanceMetricCard label="Tax outstanding" value={formatFinanceCardAmount(taxOutstanding,currency)} context="Provision not collected" icon={<Hourglass size={15} className="text-warning"/>} toneClassName="text-warning"/><FinanceMetricCard label="Retainer billed" value={formatFinanceCardAmount(retainerBilled,currency)} context={(retainerBilled>0?((retainerCollected/retainerBilled)*100).toFixed(1):'0.0')+'% collected'} sparkline={retainerInvoices.length?financeChartData.map((point) => point.retainerTarget):undefined} sparklineLabel="Recorded monthly retainers" icon={<TrendingUp size={15}/>}/></section>
          <section className="space-y-5"><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><div className="flex items-start justify-between gap-4"><div><h2 className="text-sm font-semibold text-fg">Retainer ledger</h2><p className="mt-1 text-xs text-muted">Billing and collected value for retainer invoices.</p></div></div></div><div className="overflow-hidden"><table className="ams-finance-table table-fixed border-separate border-spacing-0 text-xs">
<thead><tr>
  <th className="w-[22%]">Invoice</th>
  <th className="w-[24%]">Client</th>
  <th className="w-[11%]">Issued</th>
  <th className="w-[11%]">Due</th>
  <th className="w-[13%] text-right">Billed</th>
  <th className="w-[13%] text-right">Collected</th>
  <th className="w-[10%]">Status</th>
</tr></thead>
<tbody className="divide-y divide-line">
{paginatedRetainerLedgerInvoices.map((invoice)=><tr key={invoice.id}>
  <td>
    <button type="button" onClick={()=>openPrintPreview(invoice)} className="font-semibold tabular-nums text-fg hover:text-accent-text">{invoice.invoiceNumber}</button>
    <p className="mt-1 text-[10px] text-muted">{invoice.paymentTerms || "Retainer invoice"}</p>
  </td>
  <td><p className="font-medium text-fg">{invoice.clientCompany||invoice.clientName}</p><p className="mt-1 text-[10px] text-muted">{invoice.clientName}</p></td>
  <td className="tabular-nums text-muted">{formatFinanceTableDate(invoice.issueDate)}</td>
  <td className="tabular-nums text-muted">{formatFinanceTableDate(invoice.dueDate)}</td>
  <td className="text-right font-semibold tabular-nums text-fg">{formatNativeAmount(invoice.total,invoice.currency,true)}</td>
  <td className="text-right font-semibold tabular-nums text-success">{formatNativeAmount(getInvoiceCollectedInRange(invoice,yearStart,yearEnd),invoice.currency,true)}</td>
  <td><StatusBadge status={invoice.status}/></td>
</tr>)}
</tbody></table></div>{retainerLedgerInvoices.length > 0 && <AdminTablePagination total={retainerLedgerInvoices.length} page={retainerPage} pageSize={retainerPageSize} onPageChange={setRetainerPage} onPageSizeChange={setRetainerPageSize} itemLabel="retainer invoices" slug="finance-retainer-pagination" />}</section>
            <div className="grid gap-5 lg:grid-cols-2"><section className="rounded-card border border-line bg-panel p-4"><div className="border-b border-line pb-3"><h2 className="text-sm font-semibold text-fg">Tax provision</h2><p className="mt-1 text-xs text-muted">Provision versus collected and outstanding tax.</p></div><div className="mt-4 space-y-3">{[{label:'Provision',value:taxProvision,tone:'bg-series-1'},{label:'Collected',value:taxCollected,tone:'bg-success'},{label:'Outstanding',value:taxOutstanding,tone:'bg-warning'}].map((item)=>{const percent=taxProvision>0?Math.min(100,item.value/taxProvision*100):0;return <div key={item.label}><div className="flex justify-between text-xs"><span className="text-muted">{item.label}</span><span className="font-medium tabular-nums">{formatNativeAmount(item.value,currency,true)}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-bg"><div className={'h-full rounded-full '+item.tone} style={{width:percent+'%'}}/></div></div>})}</div><button type="button" onClick={exportTaxCsv} disabled={!currencyInvoices.length} className={actionClass+' mt-5 w-full'}><Download size={14}/>Export tax detail</button></section><section className="rounded-card border border-line bg-panel p-4"><div className="flex justify-between gap-3"><div><h2 className="text-sm font-semibold text-fg">Retainer collection</h2><p className="mt-1 text-xs text-muted">Collection against billed retainers.</p></div><span className="text-sm font-semibold tabular-nums">{retainerBilled>0?((retainerCollected/retainerBilled)*100).toFixed(1):'0.0'}%</span></div><div className="mt-4 h-2 rounded-full bg-bg overflow-hidden"><div className="h-full rounded-full bg-success" style={{width:(retainerBilled>0?Math.min(100,retainerCollected/retainerBilled*100):0)+'%'}}/></div><div className="mt-2 flex justify-between text-[10px] tabular-nums text-muted"><span>{formatFinanceCardAmount(retainerCollected,currency)}</span><span>{formatFinanceCardAmount(retainerBilled,currency)}</span></div></section></div>
          </section>
        </div>
      ) : financeView === 'financial-reports' ? (
        <div className="space-y-5">
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4"><FinanceMetricCard label="Net cash YTD" value={formatFinanceCardAmount(ytdNetCash,currency)} context="Collected less expenses" sparkline={hasTrendData?financeChartData.map((point) => point.net):undefined} sparklineLabel="Recorded monthly net cash" icon={<TrendingUp size={15}/>} toneClassName={ytdNetCash>=0?'text-success':'text-danger'}/><FinanceMetricCard label="Collection rate" value={ytdCollectionRate.toFixed(1)+'%'} context="Collected vs issued" icon={<BarChart3 size={15}/>}/><FinanceMetricCard label="Operating margin" value={(Number.isFinite(operatingMarginValue)?operatingMarginValue:quarterMargin).toFixed(1)+'%'} context="Target ≥ 35%" sparkline={financeChartData.map((point) => point.inflow > 0 ? (point.net / point.inflow) * 100 : 0)} icon={<TrendingUp size={15}/>}/><FinanceMetricCard label="Outstanding" value={formatFinanceCardAmount(derivedMetrics.totalOutstanding,currency)} context={pendingInvoiceCount+' invoices open'} icon={<Hourglass size={15} className="text-warning"/>} toneClassName="text-warning"/></section>
          <section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><div className="flex justify-between gap-3"><div><h2 className="text-sm font-semibold text-fg">Cash Flow vs Operating Burn</h2><p className="mt-1 text-xs text-muted">Actual collections versus recorded operating spend. Dotted line = net cash.</p></div><span className="rounded-badge border border-line bg-bg px-2 py-1 text-[10px] text-muted">{reportingQuarter?.label||'Current period'}</span></div></div><div className="p-4">{cashFlowChart}</div></section>
          <section className="grid gap-5 xl:grid-cols-3"><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><h2 className="text-sm font-semibold text-fg">Invoice status mix</h2><p className="mt-1 text-xs text-muted">Current reporting quarter.</p></div><div className="space-y-2 p-4">{quarterStatusRows.map((row)=><div key={row.status} className="flex justify-between rounded-control border border-line bg-bg px-3 py-2.5"><StatusBadge status={row.status}/><span className="text-xs font-semibold tabular-nums">{row.count}</span></div>)}</div></section><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><h2 className="text-sm font-semibold text-fg">Expense mix</h2><p className="mt-1 text-xs text-muted">Top categories by quarter spend.</p></div><div className="space-y-3 p-4">{quarterExpenseCategories.length===0?<EmptyState title="No expense categories" description="Actual expense records will appear here."/>:quarterExpenseCategories.slice(0,5).map(([category,amount])=><div key={category}><div className="flex justify-between gap-3 text-xs"><span className="truncate text-muted">{category}</span><span className="tabular-nums font-medium">{formatNativeAmount(amount,currency,true)}</span></div><div className="mt-1.5 h-1.5 rounded-full bg-bg overflow-hidden"><div className="h-full rounded-full bg-series-3" style={{width:(quarterExpenses>0?Math.min(100,amount/quarterExpenses*100):0)+'%'}}/></div></div>)}</div></section><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><h2 className="text-sm font-semibold text-fg">Report controls</h2><p className="mt-1 text-xs text-muted">Audit context and export.</p></div><div className="grid grid-cols-2 gap-2 p-4">{[['Period',reportingQuarter?.label||'—'],['Invoices',String(serverMetrics?serverMetrics.totalInvoicesCount:ledgerInvoices.length)],['Open',String(pendingInvoiceCount)],['Overdue',String(criticalOverdueCount)],['Retainer',formatFinanceCardAmount(retainerBilled,currency)],['Tax due',formatFinanceCardAmount(taxOutstanding,currency)]].map(([label,value])=><div key={label} className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">{label}</p><p className="mt-1 text-sm font-semibold tabular-nums">{value}</p></div>)}</div><div className="border-t border-line p-4"><button type="button" onClick={exportReportCsv} disabled={!financeChartData.length} className={actionClass+' w-full'}><Download size={14}/>Export financial report</button></div></section></section>
        </div>
      ) : (
        <div className="space-y-5">
          {!embedded && invoiceSummary}
{!embedded && (
          <section className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]"><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><div className="flex justify-between gap-3"><div><h2 className="text-sm font-semibold text-fg">Cash Flow vs Operating Burn</h2><p className="mt-1 text-xs text-muted">Six-month view of actual cash collected versus recorded operating spend.</p></div><div className="shrink-0 rounded-control border border-line bg-bg px-3 py-2 text-right">
  <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-muted">Quarter net cash</p>
  <p className={'mt-0.5 text-sm font-semibold tabular-nums '+(quarterNetCash>=0?'text-success':'text-danger')}>{formatFinanceCardAmount(quarterNetCash,currency)}</p>
</div></div></div><div className="p-4">{cashFlowChart}</div></section><section className="rounded-card border border-line bg-panel overflow-hidden"><div className="border-b border-line p-4"><h2 className="text-sm font-semibold text-fg">Aging receivables</h2><p className="mt-1 text-xs text-muted">{formatFinanceCardAmount(derivedMetrics.totalOutstanding,currency)} outstanding across 5 aging buckets.</p></div><div className="p-4"><div className="flex h-2.5 overflow-hidden rounded-full bg-bg border border-line">{agingBuckets.map((bucket)=><div key={bucket.label} className={'h-full '+(bucket.tone==='success'?'bg-success':bucket.tone==='warning'?'bg-warning':'bg-danger')} style={{width:bucket.percent+'%'}}/>)}</div><div className="mt-4 space-y-2.5">{agingBuckets.map((bucket)=><div key={bucket.label} className="flex items-center justify-between rounded-control border border-line bg-bg px-3 py-3"><div><p className="text-xs font-medium text-fg">{bucket.label}</p><p className="mt-1 text-[10px] text-muted">{bucket.count} account{bucket.count===1?'':'s'}</p></div><div className="text-right"><p className="text-xs font-semibold tabular-nums">{formatNativeAmount(bucket.amount,currency,true)}</p><p className="mt-1 text-[10px] text-muted">{bucket.percent}%</p></div></div>)}</div><button type="button" onClick={()=>setDunningOpen(true)} disabled={!actionRequiredInvoices.length} className={actionClass+' mt-4 w-full'}><Send size={14}/>Prepare collection notices</button></div></section></section>
          )}
<FinanceWorksheetSections label="Client billing workspace" controls={billingControls} sections={[
{ key: 'register', label: embeddedReceivablesOnly ? 'Open invoices' : 'Invoice register', content: <>
<><AdminPanel className="ams-operational-panel ams-overview-panel" title={<>{embeddedReceivablesOnly ? 'Open invoices' : 'Invoice register'}</>} description={<>
            {embeddedReceivablesOnly
              ? 'Outstanding client invoices only · record and review payments in this tab.'
              : (ledgerPeriod === 'all' ? 'All periods' : reportingQuarter?.label || 'Current quarter') + ' · Search, filter, and manage billing records.'}
          </>} actions={<div className="flex min-w-0 w-full flex-wrap items-center gap-2 sm:w-auto">
          {invoiceSourceUnavailable && <DashboardControl onClick={() => void loadData(true)} disabled={refreshing} variant="action" size="compact" className="ams-dashboard-card-action" icon={<RefreshCw size={14}/>}>Retry invoices</DashboardControl>}
          <DashboardControl onClick={exportInvoicesCsv} disabled={invoiceSourceBlocked || !filteredInvoices.length} variant="action" size="compact" className="ams-dashboard-card-action" icon={<Download size={14}/>}>Export CSV</DashboardControl>
          {!headerCreateAction && !embeddedReceivablesOnly && canCreateInvoice && !invoiceSourceBlocked && <DashboardControl onClick={openCreateInvoice} variant="primary" size="compact" className="ams-dashboard-card-action" icon={<Plus size={14}/>}>New invoice</DashboardControl>}
        </div>} slug="finance-invoice-ledger" featureSlug="finance-invoice-ledger">
{(invoiceSourceBlocked || invoices.length>0 || Boolean(clientContextId)) && <AdminFilterToolbar slug="finance-invoice-ledger-filters" searchValue={search} onSearchChange={setSearch} searchLabel="Search invoices" searchPlaceholder="Search invoice, client or project" activeFilterCount={[statusFilter, paymentFilter, dueFilter].filter(value => value !== 'all').length + Number(ledgerPeriod !== 'all')} onReset={() => { setSearch(''); setStatusFilter('all'); setPaymentFilter('all'); setDueFilter('all'); setLedgerPeriod('all'); }} columns={4} compactFields><AdminFilterField label="Invoice status"><CustomSelect stable
            value={statusFilter}
            onChange={setStatusFilter}
            options={embeddedReceivablesOnly ? statusOptions.filter((option) => ['all', 'sent', 'partially_paid', 'overdue'].includes(option.value)) : statusOptions} className="min-w-0" triggerClassName="min-w-0"
           aria-label="Invoice status"/></AdminFilterField>
<AdminFilterField label="Payment status"><CustomSelect stable
            value={paymentFilter}
            onChange={(value) => setPaymentFilter(value as PaymentFilter)}
            options={[
              {value:'all',label:'All payment states'},
              {value:'unpaid',label:'Unpaid'},
              {value:'partial',label:'Partially paid'},
              {value:'paid',label:'Paid'}
            ]} className="min-w-0" triggerClassName="min-w-0"
           aria-label="Payment status"/></AdminFilterField>
<AdminFilterField label="Due date"><CustomSelect stable
            value={dueFilter}
            onChange={setDueFilter}
            options={[
              {value:'all',label:'All due states'},
              {value:'due_soon',label:'Due within 7 days'},
              {value:'overdue',label:'Overdue'},
              {value:'later',label:'Due later'}
            ]} className="min-w-0" triggerClassName="min-w-0"
           aria-label="Due date"/></AdminFilterField>
<AdminFilterField label="Sort"><CustomSelect stable
            value={sort}
            onChange={(value) => setSort(value as SortKey)}
            options={sortOptions} className="min-w-0" triggerClassName="min-w-0"
           aria-label="Sort"/></AdminFilterField>
  <AdminFilterField label="Invoice period">
    <DashboardFilterGroup ariaLabel="Invoice period" value={ledgerPeriod} onChange={value => { setLedgerPeriod(value as LedgerPeriod); setStatusFilter('all'); }} options={[{value:'reporting-quarter',label:'Current quarter'},{value:'all',label:'All periods'}]} />
  </AdminFilterField>
  <fieldset className="col-span-full min-w-0">
    <legend className="mb-2 text-xs font-medium text-muted">Visible columns</legend>
    <div className="flex flex-wrap gap-2">
      {([
        ['client', 'Client & project'],
        ['timeline', 'Issue and due dates'],
        ['billing', 'Amounts'],
        ['status', 'Status'],
        ['actions', 'Actions'],
      ] as const).map(([key, label]) => (
        <DashboardControl key={key} variant="filter" size="compact"
          active={columnVisibility[key]} ariaPressed={columnVisibility[key]}
          onClick={() => setColumnVisibility(current => ({ ...current, [key]: !current[key] }))}>
          {label}
        </DashboardControl>
      ))}
    </div>
  </fieldset>
</AdminFilterToolbar>}
<AdminDataTableShell embedded>
  {clientContextId && (
    <div className="flex flex-col gap-2 border-b border-line bg-bg px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-5" role="status" data-ams-slug="finance-invoice-client-context">
      <div className="min-w-0">
        <p className="font-medium text-fg">Invoices linked to Client: {clientContextName}</p>
        <p className="mt-1 text-[10px] leading-4 text-muted">The register uses the canonical client ID. This filter applies to the invoice register only; supporting summary views keep their existing scope.</p>
      </div>
      <button type="button" onClick={clearClientContext} className={actionClass + ' shrink-0'} data-ams-slug="finance-invoice-client-context-clear">Clear client filter</button>
    </div>
  )}
  <div className="min-w-0">{filteredInvoices.length===0?<div className="p-4"><EmptyState title={loading ? 'Loading invoices…' : invoiceSourceUnavailable ? 'Invoice data unavailable' : embeddedReceivablesOnly ? 'No outstanding receivables' : 'No invoices found'} description={loading ? 'Loading the latest invoice records.' : invoiceSourceUnavailable ? 'The invoice source could not be loaded. Retry before relying on this list or creating a new invoice.' : embeddedReceivablesOnly ? invoices.length===0 ? 'No client invoices are recorded yet. Open Client Invoices to start billing.' : 'No open invoice balances match the current filters.' : invoices.length === 0 ? (canManageInvoices?'Create an invoice for completed or agreed client work.':'No client invoices have been recorded in your accessible scope.') : 'No invoices match the current filters.'} action={!invoiceSourceBlocked && embeddedReceivablesOnly && invoices.length===0 ? <DashboardControl to="/admin/finance?tab=revenue" variant="quiet">Open client invoices</DashboardControl> : !headerCreateAction && !invoiceSourceBlocked && canManageInvoices && !embeddedReceivablesOnly ? <DashboardControl onClick={openCreateInvoice} variant="action" icon={<Plus size={15}/>}>Create invoice</DashboardControl> : undefined}/></div>:<FinanceRecordSurface caption="Invoice ledger"><table className="ams-finance-table min-w-[1120px] table-fixed border-separate border-spacing-0 text-xs">
<thead><tr>
  <th className="w-[20%]">Invoice</th>
  {columnVisibility.client&&<th className="w-[19%]">Client & project</th>}
  {columnVisibility.timeline&&<><th className="w-[10%]">Issued</th><th className="w-[10%]">Due</th></>}
  {columnVisibility.billing&&<><th className="w-[12%] text-right">Total</th><th className="w-[12%] text-right">Balance</th></>}
  {columnVisibility.status&&<th className="w-[10%]">Status</th>}
  {columnVisibility.actions&&<th className="w-[17%] text-right">Actions</th>}
</tr></thead>
<tbody className="divide-y divide-line">
{paginatedInvoices.map((invoice)=>{
  const balance=Number(invoice.balanceDue??(invoice.total-(invoice.amountPaid||0)));
  const project=projectsById.get(invoice.projectId);
  const overdue=isPastDueInvoice(invoice);
  return <tr key={invoice.id} className="group align-top transition-colors hover:bg-bg">
    <td className="px-5 py-4">
      <div className="flex items-start gap-2.5">
        <span className={'mt-1.5 h-2 w-2 shrink-0 rounded-full '+(overdue?'bg-danger':invoice.status==='paid'?'bg-success':'bg-warning')} aria-hidden="true" />
        <div className="min-w-0">
          <button type="button" onClick={()=>openPrintPreview(invoice)} className="font-semibold tabular-nums text-fg hover:text-accent-text">{invoice.invoiceNumber}</button>
          <p className="mt-1 text-[11px] text-muted">{overdue?'Past due':invoice.status==='paid'?'Settled':invoice.status==='partially_paid'?'Partially paid':'Open balance'}</p>
        </div>
      </div>
    </td>
    {columnVisibility.client&&<td className="px-5 py-4">
      <p className="truncate font-medium text-fg">{invoice.clientCompany||invoice.clientName}</p>
      <p className="mt-1 truncate text-[11px] text-muted">{project?.name||invoice.clientEmail||invoice.clientName}</p>
    </td>}
    {columnVisibility.timeline&&<><td className="tabular-nums text-muted">{formatFinanceTableDate(invoice.issueDate)}</td>
    <td>
      <p className={'tabular-nums '+(overdue?'text-danger':'text-fg')}>{formatFinanceTableDate(invoice.dueDate)}</p>
      <p className={'mt-1 text-[10px] '+(overdue?'text-danger':'text-muted')}>{overdue ? Math.abs(getDaysUntilDue(invoice.dueDate)) + ' days overdue' : getDaysUntilDue(invoice.dueDate) === 0 ? 'Due today' : getDaysUntilDue(invoice.dueDate) + ' days left'}</p>
    </td></>}
    {columnVisibility.billing&&<><td className="text-right">
      <p className="font-semibold tabular-nums text-fg">{formatNativeAmount(invoice.total,invoice.currency,true)}</p>
      <p className="mt-1 text-[10px] text-muted">{invoice.currency}</p>
    </td>
    <td className="text-right">
      <p className={'font-semibold tabular-nums '+(balance>0?'text-warning':'text-success')}>{balance>0?formatNativeAmount(balance,invoice.currency,true):'Settled'}</p>
      <p className="mt-1 text-[10px] text-muted">{balance>0?'Outstanding':'Paid in full'}</p>
    </td></>}
    {columnVisibility.status&&<td className="px-5 py-4">
      {canManageInvoices&&['draft','sent','overdue'].includes(invoice.status)
        ? <InvoiceStatusDropdown status={invoice.status} allowedStatuses={['draft','sent','overdue']} disabled={updatingInvoiceId===invoice.id} onChange={(next)=>void updateInvoiceStatus(invoice,next)} />
        : <StatusBadge status={invoice.status} />}
    </td>}
    {columnVisibility.actions&&<td className="px-5 py-4">
      <div className="flex items-center justify-end gap-1.5">
        {overdue&&<button type="button" onClick={()=>setReminderInvoice(invoice)} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger" aria-label={'Send reminder for '+invoice.invoiceNumber} title="Send reminder"><Send size={13}/></button>}
        {canManageInvoices&&!invoice.paymentLedgerReconciliationRequired&&invoice.status!=='draft'&&invoice.status!=='paid'&&invoice.status!=='cancelled'&&balance>0&&<button type="button" onClick={()=>openPayment(invoice)} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" aria-label={'Record payment for '+invoice.invoiceNumber} title="Record payment"><WalletCards size={13}/></button>}
        <button type="button" onClick={()=>openPrintPreview(invoice)} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" aria-label="View invoice" title="View invoice"><Eye size={13}/></button>
        {canManageInvoices&&invoice.status==='draft'&&<button type="button" onClick={()=>openEditInvoice(invoice)} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:bg-bg hover:text-fg" aria-label="Edit invoice" title="Edit invoice"><Edit3 size={13}/></button>}
        {canManageInvoices&&canDeleteInvoice&&!['cancelled','paid','partially_paid'].includes(invoice.status)&&<button type="button" onClick={()=>setConfirmAction({type:'invoice',id:invoice.id,label:invoice.invoiceNumber})} className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger" aria-label="Cancel invoice" title="Cancel invoice"><Trash2 size={13}/></button>}
      </div>
    </td>}
  </tr>;
})}
</tbody></table></FinanceRecordSurface>}</div>{filteredInvoices.length > 0 && <AdminTablePagination total={filteredInvoices.length} page={invoicePage} pageSize={invoicePageSize} onPageChange={setInvoicePage} onPageSizeChange={setInvoicePageSize} itemLabel="records" slug="finance-invoices-pagination" />}</AdminDataTableShell></AdminPanel></>
</> },
{ key: 'review', label: embeddedReceivablesOnly ? 'Aging' : 'Tax & retainers', content: <>
{embedded && invoiceSummary}
{embeddedReceivablesOnly && (
  <section
    className="overflow-hidden rounded-card border border-line bg-panel"
    data-ams-feature-slug="finance-receivables-aging"
    data-ams-slug="finance-receivables-aging"
    aria-labelledby="finance-receivables-aging-title"
  >
    <header className="space-y-4 border-b border-line p-4 sm:px-5">
      <div>
        <h2 id="finance-receivables-aging-title" className="text-sm font-semibold text-fg">Receivables aging</h2>
        <p className="mt-1 text-xs leading-5 text-muted">
          Current includes items due today or later. Drafts and cancellations are excluded. {currency} · independent of register filters.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="min-w-0 border-l-2 border-warning pl-3">
          <dt className="text-[10px] text-muted">Open balance</dt>
          <dd className="mt-1 break-words text-sm font-semibold tabular-nums text-fg">{billingMetricValue(receivableAgingTotals.balance)}</dd>
        </div>
        <div className="min-w-0 border-l-2 border-danger pl-3">
          <dt className="text-[10px] text-muted">Past due balance</dt>
          <dd className="mt-1 break-words text-sm font-semibold tabular-nums text-fg">{billingMetricValue(receivableAgingTotals.overdueBalance)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] text-muted">Open invoices</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-fg">{invoiceSourceBlocked ? '—' : receivableAgingTotals.count}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[10px] text-muted">Past-due invoices</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums text-fg">{invoiceSourceBlocked ? '—' : receivableAgingTotals.overdueCount}</dd>
        </div>
      </dl>
    </header>
    {invoiceSourceBlocked ? (
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between" role="status">
        <div>
          <p className="text-sm font-medium text-fg">{invoiceSourceUnavailable ? 'Receivables aging unavailable' : 'Refreshing receivables aging'}</p>
          <p className="mt-1 text-xs leading-5 text-muted">{invoiceSourceUnavailable ? 'The invoice source could not be loaded. Retry before relying on a zero balance.' : 'The aging summary will update after invoice source refresh finishes.'}</p>
        </div>
        <button type="button" onClick={() => void loadData(true)} disabled={refreshing} className={actionClass + ' h-9 min-h-9'}><RefreshCw size={14}/>Retry invoice source</button>
      </div>
    ) : receivableAgingTotals.count > 0 ? (
      <div className="overflow-x-auto">
        <table className="ams-finance-table w-full border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th>Age range</th>
              <th className="text-right">Open invoices</th>
              <th className="text-right">Outstanding balance</th>
              <th className="text-right">Share of open balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {agingBuckets.map((bucket) => {
              const barTone = bucket.tone === 'danger'
                ? 'bg-danger'
                : bucket.tone === 'warning'
                  ? 'bg-warning'
                  : bucket.tone === 'success'
                    ? 'bg-success'
                    : 'bg-muted';
              return (
                <tr key={bucket.key}>
                  <td className="px-4 py-3 font-medium text-fg">{bucket.label}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted">{bucket.count}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg">{formatFinanceCardAmount(bucket.amount, currency)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-muted">
                    <div className="flex min-w-[112px] flex-col items-end gap-1">
                      <span>{bucket.percent.toFixed(1)}%</span>
                      <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line" aria-hidden="true">
                        <span className={'block h-full rounded-full ' + barTone} style={{ width: Math.min(100, Math.max(0, bucket.percent)) + '%' }} />
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    ) : (
      <DashboardEmptyState inset title="No open receivable balances" description={'No outstanding issued invoices in ' + currency + '.'} icon={<Receipt size={18}/>}/>
    )}
  </section>
)}
{embedded && !embeddedReceivablesOnly && (
  <section className="space-y-4 rounded-card border border-line bg-panel p-4 sm:p-5" data-ams-feature-slug="finance-revenue-tax-retainer" data-ams-slug="finance-revenue-tax-retainer">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="text-sm font-semibold text-fg">Tax & retainer overview</h2>
        <p className="mt-1 text-xs text-muted">Tax and retainer totals cover all recorded periods; issue dates filter the retainer register.</p>
      </div>
      <button type="button" onClick={exportTaxCsv} disabled={!currencyInvoices.length} className={actionClass + ' h-9 min-h-9'}><Download size={14}/>Export tax detail</button>
    </header>
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
      <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Tax provision</p><p className="mt-1 text-sm font-semibold tabular-nums text-fg">{billingMetricValue(taxProvision)}</p></div>
      <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Tax collected</p><p className="mt-1 text-sm font-semibold tabular-nums text-success">{billingMetricValue(taxCollected)}</p></div>
      <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Tax outstanding</p><p className="mt-1 text-sm font-semibold tabular-nums text-warning">{billingMetricValue(taxOutstanding)}</p></div>
      <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Retainer billed</p><p className="mt-1 text-sm font-semibold tabular-nums text-fg">{billingMetricValue(retainerBilled)}</p></div>
      <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Retainer collected</p><p className="mt-1 text-sm font-semibold tabular-nums text-success">{billingMetricValue(retainerCollected)}</p></div>
    </div>
    <section className="overflow-hidden rounded-card border border-line">
      <div className="border-b border-line p-4">
        <h3 className="text-sm font-semibold text-fg">Retainer invoice register</h3>
        <p className="mt-1 text-xs text-muted">Open the invoice number to inspect its tax, payment terms, and balance details.</p>
      </div>
      {retainerLedgerInvoices.length === 0 ? <div className="p-4"><EmptyState title={invoiceSourceBlocked ? 'Retainer invoice data unavailable' : 'No retainer invoices'} description={invoiceSourceBlocked ? 'Retry the invoice source before relying on this supporting register.' : 'Retainer invoices will appear here when their payment terms identify them as retainers.'}/></div> : (
        <div className="overflow-x-auto">
          <table className="ams-finance-table min-w-[900px] border-separate border-spacing-0 text-xs">
            <thead><tr><th>Invoice</th><th>Client</th><th>Issued</th><th>Due</th><th className="text-right">Billed</th><th className="text-right">Collected</th><th>Status</th></tr></thead>
            <tbody>{paginatedRetainerLedgerInvoices.map((invoice)=><tr key={invoice.id}>
              <td><button type="button" onClick={()=>openPrintPreview(invoice)} className="font-semibold text-fg hover:text-accent-text">{invoice.invoiceNumber}</button><p className="mt-1 text-[10px] text-muted">{invoice.paymentTerms || 'Retainer invoice'}</p></td>
              <td><p className="font-medium text-fg">{invoice.clientCompany || invoice.clientName}</p><p className="mt-1 text-[10px] text-muted">{invoice.clientName}</p></td>
              <td className="tabular-nums text-muted">{formatFinanceTableDate(invoice.issueDate)}</td>
              <td className="tabular-nums text-muted">{formatFinanceTableDate(invoice.dueDate)}</td>
              <td className="text-right font-semibold tabular-nums">{formatNativeAmount(invoice.total,invoice.currency,true)}</td>
              <td className="text-right font-semibold tabular-nums text-success">{formatNativeAmount(getInvoiceCollectedTotal(invoice),invoice.currency,true)}</td>
              <td><StatusBadge status={invoice.status}/></td>
            </tr>)}</tbody>
          </table>
        </div>
      )}
      {retainerLedgerInvoices.length > 0 && <AdminTablePagination total={retainerLedgerInvoices.length} page={retainerPage} pageSize={retainerPageSize} onPageChange={setRetainerPage} onPageSizeChange={setRetainerPageSize} itemLabel="retainer invoices" slug="finance-retainer-pagination" />}
    </section>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-control border border-line bg-bg p-4">
        <h3 className="text-xs font-semibold text-fg">Tax provision progress</h3>
        {invoiceSourceBlocked || taxProvision<=0 ? <p className="mt-3 text-xs text-muted">{invoiceSourceBlocked ? 'Source unavailable' : 'No tax provision recorded'}</p> : <div className="mt-3 space-y-3">{[{label:'Collected',value:taxCollected,tone:'bg-success'},{label:'Outstanding',value:taxOutstanding,tone:'bg-warning'}].map((item)=>{const percent=taxProvision>0?Math.min(100,item.value/taxProvision*100):0;return <div key={item.label}><div className="flex justify-between gap-3 text-xs"><span className="text-muted">{item.label}</span><span className="font-medium tabular-nums">{formatNativeAmount(item.value,currency,true)}</span></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel"><div className={'h-full '+item.tone} style={{width:percent+'%'}}/></div></div>})}</div>}
      </section>
      <section className="rounded-control border border-line bg-bg p-4">
        <div className="flex items-center justify-between gap-3"><div><h3 className="text-xs font-semibold text-fg">Retainer collection rate</h3><p className="mt-1 text-[10px] text-muted">Collected versus billed</p></div><span className="text-sm font-semibold tabular-nums">{invoiceSourceBlocked || retainerBilled<=0 ? '—' : ((retainerCollected/retainerBilled)*100).toFixed(1)+'%'}</span></div>
        {!invoiceSourceBlocked && retainerBilled>0 ? <div className="mt-3 h-2 overflow-hidden rounded-full bg-panel"><div className="h-full rounded-full bg-success" style={{width:Math.min(100,retainerCollected/retainerBilled*100)+'%'}}/></div> : <p className="mt-3 text-xs text-muted">{invoiceSourceBlocked ? 'Source unavailable' : 'No billed retainer value'}</p>}
      </section>
    </div>
  </section>
)}
{!embedded && (
          <section className="rounded-card border border-line bg-panel overflow-hidden">
  <div className="border-b border-line p-4">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="text-sm font-semibold text-fg">Finance snapshot</h2>
        <p className="mt-1 max-w-2xl text-xs text-muted">A decision view of cash movement, receivables, and operating performance.</p>
      </div>
      <span className="inline-flex shrink-0 items-center rounded-badge border border-line bg-bg px-2.5 py-1 text-[10px] font-semibold text-muted">{reportingQuarter?.label || 'Current quarter'}</span>
    </div>
  </div>

  <div className="p-4">
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,0.7fr)]">
      <article className="rounded-control border border-line bg-bg p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Cash position</p>
            <p className="mt-1 text-xs text-muted">Collected cash minus recorded operating expenses.</p>
          </div>
          <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-medium text-muted">Current quarter</span>
        </div>

        <div className="mt-5">
          <p className={'text-3xl font-semibold leading-none tabular-nums ' + (quarterNetCash >= 0 ? 'text-success' : 'text-danger')}>{formatNativeAmount(quarterNetCash,currency,true)}</p>
          <p className="mt-2 text-[10px] text-muted">Net cash available from this period's recorded movement.</p>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] font-medium text-muted">Cash collected</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-success">{formatNativeAmount(quarterCollected,currency,true)}</p>
          </div>
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] font-medium text-muted">Operating expenses</p>
            <p className="mt-1 text-base font-semibold tabular-nums text-fg">{formatNativeAmount(quarterExpenses,currency,true)}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
          <div>
            <p className="text-[10px] text-muted">Billed</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-fg">{formatNativeAmount(currentQuarterTotal,currency,true)}</p>
          </div>
          <div>
            <p className="text-[10px] text-muted">Collection rate</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-fg">{currentQuarterTotal > 0 ? ((quarterCollected / currentQuarterTotal) * 100).toFixed(1) : '0.0'}%</p>
          </div>
          <div>
            <p className="text-[10px] text-muted">Margin</p>
            <p className={'mt-1 text-sm font-semibold tabular-nums ' + (quarterMargin >= 0 ? 'text-success' : 'text-danger')}>{quarterMargin.toFixed(1)}%</p>
          </div>
        </div>
      </article>

      <article className="rounded-control border border-line bg-bg p-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Receivables</p>
          <p className="mt-1 text-xs text-muted">Outstanding money still sitting on open invoices.</p>
        </div>

        <div className="mt-5">
          <p className="text-2xl font-semibold leading-none tabular-nums text-fg">{formatNativeAmount(derivedMetrics.totalOutstanding,currency,true)}</p>
          <p className="mt-2 text-[10px] text-muted">Total outstanding balance</p>
        </div>

        <div className="mt-5 rounded-control border border-danger/20 bg-danger/10 px-3 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[10px] font-medium text-danger">Overdue balance</span>
            <span className="text-sm font-semibold tabular-nums text-danger">{formatNativeAmount(overdueBalance,currency,true)}</span>
          </div>
          <p className="mt-1 text-[10px] text-danger/80">{overdueInvoiceCount} invoice{overdueInvoiceCount === 1 ? '' : 's'} overdue</p>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">Open</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-fg">{pendingInvoiceCount}</p>
          </div>
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">Due soon</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-warning">{dueSoonCount}</p>
          </div>
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">60+ days</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-danger">{criticalOverdueCount}</p>
          </div>
        </div>
      </article>
    </div>

    <div className="mt-3 grid gap-3 lg:grid-cols-2">
      <article className="rounded-control border border-line bg-bg p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Collection progress</p>
            <p className="mt-1 text-xs text-muted">How much of the current quarter's billed amount has actually been collected.</p>
          </div>
          <span className="text-lg font-semibold tabular-nums text-success">{currentQuarterTotal > 0 ? ((quarterCollected / currentQuarterTotal) * 100).toFixed(1) : '0.0'}%</span>
        </div>
        <div className="mt-4 h-2 rounded-full bg-panel">
          <div className="h-full rounded-full bg-success" style={{width:Math.min(100,Math.max(0,currentQuarterTotal > 0 ? (quarterCollected / currentQuarterTotal) * 100 : 0))+'%'}} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-[10px] tabular-nums text-muted">
          <span>{formatNativeAmount(quarterCollected,currency,true)} collected</span>
          <span>{formatNativeAmount(currentQuarterTotal,currency,true)} billed</span>
        </div>
      </article>

      <article className="rounded-control border border-line bg-bg p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">Tax & retainers</p>
            <p className="mt-1 text-xs text-muted">Current book exposure and recurring billing position.</p>
          </div>
          <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">All current records</span>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">Tax outstanding</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-warning">{formatFinanceCardAmount(taxOutstanding,currency)}</p>
          </div>
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">Retainer billed</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-fg">{formatFinanceCardAmount(retainerBilled,currency)}</p>
          </div>
          <div className="rounded-control border border-line bg-panel px-3 py-3">
            <p className="text-[10px] text-muted">Retainer collected</p>
            <p className="mt-1 text-sm font-semibold tabular-nums text-success">{formatFinanceCardAmount(retainerCollected,currency)}</p>
          </div>
        </div>
      </article>
    </div>

    <div className="mt-4 border-t border-line pt-3 text-[10px] leading-4 text-muted">
      <span className="font-medium text-fg">How to read this:</span> net cash = collections − operating expenses. Receivables are still unpaid invoice balances. Collection rate is based on billed versus collected in the current quarter.
    </div>
  </div>
</section>
          )}
</> }
]} />

        </div>
      )}
      <Modal
        open={!!reminderInvoice}
        onClose={() => setReminderInvoice(null)}
        size="md"
        title="Payment reminder"
        description={reminderInvoice ? reminderInvoice.invoiceNumber + ' · ' + (reminderInvoice.clientCompany || reminderInvoice.clientName) : undefined}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <button type="button" onClick={() => setReminderInvoice(null)} className={actionClass}>Close</button>
            <button type="button" onClick={() => {
              if (!reminderInvoice) return;
              const balance = Number(reminderInvoice.balanceDue ?? (reminderInvoice.total - (reminderInvoice.amountPaid || 0)));
              const message = [
                'Payment reminder',
                reminderInvoice.invoiceNumber,
                reminderInvoice.clientCompany || reminderInvoice.clientName,
                'Outstanding: ' + formatNativeAmount(balance, reminderInvoice.currency, true),
                'Due date: ' + reminderInvoice.dueDate,
                'Please arrange settlement at your earliest convenience.'
              ].join('\n');
              void navigator.clipboard?.writeText(message);
              showNotice('success', 'Reminder draft copied to clipboard.');
            }} className={primaryClass}><Copy size={14} />Copy reminder</button>
          </div>
        }
      >
        {reminderInvoice && (
          <div className="space-y-3">
            <div className="rounded-card border border-line bg-bg p-4">
              <p className="whitespace-pre-line text-xs leading-5 text-fg">
                {[
                  'Payment reminder',
                  reminderInvoice.invoiceNumber,
                  reminderInvoice.clientCompany || reminderInvoice.clientName,
                  'Outstanding: ' + formatNativeAmount(Number(reminderInvoice.balanceDue ?? (reminderInvoice.total - (reminderInvoice.amountPaid || 0))), reminderInvoice.currency, true),
                  'Due date: ' + reminderInvoice.dueDate,
                  '',
                  'Please arrange settlement at your earliest convenience.'
                ].join('\n')}
              </p>
            </div>
            <p className="text-[10px] text-muted">This prepares the reminder in the browser; delivery remains an application/integration concern.</p>
          </div>
        )}
      </Modal>

      <Modal
        open={dunningOpen}
        onClose={() => setDunningOpen(false)}
        size="lg"
        title="Bulk dunning preparation"
        description={actionRequiredInvoices.length + ' invoice' + (actionRequiredInvoices.length === 1 ? '' : 's') + ' require attention within the current collection window.'}
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <button type="button" onClick={() => setDunningOpen(false)} className={actionClass}>Close</button>
            <button type="button" onClick={() => {
              const csv = [['Invoice #', 'Client', 'Due Date', 'Outstanding'], ...actionRequiredInvoices.map(({ invoice }) => [
                invoice.invoiceNumber,
                invoice.clientCompany || invoice.clientName,
                invoice.dueDate,
                Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0)))
              ])].map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
              void navigator.clipboard?.writeText(csv);
              showNotice('success', 'Dunning list copied to clipboard.');
            }} className={primaryClass}><Copy size={14} />Copy dunning list</button>
          </div>
        }
      >
        <div className="space-y-2">
          {actionRequiredInvoices.map(({ invoice, daysUntilDue }) => (
            <div key={invoice.id} className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg px-3 py-3">
              <div className="min-w-0"><p className="truncate text-xs font-medium text-fg">{invoice.invoiceNumber} · {invoice.clientCompany || invoice.clientName}</p><p className="mt-0.5 text-[10px] text-muted">{isPastDueInvoice(invoice) ? Math.abs(daysUntilDue) + ' days overdue' : 'Due in ' + daysUntilDue + ' days'} · {invoice.dueDate}</p></div>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-fg">{formatNativeAmount(Number(invoice.balanceDue ?? (invoice.total - (invoice.amountPaid || 0))), invoice.currency, true)}</span>
            </div>
          ))}
        </div>
      </Modal>

      <Drawer
        open={quotationModalOpen}
        onClose={requestCloseQuotation}
        size="2xl"
        title={editingQuotation ? 'Edit quotation' : 'Create quotation'}
        description="Define client, scope, price and validity. New quotations are saved as Draft."
        closeOnOutsideClick={!quotationSaving && !quotationDirty}
        footer={
          <>
            <button type="button" onClick={requestCloseQuotation} className={actionClass} disabled={quotationSaving}>Cancel</button>
            <button type="submit" form="finance-quotation-form" className={primaryClass} disabled={quotationSaving}>
              {quotationSaving ? 'Saving...' : editingQuotation ? 'Save quotation' : 'Create quotation'}
            </button>
          </>
        }
      >
        <form id="finance-quotation-form" data-ams-feature-slug="finance-quotation-form" data-ams-slug="finance-quotation-form" onSubmit={saveQuotation} onChange={()=>setQuotationDirty(true)} className="ams-billing-editor space-y-4">
          <section className="rounded-card border border-line bg-bg p-4" data-ams-feature-slug="finance-quotation-template-picker">
            <div className="grid gap-3 ams-v2-finance-template-layout">
              <div className="min-w-0 flex-1">
                <label className="mb-1.5 block text-xs font-medium text-muted">Quotation template</label>
                <CustomSelect stable aria-label="Quotation template" value={quotationTemplateKey} onChange={setQuotationTemplateKey} options={FINANCE_QUOTATION_TEMPLATES.map((template) => ({ value: template.key, label: template.label }))} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
                <p className="mt-1.5 text-xs leading-5 text-muted">Templates prefill common Creative and IT scope. Enter the agreed prices and confirm the final scope before sending.</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={applyQuotationTemplate} className={actionClass}><FileText size={13}/>Apply template</button>
                <button type="button" onClick={printQuotationDraft} className={actionClass}><Download size={13}/>Preview / Save PDF</button>
              </div>
            </div>
          </section>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><h3 className="text-sm font-semibold text-fg">Quotation details</h3><p className="mt-1 text-xs text-muted">Identify the client and set the quotation currency and expiry.</p></div>
            <div className="sm:col-span-2">
              <label htmlFor="finance-quotation-title" className="mb-1.5 block text-xs font-medium text-muted">Quotation title *</label>
              <input id="finance-quotation-title" required maxLength={180} value={quotationTitle} onChange={(event) => setQuotationTitle(event.target.value)} className={fieldClass} placeholder="e.g. Enterprise website redesign" />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-medium text-muted">Client account *</label>
              <CustomSelect stable withinDrawer aria-label="Client account" value={quotationClientId} disabled={Boolean(editingQuotation)} options={clients.map(c=>({value:c.id,label:c.company+' · '+c.name}))} placeholder="Select existing client account" onChange={value=>{const c=clients.find(x=>x.id===value);setQuotationClientId(value);setQuotationClientName(c?.name||'');setQuotationClientCompany(c?.company||'');setQuotationSourceLeadId('');setQuotationDirty(true);}} className="w-full" triggerClassName="h-10 min-h-10 w-full"/>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Quotation currency</label>
              <CustomSelect aria-label="Quotation currency" value={quotationCurrency} onChange={value => { setQuotationDirty(true); setQuotationCurrency(value as CurrencyCode); }} disabled={Boolean(editingQuotation)} options={[{value:'IDR',label:'IDR'},{value:'USD',label:'USD'}]} stable className="w-full" triggerClassName="h-10 min-h-10 w-full" />
            </div>
            <div>
              <label htmlFor="finance-quotation-valid-until" className="mb-1.5 block text-xs font-medium text-muted">Valid until *</label>
              <CustomDatePicker stableDrawer id="finance-quotation-valid-until" value={quotationValidUntil} onChange={value=>{setQuotationDirty(true);setQuotationValidUntil(value);}} type="date" required locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Quotation valid until" />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-fg">Line items</p>
                  <p className="mt-1 text-[10px] text-muted">Define the billable scope, quantities, and unit rates.</p>
                </div>
                <button type="button" onClick={()=>{setQuotationDirty(true);addQuotationItem();}} className={actionClass + ' h-8 min-h-8 px-2.5'}><Plus size={13}/>Add item</button>
              </div>
              <div className="mt-3 space-y-2">
                {quotationItems.map((item, index) => (
                  <div key={item.id} className="rounded-control border border-line bg-bg p-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="sm:col-span-2 text-xs text-muted">Description<input value={item.description} onChange={(event) => updateQuotationItem(index, { description: event.target.value })} className={fieldClass} placeholder="Deliverable / scope item" aria-label={'Quotation item ' + (index + 1)} /></label>
                      <label className="text-xs text-muted">Quantity<input type="number" min="1" step="1" value={item.quantity} onChange={(event) => updateQuotationItem(index, { quantity: Number(event.target.value) })} className={fieldClass} aria-label={'Quantity for item ' + (index + 1)} /></label>
                      <label className="text-xs text-muted">Unit price · {quotationCurrency}<input type="number" min="0" step="0.01" value={item.unitPrice || ''} onChange={(event) => updateQuotationItem(index, { unitPrice: Number(event.target.value) })} className={fieldClass} aria-label={'Unit price for item ' + (index + 1)} /></label>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs tabular-nums text-muted"><button type="button" onClick={() => { setQuotationDirty(true); removeQuotationItem(index); }} disabled={quotationItems.length === 1} className="inline-flex h-9 w-9 items-center justify-center rounded-control text-muted hover:bg-danger/10 hover:text-danger disabled:opacity-30" aria-label={'Remove item ' + (index + 1)}><Trash2 size={14}/></button>
                      <span>{formatNativeAmount(item.amount || 0, quotationCurrency, false)}</span></div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="finance-quotation-discount" className="mb-1.5 block text-xs font-medium text-muted">Discount %</label>
              <input id="finance-quotation-discount" min="0" max="100" step="0.01" type="number" value={quotationDiscountPercent} onChange={(event) => setQuotationDiscountPercent(Number(event.target.value))} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-quotation-tax" className="mb-1.5 block text-xs font-medium text-muted">Tax %</label>
              <input id="finance-quotation-tax" min="0" max="100" step="0.01" type="number" value={quotationTaxPercent??''} placeholder="Enter rate" onChange={(event) => setQuotationTaxPercent(event.target.value===''?null:Number(event.target.value))} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-quotation-payment-terms" className="mb-1.5 block text-xs font-medium text-muted">Payment terms</label>
              <input id="finance-quotation-payment-terms" maxLength={240} value={quotationPaymentTerms} onChange={(event) => setQuotationPaymentTerms(event.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-quotation-notes" className="mb-1.5 block text-xs font-medium text-muted">Notes</label>
              <input id="finance-quotation-notes" maxLength={1000} value={quotationNotes} onChange={(event) => setQuotationNotes(event.target.value)} className={fieldClass} />
            </div>
            {editingQuotation && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">Status</label>
                <CustomSelect stable aria-label="Quotation status"
                  value={quotationStatus}
                  onChange={(value) => {setQuotationDirty(true);setQuotationStatus(value as FinanceQuotationStatus);}}
                  options={getQuotationStatusOptions(editingQuotation?.status || quotationStatus)}
                  className="w-full"
                  triggerClassName="h-10 min-h-10 w-full"
                />
              </div>
            )}
          </div>
          <div className="rounded-card border border-line bg-bg px-4 py-3">
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-3"><span className="text-muted">Subtotal</span><span className="tabular-nums text-fg">{formatNativeAmount(quotationPreviewTotals.subtotal, quotationCurrency, false)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted">Discount</span><span className="tabular-nums text-fg">- {formatNativeAmount(quotationPreviewTotals.discountAmount, quotationCurrency, false)}</span></div>
              <div className="flex justify-between gap-3"><span className="text-muted">Tax</span><span className="tabular-nums text-fg">{quotationTaxPercent===null?'Not specified':formatNativeAmount(quotationPreviewTotals.taxAmount, quotationCurrency, false)}</span></div>
              <div className="flex justify-between gap-3 border-t border-line pt-2 font-semibold"><span className="text-fg">Preview total</span><span className="tabular-nums text-fg">{quotationTaxPercent===null?'Pending tax rate':formatNativeAmount(quotationPreviewTotals.total, quotationCurrency, false)}</span></div>
            </div>
            <p className="mt-2 text-[10px] text-muted">Totals use the selected quotation currency. No exchange-rate conversion is applied.</p>
          </div>
        </form>
      </Drawer>

      <Drawer
        open={!!quotationDetail}
        onClose={() => setQuotationDetail(null)}
        size="2xl"
        title={quotationDetail ? quotationDetail.quotationNumber : 'Quotation'}
        description={quotationDetail ? quotationDetail.clientCompany : undefined}
        footer={
          quotationDetail ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {canManageProposals && quotationDetail.status==='draft'&&quotationDetail.workflowVersion>0&& <button type="button" onClick={() => openEditQuotation(quotationDetail)} className={actionClass}><Edit3 size={14} />Edit</button>}
                <button type="button" onClick={() => printSavedQuotation(quotationDetail)} className={actionClass}><Download size={14} />Print / Save PDF</button>
                <button type="button" onClick={() => exportQuotationsCsv()} className={actionClass}><Download size={14} />Export list</button>
              </div>
              <div className="flex items-center gap-2">
                {canManageProposals&&quotationDetail.status==='accepted'&&quotationDetail.customerOutcomeReference&&<button type="button" className={actionClass} onClick={()=>void createQuotationSow(quotationDetail)}>Create SOW</button>}
                <button type="button" onClick={() => void convertQuotationToInvoice(quotationDetail)} disabled={!canManageInvoices || Boolean(quotationDetail.invoiceId) || quotationDetail.status !== 'accepted' || !quotationDetail.customerOutcomeReference} className={primaryClass}>
                  <Receipt size={14} />
                  {quotationDetail.invoiceId ? 'Invoice linked' : 'Convert to invoice'}
                </button>
              </div>
            </div>
          ) : undefined
        }
      >
        {quotationDetail && (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 rounded-card border border-line bg-bg p-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.08em] text-muted">Quotation</p>
                <p className="mt-1 text-lg font-semibold text-fg">{quotationDetail.quotationNumber}</p>
                <p className="mt-1 text-xs text-muted">{quotationDetail.title}</p>
              </div>
              <span className="inline-flex min-h-7 items-center rounded-badge border border-line bg-panel px-2 py-1 text-xs font-semibold text-fg">{quotationStatusLabel(quotationDetail.status)}</span>
            </div>
            {quotationDetail.items?.length ? (
              <div className="rounded-card border border-line bg-panel overflow-hidden">
                <div className="border-b border-line p-4"><h2 className="text-sm font-semibold text-fg">Commercial scope</h2><p className="mt-1 text-xs text-muted">Line items used to build the quoted value.</p></div>
                <div className="overflow-x-auto">
                  <table className="ams-finance-table min-w-[620px] border-separate border-spacing-0 text-xs">
                    <thead><tr><th>Description</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr></thead>
                    <tbody>{quotationDetail.items.map((item) => <tr key={item.id}><td>{item.description}</td><td className="text-right tabular-nums">{item.quantity}</td><td className="text-right tabular-nums">{formatNativeAmount(item.unitPrice, quotationDetail.currency, true)}</td><td className="text-right tabular-nums font-semibold">{formatNativeAmount(item.amount, quotationDetail.currency, true)}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>
            ) : <EmptyState title="No commercial line items" description="This quotation has no itemized scope on record." />}
            {(quotationDetail.paymentTerms || quotationDetail.notes) && (
              <div className="rounded-card border border-line bg-bg p-4 text-xs">
                {quotationDetail.paymentTerms && <div><p className="text-[10px] text-muted">Payment terms</p><p className="mt-1 text-fg">{quotationDetail.paymentTerms}</p></div>}
                {quotationDetail.notes && <div className={quotationDetail.paymentTerms ? 'mt-3 border-t border-line pt-3' : ''}><p className="text-[10px] text-muted">Notes</p><p className="mt-1 whitespace-pre-line leading-5 text-muted">{quotationDetail.notes}</p></div>}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] uppercase tracking-[0.08em] text-muted">Client</p><p className="mt-1 text-sm font-medium text-fg">{quotationDetail.clientCompany}</p><p className="mt-0.5 text-xs text-muted">{quotationDetail.clientName}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] uppercase tracking-[0.08em] text-muted">Commercial value</p><p className="mt-1 text-sm font-semibold tabular-nums text-fg">{formatNativeAmount(quotationDetail.total, quotationDetail.currency, true)}</p><p className="mt-0.5 text-xs text-muted">Valid until {quotationDetail.validUntil}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] uppercase tracking-[0.08em] text-muted">Owner</p><div className="mt-1"><ProfileIdentity profile={{ name: quotationDetail.owner, role: undefined, contextLabel: 'Quotation owner' }} showRole={false} /></div></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] uppercase tracking-[0.08em] text-muted">Created</p><p className="mt-1 text-sm font-medium text-fg">{quotationDetail.createdAt}</p></div>
            </div>
            <div className="rounded-card border border-line bg-panel p-4">
              <p className="text-xs font-semibold text-fg">Next actions</p>
              {quotationDetail.workflowVersion===0?<p className="mt-2 text-xs text-muted">Historical quotation. Review and create a new authorized draft before further processing.</p>:<>
                {['approved','sent','review'].includes(quotationDetail.status)&&<label className="mt-3 block text-xs text-muted">Evidence reference / review reason<input className={fieldClass+' mt-1'} value={quotationEvidence} onChange={e=>setQuotationEvidence(e.target.value)} maxLength={500} placeholder="Recorded email, document or review reference"/></label>}
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {quotationDetail.status==='review'&&canApproveProposals&&<Link className={actionClass+' w-full'} to="/admin/dashboard">Approval Center</Link>}{([...(quotationDetail.status==='draft'?[['review','Submit for review']]:[]),...(quotationDetail.status==='approved'?[['sent','Record sent']]:[]),...(quotationDetail.status==='sent'?[['accepted','Record acceptance'],['rejected','Record rejection']]:[])] as Array<[FinanceQuotationStatus,string]>).map(([status,label])=><button key={status} type="button" onClick={()=>void updateQuotationStatus(quotationDetail,status)} className={actionClass+' w-full'} disabled={!canManageProposals||(quotationDetail.status==='review'&&(!canApproveProposals||quotationDetail.workflowCreatedBy===getAdminSession()?.user?.id))}>{label}</button>)}
                </div>
                {quotationDetail.recordedSentReference&&<p className="mt-2 text-xs text-muted">Sent evidence: {quotationDetail.recordedSentReference}</p>}
                {quotationDetail.customerOutcomeReference&&<p className="mt-2 text-xs text-muted">Customer outcome: {quotationDetail.customerOutcomeReference}</p>}
              </>}
            </div>
          </div>
        )}
      </Drawer>

      <Drawer
        open={vendorPaymentModalOpen}
        onClose={() => !savingVendorPayment && setVendorPaymentModalOpen(false)}
        size="2xl"
        title="Record vendor expense"
        description="Record an existing contract expense for independent approval. This does not initiate a bank transfer or settle a supplier bill."
        closeOnOutsideClick={!savingVendorPayment}
        footer={
          <>
            <button type="button" onClick={() => setVendorPaymentModalOpen(false)} className={actionClass} disabled={savingVendorPayment}>Cancel</button>
            <FinanceGuideButtons guide={vendorPaymentGuide} steps={settlementGuideSteps} formId='vendor-payment-form' disabled={savingVendorPayment} saveLabel='Submit expense' validate={()=>!vendorPaymentVendorId||!vendorPaymentContractId||Number(vendorPaymentAmount)<=0?'Choose vendor, contract and positive amount.':''}/>
          </>
        }
      >
        <form id="vendor-payment-form" data-ams-feature-slug="finance-vendor-payment-form" data-ams-slug="finance-vendor-payment-form" noValidate onSubmit={event=>{if(vendorPaymentGuide.step===0){event.preventDefault();vendorPaymentGuide.next('vendor-payment-form');}else void handleSaveVendorPayment(event);}} className="ams-billing-editor ams-finance-spend-editor">
<FinanceGuideHeader steps={settlementGuideSteps} step={vendorPaymentGuide.step} error={vendorPaymentGuide.error}/><FinanceStep index={0} step={vendorPaymentGuide.step}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Vendor *</label>
              <CustomSelect stable
                value={vendorPaymentVendorId}
                onChange={(value) => {
                  setVendorPaymentVendorId(value);
                  const nextVendor = vendors.find((item) => item.id === value);
                  const nextContract = nextVendor?.contracts.find((item) => item.status === 'active' && item.currency === currency) || nextVendor?.contracts.find((item) => item.currency === currency);
                  setVendorPaymentContractId(nextContract?.id || '');
                  setVendorPaymentAmount(Number(nextContract?.rateAmount || 0));
                }}
                options={vendors.filter((vendor) => vendor.contracts.some((contract) => contract.status !== 'terminated' && contract.currency === currency)).map((vendor) => ({value:vendor.id,label:vendor.name}))}
                className="w-full"
                triggerClassName="h-10 min-h-10 w-full"
                aria-label="Vendor"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Contract *</label>
              <CustomSelect stable
                value={vendorPaymentContractId}
                onChange={(value) => {
                  setVendorPaymentContractId(value);
                  const contract = selectedVendorContracts.find((item) => item.id === value);
                  if (contract) setVendorPaymentAmount(Math.max(0, Number(contract.rateAmount || 0)));
                }}
                options={selectedVendorContracts.map((contract) => ({value:contract.id,label:contract.title}))}
                className="w-full"
                triggerClassName="h-10 min-h-10 w-full"
                aria-label="Contract"
              />
            </div>
            <div>
              <label htmlFor="vendor-payment-amount" className="mb-1.5 block text-xs font-medium text-muted">Payment amount *</label>
              <input id="vendor-payment-amount" type="number" min="0.01" step="0.01" value={vendorPaymentAmount || ''} onChange={(event) => setVendorPaymentAmount(Number(event.target.value))} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="vendor-payment-date" className="mb-1.5 block text-xs font-medium text-muted">Payment date *</label>
              <CustomDatePicker stableDrawer id="vendor-payment-date" value={vendorPaymentDate} onChange={setVendorPaymentDate} type="date" locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Vendor payment date" />
            </div>
            <div>
              <label htmlFor="vendor-payment-reference" className="mb-1.5 block text-xs font-medium text-muted">Reference</label>
              <input id="vendor-payment-reference" value={vendorPaymentReference} onChange={(event) => setVendorPaymentReference(event.target.value)} className={fieldClass} placeholder="Bank reference / transaction ID" />
            </div>
            <div>
              <label htmlFor="vendor-payment-notes" className="mb-1.5 block text-xs font-medium text-muted">Notes</label>
              <input id="vendor-payment-notes" value={vendorPaymentNotes} onChange={(event) => setVendorPaymentNotes(event.target.value)} className={fieldClass} placeholder="Optional payment note" />
            </div>
          </div>

          {selectedVendorForPayment && vendorPaymentContractId && (
            <div className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-start gap-3">
                <ProfileIdentity profile={{ id: selectedVendorForPayment.id, name: selectedVendorForPayment.name, role: selectedVendorForPayment.type === 'freelancer' ? 'Freelancer' : 'Agency partner', division: selectedVendorForPayment.primaryCategory }} showRole={false}/>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-fg">{selectedVendorForPayment.companyName || selectedVendorForPayment.name}</div>
                  <div className="mt-1 text-[10px] text-muted">{selectedVendorContracts.find((contract) => contract.id === vendorPaymentContractId)?.title || 'Selected contract'}</div>
                  <div className="mt-2 text-sm font-semibold tabular-nums text-fg">{formatNativeAmount(vendorPaymentAmount, currency, true)}</div>
                </div>
              </div>
            </div>
          )}
        </FinanceStep><FinanceStep index={1} step={vendorPaymentGuide.step}><div className="rounded-control border border-line p-4 space-y-2 text-sm"><p className="font-semibold">Review contract expense</p><p>{formatNativeAmount(vendorPaymentAmount,currency)}</p><p>Vendor and contract will remain linked. Independent approval is required before recording payment; no transfer is initiated.</p></div></FinanceStep></form>
      </Drawer>

      <Modal
        open={!!vendorPaymentDetail}
        onClose={() => setVendorPaymentDetail(null)}
        size="md"
        title={vendorPaymentDetail?.vendor.name || 'Vendor payment'}
        description={vendorPaymentDetail?.contract.title}
        footer={vendorPaymentDetail ? (
          <div className="flex w-full items-center justify-between gap-2">
            <button type="button" onClick={() => setVendorPaymentDetail(null)} className={actionClass}>Close</button>
            {canManageInvoices && vendorPaymentDetail.status !== 'paid' && <button type="button" onClick={() => openVendorPaymentModal(vendorPaymentDetail)} className={primaryClass}><Check size={14}/>Record payment</button>}
          </div>
        ) : undefined}
      >
        {vendorPaymentDetail && (
          <div className="ams-billing-editor space-y-4">
            <div className="rounded-card border border-line bg-bg p-4">
              <ProfileIdentity profile={{ id: vendorPaymentDetail.vendor.id, name: vendorPaymentDetail.vendor.name, role: vendorPaymentDetail.vendor.type === 'freelancer' ? 'Freelancer' : 'Agency partner', division: vendorPaymentDetail.vendor.primaryCategory }} showRole={false}/>
              <p className="mt-2 text-xs text-muted">{vendorPaymentDetail.vendor.companyName || vendorPaymentDetail.vendor.email}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Contract</p><p className="mt-1 text-xs font-medium text-fg">{vendorPaymentDetail.contract.title}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Due date</p><p className="mt-1 text-xs font-medium text-fg">{vendorPaymentFormatDate(vendorPaymentDetail.dueDate)}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Contract value</p><p className="mt-1 text-xs font-semibold tabular-nums text-fg">{formatNativeAmount(vendorPaymentDetail.amount, currency, true)}</p></div>
              <div className="rounded-control border border-line bg-bg p-3"><p className="text-[10px] text-muted">Paid</p><p className="mt-1 text-xs font-semibold tabular-nums text-success">{formatNativeAmount(vendorPaymentDetail.paidAmount, currency, true)}</p></div>
            </div>
            <div className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">Outstanding</span>
                <span className="text-sm font-semibold tabular-nums text-fg">{formatNativeAmount(Math.max(0, vendorPaymentDetail.amount - vendorPaymentDetail.paidAmount), currency, true)}</span>
              </div>
              <div className="mt-3"><span className={'inline-flex rounded-badge border px-2 py-1 text-[10px] font-semibold ' + vendorPaymentStatusTone[vendorPaymentDetail.status]}>{vendorPaymentStatusLabel[vendorPaymentDetail.status]}</span></div>
            </div>
          </div>
        )}
      </Modal>

      <Drawer
        open={invoiceModalOpen}
        onClose={() => {
          requestCloseInvoice();
        }}
        size="2xl"
        title={editingInvoice ? 'Edit invoice' : 'Create invoice'}
        description="Review billing, client, project, and payment terms before saving the invoice."
        closeOnOutsideClick={!savingInvoice && !invoiceDirty}
        footer={
          <>
            <button type="button" onClick={() => {
              requestCloseInvoice();
            }} className={actionClass} disabled={savingInvoice}>Cancel</button>
            <FinanceGuideButtons guide={invoiceGuide} steps={invoiceGuideSteps} formId='finance-invoice-form' disabled={savingInvoice} saveLabel={editingInvoice?'Save changes':'Save invoice draft'} validate={()=>invoiceGuide.step===0&&(!clientName.trim()||!clientCompany.trim())?'Enter the client and company.':invoiceGuide.step===1&&!invoiceItems.some(item=>item.description.trim()&&item.quantity>0&&item.unitPrice>=0)?'Add at least one valid invoice item.':''}/>
          </>
        }
      >
        <form id="finance-invoice-form" data-ams-feature-slug="finance-invoice-form" data-ams-slug="finance-invoice-form" noValidate onSubmit={e=>{if(invoiceGuide.step<2){e.preventDefault();invoiceGuide.next('finance-invoice-form');}else void handleSaveInvoice(e);}} onChange={() => setInvoiceDirty(true)} className="ams-billing-editor space-y-4">
          {!editingInvoice&&<FinanceInputDraftShelf kind="invoice" session={invoiceInputDraft} payload={rawInvoiceInput()} onResume={restoreInvoiceInput} onSaved={()=>setInvoiceDirty(false)}/>}
          <FinanceGuideHeader steps={invoiceGuideSteps} step={invoiceGuide.step} error={invoiceGuide.error}/>
          <FinanceStep index={0} step={invoiceGuide.step}>
          {invoiceBillingLocked && (
            <div className="flex items-start gap-3 rounded-card border border-warning/30 bg-warning/10 px-5 py-3 text-xs text-fg" role="note">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-warning" />
              <div>
                <p className="font-medium">Billing fields are locked</p>
                <p className="mt-1 leading-5 text-muted">This invoice has recorded payment activity. Client linkage, currency, amounts, tax, discount, and invoice dates cannot be changed.</p>
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><h3 className="text-sm font-semibold text-fg">Invoice details</h3></div>
            <div>
              <label htmlFor="finance-invoice-number" className="mb-1.5 block text-xs font-medium text-muted">Invoice number</label>
              <input id="finance-invoice-number"
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
                readOnly={Boolean(editingInvoice)}
                maxLength={80}
                className={fieldClass + (editingInvoice ? ' cursor-default text-muted' : '')}
                placeholder="Generated automatically"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Currency</label>
              <CustomSelect stable aria-label="Invoice currency" disabled={invoiceBillingLocked} value={invoiceCurrency} onChange={(value) => { setInvoiceDirty(true); setInvoiceCurrency(value as CurrencyCode); }} options={[{ value: 'IDR', label: 'IDR' }, { value: 'USD', label: 'USD' }]} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
            </div>
          </div>

          <div className="grid gap-3 rounded-card border border-line bg-bg p-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><h3 className="text-sm font-semibold text-fg">Client & project</h3><p className="mt-1 text-xs text-muted">Select a saved client or enter the billing details manually.</p></div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Client record</label>
              <CustomSelect stable aria-label="Client record"
                disabled={invoiceBillingLocked}
                value={clientId}
                onChange={selectClient}
                options={[{ value: '', label: 'Manual client details' }, ...clients.map((client) => ({ value: client.id, label: client.company + ' · ' + client.name }))]}
                className="w-full"
                triggerClassName="h-10 min-h-10 w-full"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Project</label>
              <CustomSelect stable aria-label="Project"
                disabled={invoiceBillingLocked}
                value={projectId}
                onChange={selectProject}
                options={[{ value: '', label: 'No project linked' }, ...projects.map((project) => ({ value: project.id, label: project.name }))]}
                className="w-full"
                triggerClassName="h-10 min-h-10 w-full"
              />
            </div>
            <div>
              <label htmlFor="finance-client-name" className="mb-1.5 block text-xs font-medium text-muted">Client name *</label>
              <input id="finance-client-name" required disabled={invoiceBillingLocked} maxLength={160} value={clientName} onChange={(event) => setClientName(event.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-client-company" className="mb-1.5 block text-xs font-medium text-muted">Company *</label>
              <input id="finance-client-company" required disabled={invoiceBillingLocked} maxLength={200} value={clientCompany} onChange={(event) => setClientCompany(event.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-client-email" className="mb-1.5 block text-xs font-medium text-muted">Email</label>
              <input id="finance-client-email" type="email" disabled={invoiceBillingLocked} maxLength={254} value={clientEmail} onChange={(event) => setClientEmail(event.target.value)} className={fieldClass} />
            </div>
            <div>
              <label htmlFor="finance-client-phone" className="mb-1.5 block text-xs font-medium text-muted">Phone</label>
              <input id="finance-client-phone" disabled={invoiceBillingLocked} maxLength={40} value={clientPhone} onChange={(event) => setClientPhone(event.target.value)} className={fieldClass} />
            </div>
          </div>

          </FinanceStep><FinanceStep index={1} step={invoiceGuide.step}>
          <section className="rounded-card border border-line bg-bg p-4" data-ams-feature-slug="finance-invoice-template-picker">
            <div className="grid gap-3 ams-v2-finance-template-layout">
              <div className="min-w-0 flex-1">
                <label className="mb-1.5 block text-xs font-medium text-muted">Invoice template</label>
                <CustomSelect stable aria-label="Invoice template" value={invoiceTemplateKey} onChange={setInvoiceTemplateKey} options={FINANCE_INVOICE_TEMPLATES.map((template) => ({ value: template.key, label: template.label }))} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
                <p className="mt-1.5 text-xs leading-5 text-muted">Templates populate service line items and payment terms. Rates start at zero so you can enter the agreed contract value.</p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={applyInvoiceTemplate} disabled={invoiceBillingLocked} className={actionClass}><FileText size={13}/>Apply template</button>
                <button type="button" onClick={printInvoiceDraft} className={actionClass}><Download size={13}/>Preview / Save PDF</button>
              </div>
            </div>
          </section>

          <section className="rounded-card border border-line bg-panel">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div><h3 className="text-sm font-semibold text-fg">Line items</h3><p className="mt-1 text-[11px] text-muted">Totals are calculated from the existing finance utility.</p></div>
              <button type="button" onClick={() => { setInvoiceDirty(true); setInvoiceItems((items) => items.length >= 100 ? items : [...items, emptyLineItem()]); }} disabled={invoiceBillingLocked || invoiceItems.length >= 100} className={actionClass}><Plus size={13} />Add item</button>
            </div>
            <div className="space-y-3 p-4">
              {invoiceItems.map((item, index) => (
                <div key={item.id} className="grid gap-3 rounded-control border border-line bg-bg p-3 sm:grid-cols-[minmax(0,1fr)_90px_150px_40px]">
                  <div><label htmlFor={`finance-item-${item.id}-description`} className="mb-1.5 block text-[11px] text-muted">Description *</label><input id={`finance-item-${item.id}-description`} required disabled={invoiceBillingLocked} maxLength={500} value={item.description} onChange={(event) => updateLineItem(index, { description: event.target.value })} className={fieldClass} /></div>
                  <div><label htmlFor={`finance-item-${item.id}-qty`} className="mb-1.5 block text-[11px] text-muted">Qty</label><input id={`finance-item-${item.id}-qty`} disabled={invoiceBillingLocked} type="number" min="0.01" max="100000" step="0.01" value={item.quantity} onChange={(event) => updateLineItem(index, { quantity: Number(event.target.value) })} className={fieldClass} /></div>
                  <div><label htmlFor={`finance-item-${item.id}-unit-price`} className="mb-1.5 block text-[11px] text-muted">Unit price</label><input id={`finance-item-${item.id}-unit-price`} disabled={invoiceBillingLocked} type="number" min="0" max="10000000000" step="0.01" value={item.unitPrice} onChange={(event) => updateLineItem(index, { unitPrice: Number(event.target.value) })} className={fieldClass} /></div>
                  <div className="flex items-end"><button type="button" disabled={invoiceBillingLocked || invoiceItems.length === 1} onClick={() => { setInvoiceDirty(true); setInvoiceItems((items) => items.filter((_, itemIndex) => itemIndex !== index)); }} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-control border border-line text-muted hover:border-danger/30 hover:bg-danger/10 hover:text-danger disabled:opacity-40" aria-label="Remove line item"><Trash2 size={14} /></button></div>
                </div>
              ))}
            </div>
          </section>

          </FinanceStep><FinanceStep index={2} step={invoiceGuide.step}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="finance-discount" className="mb-1.5 block text-xs font-medium text-muted">Discount %</label><input id="finance-discount" disabled={invoiceBillingLocked} type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(event) => setDiscountPercent(Number(event.target.value))} className={fieldClass} /></div>
                <div><label htmlFor="finance-tax" className="mb-1.5 block text-xs font-medium text-muted">Tax %</label><input id="finance-tax" disabled={invoiceBillingLocked} type="number" min="0" max="100" step="0.01" value={taxPercent??''} placeholder="Enter rate" onChange={(event) => setTaxPercent(event.target.value===''?null:Number(event.target.value))} className={fieldClass} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label htmlFor="finance-issue-date" className="mb-1.5 block text-xs font-medium text-muted">Issue date</label><CustomDatePicker stableDrawer id="finance-issue-date" value={issueDate} onChange={setIssueDate} type="date" disabled={invoiceBillingLocked} locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Invoice issue date" /></div>
                <div><label htmlFor="finance-due-date" className="mb-1.5 block text-xs font-medium text-muted">Due date</label><CustomDatePicker stableDrawer id="finance-due-date" value={dueDate} onChange={setDueDate} type="date" min={issueDate || undefined} disabled={invoiceBillingLocked} locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Invoice due date" /></div>
              </div>
              <div><label htmlFor="finance-payment-terms" className="mb-1.5 block text-xs font-medium text-muted">Payment terms</label><input id="finance-payment-terms" maxLength={500} value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} className={fieldClass} placeholder="e.g. Net 14" /></div>
              <div><label htmlFor="finance-invoice-notes" className="mb-1.5 block text-xs font-medium text-muted">Notes</label><textarea id="finance-invoice-notes" maxLength={5000} value={invoiceNotes} onChange={(event) => setInvoiceNotes(event.target.value)} rows={4} className={fieldClass + ' py-2.5'} /></div>
            </div>
            <div className="self-start rounded-card border border-line bg-bg p-4 lg:sticky lg:top-3">
              <div className="flex items-center justify-between"><span className="text-xs text-muted">Subtotal</span><span className="tabular-nums text-sm text-fg">{formatNativeAmount(invoiceTotals.subtotal, invoiceCurrency)}</span></div>
              <div className="mt-2 flex items-center justify-between"><span className="text-xs text-muted">Discount</span><span className="tabular-nums text-sm text-fg">- {formatNativeAmount(invoiceTotals.discountAmount, invoiceCurrency)}</span></div>
              <div className="mt-2 flex items-center justify-between"><span className="text-xs text-muted">Tax</span><span className="tabular-nums text-sm text-fg">{taxPercent===null?'Not specified':formatNativeAmount(invoiceTotals.taxAmount, invoiceCurrency)}</span></div>
              <div className="mt-4 flex items-end justify-between gap-4 border-t border-line pt-4"><span className="text-sm font-semibold text-fg">Total</span><span className="text-lg font-medium tabular-nums text-fg">{taxPercent===null?'Pending tax rate':formatNativeAmount(invoiceTotals.total, invoiceCurrency)}</span></div>
              <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-muted">Status</label>
              {editingInvoice && !['draft', 'sent', 'overdue'].includes(editingInvoice.status) ? (
                <div className="flex min-h-10 items-center rounded-control border border-line bg-bg px-3">
                  <StatusBadge status={editingInvoice.status} />
                  <span className="ml-2 text-[11px] text-muted">Controlled by the payment/cancellation workflow.</span>
                </div>
              ) : (
                <CustomSelect stable aria-label="Invoice status"
                  value={invoiceStatus}
                  onChange={(value) => { setInvoiceDirty(true); setInvoiceStatus(value as InvoiceStatus); }}
                  options={editingInvoice?[{ value: 'draft', label: 'Draft' }, { value: 'sent', label: 'Sent' }, { value: 'overdue', label: 'Overdue' }]:[{value:'draft',label:'Draft'}]}
                  className="w-full"
                  triggerClassName="h-10 min-h-10 w-full"
                />
              )}
            </div>
            </div>
          </div>
          {!editingInvoice&&<AdminModuleNotice tone='info'>Creates a canonical draft. Issue the invoice separately after confirmation.</AdminModuleNotice>}
          </FinanceStep>
        </form>
      </Drawer>

      <Drawer
        open={expenseModalOpen}
        onClose={() => {
          requestCloseExpense();
        }}
        size="2xl"
        title="Record expense"
        description="Record a direct expense, its original currency, and any payment already made. Do not duplicate a supplier bill."
        closeOnOutsideClick={!savingExpense && !expenseDirty}
        footer={
          <>
            <button type="button" onClick={() => {
              requestCloseExpense();
            }} className={actionClass} disabled={savingExpense}>Cancel</button>
            <FinanceGuideButtons guide={expenseGuide} steps={expenseGuideSteps} formId='finance-expense-form' disabled={savingExpense} saveLabel='Submit for approval' validate={()=>!expenseDescription.trim()||Number(expenseAmount)<=0||!expenseDate?'Record description, positive amount and date.':''}/>
          </>
        }
      >
        <form id="finance-expense-form" data-ams-feature-slug="finance-expense-form" data-ams-slug="finance-expense-form" noValidate onSubmit={e=>{if(expenseGuide.step===0){e.preventDefault();expenseGuide.next('finance-expense-form');}else void handleSaveExpense(e);}} onChange={() => setExpenseDirty(true)} className="ams-billing-editor ams-finance-spend-editor">
          <FinanceInputDraftShelf kind="expense" session={expenseInputDraft} payload={rawExpenseInput()} onResume={restoreExpenseInput} onSaved={()=>setExpenseDirty(false)}/>
          <FinanceGuideHeader steps={expenseGuideSteps} step={expenseGuide.step} error={expenseGuide.error}/>
          <FinanceStep index={0} step={expenseGuide.step}><h3 className="text-sm font-semibold text-fg">Expense details <span className="ml-2 text-xs font-medium text-muted">Record currency: {currency}</span></h3>
          <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Expense type</label>
            <CustomSelect stable aria-label="Expense type" value={expenseType} onChange={(value) => { setExpenseDirty(true); setExpenseType(value as 'OpEx' | 'CapEx' | 'Rentals'); }} options={[{ value: 'OpEx', label: 'Operating expense (OpEx)' }, { value: 'CapEx', label: 'Capital expense (CapEx)' }, { value: 'Rentals', label: 'Rentals' }]} className="w-full" triggerClassName="h-10 min-h-10 w-full" /></div>
          <div><label className="mb-1.5 block text-xs font-medium text-muted">Category</label><CustomSelect stable aria-label="Expense category" value={expenseCategory} onChange={(value) => { setExpenseDirty(true); setExpenseCategory(value as AgencyExpense['category']); }} options={['Software & Cloud','Salaries & Contractors','Office & Hardware','Office & Rentals','Marketing & Ads','Legal & Admin','CapEx Equipment'].map((value) => ({ value, label: value }))} className="w-full" triggerClassName="h-10 min-h-10 w-full" /></div>
          </div>
          <div><label htmlFor="finance-expense-description" className="mb-1.5 block text-xs font-medium text-muted">Description *</label><input id="finance-expense-description" required maxLength={500} value={expenseDescription} onChange={(event) => setExpenseDescription(event.target.value)} className={fieldClass} /></div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">Project</label>
            <CustomSelect stable aria-label="Expense project" value={expenseProjectId} onChange={(value) => { setExpenseDirty(true); setExpenseProjectId(value); }} options={[{ value: '', label: 'Unassigned' }, ...projects.map((project) => ({ value: project.id, label: project.name }))]} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted">Recurring</label>
              <CustomSelect stable aria-label="Recurring interval" value={expenseRecurringInterval || 'none'} onChange={(value) => { setExpenseDirty(true); setExpenseRecurringInterval(value as AgencyExpense['recurringInterval']); }} options={[{ value: 'none', label: 'One-time' }, { value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' }, { value: 'yearly', label: 'Yearly' }]} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
            </div>
            <div>
              <label htmlFor="finance-expense-receipt" className="mb-1.5 block text-xs font-medium text-muted">Receipt / document link</label>
              <input id="finance-expense-receipt" type="url" maxLength={1000} value={expenseReceiptUrl} onChange={(event) => setExpenseReceiptUrl(event.target.value)} className={fieldClass} placeholder="https://..." />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label htmlFor="finance-expense-amount" className="mb-1.5 block text-xs font-medium text-muted">Amount ({currency}) *</label><input id="finance-expense-amount" required type="number" min="0.01" max="100000000000" step="0.01" value={expenseAmount} onChange={(event) => setExpenseAmount(Number(event.target.value))} className={fieldClass} /></div>
            <div><label htmlFor="finance-expense-date" className="mb-1.5 block text-xs font-medium text-muted">Expense date *</label><CustomDatePicker stableDrawer id="finance-expense-date" value={expenseDate} onChange={value => { setExpenseDirty(true); setExpenseDate(value); }} type="date" required max={getDateInputValue()} locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Expense date" /></div>
          </div>
          </FinanceStep><FinanceStep index={1} step={expenseGuide.step}><div className='rounded-control border border-line p-4 text-sm space-y-2'><p className='font-semibold'>{expenseDescription}</p><p>{expenseCategory} · {expenseDate}</p><p className='font-semibold'>{formatNativeAmount(Number(expenseAmount),currency)}</p><p className='text-muted text-xs'>Evidence: {expenseReceiptUrl||'Not recorded'}</p></div>
          <div className="rounded-control border border-line p-3 text-xs text-muted">This expense will be submitted for independent approval. Record actual payment after approval. Attach supporting evidence or provide its reference when approving.</div>
          </FinanceStep>
        </form>
      </Drawer>

      <Drawer
        open={!!expenseDetail}
        onClose={() => {if(!approvingExpense)setExpenseDetail(null);}}
        closeOnOutsideClick={!approvingExpense}
        closeOnEscape={!approvingExpense}
        size="md"
        title={expenseDetail?.description || 'Expense detail'}
        description={expenseDetail ? expenseDetail.category : undefined}
        footer={<button type="button" onClick={() => setExpenseDetail(null)} className={actionClass}>Close</button>}
      >
        {expenseDetail && (
          <div className="space-y-4">
            <div className="rounded-card border border-line bg-bg p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-fg">{expenseDetail.description}</p>
                  <p className="mt-1 text-xs text-muted">{expenseDetail.category} · {expenseDetail.type || 'OpEx'}</p>
                </div>
                <p className="text-sm font-semibold tabular-nums text-fg">{formatNativeAmount(expenseDetail.amount, expenseDetail.currency || currency, true)}</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><p className="text-[10px] text-muted">Date</p><p className="mt-1 text-xs tabular-nums text-fg">{expenseDetail.date}</p></div>
              <div><p className="text-[10px] text-muted">Recorded by</p><p className="mt-1 text-xs text-fg">{expenseDetail.recordedByUsername || 'Unknown user'}</p></div>
              <div><p className="text-[10px] text-muted">Recurring</p><p className="mt-1 text-xs text-fg">{expenseDetail.recurringInterval && expenseDetail.recurringInterval !== 'none' ? expenseDetail.recurringInterval : 'One-time'}</p></div>
              <div><p className="text-[10px] text-muted">Receipt</p>{expenseDetail.receiptUrl ? <a href={expenseDetail.receiptUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-xs text-accent-text hover:underline">Open document</a> : <p className="mt-1 text-xs text-muted">Not attached</p>}</div>
              <div><p className="text-[10px] text-muted">Payment status</p><p className="mt-1 text-xs text-fg capitalize">{String(expenseDetail.paymentStatus || 'unpaid').replace('_',' ')}</p></div>
              <div><p className="text-[10px] text-muted">Paid / remaining</p><p className="mt-1 text-xs tabular-nums text-fg">{formatNativeAmount(getExpensePaidAmount(expenseDetail),expenseDetail.currency || currency,true)} / {formatNativeAmount(Math.max(0,Number(expenseDetail.amount||0)-getExpensePaidAmount(expenseDetail)),expenseDetail.currency || currency,true)}</p></div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-fg">Payment history</p>
              {getExpensePayments(expenseDetail).length === 0
                ? <EmptyState title="No settlement recorded" description="Recorded settlements for this expense will appear here." />
                : <div className="overflow-x-auto rounded-control border border-line"><table className="w-full text-xs"><thead><tr className="border-b border-line text-left text-muted"><th className="p-2">Date</th><th className="p-2">Method / reference</th><th className="p-2 text-right">Amount</th></tr></thead><tbody>{getExpensePayments(expenseDetail).map((payment) => <tr key={payment.id} className="border-b border-line last:border-0"><td className="p-2 tabular-nums">{payment.date}</td><td className="p-2"><p>{String(payment.method||'other').replace('_',' ')}</p><p className="mt-0.5 text-[10px] text-muted">{payment.reference || 'No reference'}</p></td><td className="p-2 text-right tabular-nums">{formatNativeAmount(payment.amount,expenseDetail.currency||currency,true)}</td></tr>)}</tbody></table></div>}
            </div>
            {expenseDetail.status==='draft'&&<div className="space-y-2 rounded-control border border-line p-3 text-xs"><p>{expenseDetail.reviewReturned?'Returned for correction. Void this draft and record the corrected expense.':'Pending independent approval. Payment is unavailable until approved.'}</p>{canApproveProposals&&!expenseDetail.reviewReturned&&<Link to="/admin/dashboard" className={actionClass+' w-full'}>Approval Center</Link>}</div>}
            {canManageInvoices && isRecordedExpense(expenseDetail) && getExpensePaidAmount(expenseDetail) < Number(expenseDetail.amount||0) && <button type="button" onClick={() => openExpensePayment(expenseDetail)} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control bg-accent px-3.5 text-xs font-semibold text-white"><Plus size={14}/>Record payment</button>}
          </div>
        )}
      </Drawer>

      <Drawer
        open={!!expensePaymentDrawer}
        onClose={() => { if (!savingExpensePayment) setExpensePaymentDrawer(null); }}
        size="2xl"
        title="Record expense payment"
        description={expensePaymentDrawer ? expensePaymentDrawer.description : undefined}
        closeOnOutsideClick={!savingExpensePayment}
        footer={<>
          <button type="button" onClick={() => setExpensePaymentDrawer(null)} disabled={savingExpensePayment} className={actionClass}>Cancel</button>
          <FinanceGuideButtons guide={expensePaymentGuide} steps={settlementGuideSteps} formId='finance-expense-payment-form' disabled={savingExpensePayment} saveLabel='Record payment' validate={()=>!expenseSettlementReference.trim()||Number(expenseSettlementAmount)<=0||!expenseSettlementDate?'Enter actual amount, date and payment evidence.':''}/>
        </>}
      >
        {expensePaymentDrawer && <form id="finance-expense-payment-form" noValidate onSubmit={event=>{if(expensePaymentGuide.step===0){event.preventDefault();expensePaymentGuide.next('finance-expense-payment-form');}else void handleExpensePayment(event);}} className="ams-billing-editor ams-finance-spend-editor">
<FinanceGuideHeader steps={settlementGuideSteps} step={expensePaymentGuide.step} error={expensePaymentGuide.error}/><FinanceStep index={0} step={expensePaymentGuide.step}>
          <div className="rounded-card border border-line bg-bg p-4 space-y-2">
            <div className="flex justify-between gap-3 text-xs"><span className="text-muted">Expense total</span><span className="tabular-nums text-fg">{formatNativeAmount(expensePaymentDrawer.amount,expensePaymentDrawer.currency||currency,true)}</span></div>
            <div className="flex justify-between gap-3 text-xs"><span className="text-muted">Previously paid</span><span className="tabular-nums text-success">{formatNativeAmount(getExpensePaidAmount(expensePaymentDrawer),expensePaymentDrawer.currency||currency,true)}</span></div>
            <div className="flex justify-between gap-3 border-t border-line pt-2 text-xs font-semibold"><span className="text-fg">Outstanding</span><span className="tabular-nums text-warning">{formatNativeAmount(Math.max(0,Number(expensePaymentDrawer.amount||0)-getExpensePaidAmount(expensePaymentDrawer)),expensePaymentDrawer.currency||currency,true)}</span></div>
          </div>
          <div><label htmlFor="finance-expense-settlement-amount" className="mb-1.5 block text-xs font-medium text-muted">Payment amount *</label><input id="finance-expense-settlement-amount" required type="number" min="0.01" max={Math.max(0,Number(expensePaymentDrawer.amount||0)-getExpensePaidAmount(expensePaymentDrawer))} step="0.01" value={expenseSettlementAmount} onChange={(event)=>setExpenseSettlementAmount(Number(event.target.value))} className={fieldClass}/></div>
          <div><label htmlFor="finance-expense-settlement-date" className="mb-1.5 block text-xs font-medium text-muted">Actual payment date *</label><CustomDatePicker stableDrawer id="finance-expense-settlement-date" value={expenseSettlementDate} onChange={setExpenseSettlementDate} type="date" required max={getDateInputValue()} locale={language==='id'?'id-ID':'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Expense payment date"/></div>
          <div><label className="mb-1.5 block text-xs font-medium text-muted">Payment method *</label><CustomSelect stable aria-label="Expense payment method" value={expenseSettlementMethod} onChange={(value)=>setExpenseSettlementMethod(value as 'bank_transfer'|'credit_card'|'cash'|'other')} options={[{value:'bank_transfer',label:'Bank transfer'},{value:'cash',label:'Cash / petty cash'},{value:'credit_card',label:'Credit card'},{value:'other',label:'Other / needs mapping'}]} className="w-full" triggerClassName="h-10 min-h-10 w-full"/></div>
          {['bank_transfer','cash'].includes(expenseSettlementMethod) && <div><label className="mb-1.5 block text-xs font-medium text-muted">Paid from account *</label><CustomSelect stable aria-label="Expense settlement account" value={expenseSettlementAccount} onChange={(value)=>setExpenseSettlementAccount(value as '1000'|'1100'|'1200')} options={[{value:'1000',label:'1000 · Cash & Bank'},{value:'1100',label:'1100 · Petty Cash Reserve'},{value:'1200',label:'1200 · Emergency Fund'}]} className="w-full" triggerClassName="h-10 min-h-10 w-full"/></div>}
          {expenseSettlementMethod==='credit_card' && <p className="text-xs text-muted">The payment clears Accounts Payable to Credit Card Payable. The subsequent card statement settlement must be recorded separately.</p>}
          {expenseSettlementMethod==='other' && <p className="text-xs text-muted">This payment can be saved, but its journal will stay in the review queue until the settlement account is mapped.</p>}
          <div><label htmlFor="finance-expense-settlement-reference" className="mb-1.5 block text-xs font-medium text-muted">Reference *</label><input required id="finance-expense-settlement-reference" value={expenseSettlementReference} onChange={(event)=>setExpenseSettlementReference(event.target.value)} className={fieldClass} maxLength={160} placeholder="Bank / card / transfer reference"/></div>
          <div><label htmlFor="finance-expense-settlement-notes" className="mb-1.5 block text-xs font-medium text-muted">Notes</label><textarea id="finance-expense-settlement-notes" value={expenseSettlementNotes} onChange={(event)=>setExpenseSettlementNotes(event.target.value)} className={fieldClass} rows={3} maxLength={500}/></div>
        </FinanceStep><FinanceStep index={1} step={expensePaymentGuide.step}><div className="rounded-control border border-line p-4 space-y-2 text-sm"><p className="font-semibold">{expensePaymentDrawer.description}</p><p>{formatNativeAmount(expenseSettlementAmount,expensePaymentDrawer.currency)} · {expenseSettlementDate}</p><p>Method: {expenseSettlementMethod} · Reference: {expenseSettlementReference}</p><AdminModuleNotice tone="info">Record only an approved expense's actual payment. No bank transfer is initiated.</AdminModuleNotice></div></FinanceStep></form>}
      </Drawer>

      <Drawer
        open={!!paymentInvoice}
        onClose={() => {
          requestClosePayment();
        }}
        size="md"
        title="Record payment"
        description={paymentInvoice ? paymentInvoice.invoiceNumber + ' · ' + paymentInvoice.clientCompany : undefined}
        closeOnOutsideClick={!savingPayment && !paymentDirty}
        footer={
          <>
            <button type="button" onClick={() => {
              requestClosePayment();
            }} className={actionClass} disabled={savingPayment}>Cancel</button>
            <FinanceGuideButtons guide={paymentGuide} steps={settlementGuideSteps} formId='finance-payment-form' disabled={savingPayment} saveLabel='Record payment' validate={()=>!paymentReference.trim()||Number(paymentAmount)<=0||!paymentDate?'Enter actual amount, date and payment evidence.':''}/>
          </>
        }
      >
        {paymentInvoice && (
          <form id="finance-payment-form" data-ams-feature-slug="finance-payment-form" data-ams-slug="finance-payment-form" noValidate onSubmit={event=>{if(paymentGuide.step===0){event.preventDefault();paymentGuide.next('finance-payment-form');}else void handlePayment(event);}} onChange={() => setPaymentDirty(true)} className="ams-billing-editor space-y-4">
<FinanceGuideHeader steps={settlementGuideSteps} step={paymentGuide.step} error={paymentGuide.error}/><FinanceStep index={0} step={paymentGuide.step}>
            <div className="rounded-card border border-line bg-bg p-4">
              <div className="flex justify-between gap-3 text-xs"><span className="text-muted">Invoice total</span><span className="tabular-nums text-fg">{formatNativeAmount(paymentInvoice.total, paymentInvoice.currency)}</span></div>
              <div className="mt-2 flex justify-between gap-3 text-xs"><span className="text-muted">Already paid</span><span className="tabular-nums text-success">{formatNativeAmount(paymentInvoice.amountPaid || 0, paymentInvoice.currency)}</span></div>
              <div className="mt-3 flex justify-between gap-3 border-t border-line pt-3 text-xs font-semibold"><span className="text-fg">Remaining balance</span><span className="tabular-nums text-warning">{formatNativeAmount(paymentInvoice.balanceDue ?? (paymentInvoice.total - (paymentInvoice.amountPaid || 0)), paymentInvoice.currency)}</span></div>
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="finance-payment-amount" className="mb-1.5 block text-xs font-medium text-muted">Amount received</label>
                <span className="mb-1.5 text-[11px] tabular-nums text-muted">Up to {formatNativeAmount(Number(paymentInvoice.balanceDue ?? (paymentInvoice.total - (paymentInvoice.amountPaid || 0))), paymentInvoice.currency)}</span>
              </div>
              <div className="flex items-center gap-2">
                <input id="finance-payment-amount" required min="0.01" type="number" step="0.01" max={Number(paymentInvoice.balanceDue ?? (paymentInvoice.total - (paymentInvoice.amountPaid || 0)))} value={paymentAmount} onChange={(event) => setPaymentAmount(Number(event.target.value))} className={fieldClass} />
                <button type="button" onClick={() => setPaymentAmount(Number(paymentInvoice.balanceDue ?? (paymentInvoice.total - (paymentInvoice.amountPaid || 0))))} className={actionClass + ' shrink-0'}>Full balance</button>
              </div></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className="mb-1.5 block text-xs font-medium text-muted">Payment method</label><CustomSelect stable aria-label="Payment method" value={paymentMethod} onChange={(value) => { setPaymentDirty(true); setPaymentMethod(value as typeof paymentMethod); }} options={[{ value: 'bank_transfer', label: 'Bank transfer' }, { value: 'credit_card', label: 'Credit card' }, { value: 'cash', label: 'Cash' }, { value: 'other', label: 'Other' }]} className="w-full" triggerClassName="h-10 min-h-10 w-full" /></div>
              {paymentMethod === 'other' && <div className="space-y-1.5">
                <label className="block text-xs font-medium text-muted">Actual settlement account *</label>
                <CustomSelect stable aria-label="Invoice receipt settlement account" value={paymentSettlementAccount} onChange={(value) => { setPaymentDirty(true); setPaymentSettlementAccount(value as typeof paymentSettlementAccount); }} options={[{value:'1000',label:'1000 · Cash & Bank'},{value:'1010',label:'1010 · Card Settlement Clearing'},{value:'1100',label:'1100 · Petty Cash Reserve'},{value:'1200',label:'1200 · Emergency Fund'}]} className="w-full" triggerClassName="h-10 min-h-10 w-full" />
                <p className="text-[11px] text-muted">This account is used for the receipt journal and cash reporting; it is not inferred from the label Other.</p>
              </div>}
              <div><label htmlFor="finance-payment-date" className="mb-1.5 block text-xs font-medium text-muted">Payment date</label><CustomDatePicker stableDrawer id="finance-payment-date" value={paymentDate} onChange={setPaymentDate} type="date" required max={getDateInputValue()} locale={language === 'id' ? 'id-ID' : 'en-US'} className="w-full" triggerClassName="h-10 min-h-10" aria-label="Invoice payment date" /></div>
            </div>
            <div><label htmlFor="finance-payment-reference" className="mb-1.5 block text-xs font-medium text-muted">Reference</label><input id="finance-payment-reference" required maxLength={160} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} className={fieldClass} placeholder="Transaction reference" /></div>
            <div><label htmlFor="finance-payment-notes" className="mb-1.5 block text-xs font-medium text-muted">Notes</label><textarea id="finance-payment-notes" maxLength={1000} value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} rows={3} className={fieldClass + ' py-2.5'} /></div>
          </FinanceStep><FinanceStep index={1} step={paymentGuide.step}><div className="rounded-control border border-line p-4 space-y-2 text-sm"><p className="font-semibold">{paymentInvoice.invoiceNumber}</p><p>{formatNativeAmount(paymentAmount,paymentInvoice.currency)} · {paymentDate}</p><p>Method: {paymentMethod} · Reference: {paymentReference||'Not recorded'}</p><AdminModuleNotice tone="info">Record only actual received funds. This does not initiate a bank operation.</AdminModuleNotice></div></FinanceStep></form>
        )}
      </Drawer>

      <Modal
        open={!!discardPrompt}
        onClose={cancelDiscardPrompt}
        size="sm"
        title="Discard unsaved changes?"
        description={
          discardPrompt === 'invoice'
            ? 'Your invoice draft has changes that are not saved.'
            : discardPrompt === 'expense'
              ? 'Your expense draft has changes that are not saved.'
              : discardPrompt === 'quotation' ? 'Your quotation draft has changes that are not saved.' : 'Your payment draft has changes that are not saved.'
        }
        footer={
          <>
            <button type="button" onClick={cancelDiscardPrompt} className={actionClass}>Keep editing</button>
            <button type="button" onClick={confirmDiscardPrompt} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control bg-danger px-3.5 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              <Trash2 size={14} />Discard changes
            </button>
          </>
        }
      >
        <p className="text-xs leading-5 text-muted">
          The form will close without saving. You can keep editing and return to the current draft.
        </p>
      </Modal>

      <Modal
        open={!!confirmAction}
        onClose={() => { if (!confirmingAction) setConfirmAction(null); }}
        busy={confirmingAction}
        size="sm"
        title={confirmAction?.type === 'invoice' ? 'Cancel invoice?' : 'Void expense?'}
        description={confirmAction ? confirmAction.label : undefined}
        footer={
          <>
            <button type="button" onClick={() => setConfirmAction(null)} className={actionClass} disabled={confirmingAction}>Keep record</button>
            <button type="button" onClick={() => void confirmDelete()} disabled={confirmingAction} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control bg-danger px-3.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><Trash2 size={14} />{confirmingAction ? 'Processing...' : 'Confirm'}</button>
          </>
        }
      >
        <p className="text-xs leading-5 text-muted">
          {confirmAction?.type === 'invoice'
            ? 'The existing finance endpoint cancels invoices rather than hard-deleting them. Invoices with recorded payments may be rejected by the server.'
            : 'The existing finance endpoint voids the expense record. It is not physically deleted from the server.'}
        </p>
      </Modal>

      <Modal
        open={!!detailInvoice}
        onClose={() => setDetailInvoice(null)}
        size="xl"
        title={detailInvoice ? detailInvoice.invoiceNumber : 'Invoice'}
        description={detailInvoice ? detailInvoice.clientCompany : undefined}
        dialogClassName="ams-invoice-preview-modal"
        footer={
          <button type="button" onClick={() => window.print()} className={actionClass}><Download size={14} />Print / Save PDF</button>
        }
      >
        {detailInvoice && (
          <div className="ams-invoice-document space-y-5">
            {detailInvoice.paymentLedgerReconciliationRequired&&<div className="rounded-control border border-warning/30 bg-warning/5 p-3 text-xs text-fg">Payment ledger requires reconciliation before recording new receipts or drafting journals.</div>}
            {detailInvoice.projectReconciliationRequired&&<div className="rounded-control border border-warning/30 bg-warning/5 p-3 text-xs text-fg"><p>Project linkage requires reconciliation to the accepted quotation. Amounts and posted journals will not be changed.</p>{canManageInvoices&&<button type="button" className={actionClass+' mt-2'} onClick={async()=>{const r=await apiRequest<{invoice:AgencyInvoice}>('/api/finance/invoices/'+encodeURIComponent(detailInvoice.id)+'/reconcile-project',{method:'POST'});if(r.success&&r.data?.invoice){setDetailInvoice(r.data.invoice);await loadData(true);showNotice('success','Project linkage reconciled.');}else showNotice('danger',r.error||'Project reconciliation failed.');}}>Reconcile project</button>}</div>}

            <div className="flex flex-col gap-4 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-fg">PT Kapitech Digital Indonesia</p>
                <p className="mt-1 text-xs leading-5 text-muted">Invoice detail and payment record.</p>
              </div>
              <StatusBadge status={detailInvoice.status} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><p className="text-xs font-medium text-muted">Billed to</p><div className="mt-1"><ProfileIdentity profile={{ name: detailInvoice.clientName, contextLabel: detailInvoice.clientCompany }} showRole={false} size="sm" /></div><p className="text-xs text-muted">{detailInvoice.clientCompany}</p><p className="mt-1 text-xs text-muted">{detailInvoice.clientEmail}</p>{detailInvoice.clientPhone && <p className="text-xs text-muted">{detailInvoice.clientPhone}</p>}</div>
              <div className="sm:text-right"><p className="text-xs font-medium text-muted">Invoice metadata</p><p className="mt-1 text-xs tabular-nums text-fg">Issue {detailInvoice.issueDate}</p><p className="text-xs tabular-nums text-fg">Due {detailInvoice.dueDate}</p><p className="text-xs text-muted">{detailInvoice.currency}</p></div>
            </div>
            <div className="overflow-hidden rounded-control border border-line">
              <table className="ams-finance-table table-fixed border-separate border-spacing-0 text-xs">
                <thead><tr className="border-b border-line text-muted"><th className="w-[54%] px-3 py-2 text-left font-medium">Description</th><th className="w-[12%] px-3 py-2 text-right font-medium">Qty</th><th className="w-[17%] px-3 py-2 text-right font-medium">Unit price</th><th className="w-[17%] px-3 py-2 text-right font-medium">Amount</th></tr></thead>
                <tbody>{detailInvoice.items.map((item) => <tr key={item.id} className="border-b border-line last:border-0"><td className="px-3 py-2.5 text-fg">{item.description}</td><td className="px-3 py-2.5 text-right tabular-nums text-fg">{item.quantity}</td><td className="px-3 py-2.5 text-right tabular-nums text-fg">{formatNativeAmount(item.unitPrice, detailInvoice.currency)}</td><td className="px-3 py-2.5 text-right tabular-nums text-fg">{formatNativeAmount(item.amount, detailInvoice.currency)}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="grid gap-5 sm:grid-cols-[1fr_260px]">
              <div>
                <p className="text-xs font-medium text-muted">Payment activity</p>
                {detailInvoice.payments?.length ? (
                  <div className="mt-2 space-y-2">{detailInvoice.payments.map((payment) => <div key={payment.id} className="flex flex-col gap-1 rounded-control border border-line bg-bg p-3 text-xs sm:flex-row sm:items-center sm:justify-between"><span className="text-muted">{payment.date} · {payment.method.replace('_', ' ')}{payment.reference ? ' · ' + payment.reference : ''}</span><span className="font-medium tabular-nums text-success">{formatNativeAmount(payment.amount, detailInvoice.currency)}</span></div>)}</div>
                ) : <div className="mt-2"><EmptyState title="No recorded payments" description="Payments recorded against this invoice will appear here." /></div>}
                {detailInvoice.notes && <p className="mt-3 text-xs leading-5 text-muted">{detailInvoice.notes}</p>}
                {detailInvoice.auditTrail?.length ? (
                  <div className="mt-4">
                    <p className="text-xs font-medium text-muted">Activity</p>
                    <div className="mt-2 space-y-2">
                      {detailInvoice.auditTrail.slice().reverse().slice(0, 8).map((entry, index) => (
                        <div key={entry.timestamp + entry.action + index} className="flex items-start justify-between gap-3 rounded-control border border-line bg-bg px-3 py-2.5 text-[11px]">
                          <div><p className="font-medium text-fg">{entry.action}</p>{entry.user && <p className="mt-0.5 text-muted">{entry.user}</p>}{entry.note && <p className="mt-0.5 leading-4 text-muted">{entry.note}</p>}</div>
                          <span className="shrink-0 tabular-nums text-muted">{entry.timestamp}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {detailInvoice.paymentTerms && <p className="mt-2 text-xs text-muted">Terms: {detailInvoice.paymentTerms}</p>}
              </div>
              <div className="rounded-card border border-line bg-bg p-4 text-xs">
                <div className="flex justify-between gap-3"><span className="text-muted">Subtotal</span><span className="tabular-nums text-fg">{formatNativeAmount(detailInvoice.subtotal, detailInvoice.currency)}</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-muted">Discount</span><span className="tabular-nums text-fg">- {formatNativeAmount(detailInvoice.discountAmount || 0, detailInvoice.currency)}</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-muted">Tax ({detailInvoice.taxPercent}%)</span><span className="tabular-nums text-fg">{formatNativeAmount(detailInvoice.taxAmount, detailInvoice.currency)}</span></div>
                <div className="mt-3 flex justify-between gap-3 border-t border-line pt-3 font-semibold"><span className="text-fg">Total</span><span className="tabular-nums text-fg">{formatNativeAmount(detailInvoice.total, detailInvoice.currency)}</span></div>
                <div className="mt-2 flex justify-between gap-3"><span className="text-muted">Paid</span><span className="tabular-nums text-success">{formatNativeAmount(detailInvoice.amountPaid || 0, detailInvoice.currency)}</span></div>
                <div className="mt-2 flex justify-between gap-3 font-semibold"><span className="text-fg">Balance due</span><span className="tabular-nums text-warning">{formatNativeAmount(detailInvoice.balanceDue ?? (detailInvoice.total - (detailInvoice.amountPaid || 0)), detailInvoice.currency)}</span></div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default AdminInvoicing;
