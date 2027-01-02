import {InfoDisclosureSummary} from '../ui/InfoDisclosureSummary';
import {getWorkspaceDateOnly,isTaskCalendarOverdue} from '../../lib/projectDeadlineFilters';
import {compareRecordedKpi, recentKpiSeries} from '../../lib/kpiComparison';
import {KpiComparisonLabel, MetricMiniChart, KpiCardIndicator} from './AdminModulePrimitives';
import {ReceivablesIcon,ExpensesIcon,OutstandingReceivablesIcon} from '../../lib/untitled-ui-icon-bridge';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import {PersonalOverviewPanel} from './PersonalOverview';
import {FinanceApprovalCenter} from './FinanceApprovalCenter';
import React, { useEffect, useMemo, useState } from 'react';
import './GlobalExecutiveDashboard.css';
import './DashboardTasklyWorkspace.css';
import { DashboardEmptyState } from './DashboardEmptyState';
import { DashboardReferenceCurrency, useReferenceCurrency, type ReferenceCurrencyState } from './ReferenceCurrencyControls';
import { appendReferenceEquivalent, referenceEquivalent } from '../../lib/displayExchangeRates';
import { getInboxMessageSubject } from './inbox/inboxPresentation';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  CircleDollarSign,
  Clock3,
  FolderKanban,
  Inbox,
  Send,
  FileText,
  Eye,
  Filter,
  RefreshCw,
  Search,
  Palette,
  Plus,
  ReceiptText,
  Users,
} from 'lucide-react';
import { AdminModuleHeader, AdminPageShell, AdminPanel, AdminDataTableShell, AdminStatusBadge, AdminTablePagination, AdminWorkspaceTabs } from './AdminModulePrimitives';
import { DashboardControl, DashboardFilterGroup } from './DashboardControls';
import { CustomSelect } from '../ui/CustomSelect';
import { DropdownPortal } from '../ui/DropdownPortal';
import { DonutChart, TrendChart, type DonutPoint, type TrendPoint } from '../charts/DashboardCharts';
import { api } from '../../lib/apiClient';
import { getAdminSession, hasAdminPermission } from '../../lib/adminAuth';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { formatReportingPeriodLabel, getReportingPeriodRange, getReportingYearOptions, getPreviousReportingPeriodValue, type ReportingPeriodMode } from '../../lib/reportingPeriods';
import { getInvoiceDate, getInvoiceOutstanding, getPaymentRows, isIssuedInvoice } from '../../lib/financeWorkbook';
import { isInboxActionable, isInboxHighPriority, isInboxUnassigned } from '../../lib/inboxTriage';
import { normalizeContactSubmission, type ContactSubmission } from '../../lib/submissions';
import { getDashboardDailySignals, hasDatedDashboardValue } from '../../lib/dashboardPresentation';

const DASHBOARD_WORKSPACE_VIEWS = ['overview', 'analytics'] as const;
type DashboardWorkspaceView = (typeof DASHBOARD_WORKSPACE_VIEWS)[number];
type DashboardTone = 'success' | 'warning' | 'danger' | 'info';
type DashboardTaskFilter = 'action' | 'review' | 'overdue' | 'blocked' | 'unassigned';
type DashboardProjectFilter = 'all' | 'creative' | 'technology';
type DashboardDeadlineFilter = 'all' | 'overdue' | 'next7' | 'days8to30' | 'custom';
type DashboardQuotationStatus = 'draft' | 'review' | 'approved' | 'sent' | 'accepted' | 'rejected';
type DashboardQuotationFilter = 'all' | 'review' | 'approved' | 'sent' | 'draft';
type DashboardAttentionSeverityFilter = 'all' | 'urgent' | 'attention' | 'info';
type DashboardActivitySeverityFilter = 'all' | 'critical' | 'warning' | 'info';
type DashboardActivityTimeFilter = '7' | '30' | '90' | 'custom' | 'all';
type DashboardActivitySortOrder = 'newest' | 'oldest' | 'severity' | 'actor';

type DashboardQuotation = {
  id: string;
  quotationNumber: string;
  title: string;
  clientName: string;
  clientCompany: string;
  total: number | null;
  currency: string;
  status: DashboardQuotationStatus;
  validUntil: string;
  createdAt: string;
  owner: string;
  invoiceId: string;
};

type DashboardWorkTask = {
  id: string;
  title: string;
  projectId: string;
  projectSlug: string;
  projectName: string;
  clientId: string;
  clientName: string;
  serviceCategory: string;
  serviceLine: 'creative' | 'technology' | 'other';
  status: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  dueDate: string;
  assigneeLabel: string;
  assigneeId: string;
  assigned: boolean;
  blocked: boolean;
};

type DashboardCommitment = {
  id: string;
  projectId: string;
  projectSlug: string;
  projectHref: string | null;
  projectName: string;
  clientId: string;
  clientName: string;
  serviceCategory: string;
  serviceLine: 'creative' | 'technology' | 'other';
  title: string;
  kind: 'Milestone' | 'Project deadline';
  dueDate: string;
  owner: string;
};

type DashboardClientDeliveryFocus = {
  key: string;
  name: string;
  projectCount: number;
  projects: Array<{ name: string; href: string | null }>;
  clientId: string | null;
  clientIdentityLabel: string;
  clientRecordAvailable: boolean;
  serviceLines: string[];
  openTaskCount: number | null;
  reviewTaskCount: number | null;
  blockedTaskCount: number | null;
  unassignedTaskCount: number | null;
  overdueTaskCount: number | null;
  overdueCommitmentCount: number;
  nextCommitmentDate: string | null;
};

type DashboardRecentActivity = {
  id?: string;
  timestamp?: string;
  action?: string;
  actor?: string;
  severity?: string;
};

type DashboardAttentionItem = {
  id?: string;
  title?: string;
  description?: string;
  severity?: string;
  category?: string;
  linkUrl?: string;
};

const normalizeDashboardQuotationStatus = (value: unknown): DashboardQuotationStatus => {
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

const normalizeDashboardQuotation = (raw: any): DashboardQuotation => {
  const rawTotal = raw?.total ?? raw?.subtotal;
  const parsedTotal = rawTotal === null || rawTotal === undefined || rawTotal === '' ? Number.NaN : Number(rawTotal);
  return {
    id: String(raw?.id || ''),
    quotationNumber: String(raw?.proposalNumber || raw?.quotationNumber || ''),
    title: String(raw?.title || 'Untitled quotation'),
    clientName: String(raw?.clientName || raw?.name || ''),
    clientCompany: String(raw?.clientCompany || raw?.company || ''),
    total: Number.isFinite(parsedTotal) ? parsedTotal : null,
    currency: String(raw?.currency || 'IDR').toUpperCase() === 'USD' ? 'USD' : 'IDR',
    status: normalizeDashboardQuotationStatus(raw?.status),
    validUntil: String(raw?.validUntil || raw?.validityPeriod || '').slice(0, 10),
    createdAt: String(raw?.createdAt || raw?.createdDate || ''),
    owner: String(raw?.owner || 'Finance'),
    invoiceId: String(raw?.invoiceId || raw?.invoice?.id || '').trim()
  };
};

const dashboardQuotationStatusLabel = (status: DashboardQuotationStatus) => ({
  draft: 'Draft',
  review: 'Internal review',
  approved: 'Approved · ready for invoice',
  sent: 'Sent to client',
  accepted: 'Accepted',
  rejected: 'Rejected'
}[status]);

const dashboardAttentionSeverityRank = (severity: unknown) => {
  const normalized = String(severity || 'info').toLowerCase();
  if (normalized === 'danger' || normalized === 'critical') return 0;
  if (normalized === 'warning') return 1;
  return 2;
};


const toneClasses: Record<DashboardTone, string> = {
  success: 'border-success/25 bg-success/10 text-success',
  warning: 'border-warning/25 bg-warning/10 text-warning',
  danger: 'border-danger/25 bg-danger/10 text-danger',
  info: 'border-info/25 bg-info/10 text-info',
} as const;

const progressClasses = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
} as const;

const formatNativeDashboardMoney = (value: number, currency: string) => {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'IDR', maximumFractionDigits: 0 }).format(value);
};


type DashboardOperationalSnapshot = {
  loading: boolean;
  projects: any[] | null;
  clients: any[] | null;
  inboxLeads: ContactSubmission[] | null;
  tasks: any[] | null;
  timeLogs: any[] | null;
  invoices: any[] | null;
  expenses: any[] | null;
  quotations: any[] | null;
};

const isFinishedWork = (value: unknown) => /^(done|complete|completed|closed|archived)$/i.test(String(value || '').trim());

const isValidDashboardDate = (value: unknown) => {
  const key = dateKey(value);
  if (!key) return false;
  const parsed = new Date(key + 'T00:00:00');
  return Number.isFinite(parsed.getTime()) && localDateKey(parsed) === key;
};

const shiftDashboardDate = (value: string, days: number) => {
  if (!isValidDashboardDate(value)) return '';
  const parsed = new Date(value + 'T00:00:00');
  parsed.setDate(parsed.getDate() + days);
  return localDateKey(parsed);
};

const formatDashboardDate = (value: string) => {
  if (!isValidDashboardDate(value)) return 'Date not set';
  return new Date(value + 'T00:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const getDashboardServiceLine = (project: any): DashboardWorkTask['serviceLine'] => {
  const category = String(project?.serviceCategory || project?.service || '').trim().toLowerCase();
  const stack = Array.isArray(project?.techStack) ? project.techStack.filter(Boolean) : [];
  if (/creative|content|video|motion|design|brand|graphic|social|campaign|marketing|photograph|animation|ui\/?ux|ux\/?ui/.test(category)) return 'creative';
  if (/web|website|development|software|application|\bit\b|support|data|e-commerce|ecommerce|integration|automation|technical|hosting|cms|api/.test(category)) return 'technology';
  if (!category && stack.length > 0) return 'technology';
  return 'other';
};

const getDashboardProjectHref = (project: any): string | null => {
  const slug = String(project?.slug || '').trim();
  const id = String(project?.id || '').trim();
  if (slug) return '/admin/projects?projects=sprint&project=' + encodeURIComponent(slug);
  if (id) return '/admin/projects?projects=all&project=' + encodeURIComponent(id);
  return null;
};

const getAdjacentReportingPeriodValue = (value: string, mode: ReportingPeriodMode, offset: number): string => {
  const range = getReportingPeriodRange(value, mode);
  if (!range || !Number.isInteger(offset)) return value;
  if (mode === 'year') return String(range.year + offset);
  if (mode === 'month') {
    const [year, month] = range.startMonth.split('-').map(Number);
    const next = new Date(year, month - 1 + offset, 1);
    return String(next.getFullYear()) + '-' + String(next.getMonth() + 1).padStart(2, '0');
  }
  const match = /^(\d{4})-Q([1-4])$/.exec(value);
  if (!match) return value;
  const absoluteQuarter = Number(match[1]) * 4 + Number(match[2]) - 1 + offset;
  const year = Math.floor(absoluteQuarter / 4);
  const quarter = ((absoluteQuarter % 4) + 4) % 4 + 1;
  return String(year) + '-Q' + quarter;
};

const getCurrentDashboardPeriodValue = (mode: ReportingPeriodMode): string => {
  const now = new Date();
  const year = String(now.getFullYear());
  if (mode === 'year') return year;
  if (mode === 'quarter') return year + '-Q' + (Math.floor(now.getMonth() / 3) + 1);
  return year + '-' + String(now.getMonth() + 1).padStart(2, '0');
};

const getDashboardReportingPeriodOptions = (mode: ReportingPeriodMode, value: string) => {
  const currentYear = new Date().getFullYear();
  const selectedRange = getReportingPeriodRange(value, mode, 'en-GB');
  const years = getReportingYearOptions(currentYear, [], selectedRange?.year ?? currentYear);
  return years.flatMap((year) => {
    if (mode === 'year') {
      const optionValue = String(year);
      return [{ value: optionValue, label: formatReportingPeriodLabel(optionValue, mode, 'en-GB') }];
    }
    if (mode === 'quarter') {
      return [1, 2, 3, 4].map((quarter) => {
        const optionValue = String(year) + '-Q' + quarter;
        return { value: optionValue, label: formatReportingPeriodLabel(optionValue, mode, 'en-GB') };
      });
    }
    return Array.from({ length: 12 }, (_, index) => {
      const optionValue = String(year) + '-' + String(index + 1).padStart(2, '0');
      return { value: optionValue, label: formatReportingPeriodLabel(optionValue, mode, 'en-GB') };
    });
  }).sort((left, right) => right.value.localeCompare(left.value));
};

const getDashboardActivitySeverity = (value: unknown): 'critical' | 'warning' | 'info' => {
  const normalized = String(value || 'info').trim().toLowerCase();
  if (normalized === 'critical' || normalized === 'danger' || normalized === 'error') return 'critical';
  if (normalized === 'warning' || normalized === 'warn') return 'warning';
  return 'info';
};

const normalizeDashboardActivityActor = (value: unknown): string =>
  String(value ?? '').trim() || 'System';

const formatDashboardActivityAction = (value: unknown): string => {
  const action = String(value || 'Recorded audit event');
  if (!/^[A-Z0-9]+(?:_[A-Z0-9]+)+$/.test(action)) return action;
  const label = action.toLowerCase().replace(/_/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const dashboardActivityLocalDay = (date: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value || '').join('-');
};

const getDashboardSavedProgress = (project: any): number | null => {
  const rawValue = project?.progressPercent;
  if (rawValue === null || rawValue === undefined || (typeof rawValue === 'string' && !rawValue.trim())) return null;
  const normalized = typeof rawValue === 'string' ? rawValue.trim().replace(/%$/, '') : rawValue;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null;
};

const resolveDashboardClientName = (clientId: unknown, clientDirectoryById: Map<string, any>, ...fallbackNames: unknown[]) => {
  const id = String(clientId || '').trim();
  const client = id ? clientDirectoryById.get(id) : null;
  const canonicalName = client?.company || client?.companyName || client?.company_name || client?.name;
  const fallbackName = fallbackNames.find((value) => String(value || '').trim());
  return String(canonicalName || fallbackName || '').trim();
};

const isDashboardTaskBlocked = (task: any) =>
  Boolean(task?.blocked || task?.dependencyBlocked) ||
  (Array.isArray(task?.tags) && task.tags.some((tag: unknown) =>
    ['blocked', 'blocker', 'blocked-by', 'waiting'].includes(String(tag).trim().toLowerCase())
  ));

const dashboardTaskPriorityWeight: Record<DashboardWorkTask['priority'], number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1
};

const dashboardTaskPriorityTone = (priority: DashboardWorkTask['priority']): DashboardTone =>
  priority === 'urgent' ? 'danger' : priority === 'high' ? 'warning' : priority === 'medium' ? 'info' : 'success';

const dashboardTaskStatusLabel = (status: string) => {
  if (status === 'todo') return 'To do';
  if (status === 'in_progress' || status === 'in-progress') return 'In progress';
  if (status === 'review' || status === 'in_review') return 'Review';
  if (isFinishedWork(status)) return 'Completed';
  return status.replace(/[_-]+/g, ' ').replace(/^./, (letter) => letter.toUpperCase()) || 'Status unavailable';
};

const dashboardTaskIsOpen = (task: DashboardWorkTask) => !isFinishedWork(task.status);

const dashboardTaskIsOverdue = (task: DashboardWorkTask, today: string) =>
  isTaskCalendarOverdue(task,today);

const dashboardTaskIsDueSoon = (task: DashboardWorkTask, today: string, throughDate: string) =>
  dashboardTaskIsOpen(task) && Boolean(task.dueDate && task.dueDate >= today && task.dueDate <= throughDate);

const dashboardTaskNeedsAction = (task: DashboardWorkTask, today: string, throughDate: string) =>
  dashboardTaskIsOverdue(task, today) ||
  task.blocked ||
  task.priority === 'urgent' ||
  task.priority === 'high' ||
  task.status === 'review' ||
  !task.assigned ||
  dashboardTaskIsDueSoon(task, today, throughDate);


const dateKey = (value: unknown) => {
  const text = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
};

const localDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
};

const buildProjectDeliveryBreakdown = (source: any[]) => {
  const active = source.filter((project) => !isFinishedWork(project.status) && !isFinishedWork(project.health));
  const today = getWorkspaceDateOnly();
  const overdue = active.filter((project) => {
    const due = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
    return due && due < today;
  });
  const overdueIds = new Set(overdue.map((project) => String(project.id || project.slug || project.name)));
  const atRisk = active.filter((project) => {
    const key = String(project.id || project.slug || project.name);
    if (overdueIds.has(key)) return false;
    const state = String(project.health || project.status || '').toLowerCase();
    return /risk|delay|blocked|hold|issue/.test(state);
  });
  return [
    { label: 'No risk flag', value: Math.max(0, active.length - overdue.length - atRisk.length), tone: 'success' as const },
    { label: 'At risk', value: atRisk.length, tone: 'warning' as const },
    { label: 'Overdue', value: overdue.length, tone: 'danger' as const },
  ];
};

type FinancialTrendSpec = { label: string; start: string; end: string };

const isDashboardExpenseEligible = (expense: any) => {
  const status = String(expense.status || '').toLowerCase();
  return !['draft','pending','pending_review','rejected','voided', 'cancelled', 'canceled', 'deleted'].includes(status);
};

const aggregateFinancialTrend = (specs: FinancialTrendSpec[], invoices: any[], expenses: any[]) =>
  specs.map((spec) => {
    const invoiced = invoices.reduce((sum, invoice) => {
      const day = dateKey(getInvoiceDate(invoice));
      if (!day || day < spec.start || day >= spec.end || !isIssuedInvoice(invoice)) return sum;
      return sum + (Number(invoice.total ?? invoice.amount ?? 0) || 0);
    }, 0);
    const recordedExpenses = expenses.reduce((sum, expense) => {
      const day = dateKey(expense.date || expense.expenseDate || expense.createdAt);
      const status = String(expense.status || '').toLowerCase();
      if (!day || day < spec.start || day >= spec.end || !isDashboardExpenseEligible(expense)) return sum;
      return sum + (Number(expense.amount || 0) || 0);
    }, 0);
    return { label: spec.label, startDate: spec.start, endDate: spec.end, primary: invoiced, secondary: recordedExpenses, tertiary: invoiced - recordedExpenses };
  });

const buildRecentFinancialTrend = (invoices: any[], expenses: any[]) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const firstDate = new Date(today);
  firstDate.setDate(today.getDate() - 29);
  const endExclusive = new Date(today);
  endExclusive.setDate(today.getDate() + 1);
  const specs: FinancialTrendSpec[] = [];
  let cursor = firstDate;
  let index = 1;
  while (cursor < endExclusive) {
    const next = new Date(cursor);
    next.setDate(next.getDate() + 7);
    const effectiveEnd = next < endExclusive ? next : endExclusive;
    specs.push({ label: 'W' + index, start: localDateKey(cursor), end: localDateKey(effectiveEnd) });
    cursor = effectiveEnd;
    index += 1;
  }
  return aggregateFinancialTrend(specs, invoices, expenses);
};

const buildFinancialTrendForReportingPeriod = (mode: ReportingPeriodMode, value: string, invoices: any[], expenses: any[]) => {
  const period = getReportingPeriodRange(value, mode);
  if (!period) return buildRecentFinancialTrend(invoices, expenses);
  const start = new Date(period.startDate + 'T00:00:00');
  const endExclusive = new Date(period.endDate + 'T00:00:00');
  endExclusive.setDate(endExclusive.getDate() + 1);
  const specs: FinancialTrendSpec[] = [];
  if (mode === 'month') {
    let cursor = start;
    let index = 1;
    while (cursor < endExclusive) {
      const next = new Date(cursor);
      next.setDate(next.getDate() + 7);
      const effectiveEnd = next < endExclusive ? next : endExclusive;
      specs.push({ label: 'W' + index, start: localDateKey(cursor), end: localDateKey(effectiveEnd) });
      cursor = effectiveEnd;
      index += 1;
    }
  } else {
    let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor < endExclusive) {
      const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
      const effectiveEnd = next < endExclusive ? next : endExclusive;
      specs.push({ label: cursor.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }), start: localDateKey(cursor), end: localDateKey(effectiveEnd) });
      cursor = next;
    }
  }
  return aggregateFinancialTrend(specs, invoices, expenses);
};

// Presentation evidence only: a date bucket is not evidence of a financial record.
const hasFinancialTrendEvidence = (buckets: Array<{ startDate: string; endDate: string }>, invoices: any[], expenses: any[]) => {
  const contains = (date: unknown, amount: unknown) => hasDatedDashboardValue(buckets, date, amount);
  return invoices.some((invoice) => isIssuedInvoice(invoice) && contains(getInvoiceDate(invoice), invoice.total ?? invoice.amount)) ||
    expenses.some((expense) => isDashboardExpenseEligible(expense) && contains(expense.date || expense.expenseDate || expense.createdAt, expense.amount));
};

const formatFinancialTrendDate = (value: string) => {
  const date = new Date(value + 'T00:00:00');
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : value;
};

const describeFinancialTrendScope = (trend: Array<{ startDate: string; endDate: string }>, reportPeriodEnabled: boolean, reportPeriodLabel: string) => {
  if (reportPeriodEnabled) return reportPeriodLabel;
  if (!trend.length) return 'Recent 30-day default window';
  const lastEnd = new Date(trend[trend.length - 1].endDate + 'T00:00:00');
  lastEnd.setDate(lastEnd.getDate() - 1);
  return 'Recent 30-day default window (' + formatFinancialTrendDate(trend[0].startDate) + ' – ' + formatFinancialTrendDate(localDateKey(lastEnd)) + ')';
};

type InquiryTrendSpec = { label: string; start: string; end: string };

const formatInquiryTrendBucketLabel = (start: string, endExclusive: string) => {
  const startDate = new Date(start + 'T00:00:00');
  const lastDate = new Date(endExclusive + 'T00:00:00');
  lastDate.setDate(lastDate.getDate() - 1);
  const formatter = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' });
  return formatter.format(startDate) + '–' + formatter.format(lastDate);
};

const buildInquiryVolumeTrend = (
  inquiries: ContactSubmission[],
  mode: ReportingPeriodMode,
  value: string,
  periodEnabled: boolean,
  periodLabel: string
): { data: TrendPoint[]; scopeLabel: string } => {
  const period = periodEnabled ? getReportingPeriodRange(value, mode) : null;
  const specs: InquiryTrendSpec[] = [];
  if (period) {
    const start = new Date(period.startDate + 'T00:00:00');
    const endExclusive = new Date(period.endDate + 'T00:00:00');
    endExclusive.setDate(endExclusive.getDate() + 1);
    if (mode === 'month') {
      let cursor = start;
      while (cursor < endExclusive) {
        const next = new Date(cursor);
        next.setDate(next.getDate() + 7);
        const end = next < endExclusive ? next : endExclusive;
        const startKey = localDateKey(cursor);
        const endKey = localDateKey(end);
        specs.push({ label: formatInquiryTrendBucketLabel(startKey, endKey), start: startKey, end: endKey });
        cursor = end;
      }
    } else {
      let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
      while (cursor < endExclusive) {
        const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
        const end = next < endExclusive ? next : endExclusive;
        const startKey = localDateKey(cursor);
        const endKey = localDateKey(end);
        specs.push({
          label: cursor.toLocaleDateString('en-GB', { month: 'short' }),
          start: startKey,
          end: endKey,
        });
        cursor = next;
      }
    }
  } else {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(today.getDate() - 29);
    const endExclusive = new Date(today);
    endExclusive.setDate(endExclusive.getDate() + 1);
    let cursor = start;
    while (cursor < endExclusive) {
      const next = new Date(cursor);
      next.setDate(next.getDate() + 7);
      const end = next < endExclusive ? next : endExclusive;
      const startKey = localDateKey(cursor);
      const endKey = localDateKey(end);
      specs.push({ label: formatInquiryTrendBucketLabel(startKey, endKey), start: startKey, end: endKey });
      cursor = end;
    }
  }

  const data = specs.map((spec) => ({
    label: spec.label,
    primary: inquiries.reduce((count, inquiry) => {
      const createdDate = dateKey(inquiry.createdAt);
      if (!createdDate || !isValidDashboardDate(createdDate) || createdDate < spec.start || createdDate >= spec.end) return count;
      return count + 1;
    }, 0),
  }));
  const lastEndExclusive = specs.length ? new Date(specs[specs.length - 1].end + 'T00:00:00') : null;
  if (lastEndExclusive) lastEndExclusive.setDate(lastEndExclusive.getDate() - 1);
  const scopeLabel = period && specs.length
    ? periodLabel
    : specs.length && lastEndExclusive
      ? 'Recent 30-day default window (' + formatFinancialTrendDate(specs[0].start) + ' – ' + formatFinancialTrendDate(localDateKey(lastEndExclusive)) + ')'
      : 'Period unavailable';
  return { data, scopeLabel };
};

const formatInquiryStatusLabel = (status: string) =>
  status.replace(/[-_]/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());

const getInquiryStatusTone = (status: string): DonutPoint['tone'] => {
  const normalized = status.trim().toLowerCase().replace(/[_\s]+/g, '-');
  if (normalized === 'new') return 'info';
  if (['in-review', 'contacted', 'screening', 'shortlisted', 'interview'].includes(normalized)) return 'warning';
  if (normalized === 'hired') return 'success';
  if (normalized === 'rejected') return 'danger';
  return 'muted';
};

const DashboardUnavailable: React.FC<{ title: string; description: string; compact?: boolean; loading?: boolean }> = ({ title, description, compact = false, loading = false }) => (
  <div
    className={compact ? ['ams-dashboard-state', 'ams-dashboard-state--compact', loading ? 'ams-dashboard-state--loading' : ''].filter(Boolean).join(' ') : 'flex min-h-[180px] flex-col items-center justify-center rounded-card border border-line bg-panel px-5 py-8 text-center'}
    role="status"
    aria-busy={loading || undefined}
  >
    <span className={compact ? 'ams-dashboard-state__icon' : undefined} aria-hidden="true">
      {loading ? <RefreshCw size={compact ? 16 : 20} className="motion-safe:animate-spin" /> : <AlertTriangle size={compact ? 16 : 20} className={compact ? undefined : 'text-muted'} />}
    </span>
    <div className={compact ? 'min-w-0 flex-1' : undefined}>
      <p className={compact ? 'text-xs font-semibold text-fg' : 'mt-3 text-xs font-semibold text-fg'}>{title}</p>
      <p className={compact ? 'mt-1 max-w-full break-words text-[11px] leading-4 text-muted' : 'mt-1 max-w-md text-[11px] leading-5 text-muted'}>{description}</p>
    </div>
  </div>
);


const PerformanceView: React.FC<{
  snapshot: DashboardOperationalSnapshot;
  matchesDate: (value: unknown) => boolean;
  matchesInterval: (startValue: unknown, endValue?: unknown, fallbackValue?: unknown) => boolean;
  reportPeriodLabel: string;
  reportPeriodEnabled: boolean;
  reportPeriodValue: string;
  reportPeriodMode: ReportingPeriodMode;
  canOpenTasks: boolean;
  canOpenProjects: boolean;
}> = ({ snapshot, matchesDate, matchesInterval, reportPeriodLabel, reportPeriodEnabled, reportPeriodValue, reportPeriodMode, canOpenTasks, canOpenProjects }) => {
  const allTasks = snapshot.tasks || [];
  const allProjects = snapshot.projects || [];
  const allTimeLogs = snapshot.timeLogs || [];

  // Shared reporting period scopes operational records by their meaningful dates.
  // Missing usable dates remain visible through the shared context's fallback behavior.
  const tasks = allTasks.filter((task: any) => {
    const dueDate = task.dueDate || task.deadline;
    return matchesInterval(dueDate, dueDate, task.createdAt);
  });
  const scopedProjects = allProjects.filter((project: any) =>
    matchesInterval(
      project.startDate || project.start,
      project.targetEndDate || project.endDate || project.dueDate || project.deadline,
      project.createdAt
    )
  );
  const scopedTimeLogs = allTimeLogs.filter((log: any) => matchesDate(log.date || log.createdAt));

  const activeProjects = scopedProjects.filter((project) => !isFinishedWork(project.status) && !isFinishedWork(project.health));
  const completedTasks = tasks.filter((task) => isFinishedWork(task.status)).length;
  const blockedTasks = tasks.filter((task) =>
    !isFinishedWork(task.status) && String(task.status || '').toLowerCase().includes('block')
  ).length;
  const today = getWorkspaceDateOnly();
  const overdueTasks = tasks.filter((task) => {
    const due = dateKey(task.dueDate || task.deadline);
    return isTaskCalendarOverdue({dueDate:due,status:task.status},today);
  }).length;
  const completionValue = snapshot.tasks !== null && tasks.length ? Math.round(completedTasks / tasks.length * 100) + '%' : '—';
  const blockedValue = snapshot.tasks !== null ? String(blockedTasks) : '—';
  const overdueValue = snapshot.tasks !== null ? String(overdueTasks) : '—';
  const activeProjectValue = snapshot.projects !== null ? String(activeProjects.length) : '—';

  const memberTime = scopedTimeLogs.reduce((map: Map<string, number>, log: any) => {
    const identity = String(log.user || log.userName || log.assignee || log.userId || 'Unassigned');
    map.set(identity, (map.get(identity) || 0) + (Number(log.durationMinutes ?? log.minutes ?? 0) || 0));
    return map;
  }, new Map<string, number>());
  const workload = Array.from(memberTime.entries())
    .map(([name, minutes]) => ({ name, minutes }))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 8);
  const maxMemberTimeMinutes = Math.max(1, ...workload.map((member) => member.minutes));
  const totalTrackedMinutes = scopedTimeLogs.reduce(
    (total: number, log: any) => total + Math.max(0, Number(log.durationMinutes ?? log.minutes ?? 0) || 0),
    0
  );
  const trackedTimeEntryCount = scopedTimeLogs.length;
  const timeTrendModel = useMemo(() => {
    type TimeTrendBucket = { key: string; label: string; startDate: string; endDate: string; minutes: number; entries: number };
    const buckets: TimeTrendBucket[] = [];
    const dateFor = (year: number, month: number, day: number) =>
      String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    const addMonth = (year: number, month: number, label: string) => {
      const startDate = dateFor(year, month, 1);
      const endDate = dateFor(year, month, new Date(year, month, 0).getDate());
      buckets.push({ key: startDate.slice(0, 7), label, startDate, endDate, minutes: 0, entries: 0 });
    };
    const selectedRange = reportPeriodEnabled ? getReportingPeriodRange(reportPeriodValue, reportPeriodMode, 'en-GB') : null;
    if (selectedRange && reportPeriodMode === 'month') {
      const year = Number(selectedRange.startDate.slice(0, 4));
      const month = Number(selectedRange.startDate.slice(5, 7));
      const monthEndDay = Number(selectedRange.endDate.slice(8, 10));
      for (let startDay = 1; startDay <= monthEndDay; startDay += 7) {
        const endDay = Math.min(monthEndDay, startDay + 6);
        buckets.push({ key: dateFor(year, month, startDay), label: startDay + '–' + endDay, startDate: dateFor(year, month, startDay), endDate: dateFor(year, month, endDay), minutes: 0, entries: 0 });
      }
    } else if (selectedRange) {
      const [startYear, startMonth] = selectedRange.startMonth.split('-').map(Number);
      const [endYear, endMonth] = selectedRange.endMonth.split('-').map(Number);
      for (let year = startYear, month = startMonth; year < endYear || (year === endYear && month <= endMonth); month += 1) {
        if (month > 12) { year += 1; month = 1; }
        const label = new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(new Date(year, month - 1, 1));
        addMonth(year, month, label);
      }
    } else {
      const now = new Date();
      for (let offset = 11; offset >= 0; offset -= 1) {
        const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        addMonth(date.getFullYear(), date.getMonth() + 1, new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' }).format(date));
      }
    }
    let datedEntriesInWindow = 0;
    let entriesWithoutUsableDate = 0;
    scopedTimeLogs.forEach((log: any) => {
      const loggedDate = dateKey(log.date || log.createdAt);
      if (!isValidDashboardDate(loggedDate)) { entriesWithoutUsableDate += 1; return; }
      const bucket = buckets.find((candidate) => loggedDate >= candidate.startDate && loggedDate <= candidate.endDate);
      if (!bucket) return;
      bucket.minutes += Math.max(0, Number(log.durationMinutes ?? log.minutes ?? 0) || 0);
      bucket.entries += 1;
      datedEntriesInWindow += 1;
    });
    return {
      rows: buckets,
      points: datedEntriesInWindow ? buckets.map((bucket) => ({ label: bucket.label, primary: bucket.minutes / 60 })) : [],
      datedEntriesInWindow,
      entriesWithoutUsableDate,
      chartScope: selectedRange ? reportPeriodLabel : 'Recent 12 months'
    };
  }, [reportPeriodEnabled, reportPeriodMode, reportPeriodValue, reportPeriodLabel, scopedTimeLogs]);

  const projectAttentionSignals = (project: any) => {
    const state = [project.health, project.status].filter(Boolean).join(' ').toLowerCase();
    const due = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
    return {
      due,
      overdue: Boolean(due && due < today),
      flagged: /risk|delay|blocked|hold|issue/.test(state),
    };
  };
  const attentionProjects = activeProjects
    .filter((project) => {
      const signals = projectAttentionSignals(project);
      return signals.flagged || signals.overdue;
    })
    .sort((left, right) => {
      const leftSignals = projectAttentionSignals(left);
      const rightSignals = projectAttentionSignals(right);
      if (leftSignals.overdue !== rightSignals.overdue) return leftSignals.overdue ? -1 : 1;
      if (leftSignals.due && rightSignals.due && leftSignals.due !== rightSignals.due) {
        return leftSignals.due.localeCompare(rightSignals.due);
      }
      if (leftSignals.due) return -1;
      if (rightSignals.due) return 1;
      return String(left.name || left.title || '').localeCompare(String(right.name || right.title || ''));
    });
  const needsAttention = attentionProjects.slice(0, 8);
  const otherOpenTasks = Math.max(0, tasks.length - completedTasks - blockedTasks);
  const taskStatusBreakdown = [
    { id: 'completed', label: 'Completed', count: completedTasks, tone: 'bg-success' },
    { id: 'blocked', label: 'Blocked', count: blockedTasks, tone: 'bg-danger' },
    { id: 'other-open', label: 'Other open tasks', count: otherOpenTasks, tone: 'bg-info' },
  ];

  const completionPercent = snapshot.tasks !== null && tasks.length > 0
    ? Math.round(completedTasks / tasks.length * 100)
    : null;

  return (
    <div className="ams-dashboard-performance-workspace" data-ams-feature-slug="dashboard-performance-workspace">
      <section
        className="ams-overview-card-row ams-dashboard-performance-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12"
        aria-label="Delivery performance summary"
      >
        <section className="min-w-0 min-[1100px]:col-span-7" data-ams-feature-slug="dashboard-performance-summary" aria-label="Delivery performance indicators">
          <AdminPanel
            headerDivider={false}
            title="Delivery performance"
            description="Task completion and delivery risk for the selected reporting scope."
            className="h-full ams-overview-panel ams-dashboard-performance-summary"
            bodyClassName="p-4 sm:p-5"
            actions={canOpenTasks ? (
              <DashboardCardAction to="/admin/tasks" label="Open tasks" />
            ) : null}
          >
            <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-5" data-ams-feature-slug="dashboard-performance-indicators" aria-label="Performance indicators">
              <article className="col-span-2 min-w-0 rounded-control border border-line bg-bg p-3 sm:p-4" data-ams-feature-slug="dashboard-performance-completion">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted">Task completion</p>
                    <p className="mt-2 break-words text-2xl font-semibold tracking-tight tabular-nums text-fg sm:text-3xl">{completionValue}</p>
                    <p className="mt-1 text-[11px] leading-4 text-muted">
                      {snapshot.loading
                        ? 'Loading task records'
                        : snapshot.tasks === null
                          ? 'Task source unavailable'
                          : tasks.length > 0
                            ? completedTasks + ' of ' + tasks.length + ' tasks completed'
                            : allTasks.length === 0
                              ? 'No task records returned'
                              : 'No tasks match the reporting scope'}
                    </p>
                  </div>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-control border border-line bg-panel text-muted" aria-hidden="true">
                    <CheckCircle2 size={15} />
                  </span>
                </div>
                {completionPercent !== null ? (
                  <div
                    className="mt-4 h-2 overflow-hidden rounded-full bg-line"
                    role="img"
                    aria-label={completionPercent + '% of ' + tasks.length + ' in-scope tasks completed'}
                  >
                    <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: completionPercent + '%' }} />
                  </div>
                ) : null}
              </article>

              <article className="min-w-0 rounded-control border border-line bg-bg p-3" data-ams-feature-slug="dashboard-performance-overdue">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <p className="text-[11px] font-medium text-muted">Overdue tasks</p>
                  <CalendarDays size={14} className="shrink-0 text-danger" aria-hidden="true" />
                </div>
                <p className="mt-3 text-xl font-semibold tabular-nums text-danger">{overdueValue}</p>
                <p className="mt-1 text-[10px] leading-4 text-muted">{snapshot.loading ? 'Loading records' : snapshot.tasks === null ? 'Task source unavailable' : 'Open tasks past due date'}</p>
              </article>

              <article className="min-w-0 rounded-control border border-line bg-bg p-3" data-ams-feature-slug="dashboard-performance-blocked">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <p className="text-[11px] font-medium text-muted">Blocked tasks</p>
                  <AlertTriangle size={14} className="shrink-0 text-warning" aria-hidden="true" />
                </div>
                <p className="mt-3 text-xl font-semibold tabular-nums text-warning">{blockedValue}</p>
                <p className="mt-1 text-[10px] leading-4 text-muted">{snapshot.loading ? 'Loading records' : snapshot.tasks === null ? 'Task source unavailable' : 'Current blocked status'}</p>
              </article>

              <article className="min-w-0 rounded-control border border-line bg-bg p-3" data-ams-feature-slug="dashboard-performance-active-projects">
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <p className="text-[11px] font-medium text-muted">Active projects</p>
                  <FolderKanban size={14} className="shrink-0 text-muted" aria-hidden="true" />
                </div>
                <p className="mt-3 text-xl font-semibold tabular-nums text-fg">{activeProjectValue}</p>
                <p className="mt-1 text-[10px] leading-4 text-muted">{snapshot.loading ? 'Loading records' : snapshot.projects === null ? 'Project source unavailable' : 'Projects in selected scope'}</p>
              </article>
            </div>
            <p className="mt-4 text-[11px] leading-4 text-muted">
              Tasks use due dates with the existing created-date fallback. Project scope follows scheduled overlap. Status values describe the current snapshot, not status history.
            </p>
          </AdminPanel>
        </section>

        <section className="min-w-0 min-[1100px]:col-span-5" data-ams-feature-slug="dashboard-performance-status-distribution" aria-label="Task status distribution">
          <AdminPanel
            headerDivider={false}
            title="Task status distribution"
            description="Current status mix across the filtered task set."
            className="h-full ams-overview-panel ams-dashboard-performance-status-panel"
            bodyClassName="p-4 sm:p-5"
            actions={canOpenTasks ? (
              <DashboardCardAction to="/admin/tasks" label="View tasks" />
            ) : null}
          >
            {snapshot.loading ? (
              <DashboardUnavailable loading title="Loading task status" description="Current task records are loading from AMS." compact />
            ) : snapshot.tasks === null ? (
              <DashboardUnavailable title="Task status unavailable" description="The task service did not return records for the current role." compact />
            ) : tasks.length === 0 ? (
              <DashboardEmptyState
                eyebrow="TASK STATUS"
                icon={<CheckCircle2 size={17} aria-hidden="true" />}
                title={allTasks.length === 0 ? 'No task records returned' : 'No task records match the selected reporting scope'}
                description={allTasks.length === 0 ? 'The task source returned no records.' : 'Change the shared reporting period to inspect another date scope.'}
                action={canOpenTasks ? <DashboardControl to="/admin/tasks" variant="action" size="compact" className="ams-dashboard-card-action">Open tasks</DashboardControl> : undefined}
              />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-2xl font-semibold tracking-tight tabular-nums text-fg">{tasks.length}</p>
                    <p className="mt-1 text-[11px] text-muted">Task records in scope</p>
                  </div>
                  <AdminStatusBadge tone="neutral">Current status</AdminStatusBadge>
                </div>
                <div className="space-y-4" aria-label="Current task status proportions">
                  {taskStatusBreakdown.map((status) => {
                    const percentage = tasks.length ? Math.round(status.count / tasks.length * 100) : 0;
                    return (
                      <div key={status.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-muted">{status.label}</span>
                          <span className="shrink-0 font-medium tabular-nums text-fg">{status.count} <span className="font-normal text-muted">({percentage}%)</span></span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-line" role="img" aria-label={status.label + ': ' + status.count + ' tasks, ' + percentage + ' percent of the selected task set'}>
                          <div className={'h-full rounded-full ' + status.tone} style={{ width: percentage + '%' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-4 text-muted">Completion, blocked, and other open tasks use the same filtered task total.</p>
              </div>
            )}
          </AdminPanel>
        </section>
      </section>

      <section
        className="ams-overview-card-row ams-dashboard-performance-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12"
        aria-label="Projects needing attention"
      >
        <section className="min-w-0 min-[1100px]:col-span-12" data-ams-feature-slug="dashboard-performance-project-queue" aria-label="At-risk project queue">
          <AdminPanel
            headerDivider={false}
            title="Projects needing attention"
            description="Active projects with a recorded risk flag or a target date before today."
            className="h-full ams-overview-panel ams-dashboard-performance-project-panel"
            bodyClassName="p-0"
            actions={canOpenProjects ? (
              <DashboardCardAction to="/admin/projects" label="Open projects" />
            ) : null}
          >
            {snapshot.loading ? (
              <div className="p-4"><DashboardUnavailable loading title="Loading project status" description="Current project records are loading from AMS." compact /></div>
            ) : snapshot.projects === null ? (
              <div className="p-4"><DashboardUnavailable title="Project status unavailable" description="Project risk cannot be assessed because live project records were not returned." compact /></div>
            ) : scopedProjects.length === 0 ? (
              <div className="p-4">
                <DashboardEmptyState
                  eyebrow="PROJECT DELIVERY"
                  icon={<FolderKanban size={17} aria-hidden="true" />}
                  title={allProjects.length === 0 ? 'No project records returned' : 'No projects match the selected reporting scope'}
                  description={allProjects.length === 0 ? 'The Projects source returned no records.' : 'Change the shared reporting period to inspect another date scope.'}
                  action={canOpenProjects ? <DashboardControl to="/admin/projects" variant="action" size="compact" className="ams-dashboard-card-action">Open projects</DashboardControl> : undefined}
                />
              </div>
            ) : needsAttention.length === 0 ? (
              <div className="p-4">
                <DashboardEmptyState
                  eyebrow="PROJECT DELIVERY"
                  icon={<CheckCircle2 size={17} aria-hidden="true" />}
                  title="No active project exceptions"
                  description="No recorded risk flags or overdue target dates were found in this scope."
                  tone="success"
                  action={canOpenProjects ? <DashboardControl to="/admin/projects" variant="action" size="compact" className="ams-dashboard-card-action">Open projects</DashboardControl> : undefined}
                />
              </div>
            ) : (
              <div className="ams-dashboard-performance-project-list divide-y divide-line">
                {needsAttention.map((project: any) => {
                  const signals = projectAttentionSignals(project);
                  const due = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
                  const projectHref = getDashboardProjectHref(project);
                  const projectName = String(project.name || project.title || 'Untitled project');
                  const clientName = String(project.clientName || project.client || 'Client not linked');
                  const status = String(project.status || project.health || 'Status not set');
                  const signalSummary = [
                    signals.overdue ? 'Target date passed' : null,
                    signals.flagged ? 'Status flagged for attention' : null
                  ].filter(Boolean).join(' · ');
                  return (
                    <article key={String(project.id || project.slug || project.name)} className="flex min-w-0 items-start justify-between gap-4 px-4 py-3.5 sm:px-5">
                      <div className="min-w-0">
                        {canOpenProjects && projectHref ? (
                          <Link to={projectHref} className="break-words text-xs font-semibold text-fg hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                            {projectName} <ArrowUpRight size={11} className="inline" aria-hidden="true" />
                          </Link>
                        ) : (
                          <p className="break-words text-xs font-semibold text-fg">{projectName}</p>
                        )}
                        <p className="mt-1 break-words text-[11px] text-muted">{clientName} · {status}</p>
                        <p className="mt-1 break-words text-[11px] text-muted">
                          {signalSummary || 'Review project status'}
                          {isValidDashboardDate(due) ? ' · Target ' + formatDashboardDate(due) : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        {signals.overdue ? <AdminStatusBadge tone="danger">Overdue</AdminStatusBadge> : <AdminStatusBadge tone="warning">At risk</AdminStatusBadge>}
                        {signals.overdue && signals.flagged ? <AdminStatusBadge tone="warning">Status flagged</AdminStatusBadge> : null}
                      </div>
                    </article>
                  );
                })}
                {attentionProjects.length > needsAttention.length ? (
                  <p className="px-4 py-3 text-[11px] text-muted sm:px-5">
                    Showing 8 of {attentionProjects.length} projects with attention signals in this scope.
                  </p>
                ) : null}
              </div>
            )}
          </AdminPanel>
        </section>
      </section>

      <section
        className="ams-overview-card-row ams-dashboard-performance-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12"
        aria-label="Recorded time comparison"
      >
        <section className="min-w-0 min-[1100px]:col-span-12" data-ams-feature-slug="dashboard-performance-recorded-time" aria-label="Recorded time comparison">
          <AdminPanel
            headerDivider={false}
            title="Recorded time comparison"
            description="Compare saved hours over the reporting window and the contributors with the most recorded time."
            className="h-full ams-overview-panel ams-dashboard-performance-time-panel"
            bodyClassName="p-4 sm:p-5"
          >
            {snapshot.loading ? (
              <DashboardUnavailable loading title="Loading time records" description="Recorded time entries are loading from AMS." compact />
            ) : snapshot.timeLogs === null ? (
              <DashboardUnavailable title="Time records unavailable" description="The time tracking source did not return records." compact />
            ) : scopedTimeLogs.length === 0 ? (
              <DashboardEmptyState
                eyebrow="RECORDED TIME"
                icon={<Clock3 size={17} aria-hidden="true" />}
                title={allTimeLogs.length > 0 ? 'No time entries in the selected period' : 'No time entries recorded'}
                description={allTimeLogs.length > 0 ? 'Change the reporting period to inspect another date scope.' : 'Recorded time will appear here when eligible entries exist.'}
              />
            ) : (
              <div className="grid min-w-0 gap-6 min-[1100px]:grid-cols-12">
                <section className="min-w-0 min-[1100px]:col-span-7" aria-label="Recorded hours over time">
                  <div className="grid max-w-lg grid-cols-2 gap-3" aria-label="Recorded time totals">
                    <div className="min-w-0 rounded-control border border-line bg-bg p-3">
                      <p className="text-[11px] text-muted">Total hours</p>
                      <p className="mt-1 break-words text-xl font-semibold tabular-nums text-fg">{(totalTrackedMinutes / 60).toLocaleString('en-US', { maximumFractionDigits: 1 })}h</p>
                    </div>
                    <div className="min-w-0 rounded-control border border-line bg-bg p-3">
                      <p className="text-[11px] text-muted">Entries</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{trackedTimeEntryCount}</p>
                    </div>
                  </div>
                  <div className="mb-2 mt-5 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-fg">Hours over time</h3>
                    <span className="text-[11px] text-muted">{timeTrendModel.chartScope}</span>
                  </div>
                  {timeTrendModel.points.length ? (
                    <>
                      <TrendChart
                        data={timeTrendModel.points}
                        primaryLabel="Logged hours"
                        primaryFormat={(value) => (Math.round(value * 10) / 10).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'h'}
                        ariaLabel={'Recorded hours over time for ' + timeTrendModel.chartScope + '. Exact values are available in the period table.'}
                        presentation="maven"
                      />
                      <details className="mt-3 rounded-control border border-line bg-bg px-3 py-2">
                        <InfoDisclosureSummary compact>Exact period values</InfoDisclosureSummary>
                        <div className="mt-2 overflow-x-auto">
                          <table className="w-full min-w-[280px] text-xs">
                            <thead className="text-muted">
                              <tr><th className="py-2 text-left font-medium">Period</th><th className="py-2 text-right font-medium">Hours</th><th className="py-2 text-right font-medium">Entries</th></tr>
                            </thead>
                            <tbody>
                              {timeTrendModel.rows.map((row) => (
                                <tr key={row.key} className="border-t border-line">
                                  <th scope="row" className="py-2 text-left font-medium text-fg">{row.label}</th>
                                  <td className="py-2 text-right tabular-nums text-fg">{(row.minutes / 60).toLocaleString('en-US', { maximumFractionDigits: 2 })}h</td>
                                  <td className="py-2 text-right tabular-nums text-muted">{row.entries}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </details>
                    </>
                  ) : (
                    <DashboardEmptyState
                      eyebrow="RECORDED TIME TREND"
                      icon={<Clock3 size={17} aria-hidden="true" />}
                      title="No dated time entries in this chart window"
                      description="Total hours still covers the selected scope outside this chart window."
                      compact
                    />
                  )}
                  {timeTrendModel.entriesWithoutUsableDate > 0 ? (
                    <p className="mt-3 text-[11px] leading-4 text-muted">
                      {timeTrendModel.entriesWithoutUsableDate} entries without a usable date remain in total hours but are not plotted.
                    </p>
                  ) : null}
                </section>

                <section className="min-w-0 min-[1100px]:col-span-5 min-[1100px]:border-l min-[1100px]:border-line min-[1100px]:pl-5" aria-label="Recorded time by contributor">
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold text-fg">By contributor</h3>
                    <AdminStatusBadge tone="neutral">Top 8</AdminStatusBadge>
                  </div>
                  {workload.length === 0 ? (
                    <p className="text-xs text-muted" role="status">No contributor totals to compare.</p>
                  ) : (
                    <div className="space-y-4">
                      {workload.map((member) => {
                        const shareWidth = Math.max(0, Math.min(100, (member.minutes / maxMemberTimeMinutes) * 100));
                        return (
                          <div key={member.name} className="min-w-0 space-y-1.5">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <span className="min-w-0 break-words text-xs font-medium text-fg">{member.name}</span>
                              <span className="shrink-0 text-xs tabular-nums text-muted">{Math.floor(member.minutes / 60)}h {member.minutes % 60}m</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={member.name + ': ' + Math.floor(member.minutes / 60) + ' hours and ' + member.minutes % 60 + ' minutes recorded'}>
                              <div className="h-full rounded-full bg-series-3 transition-[width]" style={{ width: shareWidth + '%' }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-3 text-[11px] leading-4 text-muted">Top eight contributors by recorded time. Bars compare within this list only.</p>
                </section>
              </div>
            )}
          </AdminPanel>
        </section>
      </section>
    </div>
  );
};

const AnalyticsView: React.FC<{
  snapshot: DashboardOperationalSnapshot;
  currency: string;
  reference: ReferenceCurrencyState;
  canOpenInbox: boolean;
  canOpenInvoiceRegister: boolean;
  canOpenExpenseRegister: boolean;
  canOpenProjects: boolean;
}> = ({ snapshot, currency, reference, canOpenInbox, canOpenInvoiceRegister, canOpenExpenseRegister, canOpenProjects }) => {
  const formatLiveMoney = (value: number, native: string) => referenceEquivalent(value, native, reference.currency, reference.snapshot) ?? formatNativeDashboardMoney(value, native);
  const formatTooltipMoney = (value: number, native: string) => appendReferenceEquivalent(formatNativeDashboardMoney(value, native), value, native, reference.currency, reference.snapshot);
  const [inquiryDetailsOpen, setInquiryDetailsOpen] = useState(false);
  const [financialPeriodMode, setFinancialPeriodMode] = useState<ReportingPeriodMode>('month');
  const [financialPeriodValue, setFinancialPeriodValue] = useState(() => getCurrentDashboardPeriodValue('month'));
  const financialPeriodRange = useMemo(() => getReportingPeriodRange(financialPeriodValue, financialPeriodMode, 'en-GB'), [financialPeriodMode, financialPeriodValue]);
  const financialPeriodOptions = useMemo(() => getDashboardReportingPeriodOptions(financialPeriodMode, financialPeriodValue), [financialPeriodMode, financialPeriodValue]);
  const financialPeriodLabel = financialPeriodRange?.label || 'Selected period';
  const [inquiryPeriodOverride, setInquiryPeriodOverride] = useState<{ mode: ReportingPeriodMode; value: string } | null>(null);
  const inquiryPeriodMode = inquiryPeriodOverride?.mode ?? 'month';
  const inquiryPeriodValue = inquiryPeriodOverride?.value ?? getCurrentDashboardPeriodValue('month');
  const inquiryPeriodRange = getReportingPeriodRange(inquiryPeriodValue, inquiryPeriodMode, 'en-GB');
  const inquiryPeriodLabel = inquiryPeriodOverride ? inquiryPeriodRange?.label || 'Selected period' : 'Recent 30 days';
  const inquiryPeriodScope = inquiryPeriodOverride && inquiryPeriodRange ? inquiryPeriodRange.label + ' (' + inquiryPeriodRange.startDate + ' – ' + inquiryPeriodRange.endDate + ')' : inquiryPeriodLabel;
  const inquiryPeriodOptions = useMemo(() => getDashboardReportingPeriodOptions(inquiryPeriodMode, inquiryPeriodValue), [inquiryPeriodMode, inquiryPeriodValue]);

  const invoiceRows = snapshot.invoices || [];
  const expenseRows = snapshot.expenses || [];
  const inCurrencyInvoices = invoiceRows.filter((row) => String(row.currency || 'IDR').toUpperCase() === currency);
  const inCurrencyIssuedInvoices = inCurrencyInvoices.filter(isIssuedInvoice);
  const inCurrencyExpenseRows = expenseRows.filter((row) => String(row.currency || 'IDR').toUpperCase() === currency);
  const inCurrencyExpenses = inCurrencyExpenseRows.filter(isDashboardExpenseEligible);
  const financialTrend = snapshot.invoices !== null && snapshot.expenses !== null
    ? financialPeriodRange
      ? buildFinancialTrendForReportingPeriod(financialPeriodMode, financialPeriodValue, inCurrencyInvoices, inCurrencyExpenses)
      : buildRecentFinancialTrend(inCurrencyInvoices, inCurrencyExpenses)
    : [];
  const receivableInvoices = inCurrencyIssuedInvoices;
  const receivables = receivableInvoices.reduce((sum, invoice) => sum + getInvoiceOutstanding(invoice), 0);
  const openInvoiceCount = receivableInvoices.filter((invoice) => getInvoiceOutstanding(invoice) > 0).length;
  const activeProjects = snapshot.projects === null
    ? null
    : snapshot.projects.filter((project) => !isFinishedWork(project.status) && !isFinishedWork(project.health)).length;
  const projectStatusGroups = snapshot.projects === null ? [] : snapshot.projects.reduce((groups: Array<{ status: string; count: number }>, project: any) => {
    const status = String(project.status || project.health || 'Not set');
    const existing = groups.find((item) => item.status === status);
    if (existing) existing.count += 1;
    else groups.push({ status, count: 1 });
    return groups;
  }, []).sort((a, b) => b.count - a.count);
  const projectStatusMaximum = Math.max(1, ...projectStatusGroups.map((group) => group.count));
  const projectStatusTotal = snapshot.projects?.length ?? 0;

  const inquiryRows = snapshot.inboxLeads || [];
  const inquiryRecords = inquiryRows.filter((record) => record.type === 'inquiry');
  const openInquiryCount = inquiryRecords.filter((record) => record.status !== 'closed').length;
  const linkedInquiryCount = inquiryRecords.filter((record) => Boolean(String(record.convertedClientId || '').trim())).length;
  const inquiryStatusGroups: Array<{ status: string; count: number }> = inquiryRecords.reduce((groups: Array<{ status: string; count: number }>, record: ContactSubmission) => {
    const status = String(record.status || 'Not set');
    const existing = groups.find((item) => item.status === status);
    if (existing) existing.count += 1;
    else groups.push({ status, count: 1 });
    return groups;
  }, [] as Array<{ status: string; count: number }>).sort((a, b) => b.count - a.count || a.status.localeCompare(b.status));
  const inquiryServiceGroups: Array<{ service: string; count: number }> = inquiryRecords.reduce((groups: Array<{ service: string; count: number }>, record: ContactSubmission) => {
    const services = Array.isArray(record.services)
      ? Array.from(new Set(record.services.map((service) => String(service || '').trim()).filter(Boolean)))
      : [];
    services.forEach((service) => {
      const existing = groups.find((item) => item.service === service);
      if (existing) existing.count += 1;
      else groups.push({ service, count: 1 });
    });
    return groups;
  }, [] as Array<{ service: string; count: number }>).sort((a, b) => b.count - a.count || a.service.localeCompare(b.service));
  const inquiryStatusChartData: DonutPoint[] = inquiryStatusGroups.map((group) => ({
    label: formatInquiryStatusLabel(group.status),
    value: group.count,
    tone: getInquiryStatusTone(group.status),
  }));
  const inquiryVolumeTrend = inquiryPeriodOverride
    ? buildInquiryVolumeTrend(inquiryRecords, inquiryPeriodMode, inquiryPeriodValue, true, inquiryPeriodScope)
    : buildInquiryVolumeTrend(inquiryRecords, inquiryPeriodMode, inquiryPeriodValue, false, 'Recent 30 days');
  const datedInquiryCount = inquiryRecords.filter((record) => isValidDashboardDate(dateKey(record.createdAt))).length;
  const undatedInquiryCount = inquiryRecords.length - datedInquiryCount;

  const financialDataAvailable = snapshot.invoices !== null && snapshot.expenses !== null;
  const financialSourceRecordsReturned = invoiceRows.length > 0 || expenseRows.length > 0;
  const financialRecordsReturned = inCurrencyIssuedInvoices.length > 0 || inCurrencyExpenses.length > 0;
  const selectedCurrencyFinancialRowsReturned = inCurrencyInvoices.length > 0 || inCurrencyExpenseRows.length > 0;
  const selectedRangeLabel = describeFinancialTrendScope(financialTrend, Boolean(financialPeriodRange), financialPeriodLabel);
  const financialChartBuckets = financialTrend.length
    ? financialTrend
    : financialPeriodRange
      ? buildFinancialTrendForReportingPeriod(financialPeriodMode, financialPeriodValue, [], [])
      : buildRecentFinancialTrend([], []);
  const financialTrendHasRecords = financialDataAvailable && hasFinancialTrendEvidence(financialTrend, inCurrencyIssuedInvoices, inCurrencyExpenses);
  const financialChartRows = financialTrendHasRecords
    ? financialTrend.map((point) => ({ ...point, tertiary: undefined }))
    : [];
  const financialTrendEmptyTitle = !financialSourceRecordsReturned
    ? 'No financial records returned'
    : !selectedCurrencyFinancialRowsReturned
      ? 'No financial records in selected currency'
      : !financialRecordsReturned
        ? 'No usable financial records in selected currency'
        : 'No eligible financial records in selected period';
  const financialTrendEmptyDescription = !financialSourceRecordsReturned
    ? 'No eligible dated financial values in this period.'
    : !selectedCurrencyFinancialRowsReturned
      ? 'No invoice or expense records match ' + currency + '.'
      : !financialRecordsReturned
        ? 'Records were returned, but none qualifies as an issued invoice or eligible expense in ' + currency + '.'
        : 'No eligible dated financial values in this period.';
  const formatReportDate = (value: string) => {
    const date = new Date(value + 'T00:00:00');
    return Number.isFinite(date.getTime())
      ? date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : value;
  };
  const inclusiveEndDate = (endExclusive: string) => {
    const date = new Date(endExclusive + 'T00:00:00');
    if (!Number.isFinite(date.getTime())) return endExclusive;
    date.setDate(date.getDate() - 1);
    return localDateKey(date);
  };
  const selectedPeriodDescription = financialChartBuckets.length
    ? formatReportDate(financialChartBuckets[0].startDate) + ' – ' + formatReportDate(inclusiveEndDate(financialChartBuckets[financialChartBuckets.length - 1].endDate))
    : 'Period unavailable';
  const periodInvoicedTotal = financialTrend.reduce((sum, point) => sum + point.primary, 0);
  const periodExpenseTotal = financialTrend.reduce((sum, point) => sum + (point.secondary ?? 0), 0);
  const periodDifferenceTotal = financialTrend.reduce((sum, point) => sum + (point.tertiary ?? 0), 0);

  if (snapshot.loading) return <div className="ams-v2-analytics-loading" role="status" aria-busy="true" aria-label="Loading analytics">
    <span className="sr-only">Loading financial, delivery and inquiry records.</span>
    <div className="ams-dashboard-glance-grid" aria-hidden="true">{Array.from({length:[canOpenInvoiceRegister,canOpenExpenseRegister,canOpenProjects,canOpenInbox].filter(Boolean).length},(_,index)=><div key={index} className="ams-dashboard-glance-card ams-v2-skeleton-card"><span/><span/><span/></div>)}</div>
    <div className="ams-v2-analytics-skeleton" aria-hidden="true"><div><span/><span/><span/></div><div><span/><span/><span/></div></div>
  </div>;

  return (
    <>
      <section className="ams-dashboard-glance-grid ams-dashboard-glance-grid--analytics" data-ams-feature-slug="dashboard-analytics-glance" aria-label="Analytics at a glance">
        {canOpenInvoiceRegister ? <DashboardGlanceMetric label="Issued invoices" series={financialTrendHasRecords && inCurrencyIssuedInvoices.length ? financialTrend.map(p=>p.primary) : undefined} period={financialPeriodLabel} value={financialTrendHasRecords && inCurrencyIssuedInvoices.length > 0 ? formatLiveMoney(periodInvoicedTotal,currency) : '—'} detail={financialDataAvailable ? financialTrendHasRecords && inCurrencyIssuedInvoices.length > 0 ? financialPeriodLabel : 'No eligible invoice values' : 'Financial source unavailable'} href="/admin/finance?tab=accounts-receivable" icon={<ReceiptText size={16}/>} tone="finance"/> : null}
        {canOpenExpenseRegister ? <DashboardGlanceMetric label="Recorded expenses" series={financialTrendHasRecords && inCurrencyExpenses.length ? financialTrend.map(p=>p.secondary ?? 0) : undefined} period={financialPeriodLabel} value={financialTrendHasRecords && inCurrencyExpenses.length > 0 ? formatLiveMoney(periodExpenseTotal,currency) : '—'} detail={financialDataAvailable ? financialTrendHasRecords && inCurrencyExpenses.length > 0 ? financialPeriodLabel : 'No eligible expense values' : 'Financial source unavailable'} href="/admin/finance?tab=expenses" icon={<ExpensesIcon size={16}/>} tone="delivery"/> : null}
        {canOpenProjects ? <DashboardGlanceMetric label="Project records" series={recentKpiSeries<any>(snapshot.projects,p=>p.createdAt||p.created_at)} period="30d · project creation" value={snapshot.projects === null ? '—' : projectStatusTotal} detail={snapshot.projects === null ? 'Project source unavailable' : (activeProjects ?? 0)+' active projects'} href="/admin/projects?projects=all" icon={<FolderKanban size={16}/>} tone="projects"/> : null}
        {canOpenInbox ? <DashboardGlanceMetric label="Sales inquiries" series={datedInquiryCount>0?inquiryVolumeTrend.data.map(p=>p.primary):undefined} period={inquiryPeriodLabel+" · new inquiries"} value={snapshot.inboxLeads === null ? '—' : inquiryRecords.length} detail={snapshot.inboxLeads === null ? 'Inbox source unavailable' : openInquiryCount+' open inquiries'} href="/admin/inbox?view=client" icon={<Users size={16}/>} tone="inbox"/> : null}
      </section>
      <div className="ams-dashboard-analytics-workspace" data-ams-feature-slug="dashboard-analytics-workspace">
      <div className="ams-v2-analytics-layout">
        <section className="ams-overview-card-row ams-v2-analytics-main" aria-label="Financial analysis">
          {(canOpenInvoiceRegister || canOpenExpenseRegister) ? (
        <section className="min-w-0" data-ams-feature-slug="dashboard-analytics-financial-report" aria-label="Financial movement report">
          <AdminPanel headerDivider={false}
            title="Invoices vs expenses"
            description="Issued invoices · recorded expenses"
            className="h-full ams-overview-panel"
            actions={(
              <div className="ams-dashboard-card-header-actions ams-dashboard-analytics-financial-actions">
                <div className="ams-card-period-controls">
                  <DashboardCalendarPeriodFilter
                    ariaLabel="Financial movement reporting period"
                    caption="Period"
                    mode={financialPeriodMode}
                    value={financialPeriodValue}
                    periodLabel={financialPeriodLabel}
                    options={financialPeriodOptions}
                    onModeChange={(mode, value) => { setFinancialPeriodMode(mode); setFinancialPeriodValue(value); }}
                    onValueChange={setFinancialPeriodValue}
                  />
                </div>
                <DashboardCardAction to="/admin/finance?tab=executive-summary" label="Open Finance" />
              </div>
            )}
            bodyClassName="p-4 sm:p-5"
          >
            <div className="ams-dashboard-analytics-financial-meta" aria-label="Selected financial reporting range">
              <span><CalendarDays size={12} aria-hidden="true" />{selectedPeriodDescription}</span>
              <span className="ams-dashboard-analytics-financial-meta__currency">{currency}</span>
            </div>

            {!financialDataAvailable ? (
              <div className="ams-finance-chart-stage ams-dashboard-analytics-financial-chart is-empty is-unavailable"><DashboardUnavailable title="Financial movement unavailable" description="Invoice and expense sources are not both available to this role or service." compact /></div>
            ) : (
              <>
                <div className={['ams-finance-chart-stage', 'ams-dashboard-analytics-financial-chart', financialTrendHasRecords ? '' : 'is-empty'].filter(Boolean).join(' ')}>
                  {financialTrendHasRecords ? <TrendChart
                    data={financialChartRows}
                    primaryLabel="Invoices issued"
                    secondaryLabel="Recorded expenses"
                    tertiaryLabel=""
                    primaryFormat={(value) => formatTooltipMoney(value, currency)}
                    axisFormat={(value) => new Intl.NumberFormat('en-US', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(value)}
                    presentation="maven"
                    showDataTable={false}
                    ariaLabel={'Issued invoice values and recorded expenses for ' + selectedRangeLabel + '. The chart shows two series only; the difference is not posted profit.'}
                  /> : (
                    <div className="ams-finance-chart-empty-state">
                      <DashboardEmptyState eyebrow="FINANCIAL MOVEMENT" icon={<CircleDollarSign size={17} aria-hidden="true" />} title={financialTrendEmptyTitle} description={financialTrendEmptyDescription} compact />
                    </div>
                  )}
                </div>

                {financialTrendHasRecords && financialTrend.length > 0 ? (
                  <details className="mt-3 rounded-control border border-line bg-bg px-3 py-2" data-ams-feature-slug="dashboard-analytics-exact-values">
                    <InfoDisclosureSummary compact>Exact period values · {currency}</InfoDisclosureSummary>
                    <div className="mt-2 overflow-x-auto rounded-control border border-line" role="region" aria-label="Exact invoice and expense values by period" tabIndex={0}>
                      <table className="w-full min-w-[680px] border-collapse text-left text-xs" aria-label="Exact invoice and expense values by period">
                        <thead className="bg-bg text-muted">
                          <tr className="border-b border-line">
                            <th className="px-3 py-2.5 font-medium" scope="col">Period</th>
                            <th className="px-3 py-2.5 text-right font-medium" scope="col">Invoices issued · {currency}</th>
                            <th className="px-3 py-2.5 text-right font-medium" scope="col">Expenses recorded · {currency}</th>
                            <th className="px-3 py-2.5 text-right font-medium" scope="col">Difference · not profit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {financialTrend.map((point) => {
                            const endDate = inclusiveEndDate(point.endDate);
                            return (
                              <tr key={point.startDate + '-' + point.endDate} className="border-b border-line last:border-0">
                                <th className="px-3 py-3 font-medium text-fg" scope="row">
                                  <span className="block">{point.label}</span>
                                  <span className="mt-1 block text-[11px] font-normal text-muted">{formatReportDate(point.startDate)} – {formatReportDate(endDate)}</span>
                                </th>
                                <td className="px-3 py-3 text-right tabular-nums text-fg">{formatNativeDashboardMoney(point.primary, currency)}</td>
                                <td className="px-3 py-3 text-right tabular-nums text-fg">{formatNativeDashboardMoney(point.secondary ?? 0, currency)}</td>
                                <td className="px-3 py-3 text-right tabular-nums text-fg">{formatNativeDashboardMoney(point.tertiary ?? 0, currency)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot className="bg-bg">
                          <tr className="border-t border-line">
                            <th className="px-3 py-3 font-semibold text-fg" scope="row">Selected period total</th>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums text-fg">{formatNativeDashboardMoney(periodInvoicedTotal, currency)}</td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums text-fg">{formatNativeDashboardMoney(periodExpenseTotal, currency)}</td>
                            <td className="px-3 py-3 text-right font-semibold tabular-nums text-fg">{formatNativeDashboardMoney(periodDifferenceTotal, currency)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                    <p className="mt-3 text-[10px] leading-4 text-muted">Invoice buckets use issue date; Expense buckets use recorded date. The difference is an arithmetic comparison, not posted profit.</p>
                  </details>
                ) : null}
              </>
            )}
          </AdminPanel>
        </section>

          ) : null}
          {canOpenInvoiceRegister ? (
        <section className="min-w-0" data-ams-feature-slug="dashboard-analytics-receivables-report" aria-label="Receivables report">
          <AdminPanel headerDivider={false}
            title="Outstanding receivables"
            className="h-full ams-overview-panel"
            description="Current outstanding balance from issued invoices."
            actions={(
              <DashboardCardAction to="/admin/finance?tab=accounts-receivable" label="Open Accounts Receivable" />
            )}
            bodyClassName="p-4 sm:p-5"
          >
            {snapshot.invoices === null ? (
              <DashboardUnavailable title="Receivables unavailable" description="The invoice source did not return data for the current role." compact />
            ) : invoiceRows.length === 0 ? (
              <DashboardEmptyState
                eyebrow="RECEIVABLES"
                icon={<ReceiptText size={17} aria-hidden="true" />}
                title="No invoice records returned"
                description="No records returned; balance is not confirmed as zero."
              />
            ) : inCurrencyIssuedInvoices.length === 0 ? (
              <DashboardEmptyState
                eyebrow="RECEIVABLES"
                icon={<ReceiptText size={17} aria-hidden="true" />}
                title="No issued invoices in selected currency"
                description={'The invoice source returned no issued invoice records in ' + currency + '. Quotations and non-issued invoice rows are excluded from receivables.'}
              />
            ) : (
              <div className="space-y-3">
                <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="min-w-0 rounded-control border border-line bg-bg p-3 sm:p-4">
                    <p className="text-[11px] text-muted">Open invoice balance · {currency} records</p>
                    <p className="mt-2 break-words text-2xl font-semibold tabular-nums text-fg" title={formatTooltipMoney(receivables, currency)}>{formatLiveMoney(receivables, currency)}</p>
                  </div>
                  <div className="min-w-0 rounded-control border border-line bg-bg p-3 sm:p-4">
                    <p className="text-[11px] text-muted">Open invoice records</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-fg">{openInvoiceCount}</p>
                    <p className="mt-1 text-[11px] leading-4 text-muted">Issued invoices with an outstanding balance</p>
                  </div>
                </div>
                <details className="ams-dashboard-inquiry-source border-t border-line pt-3 text-xs leading-5 text-muted">
                  <InfoDisclosureSummary>Definition and source</InfoDisclosureSummary>
                  <p className="mt-2 text-xs leading-5 text-muted">
                    Source: current AMS invoice records. The balance excludes paid, draft, cancelled, and voided statuses, and uses available balance fields with the existing invoice amount and paid amount fallback. This current snapshot is not filtered by the selected financial trend period.
                  </p>
                </details>
              </div>
            )}
          </AdminPanel>
        </section>

          ) : null}
        </section>
        <aside className="ams-overview-card-row ams-v2-analytics-context" aria-label="Project and sales analysis">
          {canOpenProjects ? (
        <section className="min-w-0" data-ams-feature-slug="dashboard-analytics-project-status-report" aria-label="Project status report">
          <AdminPanel headerDivider={false}
            title="Project status"
            className="h-full ams-overview-panel"
            description="Current project register"
            actions={(
              <DashboardCardAction to="/admin/projects" label="Open Projects" />
            )}
            bodyClassName="p-4 sm:p-5"
          >
            {snapshot.projects === null ? (
              <DashboardUnavailable title="Project records unavailable" description="Project status analytics need access to the live project register." compact />
            ) : snapshot.projects.length === 0 ? (
              <DashboardEmptyState
                eyebrow="PROJECT STATUS"
                icon={<FolderKanban size={17} aria-hidden="true" />}
                title="No project records returned"
                description="No projects to group by status."
              />
            ) : (
              <div className="ams-analytics-project-status-body space-y-3">
                <div className="ams-dashboard-analytics-project-kpis grid gap-2">
                  <div className="min-w-0 rounded-control border border-line bg-bg px-3 py-2">
                    <p className="text-[10px] leading-4 text-muted">Active projects</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{activeProjects}</p>
                    <p className="mt-1 text-[10px] text-muted">Current portfolio</p>
                  </div>
                  <div className="min-w-0 rounded-control border border-line bg-bg px-3 py-2">
                    <p className="text-[10px] leading-4 text-muted">Project records</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{projectStatusTotal}</p>
                    <p className="mt-1 text-[10px] text-muted">All saved states</p>
                  </div>
                  <div className="min-w-0 rounded-control border border-line bg-bg px-3 py-2">
                    <p className="text-[10px] leading-4 text-muted">Status groups</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{projectStatusGroups.length}</p>
                    <p className="mt-1 text-[10px] text-muted">Current labels</p>
                  </div>
                </div>
                <div className="space-y-2" aria-label="Project distribution by current status">
                  <div>
                    <h3 className="text-sm font-semibold text-fg">Projects by current status</h3>
                    <p className="mt-1 text-[11px] text-muted">Each project appears in one saved status group.</p>
                  </div>
                  {projectStatusGroups.map((group) => {
                    const percentage = projectStatusTotal > 0 ? Math.round((group.count / projectStatusTotal) * 100) : 0;
                    const width = Math.max(0, Math.min(100, (group.count / projectStatusMaximum) * 100));
                    return (
                      <div key={group.status} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 break-words text-xs font-medium text-fg">{group.status.replace(/[_-]+/g, ' ').replace(/^./, char => char.toUpperCase())}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted">{group.count} <span className="text-[10px]">· {percentage}%</span></span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={group.status + ': ' + group.count + ' projects, ' + percentage + ' percent of current project records'}>
                          <div className={'h-full rounded-full transition-[width] '+(/completed|closed|done/i.test(group.status)?'bg-success':/overdue|blocked|risk|hold|delayed/i.test(group.status)?'bg-warning':/active|progress|review/i.test(group.status)?'bg-info':'bg-muted')} style={{ width: width + '%' }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="border-t border-line pt-3 text-[11px] leading-5 text-muted">
                  Source: current project records. Status counts are current-state groupings, not trends for the selected financial period. Records without a status use the existing health field, then “Not set”.
                </p>
              </div>
            )}
          </AdminPanel>
        </section>


          ) : null}
          {canOpenInbox ? (
            <section className="min-w-0" data-ams-feature-slug="dashboard-v2-inquiry-summary">
              <AdminPanel headerDivider={false} title="Inquiry pipeline" description={snapshot.inboxLeads === null ? "Current sales inquiries" : inquiryRecords.length + (inquiryRecords.length === 1 ? " current sales inquiry" : " current sales inquiries")} className="ams-overview-panel" bodyClassName="px-4 pb-4" actions={<DashboardCardAction to="/admin/inbox?view=client" label="Open Inbox" />}>
                {snapshot.inboxLeads === null ? <DashboardUnavailable title="Inquiry source unavailable" description="No sales counts can be confirmed." compact/> : (
                  <div className="ams-v2-pipeline-summary ams-v2-pipeline-compact">
                    {inquiryRecords.length > 0 ? <><div className="ams-v2-pipeline-share"><strong>{Math.round(openInquiryCount/inquiryRecords.length*100)}%</strong><span>of current inquiries are open</span></div><div className="ams-v2-progress-track" role="img" aria-label={openInquiryCount + ' open out of ' + inquiryRecords.length + ' sales inquiry records'}><span style={{width:openInquiryCount/inquiryRecords.length*100+'%'}}/></div></> : <p className="ams-v2-progress-note">No inquiry records yet</p>}
                    <div className="ams-v2-pipeline-indicators">
                      <div className="ams-v2-pipeline-line"><span>Open inquiries</span><b>{openInquiryCount}</b></div>
                      <div className="ams-v2-pipeline-line"><span>Linked to client</span><b>{linkedInquiryCount}</b></div>
                    </div>
                    <div className="ams-v2-pipeline-action">
                      <DashboardControl variant="action" size="standard" trailingIcon={<ChevronRight size={14}/>} showArrow={false} className="ams-v2-panel-link ams-v2-inquiry-review-action" ariaExpanded={inquiryDetailsOpen} ariaControls="dashboard-inquiry-details" onClick={() => { setInquiryDetailsOpen(true); requestAnimationFrame(() => document.getElementById('dashboard-inquiry-details')?.scrollIntoView({block:'start'})); }}>Review detailed breakdown</DashboardControl>
                    </div>
                  </div>
                )}
              </AdminPanel>
            </section>
          ) : null}
        </aside>
      </div>
      {canOpenInbox ? (
        <details id="dashboard-inquiry-details" className="ams-v2-analysis-disclosure" open={inquiryDetailsOpen} onToggle={event=>setInquiryDetailsOpen(event.currentTarget.open)}>
          <InfoDisclosureSummary>Detailed sales inquiry analysis</InfoDisclosureSummary>
        <section className="min-w-0" data-ams-feature-slug="dashboard-analytics-inquiry-pipeline-report" aria-label="Inquiry pipeline report">
          <AdminPanel headerDivider={false}
            className="h-full ams-overview-panel ams-v2-inquiry-report"
            description="Volume follows the selected period. Status and services reflect current records."
            actions={(
              <DashboardCardAction to="/admin/inbox" label="Open Inbox" />
            )}
            bodyClassName="p-4 sm:p-5"
          >
            {snapshot.inboxLeads === null ? (
              <DashboardUnavailable title="Inquiry pipeline unavailable" description="The Inbox source did not return records for the current role. An unavailable source is not interpreted as an empty pipeline." compact />
            ) : inquiryRecords.length === 0 ? (
              <DashboardEmptyState
                eyebrow="INQUIRY PIPELINE"
                icon={<Users size={17} aria-hidden="true" />}
                title="No sales inquiry records"
                description={inquiryRows.length > 0
                  ? 'The source returned submissions, but none has the canonical inquiry type. Other submission types are not counted in this report.'
                  : 'The Inbox source returned no inquiry submissions.'}
              />
            ) : (
              <div className="ams-dashboard-inquiry-layout ams-v2-inquiry-charts">
                <section
                  className={["ams-dashboard-inquiry-volume", "ams-v2-inquiry-section", datedInquiryCount > 0 && inquiryVolumeTrend.data.length > 0 && inquiryVolumeTrend.data.every(point => point.primary === 0) ? "is-zero-window" : ""].filter(Boolean).join(" ")}
                  data-ams-feature-slug="dashboard-analytics-inquiry-volume-trend"
                  aria-label="Inquiry volume trend"
                >
                  <div className="ams-dashboard-inquiry-volume-header">
                    <h3 className="text-sm font-semibold text-fg">Inquiry volume</h3>
                    <div className="ams-dashboard-inquiry-period-actions">
                      <DashboardCalendarPeriodFilter ariaLabel="Inquiry volume reporting period" caption="Period" mode={inquiryPeriodMode} value={inquiryPeriodValue} periodLabel={inquiryPeriodLabel} options={inquiryPeriodOptions}
                        onModeChange={(mode, value) => setInquiryPeriodOverride({mode, value})} onValueChange={value => setInquiryPeriodOverride({mode:inquiryPeriodMode, value})} />
                      {inquiryPeriodOverride && <DashboardControl variant="quiet" size="compact" onClick={() => setInquiryPeriodOverride(null)}>Last 30 days</DashboardControl>}
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-muted">{inquiryVolumeTrend.scopeLabel} · grouped by saved submission date</p>
                  {datedInquiryCount > 0 && inquiryVolumeTrend.data.length > 0 && inquiryVolumeTrend.data.every(point => point.primary === 0) && (
                    <p className="text-xs text-muted" role="status">No new inquiries in this period. Current inquiry counts remain unchanged.</p>
                  )}
                  {datedInquiryCount > 0 && inquiryVolumeTrend.data.length > 0 ? (
                    <TrendChart
                      data={inquiryVolumeTrend.data}
                      primaryLabel="New inquiries"
                      primaryFormat={(count) => count + (count === 1 ? ' inquiry' : ' inquiries')}
                      axisFormat={(count) => Number.isInteger(count) ? String(count) : ''}
                      presentation="maven"
                      ariaLabel={'New inquiry count by date bucket for ' + inquiryVolumeTrend.scopeLabel + '. The chart uses saved inquiry submission dates.'}
                    />
                  ) : (
                    <DashboardEmptyState
                      eyebrow="INQUIRY VOLUME"
                      icon={<CalendarDays size={17} aria-hidden="true" />}
                      title="No dated inquiries to chart"
                      description="No usable submission dates are available for the inquiry records. Current status totals remain available."
                    />
                  )}
                  <p className="text-[11px] leading-5 text-muted">
                    {undatedInquiryCount > 0
                      ? undatedInquiryCount + ' inquiry record(s) without a valid submission date are excluded from this trend. Current pipeline totals still include those records.'
                      : 'The selected period applies to volume only; status and services are current snapshots.'}
                  </p>
                </section>

                <div className="ams-dashboard-inquiry-details">
                  <section
                    className="ams-dashboard-inquiry-status ams-v2-inquiry-section min-w-0"
                    data-ams-feature-slug="dashboard-analytics-inquiry-status-visualization"
                    aria-label="Inquiry status distribution"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-fg">Current status distribution</h3>
                        <p className="mt-1 text-[11px] text-muted">All current inquiry records</p>
                      </div>
                      <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-medium text-muted">Current</span>
                    </div>
                    {inquiryStatusChartData.length > 0 ? (
                      <DonutChart
                        data={inquiryStatusChartData}
                        centerLabel="Inquiries"
                        presentation="maven"
                        ariaLabel={'Current inquiry status distribution: ' + inquiryStatusChartData.map((item) => item.label + ' ' + item.value).join(', ')}
                      />
                    ) : (
                      <DashboardEmptyState
                        eyebrow="INQUIRY STATUS"
                        icon={<Users size={17} aria-hidden="true" />}
                        title="No current status values to chart"
                        description="The available inquiry records do not contain current status values for this visualization."
                      />
                    )}
                  </section>
                  <section
                    className="ams-dashboard-inquiry-services ams-v2-inquiry-section min-w-0"
                    aria-label="Requested services"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-fg">Requested services</h3>
                        <p className="mt-1 text-[11px] text-muted">Inquiry count by service category</p>
                      </div>
                      <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] font-medium text-muted">{inquiryServiceGroups.length ? 'Top ' + Math.min(8, inquiryServiceGroups.length) : 'No categories'}</span>
                    </div>
                    <p className="text-[11px] leading-5 text-muted">Share of current sales inquiries. One inquiry may request multiple services, so service counts can overlap.</p>
                    {inquiryServiceGroups.length > 0 ? (
                      <div className="ams-dashboard-inquiry-service-list">
                        {inquiryServiceGroups.slice(0, 8).map((group) => {
                          const width = (group.count / Math.max(1, inquiryRecords.length)) * 100;
                          return (
                            <div key={group.service} className="space-y-1.5">
                              <div className="flex min-w-0 items-start justify-between gap-3">
                                <span className="min-w-0 break-words text-xs text-fg">{group.service}</span>
                                <span className="shrink-0 text-xs font-semibold tabular-nums text-fg">{group.count} / {inquiryRecords.length}</span>
                              </div>
                              <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={group.service + ': ' + group.count + ' of ' + inquiryRecords.length + ' inquiries'}>
                                <div className="h-full rounded-full bg-info transition-[width] duration-200" style={{ width: width + '%' }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <DashboardEmptyState
                        eyebrow="REQUESTED SERVICES"
                        icon={<FileText size={17} aria-hidden="true" />}
                        title="No service categories recorded"
                        description="No requested service categories were recorded for these inquiries."
                      />
                    )}
                  </section>
                </div>
                <details className="ams-dashboard-inquiry-source border-t border-line pt-3 text-xs leading-5 text-muted">
                  <InfoDisclosureSummary>Source &amp; definitions</InfoDisclosureSummary>
                  <p className="mt-2">Source: canonical AMS Inbox submissions. Only records with type “inquiry” are included; Careers applicants, vendors and newsletter subscriptions are excluded. Status is the current record status. Client linkage requires a saved Client Directory ID. No conversion rate or booked revenue is inferred.</p>
                </details>
              </div>
            )}
          </AdminPanel>
        </section>

        </details>
      ) : null}
      </div>
    </>
  );
};


type DashboardCalendarPeriodFilterProps = {
  ariaLabel: string;
  caption: string;
  mode: ReportingPeriodMode;
  value: string;
  periodLabel: string;
  options: Array<{ value: string; label: string }>;
  onModeChange: (mode: ReportingPeriodMode, value: string) => void;
  onValueChange: (value: string) => void;
};

function DashboardCardAction({ to, label }: { to: string; label: string }) {
  return <DashboardControl to={to} variant="icon" size="standard" icon={<ArrowUpRight size={16}/>} showArrow={false} className="ams-dashboard-card-action ams-dashboard-card-action--icon" ariaLabel={label} title={label}/>;
}

const DashboardCalendarPeriodFilter: React.FC<DashboardCalendarPeriodFilterProps> = ({
  ariaLabel, caption, mode, value, periodLabel, options, onModeChange, onValueChange
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const panelId = React.useId();
  const selectedYear = Number(value.slice(0, 4)) || new Date().getFullYear();
  const [visibleYear, setVisibleYear] = useState(selectedYear);
  const years: string[] = Array.from(new Set<string>(options.map((option) => option.value.slice(0, 4))))
    .filter((year) => /^\d{4}$/.test(year))
    .sort((left, right) => Number(right) - Number(left));
  const availableValues = new Set(options.map((option) => option.value));

  useEffect(() => { setVisibleYear(selectedYear); }, [selectedYear, mode]);

  const previousYear = years.filter((year) => Number(year) < visibleYear).sort((a, b) => Number(b) - Number(a))[0];
  const nextYear = years.filter((year) => Number(year) > visibleYear).sort((a, b) => Number(a) - Number(b))[0];
  const yearLabel = String(visibleYear);
  const periodTiles = mode === 'month'
    ? Array.from({ length: 12 }, (_, index) => {
        const date = new Date(visibleYear, index, 1);
        return {
          value: yearLabel + '-' + String(index + 1).padStart(2, '0'),
          label: new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(date),
          detail: new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(date)
        };
      })
    : mode === 'quarter'
      ? [1, 2, 3, 4].map((quarter) => ({
          value: yearLabel + '-Q' + quarter,
          label: 'Q' + quarter,
          detail: ['Jan – Mar', 'Apr – Jun', 'Jul – Sep', 'Oct – Dec'][quarter - 1]
        }))
      : years.map((year) => ({
          value: year,
          label: year,
          detail: Number(year) === selectedYear ? 'Selected year' : ''
        }));

  const changeMode = (nextMode: ReportingPeriodMode) => {
    if (nextMode === mode) return;
    const selectedMonth = mode === 'month'
      ? Number(value.slice(5, 7)) || new Date().getMonth() + 1
      : mode === 'quarter'
        ? (Math.max(1, Number(value.split('-Q')[1]) || 1) - 1) * 3 + 1
        : new Date().getMonth() + 1;
    const candidate = nextMode === 'year'
      ? yearLabel
      : nextMode === 'quarter'
        ? yearLabel + '-Q' + Math.ceil(selectedMonth / 3)
        : yearLabel + '-' + String(selectedMonth).padStart(2, '0');
    const nextOptions = getDashboardReportingPeriodOptions(nextMode, candidate);
    const nextValue = nextOptions.some((option) => option.value === candidate)
      ? candidate
      : nextOptions[0]?.value || getCurrentDashboardPeriodValue(nextMode);
    onModeChange(nextMode, nextValue);
  };

  return (
    <div className={['ams-calendar-period-filter', open ? 'is-open' : ''].filter(Boolean).join(' ')}>
      <DashboardControl
        type="button"
        buttonRef={triggerRef}
        variant="action"
        size="standard"
        icon={<CalendarDays size={14} />}
        trailingIcon={<ChevronDown size={13} className={open ? 'is-open' : ''} />}
        showArrow={false}
        className="ams-calendar-period-filter__trigger"
        ariaLabel={ariaLabel}
        ariaExpanded={open}
        ariaControls={open ? panelId : undefined}
        onClick={() => setOpen((state) => !state)}
      >
        <span className="ams-calendar-period-filter__trigger-copy">
          <span className="ams-calendar-period-filter__trigger-label">{caption}</span>
          <span className="ams-calendar-period-filter__trigger-value">{periodLabel}</span>
        </span>
      </DashboardControl>
      <DropdownPortal
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        align="right"
        className="ams-popover-surface ams-calendar-period-filter__panel"
      >
        <div id={panelId} className="ams-calendar-period-filter__panel-content" role="group" aria-label={ariaLabel + ' calendar'}>
          <div className="ams-calendar-period-filter__panel-heading">
            <div><p>Choose reporting period</p><span>{periodLabel}</span></div>
            <DashboardControl type="button" variant="action" size="compact" showArrow={false} className="ams-calendar-period-filter__done" ariaLabel="Close calendar filter" onClick={() => setOpen(false)}>Done</DashboardControl>
          </div>
          <DashboardFilterGroup ariaLabel="Reporting period grouping" value={mode} onChange={(value)=>changeMode(value as ReportingPeriodMode)} density="compact" className="ams-calendar-period-filter__group" options={[
            {value:'month',label:'Month'},{value:'quarter',label:'Quarter'},{value:'year',label:'Year'}
          ]} />
          {mode !== 'year' ? (
            <div className="ams-calendar-period-filter__year">
              <DashboardControl type="button" variant="icon" size="standard" disabled={!previousYear} ariaLabel="Previous calendar year" onClick={() => previousYear && setVisibleYear(Number(previousYear))} showArrow={false} className="ams-calendar-period-filter__year-step"><ChevronLeft size={14} aria-hidden="true" /></DashboardControl>
              <strong>{yearLabel}</strong>
              <DashboardControl type="button" variant="icon" size="standard" disabled={!nextYear} ariaLabel="Next calendar year" onClick={() => nextYear && setVisibleYear(Number(nextYear))} showArrow={false} className="ams-calendar-period-filter__year-step"><ChevronRight size={14} aria-hidden="true" /></DashboardControl>
            </div>
          ) : null}
          <div className={['ams-calendar-period-filter__grid', mode === 'quarter' ? 'is-quarter' : mode === 'year' ? 'is-year' : 'is-month'].join(' ')} role="group" aria-label={mode === 'month' ? 'Select month' : mode === 'quarter' ? 'Select quarter' : 'Select year'}>
            {periodTiles.map((tile) => (
              <DashboardControl
                key={tile.value}
                type="button"
                variant="filter"
                size="standard"
                disabled={!availableValues.has(tile.value)}
                active={value === tile.value}
                ariaPressed={value === tile.value}
                onClick={() => { onValueChange(tile.value); setOpen(false); }}
                title={tile.detail}
                showArrow={false}
                className="ams-calendar-period-filter__tile"
              >
                <span className="ams-calendar-period-filter__tile-copy">
                  <span>{tile.label}</span>
                  {tile.detail && mode !== 'month' ? <small>{tile.detail}</small> : null}
                </span>
              </DashboardControl>
            ))}
          </div>
        </div>
      </DropdownPortal>
    </div>
  );
};


/** Compact, source-bound overview metric. The entire card is a single real
 * drill-down, never an inert shortcut or simulated KPI. */
const DashboardGlanceMetric: React.FC<{label:string; value:string|number; detail:string; href:string; icon:React.ReactNode; tone:'finance'|'delivery'|'projects'|'inbox'; emphasized?:boolean; series?:number[]; period?:string}> = ({label,value,detail,href,icon,tone,emphasized=false,series,period}) => (
  <Link to={href} data-ams-kpi-variant={Array.isArray(series)&&series.length>=2&&series.every(Number.isFinite)?'chart-01':'icon-01'} className={['ams-dashboard-glance-card','ams-dashboard-glance-card--'+tone,emphasized?'is-emphasized':''].filter(Boolean).join(' ')} aria-label={label+': '+value+'. '+detail+'. Open workspace'}>
    <div className="ams-dashboard-glance-card__heading">
      {!(Array.isArray(series)&&series.length>=2&&series.every(Number.isFinite))&&<span className="ams-dashboard-glance-card__icon" aria-hidden="true">{icon}</span>}
      <span>{label}</span>
      <ArrowUpRight size={14} className="ams-dashboard-glance-card__arrow" aria-hidden="true"/>
    </div>
    <div className={'ams-kpi-card-body '+(typeof value==='string'&&value.length>6?'is-wide-value':'')}>
      <div className="ams-kpi-card-value ams-dashboard-glance-card__value">{value}</div>
      <div className="ams-kpi-card-summary"><KpiCardIndicator value={value} series={series} context={detail} indicatorTone={tone==='delivery'?'success':tone==='projects'?'warning':'info'}/><p className="ams-dashboard-glance-card__detail sr-only">{detail}</p></div>
      {Array.isArray(series)&&series.length>=2&&series.every(Number.isFinite)?<MetricMiniChart values={series} label={label} periodLabel={period} toneClassName={tone==='delivery'?'text-success':tone==='projects'?'text-warning':'text-info'}/>:<span className="sr-only">Trend unavailable.</span>}
    </div>
  </Link>
);

export const GlobalExecutiveDashboard: React.FC = () => {
  const reference = useReferenceCurrency();
  const formatLiveMoney = (value: number, native: string) => referenceEquivalent(value, native, reference.currency, reference.snapshot) ?? formatNativeDashboardMoney(value, native);
  const formatTooltipMoney = (value: number, native: string) => appendReferenceEquivalent(formatNativeDashboardMoney(value, native), value, native, reference.currency, reference.snapshot);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const canManageProjects = hasAdminPermission('canManageProjects');
  const currentNavigationRole = getAmsRole(getAdminSession()?.user);
  const canOpenDashboardRoute = (destination: string) => {
    const target = new URL(destination, 'https://ams.kapitech.local');
    return canAccessAmsRoute(currentNavigationRole, target.pathname, target.search);
  };
  const canOpenInvoiceRegister = canOpenDashboardRoute('/admin/finance?tab=accounts-receivable');
  const canOpenExpenseRegister = canOpenDashboardRoute('/admin/finance?tab=expenses');
  const canOpenQuotationRegister = canOpenDashboardRoute('/admin/finance?tab=quotations');
  const canCreateProject = canManageProjects && canOpenDashboardRoute('/admin/projects?create=1');
  const canOpenProjects = canOpenDashboardRoute('/admin/projects');
  const canOpenInbox = canOpenDashboardRoute('/admin/inbox');
  const canOpenClientDirectory = canOpenDashboardRoute('/admin/clients/all-clients');
  const canOpenTasks = canOpenDashboardRoute('/admin/tasks');
  const canCreateInvoice = hasAdminPermission('canManageInvoices') && canOpenInvoiceRegister;
  const canOpenTimeLogs = canOpenDashboardRoute('/admin/time-logs');
  const canOpenDocuments = canOpenDashboardRoute('/admin/documents');
  const canViewAuditLogs = hasAdminPermission('canViewSecurityAuditLogs');
  const requestedView = searchParams.get('view');
  const hasViewParameter = searchParams.has('view');
  const view: DashboardWorkspaceView = DASHBOARD_WORKSPACE_VIEWS.includes(requestedView as DashboardWorkspaceView)
    ? requestedView as DashboardWorkspaceView
    : 'overview';

  useEffect(() => {
    if (requestedView === 'performance') {
      navigate('/admin/dashboard?view=analytics', { replace: true });
    } else if (hasViewParameter && !DASHBOARD_WORKSPACE_VIEWS.includes(requestedView as DashboardWorkspaceView)) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [hasViewParameter, navigate, requestedView]);
  const [overviewFinancePeriodMode, setOverviewFinancePeriodMode] = useState<ReportingPeriodMode>('month');
  const [overviewFinancePeriodValue, setOverviewFinancePeriodValue] = useState(() => getCurrentDashboardPeriodValue('month'));
  const [overviewTimePeriodMode, setOverviewTimePeriodMode] = useState<ReportingPeriodMode>('month');
  const [overviewTimePeriodValue, setOverviewTimePeriodValue] = useState(() => getCurrentDashboardPeriodValue('month'));
  const overviewFinancePeriodRange = useMemo(() => getReportingPeriodRange(overviewFinancePeriodValue, overviewFinancePeriodMode, 'en-GB'), [overviewFinancePeriodMode, overviewFinancePeriodValue]);
  const overviewTimePeriodRange = useMemo(() => getReportingPeriodRange(overviewTimePeriodValue, overviewTimePeriodMode, 'en-GB'), [overviewTimePeriodMode, overviewTimePeriodValue]);
  const overviewFinancePeriodOptions = useMemo(() => getDashboardReportingPeriodOptions(overviewFinancePeriodMode, overviewFinancePeriodValue), [overviewFinancePeriodMode, overviewFinancePeriodValue]);
  const overviewTimePeriodOptions = useMemo(() => getDashboardReportingPeriodOptions(overviewTimePeriodMode, overviewTimePeriodValue), [overviewTimePeriodMode, overviewTimePeriodValue]);
  const overviewFinancePeriodLabel = overviewFinancePeriodRange?.label || 'Selected period';
  const overviewTimePeriodLabel = overviewTimePeriodRange?.label || 'Selected period';

  const [overviewTaskFilter, setOverviewTaskFilter] = useState<DashboardTaskFilter>('action');
  const [overviewTaskDate, setOverviewTaskDate] = useState('today');
  const [overviewTaskCustomDate, setOverviewTaskCustomDate] = useState('');
  const [overviewProjectFilter, setOverviewProjectFilter] = useState<DashboardProjectFilter>('all');
  const [overviewDeadlineFilter, setOverviewDeadlineFilter] = useState<DashboardDeadlineFilter>('all');
  const [deadlineStartDate, setDeadlineStartDate] = useState('');
  const [deadlineEndDate, setDeadlineEndDate] = useState('');
  const [overviewQuotationFilter, setOverviewQuotationFilter] = useState<DashboardQuotationFilter>('all');
  const [attentionSeverityFilter, setAttentionSeverityFilter] = useState<DashboardAttentionSeverityFilter>('all');
  const [activitySearch, setActivitySearch] = useState('');
  const [activitySeverityFilter, setActivitySeverityFilter] = useState<DashboardActivitySeverityFilter>('all');
  const [activityActorFilter, setActivityActorFilter] = useState('__all_actors__');
  const [activityTimeFilter, setActivityTimeFilter] = useState<DashboardActivityTimeFilter>('30');
  const [activityCalendarOpen, setActivityCalendarOpen] = useState(false);
  const activityCalendarTriggerRef = React.useRef<HTMLButtonElement>(null);
  const activityCalendarPanelId = React.useId();
  const [activityStartDate, setActivityStartDate] = useState('');
  const [activityEndDate, setActivityEndDate] = useState('');
  const [activitySortOrder, setActivitySortOrder] = useState<DashboardActivitySortOrder>('newest');
  const [activityPageSize, setActivityPageSize] = useState(5);
  const [activityPage, setActivityPage] = useState(1);
  const [dashboardOverview, setDashboardOverview] = useState<{ metrics?: any; financials?: any; projects?: any[]; attentionItems?: DashboardAttentionItem[]; attentionItemsDataAvailable?: boolean; recentActivity?: DashboardRecentActivity[]; recentActivityDataAvailable?: boolean; projectDataAvailable?: boolean; stale?: boolean; source: 'server' | 'ab'; loading: boolean }>({ source: 'ab', loading: true });
  const [operationalSnapshot, setOperationalSnapshot] = useState<DashboardOperationalSnapshot>({
    loading: true, projects: null, clients: null, inboxLeads: null, tasks: null, timeLogs: null, invoices: null, expenses: null, quotations: null
  });
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string | null>(null);
  const refreshBusy = React.useRef(false);
  const lastRefreshStarted = React.useRef(0);

  useLiveRefresh(['dashboard'],()=>{refreshBusy.current=true;setRefreshRequest(n=>n+1);},{defer:()=>refreshBusy.current,minInterval:5000,allowDialogs:true});

  useEffect(() => {
    let active = true;
    refreshBusy.current = true;
    lastRefreshStarted.current = Date.now();
    setIsRefreshing(true);

    const requests: Array<Promise<any>> = [
      api.dashboard.getOverview(),
      api.projects.getAll(),
      api.tasks.getAll(),
      api.timeLogs.getAll(),
      api.finance.getInvoices(),
      api.finance.getExpenses(),
      canOpenClientDirectory ? api.clients.getAll() : Promise.resolve({ success: true, data: { clients: [] } }),
      canOpenInbox ? api.leads.getAll() : Promise.resolve({ success: true, data: { leads: [] } }),
      canOpenQuotationRegister ? api.proposals.getAll() : Promise.resolve({ success: true, data: { proposals: [] } })
    ];

    const readRows = (result: PromiseSettledResult<any>, field: string): any[] | null => {
      if (result.status !== 'fulfilled' || !result.value?.success || !Array.isArray(result.value.data?.[field])) return null;
      return result.value.data[field];
    };

    Promise.allSettled(requests).then((results) => {
      if (!active) return;
      const failedSources: string[] = [];
      const overviewResult = results[0];

      if (overviewResult.status === 'fulfilled' && overviewResult.value?.success) {
        const data = overviewResult.value.data || {};
        const projectDataReturned = Array.isArray(data.projects);
        const activityDataReturned = Array.isArray(data.recentActivity);
        const attentionItemsDataReturned = Array.isArray(data.attentionItems);
        setDashboardOverview((previous) => ({
          metrics: data.metrics ?? previous.metrics,
          financials: data.financials ?? previous.financials,
          projects: projectDataReturned ? data.projects : previous.projects,
          attentionItems: attentionItemsDataReturned ? data.attentionItems as DashboardAttentionItem[] : previous.attentionItems ?? [],
          attentionItemsDataAvailable: attentionItemsDataReturned ? true : previous.attentionItemsDataAvailable,
          recentActivity: activityDataReturned ? data.recentActivity as DashboardRecentActivity[] : previous.recentActivity ?? [],
          recentActivityDataAvailable: activityDataReturned ? true : previous.recentActivityDataAvailable,
          projectDataAvailable: projectDataReturned ? true : previous.projectDataAvailable,
          stale: (!data.metrics && previous.metrics != null) || (!data.financials && previous.financials != null) || (!attentionItemsDataReturned && previous.attentionItemsDataAvailable === true) || (!activityDataReturned && previous.recentActivityDataAvailable === true),
          source: projectDataReturned || Boolean(data.metrics) ? 'server' : previous.source,
          loading: false
        }));
      } else {
        failedSources.push('dashboard summary');
        setDashboardOverview((previous) => ({ ...previous, loading: false }));
      }

      const projects = readRows(results[1], 'projects');
      const tasks = readRows(results[2], 'tasks');
      const timeLogs = readRows(results[3], 'timeLogs');
      const invoices = readRows(results[4], 'invoices');
      const expenses = readRows(results[5], 'expenses');
      const clients = canOpenClientDirectory ? readRows(results[6], 'clients') : null;
      const inboxLeadRows = canOpenInbox ? readRows(results[7], 'leads') : null;
      const inboxLeads = inboxLeadRows === null
        ? null
        : inboxLeadRows.map((lead) => normalizeContactSubmission(lead as ContactSubmission)).filter((lead) => lead.type !== 'career');
      const quotations = canOpenQuotationRegister ? readRows(results[8], 'proposals') : null;

      if (projects === null) failedSources.push('projects');
      if (tasks === null) failedSources.push('tasks');
      if (timeLogs === null) failedSources.push('time logs');
      if (invoices === null) failedSources.push('invoices');
      if (expenses === null) failedSources.push('expenses');
      if (canOpenClientDirectory && clients === null) failedSources.push('client directory');
      if (canOpenInbox && inboxLeads === null) failedSources.push('inbox leads');
      if (canOpenQuotationRegister && quotations === null) failedSources.push('quotations');

      setOperationalSnapshot((previous) => ({
        loading: false,
        projects: projects ?? previous.projects,
        clients: canOpenClientDirectory ? clients ?? previous.clients : null,
        inboxLeads: canOpenInbox ? inboxLeads ?? previous.inboxLeads : null,
        tasks: tasks ?? previous.tasks,
        timeLogs: timeLogs ?? previous.timeLogs,
        invoices: invoices ?? previous.invoices,
        expenses: expenses ?? previous.expenses,
        quotations: canOpenQuotationRegister ? quotations ?? previous.quotations : null
      }));

      setRefreshNotice(failedSources.length
        ? 'Could not refresh ' + failedSources.join(', ') + '. Previously loaded values are retained where available; unavailable sources are not treated as zero.'
        : null);
      refreshBusy.current = false;
      setIsRefreshing(false);
    }).catch(() => {
      if (!active) return;
      setDashboardOverview((previous) => ({ ...previous, loading: false }));
      setOperationalSnapshot((previous) => ({ ...previous, loading: false }));
      setRefreshNotice('Dashboard refresh failed. Previously loaded values are retained where available; unavailable sources are not treated as zero.');
      refreshBusy.current = false;
      setIsRefreshing(false);
    });

    return () => { active = false; refreshBusy.current = false; };
  }, [refreshRequest, canOpenClientDirectory, canOpenInbox, canOpenQuotationRegister]);

  const financeCurrency = String(dashboardOverview.financials?.currency || dashboardOverview.metrics?.currency || 'IDR').toUpperCase();
  const currentDayKey = getWorkspaceDateOnly();
  const overviewFinancialPeriodStart = overviewFinancePeriodRange?.startDate || shiftDashboardDate(currentDayKey, -29);
  const overviewFinancialPeriodEnd = overviewFinancePeriodRange?.endDate || currentDayKey;
  const overviewTimePeriodStart = overviewTimePeriodRange?.startDate || shiftDashboardDate(currentDayKey, -29);
  const overviewTimePeriodEnd = overviewTimePeriodRange?.endDate || currentDayKey;
  const matchesOverviewTimePeriod = (value: unknown) => {
    const day = dateKey(value);
    return isValidDashboardDate(day) && day >= overviewTimePeriodStart && day <= overviewTimePeriodEnd;
  };
  const matchesOverviewFinancialPeriod = (value: unknown) => {
    const day = dateKey(value);
    return isValidDashboardDate(day) && day >= overviewFinancialPeriodStart && day <= overviewFinancialPeriodEnd;
  };
  const nextThreeDaysKey = shiftDashboardDate(currentDayKey, 3);
  const nextSevenDaysKey = shiftDashboardDate(currentDayKey, 7);
  const nextThirtyDaysKey = shiftDashboardDate(currentDayKey, 30);

  const projectSourceAvailable = operationalSnapshot.projects !== null;
  const rawProjectRows = operationalSnapshot.projects || [];
  const activeProjectRows = rawProjectRows.filter((project: any) => !isFinishedWork(project.status) && !isFinishedWork(project.health));
  const openProjectCount = projectSourceAvailable ? activeProjectRows.length : null;

  const dashboardQuotationRows = useMemo<DashboardQuotation[]>(() => {
    if (!Array.isArray(operationalSnapshot.quotations)) return [];
    return operationalSnapshot.quotations
      .map(normalizeDashboardQuotation)
      .filter((quotation) => quotation.currency === financeCurrency && Boolean(quotation.id));
  }, [operationalSnapshot.quotations, financeCurrency]);

  const activeDashboardQuotations = useMemo(
    () => dashboardQuotationRows.filter((quotation) =>
      ['draft', 'review', 'sent'].includes(quotation.status) ||
      (quotation.status === 'approved' && !quotation.invoiceId)
    ),
    [dashboardQuotationRows]
  );

  const dashboardQuotationFilterCounts = {
    all: activeDashboardQuotations.length,
    review: activeDashboardQuotations.filter((quotation) => quotation.status === 'review').length,
    approved: activeDashboardQuotations.filter((quotation) => quotation.status === 'approved' && !quotation.invoiceId).length,
    sent: activeDashboardQuotations.filter((quotation) => quotation.status === 'sent').length,
    draft: activeDashboardQuotations.filter((quotation) => quotation.status === 'draft').length
  };

  const filteredDashboardQuotations = activeDashboardQuotations
    .filter((quotation) => overviewQuotationFilter === 'all' || quotation.status === overviewQuotationFilter)
    .slice()
    .sort((left, right) => {
      const validityRank = (quotation: DashboardQuotation) => {
        if (!isValidDashboardDate(quotation.validUntil)) return 3;
        if (quotation.validUntil < currentDayKey) return 0;
        if (quotation.validUntil <= nextSevenDaysKey) return 1;
        return 2;
      };
      const validityDifference = validityRank(left) - validityRank(right);
      if (validityDifference !== 0) return validityDifference;
      const leftValidity = isValidDashboardDate(left.validUntil) ? left.validUntil : '9999-12-31';
      const rightValidity = isValidDashboardDate(right.validUntil) ? right.validUntil : '9999-12-31';
      const validityDateDifference = leftValidity.localeCompare(rightValidity);
      if (validityDateDifference !== 0) return validityDateDifference;
      const statusRank = (status: DashboardQuotationStatus) => status === 'review' ? 0 : status === 'approved' ? 1 : status === 'sent' ? 2 : 3;
      return statusRank(left.status) - statusRank(right.status) ||
        left.clientCompany.localeCompare(right.clientCompany) ||
        left.title.localeCompare(right.title);
    });

  const visibleDashboardQuotations = filteredDashboardQuotations.slice(0, 3);

  const clientDirectoryById = useMemo(
    () => new Map<string, any>(
      (canOpenClientDirectory ? operationalSnapshot.clients || [] : [])
        .map((client: any): [string, any] => [String(client.id || '').trim(), client])
        .filter(([id]) => Boolean(id))
    ),
    [canOpenClientDirectory, operationalSnapshot.clients]
  );

  const inboxTriageSummary = useMemo(() => {
    if (!canOpenInbox) return { state: 'restricted' as const, openCount: 0, newCount: 0, unassignedCount: 0, highPriorityCount: 0, actionable: [] as ContactSubmission[] };
    if (operationalSnapshot.inboxLeads === null) {
      return {
        state: operationalSnapshot.loading ? 'loading' as const : 'unavailable' as const,
        openCount: null,
        newCount: null,
        unassignedCount: null,
        highPriorityCount: null,
        actionable: [] as ContactSubmission[]
      };
    }

    const openRecords = operationalSnapshot.inboxLeads.filter((lead) => lead.status !== 'closed');
    const actionable = openRecords
      .filter(isInboxActionable)
      .sort((left, right) => {
        const priorityRank = (value: unknown) => value === 'urgent' ? 0 : value === 'high' ? 1 : value === 'normal' ? 2 : 3;
        const priorityDifference = priorityRank(left.priority) - priorityRank(right.priority);
        if (priorityDifference !== 0) return priorityDifference;
        const stateRank = (lead: ContactSubmission) => lead.status === 'new' ? 0 : isInboxUnassigned(lead) ? 1 : 2;
        const stateDifference = stateRank(left) - stateRank(right);
        if (stateDifference !== 0) return stateDifference;
        const leftDate = Date.parse(left.createdAt || '');
        const rightDate = Date.parse(right.createdAt || '');
        if (Number.isFinite(leftDate) && Number.isFinite(rightDate) && leftDate !== rightDate) return leftDate - rightDate;
        return String(left.id || '').localeCompare(String(right.id || ''));
      });

    return {
      state: 'ready' as const,
      openCount: openRecords.length,
      newCount: openRecords.filter((lead) => lead.status === 'new').length,
      unassignedCount: openRecords.filter(isInboxUnassigned).length,
      highPriorityCount: openRecords.filter(isInboxHighPriority).length,
      actionable
    };
  }, [canOpenInbox, operationalSnapshot.inboxLeads, operationalSnapshot.loading]);

  const overviewAttentionItems = useMemo(() => {
    const items = dashboardOverview.attentionItems || [];
    // The server's Sales exception uses open-lead volume as a proxy for unassigned records.
    // Inbox is the source of truth for assignment and priority, so avoid duplicating or mislabelling it.
    // Keep the exception API as the source of truth, but order the visible queue by severity.
    // Stable sort preserves server ordering among items with the same severity.
    const allowedItems = canOpenInbox
      ? items.filter((item) => String(item.category || '').toLowerCase() !== 'sales' && item.id !== 'att_leads_new')
      : items;
    return [...allowedItems].sort((left, right) =>
      dashboardAttentionSeverityRank(left.severity) - dashboardAttentionSeverityRank(right.severity)
    );
  }, [canOpenInbox, dashboardOverview.attentionItems]);

  const filteredOverviewAttentionItems = useMemo(() => overviewAttentionItems.filter((item) => {
    if (attentionSeverityFilter === 'all') return true;
    const severity = getDashboardActivitySeverity(item.severity);
    if (attentionSeverityFilter === 'urgent') return severity === 'critical';
    if (attentionSeverityFilter === 'attention') return severity === 'warning';
    return severity === 'info';
  }), [overviewAttentionItems, attentionSeverityFilter]);

  const dashboardActivityActors = useMemo(() => {
    const actors = new Set<string>((dashboardOverview.recentActivity || [])
      .map((activity) => normalizeDashboardActivityActor(activity.actor)));
    return Array.from(actors).sort((left, right) => left.localeCompare(right));
  }, [dashboardOverview.recentActivity]);
  const dashboardActivityActorOptions = useMemo(
    () => [
      { value: '__all_actors__', label: 'All actors' },
      ...dashboardActivityActors.map((actor) => ({ value: actor, label: actor }))
    ],
    [dashboardActivityActors]
  );
  const isActivityCustomRangeInvalid = Boolean(activityStartDate && activityEndDate && activityStartDate > activityEndDate);
  const isActivityCustomRangeUnselected = activityTimeFilter === 'custom' && !activityStartDate && !activityEndDate;
  const filteredDashboardRecentActivity = useMemo(() => {
    const query = activitySearch.trim().toLowerCase();
    const cutoff = ['7', '30', '90'].includes(activityTimeFilter) ? Date.now() - Number(activityTimeFilter) * 24 * 60 * 60 * 1000 : null;
    if (isActivityCustomRangeInvalid || isActivityCustomRangeUnselected) return [];
    return (dashboardOverview.recentActivity || [])
      .filter((activity) => {
        const action = String(activity.action || 'Recorded audit event');
        const actor = normalizeDashboardActivityActor(activity.actor);
        const severity = getDashboardActivitySeverity(activity.severity);
        const searchableText = (action + ' ' + formatDashboardActivityAction(action) + ' ' + actor + ' ' + severity).toLowerCase();
        if (query && !searchableText.includes(query)) return false;
        if (activityActorFilter !== '__all_actors__' && actor !== activityActorFilter) return false;
        if (activitySeverityFilter !== 'all' && severity !== activitySeverityFilter) return false;
        const timestamp = activity.timestamp ? new Date(activity.timestamp).getTime() : Number.NaN;
        if (activityTimeFilter === 'custom') {
          if (!Number.isFinite(timestamp)) return false;
          const eventDay = dashboardActivityLocalDay(new Date(timestamp));
          if (activityStartDate && eventDay < activityStartDate) return false;
          if (activityEndDate && eventDay > activityEndDate) return false;
        } else if (cutoff !== null) {
          if (!Number.isFinite(timestamp) || timestamp < cutoff) return false;
        }
        return true;
      })
      .slice()
      .sort((left, right) => {
        const leftTime = left.timestamp ? new Date(left.timestamp).getTime() : Number.NaN;
        const rightTime = right.timestamp ? new Date(right.timestamp).getTime() : Number.NaN;
        const newestFirst = () => {
          if (!Number.isFinite(leftTime) && !Number.isFinite(rightTime)) return 0;
          if (!Number.isFinite(leftTime)) return 1;
          if (!Number.isFinite(rightTime)) return -1;
          return rightTime - leftTime;
        };
        if (activitySortOrder === 'severity') {
          const severityRank = (activity: DashboardRecentActivity) => {
            const severity = getDashboardActivitySeverity(activity.severity);
            return severity === 'critical' ? 0 : severity === 'warning' ? 1 : 2;
          };
          const severityDifference = severityRank(left) - severityRank(right);
          return severityDifference || newestFirst();
        }
        if (activitySortOrder === 'actor') {
          const actorDifference = normalizeDashboardActivityActor(left.actor).localeCompare(normalizeDashboardActivityActor(right.actor));
          return actorDifference || newestFirst();
        }
        if (!Number.isFinite(leftTime) && !Number.isFinite(rightTime)) return 0;
        if (!Number.isFinite(leftTime)) return 1;
        if (!Number.isFinite(rightTime)) return -1;
        return activitySortOrder === 'oldest' ? leftTime - rightTime : rightTime - leftTime;
      });
  }, [dashboardOverview.recentActivity, activitySearch, activityActorFilter, activitySeverityFilter, activityTimeFilter, activityStartDate, activityEndDate, activitySortOrder, isActivityCustomRangeInvalid, isActivityCustomRangeUnselected]);
  const activityPageCount = Math.max(1, Math.ceil(filteredDashboardRecentActivity.length / activityPageSize));
  const currentActivityPage = Math.min(activityPage, activityPageCount);
  const hasActivityFilters = Boolean(activitySearch.trim() || activityActorFilter !== '__all_actors__' || activitySeverityFilter !== 'all' || activityTimeFilter !== '30' || activityStartDate || activityEndDate || activitySortOrder !== 'newest');
  const visibleDashboardRecentActivity = filteredDashboardRecentActivity.slice(
    (currentActivityPage - 1) * activityPageSize,
    currentActivityPage * activityPageSize
  );
  const exportFilteredDashboardActivity = () => {
    const escapeCsvCell = (value: unknown) => {
      const raw = String(value ?? '');
      const formulaSafe = /^\s*[=+\-@]/.test(raw) ? "'" + raw : raw;
      return '"' + formulaSafe.replace(/"/g, '""') + '"';
    };
    const exportedRows = filteredDashboardRecentActivity.map((activity) => {
      const timestamp = activity.timestamp ? new Date(activity.timestamp) : null;
      const timestampValue = timestamp && !Number.isNaN(timestamp.getTime()) ? timestamp.toISOString() : '';
      const severity = getDashboardActivitySeverity(activity.severity);
      const severityLabel = severity === 'critical' ? 'Critical' : severity === 'warning' ? 'Warning' : 'Info';
      return [activity.action || 'Recorded audit event', normalizeDashboardActivityActor(activity.actor), timestampValue, severityLabel];
    });
    const csv = [
      ['Activity', 'Actor', 'Timestamp (UTC)', 'Severity'],
      ...exportedRows
    ].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' });
    const objectUrl = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = 'kapitech-dashboard-activity-' + new Date().toISOString().slice(0, 10) + '.csv';
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(objectUrl);
  };

  const attentionSeveritySummary = useMemo(() => {
    const counts = { total: overviewAttentionItems.length, urgent: 0, attention: 0, other: 0 };
    for (const item of overviewAttentionItems) {
      const severity = String(item.severity || 'info').toLowerCase();
      if (severity === 'danger' || severity === 'critical') counts.urgent += 1;
      else if (severity === 'warning') counts.attention += 1;
      else counts.other += 1;
    }
    return counts;
  }, [overviewAttentionItems]);

  const dashboardWorkTasks = useMemo<DashboardWorkTask[]>(() => {
    if (!Array.isArray(operationalSnapshot.tasks)) return [];
    const projectById = new Map<string, any>((operationalSnapshot.projects || []).map((project: any) => [String(project.id || ''), project]));
    return operationalSnapshot.tasks.map((task: any): DashboardWorkTask => {
      const id = String(task?.id || task?.slug || '');
      const projectId = String(task?.projectId || task?.project_id || '');
      const project = projectById.get(projectId);
      const projectName = String(task?.projectName || task?.project_name || project?.name || project?.title || 'Unlinked project');
      const clientId = String(project?.clientId || project?.client_id || task?.clientId || task?.client_id || '').trim();
      const clientName = resolveDashboardClientName(clientId, clientDirectoryById, project?.clientCompany, project?.client, task?.clientCompany, project?.clientName, task?.clientName);
      const serviceCategory = String(project?.serviceCategory || task?.serviceCategory || task?.service || '');
      const rawStatus = String(task?.status || 'todo').toLowerCase();
      const rawPriority = String(task?.priority || 'medium').toLowerCase();
      const assigneeId = String(task?.assigneeUserId || task?.assigneeId || '');
      const recordedAssignee = String(task?.assignee || task?.assignedTo || '').trim();
      const assigneeName = String(task?.assigneeName || (recordedAssignee!==assigneeId ? recordedAssignee : '') || '').trim();
      const assigned = Boolean(assigneeId || assigneeName);
      const dueCandidate = dateKey(task?.dueDate || task?.due_date || task?.deadline);
      const dueDate = isValidDashboardDate(dueCandidate) ? dueCandidate : '';
      return {
        id,
        title: String(task?.title || task?.name || 'Untitled task'),
        projectId,
        projectSlug: String(project?.slug || ''),
        projectName,
        clientId,
        clientName,
        serviceCategory,
        serviceLine: getDashboardServiceLine(project || { serviceCategory, techStack: task?.techStack }),
        status: rawStatus,
        priority: (['urgent', 'high', 'medium', 'low'].includes(rawPriority) ? rawPriority : 'medium') as DashboardWorkTask['priority'],
        dueDate,
        assigneeLabel: assigneeName || (assigneeId ? 'Assigned · name unavailable' : 'Unassigned'),
        assigneeId,
        assigned,
        blocked: isDashboardTaskBlocked(task)
      };
    }).filter((task: DashboardWorkTask) => Boolean(task.id));
  }, [clientDirectoryById, operationalSnapshot.projects, operationalSnapshot.tasks]);

  const activeDashboardTasks = dashboardWorkTasks.filter(dashboardTaskIsOpen);
  const { dueToday: tasksDueToday, completed: completedTaskCount, total: dashboardTaskSourceCount, otherClosed: otherClosedTaskCount } =
    getDashboardDailySignals(operationalSnapshot.tasks === null ? null : dashboardWorkTasks, currentDayKey);

  const selectedTaskDueDate = overviewTaskDate === 'all' ? null : overviewTaskDate === 'custom' ? overviewTaskCustomDate : shiftDashboardDate(currentDayKey, overviewTaskDate === 'yesterday' ? -1 : overviewTaskDate === 'tomorrow' ? 1 : 0);
  const datedOverviewTasks = activeDashboardTasks.filter((task) => selectedTaskDueDate === null || task.dueDate === selectedTaskDueDate);
  const allTaskOverdueCount = activeDashboardTasks.filter((task) => dashboardTaskIsOverdue(task, currentDayKey)).length;

  const taskQueueCounts = useMemo(() => ({
    action: datedOverviewTasks.filter((task) => (overviewTaskDate !== 'all' || dashboardTaskNeedsAction(task, currentDayKey, nextThreeDaysKey))).length,
    review: datedOverviewTasks.filter((task) => task.status === 'review' || task.status === 'in_review').length,
    overdue: datedOverviewTasks.filter((task) => dashboardTaskIsOverdue(task, currentDayKey)).length,
    blocked: datedOverviewTasks.filter((task) => task.blocked).length,
    unassigned: datedOverviewTasks.filter((task) => !task.assigned).length
  }), [datedOverviewTasks, currentDayKey, nextThreeDaysKey, overviewTaskDate]);

  const visibleOverviewTasks = useMemo(() => {
    const filtered = datedOverviewTasks.filter((task) => {
      if (overviewTaskFilter === 'review') return task.status === 'review' || task.status === 'in_review';
      if (overviewTaskFilter === 'overdue') return dashboardTaskIsOverdue(task, currentDayKey);
      if (overviewTaskFilter === 'blocked') return task.blocked;
      if (overviewTaskFilter === 'unassigned') return !task.assigned;
      return (overviewTaskDate !== 'all' || dashboardTaskNeedsAction(task, currentDayKey, nextThreeDaysKey));
    });
    return filtered.sort((left, right) => {
      const leftUrgency = (dashboardTaskIsOverdue(left, currentDayKey) ? 100 : 0) +
        (left.blocked ? 80 : 0) +
        (left.priority === 'urgent' ? 60 : left.priority === 'high' ? 40 : 0) +
        (left.status === 'review' || left.status === 'in_review' ? 30 : 0) +
        (!left.assigned ? 15 : 0);
      const rightUrgency = (dashboardTaskIsOverdue(right, currentDayKey) ? 100 : 0) +
        (right.blocked ? 80 : 0) +
        (right.priority === 'urgent' ? 60 : right.priority === 'high' ? 40 : 0) +
        (right.status === 'review' || right.status === 'in_review' ? 30 : 0) +
        (!right.assigned ? 15 : 0);
      if (leftUrgency !== rightUrgency) return rightUrgency - leftUrgency;
      if (left.dueDate && right.dueDate) return left.dueDate.localeCompare(right.dueDate);
      if (left.dueDate) return -1;
      if (right.dueDate) return 1;
      return left.title.localeCompare(right.title);
    }).slice(0, 7);
  }, [datedOverviewTasks, currentDayKey, nextThreeDaysKey, overviewTaskFilter, overviewTaskDate]);

  const overviewTaskQueueHref = overviewTaskFilter === 'review'
    ? '/admin/tasks?taskscope=review'
    : overviewTaskFilter === 'overdue'
      ? '/admin/tasks?taskscope=due'
      : overviewTaskFilter === 'blocked'
        ? '/admin/tasks?taskscope=blocked'
        : '/admin/tasks';

  const serviceLineConfiguration = [
    { key: 'creative' as const, label: 'Creative & Content', description: 'Brand, design, video, social and campaign delivery', icon: <Palette size={17} aria-hidden="true" /> },
    { key: 'technology' as const, label: 'Web & IT Development', description: 'Websites, applications, data and technical delivery', icon: <Code2 size={17} aria-hidden="true" /> },
    { key: 'other' as const, label: 'Other / Unclassified', description: 'Projects without a recognized saved service category', icon: <FolderKanban size={17} aria-hidden="true" /> }
  ];

  const serviceLineSummaries = useMemo(() => serviceLineConfiguration.map((line) => {
    const lineProjects = activeProjectRows.filter((project: any) => getDashboardServiceLine(project) === line.key);
    const projectIds = new Set(lineProjects.map((project: any) => String(project.id || '')).filter(Boolean));
    const lineTasks = canOpenTasks
      ? activeDashboardTasks.filter((task) => (Boolean(task.projectId) && projectIds.has(task.projectId)) || (task.serviceLine === line.key && !task.projectId))
      : [];
    const lineCommitments = lineProjects.reduce((count: number, project: any) => {
      const milestones = Array.isArray(project.milestones) ? project.milestones : [];
      const hasOverdueMilestone = milestones.some((milestone: any) => milestone?.completed !== true && !isFinishedWork(milestone?.status) &&
        isValidDashboardDate(milestone?.dueDate) && String(milestone.dueDate).slice(0, 10) < currentDayKey);
      const targetDate = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
      const projectOverdue = isValidDashboardDate(targetDate) && targetDate < currentDayKey;
      return count + (hasOverdueMilestone || projectOverdue ? 1 : 0);
    }, 0);
    return {
      ...line,
      projectCount: lineProjects.length,
      openTaskCount: lineTasks.length,
      reviewTaskCount: lineTasks.filter((task) => task.status === 'review' || task.status === 'in_review').length,
      blockedTaskCount: lineTasks.filter((task) => task.blocked).length,
      unassignedTaskCount: lineTasks.filter((task) => !task.assigned).length,
      overdueTaskCount: lineTasks.filter((task) => dashboardTaskIsOverdue(task, currentDayKey)).length,
      overdueCommitmentCount: lineCommitments
    };
  }), [activeDashboardTasks, activeProjectRows, canOpenTasks, currentDayKey]);
  const workstreamOpenTaskMaximum = Math.max(0, ...serviceLineSummaries.map((line) => line.openTaskCount));

  const allUpcomingCommitments = useMemo<DashboardCommitment[]>(() => {
    if (operationalSnapshot.projects === null) return [];
    const commitments: DashboardCommitment[] = [];
    for (const project of activeProjectRows) {
      const projectId = String(project.id || '');
      const projectName = String(project.name || project.title || 'Untitled project');
      const projectSlug = String(project.slug || '');
      const projectHref = getDashboardProjectHref(project);
      const clientId = String(project.clientId || project.client_id || '').trim();
      const clientName = resolveDashboardClientName(clientId, clientDirectoryById, project.clientCompany, project.client, project.clientName);
      const serviceCategory = String(project.serviceCategory || '');
      const serviceLine = getDashboardServiceLine(project);
      const milestones = Array.isArray(project.milestones) ? project.milestones : [];
      const datedMilestoneKeys = new Set<string>();
      for (const milestone of milestones) {
        if (milestone?.completed === true || isFinishedWork(milestone?.status)) continue;
        const dueDate = dateKey(milestone?.dueDate || milestone?.targetDate);
        if (!isValidDashboardDate(dueDate)) continue;
        datedMilestoneKeys.add(dueDate);
        commitments.push({
          id: 'milestone-' + String(milestone.id || milestone.slug || milestone.title || projectId + '-' + dueDate),
          projectId,
          projectSlug,
          projectHref,
          projectName,
          clientId,
          clientName,
          serviceCategory,
          serviceLine,
          title: String(milestone.title || milestone.name || 'Untitled milestone'),
          kind: 'Milestone',
          dueDate,
          owner: String(project.teamLead || project.ownerName || project.lead || 'Owner not assigned')
        });
      }
      const projectDueDate = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
      if (isValidDashboardDate(projectDueDate) && !datedMilestoneKeys.has(projectDueDate)) {
        commitments.push({
          id: 'project-deadline-' + projectId,
          projectId,
          projectSlug,
          projectHref,
          projectName,
          clientId,
          clientName,
          serviceCategory,
          serviceLine,
          title: 'Project delivery deadline',
          kind: 'Project deadline',
          dueDate: projectDueDate,
          owner: String(project.teamLead || project.ownerName || project.lead || 'Owner not assigned')
        });
      }
    }
    return commitments.sort((left, right) => {
      const leftOverdue = left.dueDate < currentDayKey;
      const rightOverdue = right.dueDate < currentDayKey;
      if (leftOverdue !== rightOverdue) return leftOverdue ? -1 : 1;
      return left.dueDate.localeCompare(right.dueDate);
    });
  }, [activeProjectRows, clientDirectoryById, currentDayKey, nextThirtyDaysKey, operationalSnapshot.projects]);

  const clientDeliveryFocus = useMemo<DashboardClientDeliveryFocus[]>(() => {
    if (!canOpenProjects || operationalSnapshot.projects === null) return [];
    const taskMetricsAvailable = canOpenTasks && operationalSnapshot.tasks !== null;
    type ClientAccumulator = DashboardClientDeliveryFocus & {
      projectIds: Set<string>;
      projectHrefs: Set<string>;
      serviceLineKeys: Set<string>;
    };
    const groups = new Map<string, ClientAccumulator>();
    const projectClientById = new Map<string, { key: string; name: string; clientId: string | null }>();

    const ensureClient = (rawClientId: unknown, rawName: unknown): ClientAccumulator | null => {
      const clientId = String(rawClientId || '').trim();
      const name = resolveDashboardClientName(clientId, clientDirectoryById, rawName) || (clientId ? 'Client record unavailable' : '');
      if (!clientId && !name) return null;
      const normalizedName = name.toLocaleLowerCase().replace(/\s+/g, ' ').trim();
      const key = clientId ? 'client-id:' + clientId : 'saved-name:' + normalizedName;
      const clientRecordAvailable = Boolean(clientId && clientDirectoryById.has(clientId));
      const clientIdentityLabel = clientRecordAvailable
        ? 'Client directory record'
        : clientId
          ? 'Saved client ID · master record not resolved'
          : 'Grouped by saved company name';
      const current = groups.get(key);
      if (current) {
        if (clientRecordAvailable && name) current.name = name;
        return current;
      }
      const created: ClientAccumulator = {
        key,
        name,
        clientId: clientId || null,
        clientIdentityLabel,
        clientRecordAvailable,
        projectCount: 0,
        projects: [],
        serviceLines: [],
        openTaskCount: taskMetricsAvailable ? 0 : null,
        reviewTaskCount: taskMetricsAvailable ? 0 : null,
        blockedTaskCount: taskMetricsAvailable ? 0 : null,
        unassignedTaskCount: taskMetricsAvailable ? 0 : null,
        overdueTaskCount: taskMetricsAvailable ? 0 : null,
        overdueCommitmentCount: 0,
        nextCommitmentDate: null,
        projectIds: new Set<string>(),
        projectHrefs: new Set<string>(),
        serviceLineKeys: new Set<string>()
      };
      groups.set(key, created);
      return created;
    };

    const serviceLineLabel = (line: string) => line === 'creative'
      ? 'Creative & Content'
      : line === 'technology'
        ? 'Web & IT Development'
        : 'Other / Unclassified';

    for (const project of activeProjectRows) {
      const projectId = String(project.id || '').trim();
      const projectName = String(project.name || project.title || 'Untitled project');
      const clientId = String(project.clientId || project.client_id || '').trim();
      const savedClientName = resolveDashboardClientName(clientId, clientDirectoryById, project.clientCompany, project.client, project.clientName);
      const group = ensureClient(clientId, savedClientName);
      if (!group) continue;
      const href = getDashboardProjectHref(project);
      const projectIdentity = projectId ? 'id:' + projectId : href ? 'href:' + href : 'name:' + projectName.toLocaleLowerCase();
      group.projectIds.add(projectIdentity);
      group.projectCount = group.projectIds.size;
      if (projectId) projectClientById.set(projectId, { key: group.key, name: group.name, clientId: group.clientId });
      if (!group.projectHrefs.has(projectIdentity)) {
        group.projectHrefs.add(projectIdentity);
        group.projects.push({ name: projectName, href });
      }
      group.serviceLineKeys.add(serviceLineLabel(getDashboardServiceLine(project)));
    }

    if (taskMetricsAvailable) {
      for (const task of activeDashboardTasks) {
        const projectIdentity = projectClientById.get(task.projectId);
        const group = projectIdentity
          ? groups.get(projectIdentity.key) || null
          : ensureClient(task.clientId, task.clientName);
        if (!group) continue;
        group.openTaskCount = (group.openTaskCount ?? 0) + 1;
        group.reviewTaskCount = (group.reviewTaskCount ?? 0) + (task.status === 'review' || task.status === 'in_review' ? 1 : 0);
        group.blockedTaskCount = (group.blockedTaskCount ?? 0) + (task.blocked ? 1 : 0);
        group.unassignedTaskCount = (group.unassignedTaskCount ?? 0) + (!task.assigned ? 1 : 0);
        group.overdueTaskCount = (group.overdueTaskCount ?? 0) + (dashboardTaskIsOverdue(task, currentDayKey) ? 1 : 0);
        group.serviceLineKeys.add(serviceLineLabel(task.serviceLine));
      }
    }

    for (const commitment of allUpcomingCommitments) {
      const projectIdentity = projectClientById.get(commitment.projectId);
      const group = projectIdentity
        ? groups.get(projectIdentity.key) || null
        : ensureClient(commitment.clientId, commitment.clientName);
      if (!group) continue;
      if (commitment.dueDate < currentDayKey) {
        group.overdueCommitmentCount += 1;
      } else if (!group.nextCommitmentDate || commitment.dueDate < group.nextCommitmentDate) {
        group.nextCommitmentDate = commitment.dueDate;
      }
    }

    return Array.from(groups.values())
      .map((group) => ({
        key: group.key,
        name: group.name,
        clientId: group.clientId,
        clientIdentityLabel: group.clientIdentityLabel,
        clientRecordAvailable: group.clientRecordAvailable,
        projectCount: group.projectCount,
        projects: group.projects,
        serviceLines: Array.from(group.serviceLineKeys),
        openTaskCount: group.openTaskCount,
        reviewTaskCount: group.reviewTaskCount,
        blockedTaskCount: group.blockedTaskCount,
        unassignedTaskCount: group.unassignedTaskCount,
        overdueTaskCount: group.overdueTaskCount,
        overdueCommitmentCount: group.overdueCommitmentCount,
        nextCommitmentDate: group.nextCommitmentDate
      }))
      .sort((left, right) =>
        right.overdueCommitmentCount - left.overdueCommitmentCount ||
        (right.overdueTaskCount ?? -1) - (left.overdueTaskCount ?? -1) ||
        (right.blockedTaskCount ?? -1) - (left.blockedTaskCount ?? -1) ||
        (right.unassignedTaskCount ?? -1) - (left.unassignedTaskCount ?? -1) ||
        (right.reviewTaskCount ?? -1) - (left.reviewTaskCount ?? -1) ||
        (left.nextCommitmentDate || '9999-12-31').localeCompare(right.nextCommitmentDate || '9999-12-31') ||
        (right.openTaskCount ?? -1) - (left.openTaskCount ?? -1) ||
        right.projectCount - left.projectCount ||
        left.name.localeCompare(right.name)
      )
      .slice(0, 5);
  }, [activeDashboardTasks, activeProjectRows, allUpcomingCommitments, canOpenClientDirectory, canOpenProjects, canOpenTasks, clientDirectoryById, currentDayKey, operationalSnapshot.projects, operationalSnapshot.tasks]);
  const clientDeliveryOpenTaskMaximum = Math.max(1, ...clientDeliveryFocus.map((client) => client.openTaskCount ?? 0));

  const isDeadlineCustomRangeInvalid = Boolean(deadlineStartDate && deadlineEndDate && deadlineStartDate > deadlineEndDate);
  const isDeadlineCustomRangeUnselected = overviewDeadlineFilter === 'custom' && !deadlineStartDate && !deadlineEndDate;
  const nextPortfolioCommitment = allUpcomingCommitments.find((item) => item.dueDate >= currentDayKey);
  const commitmentHorizonItems = allUpcomingCommitments.filter((item) => item.dueDate <= nextThirtyDaysKey);
  const upcomingCommitments = allUpcomingCommitments.filter((item) => {
    if (overviewDeadlineFilter === 'custom') {
      if (isDeadlineCustomRangeInvalid || isDeadlineCustomRangeUnselected) return false;
      if (deadlineStartDate && item.dueDate < deadlineStartDate) return false;
      if (deadlineEndDate && item.dueDate > deadlineEndDate) return false;
      return true;
    }
    if (overviewDeadlineFilter === 'overdue') return item.dueDate < currentDayKey;
    if (overviewDeadlineFilter === 'next7') return item.dueDate >= currentDayKey && item.dueDate <= nextSevenDaysKey;
    if (overviewDeadlineFilter === 'days8to30') return item.dueDate > nextSevenDaysKey && item.dueDate <= nextThirtyDaysKey;
    return item.dueDate <= nextThirtyDaysKey;
  }).slice(0, 8);
  const commitmentHorizonTotal = commitmentHorizonItems.length;
  const overdueHorizonCount = commitmentHorizonItems.filter((item) => item.dueDate < currentDayKey).length;
  const nextSevenDayCommitmentCount = commitmentHorizonItems.filter((item) => item.dueDate >= currentDayKey && item.dueDate <= nextSevenDaysKey).length;
  const daysEightToThirtyCommitmentCount = commitmentHorizonItems.filter((item) => item.dueDate > nextSevenDaysKey && item.dueDate <= nextThirtyDaysKey).length;
  const overdueCommitmentCount = operationalSnapshot.projects === null ? null : activeProjectRows.reduce((total: number, project: any) => {
    const targetDate = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
    const dueProjectIsOverdue = isValidDashboardDate(targetDate) && targetDate < currentDayKey;
    const overdueMilestones = (Array.isArray(project.milestones) ? project.milestones : []).filter((milestone: any) =>
      milestone?.completed !== true && !isFinishedWork(milestone?.status) &&
      isValidDashboardDate(milestone?.dueDate) && String(milestone.dueDate).slice(0, 10) < currentDayKey
    ).length;
    return total + overdueMilestones + (dueProjectIsOverdue ? 1 : 0);
  }, 0);

  const taskLoadByAssignee = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; total: number; overdue: number; blocked: number; review: number }>();
    for (const task of activeDashboardTasks) {
      const key = task.assigned ? task.assigneeId || task.assigneeLabel : 'Unassigned';
      const item = groups.get(key) || { key, label: task.assigneeLabel, total: 0, overdue: 0, blocked: 0, review: 0 };
      item.total += 1;
      item.overdue += dashboardTaskIsOverdue(task, currentDayKey) ? 1 : 0;
      item.blocked += task.blocked ? 1 : 0;
      item.review += task.status === 'review' || task.status === 'in_review' ? 1 : 0;
      groups.set(key, item);
    }
    return Array.from(groups.values()).sort((left, right) => right.overdue - left.overdue || right.blocked - left.blocked || right.total - left.total || left.label.localeCompare(right.label)).slice(0, 5);
  }, [activeDashboardTasks, currentDayKey]);
  const taskLoadByAssigneeMaximum = Math.max(1, ...taskLoadByAssignee.map((owner) => owner.total));

  const periodTimeRows = useMemo(() => {
    if (operationalSnapshot.timeLogs === null) return [];
    const groups = new Map<string, { name: string; minutes: number; entries: number }>();
    for (const log of operationalSnapshot.timeLogs.filter((item: any) => matchesOverviewTimePeriod(item.date))) {
      const key = String(log.userId || log.user || 'unassigned');
      const name = String(log.user || '').trim() || (log.userId ? 'Assigned team member' : 'Unassigned / general');
      const group = groups.get(key) || { name, minutes: 0, entries: 0 };
      group.minutes += Math.max(0, Number(log.durationMinutes || 0) || 0);
      group.entries += 1;
      groups.set(key, group);
    }
    return Array.from(groups.values()).sort((left, right) => right.minutes - left.minutes || left.name.localeCompare(right.name)).slice(0, 5);
  }, [operationalSnapshot.timeLogs, overviewTimePeriodStart, overviewTimePeriodEnd]);
  const periodTimeRowsMaximum = Math.max(1, ...periodTimeRows.map((person) => person.minutes));

  const activeTaskCount = operationalSnapshot.tasks === null ? null : activeDashboardTasks.length;
  const overdueTaskCount = operationalSnapshot.tasks === null ? null : activeDashboardTasks.filter((task) => dashboardTaskIsOverdue(task, currentDayKey)).length;
  const reviewTaskCount = operationalSnapshot.tasks === null ? null : activeDashboardTasks.filter((task) => task.status === 'review' || task.status === 'in_review').length;
  const activeProjectsMetric = openProjectCount ?? (canOpenProjects ? dashboardOverview.metrics?.activeProjects ?? null : null);
  const taskKpiRoute = canOpenTasks ? '/admin/tasks' : '';
  const projectKpiRoute = canOpenProjects ? '/admin/projects?projects=all' : '';
  const issuedInvoicesInSelectedCurrency = (operationalSnapshot.invoices || []).filter((invoice: any) =>
    String(invoice.currency || 'IDR').toUpperCase() === financeCurrency && isIssuedInvoice(invoice)
  );
  const financeExpenseRows = (operationalSnapshot.expenses || []).filter((expense: any) =>
    String(expense.currency || 'IDR').toUpperCase() === financeCurrency && isDashboardExpenseEligible(expense)
  );
  const livePeriodCashCollected = operationalSnapshot.invoices === null ? null : operationalSnapshot.invoices.reduce((sum: number, invoice: any) => {
    if (String(invoice.currency || 'IDR').toUpperCase() !== financeCurrency || !isIssuedInvoice(invoice)) return sum;
    return sum + getPaymentRows(invoice)
      .filter((payment) => matchesOverviewFinancialPeriod(payment.date))
      .reduce((paymentSum, payment) => paymentSum + Math.max(0, Number(payment.amount) || 0), 0);
  }, 0);
  const liveOutstanding = operationalSnapshot.invoices === null ? null : operationalSnapshot.invoices.reduce((sum: number, invoice: any) => {
    if (String(invoice.currency || 'IDR').toUpperCase() !== financeCurrency || !isIssuedInvoice(invoice)) return sum;
    return sum + getInvoiceOutstanding(invoice);
  }, 0);
  const livePeriodExpenses = operationalSnapshot.expenses === null ? null : operationalSnapshot.expenses.reduce((sum: number, expense: any) => {
    if (String(expense.currency || 'IDR').toUpperCase() !== financeCurrency || !matchesOverviewFinancialPeriod(expense.date || expense.expenseDate || expense.createdAt) || !isDashboardExpenseEligible(expense)) return sum;
    return sum + Math.max(0, Number(expense.amount) || 0);
  }, 0);
  const cashValueAvailable = operationalSnapshot.invoices !== null && issuedInvoicesInSelectedCurrency.length > 0;
  const outstandingValueAvailable = operationalSnapshot.invoices !== null && issuedInvoicesInSelectedCurrency.length > 0;
  const expensesValueAvailable = operationalSnapshot.expenses !== null && financeExpenseRows.length > 0;
  const canOpenFinanceOverview = canOpenInvoiceRegister || canOpenExpenseRegister;
  const overviewFinanceTrendRows = operationalSnapshot.invoices !== null && operationalSnapshot.expenses !== null
    ? overviewFinancePeriodRange
      ? buildFinancialTrendForReportingPeriod(overviewFinancePeriodMode, overviewFinancePeriodValue, issuedInvoicesInSelectedCurrency, financeExpenseRows)
      : buildRecentFinancialTrend(issuedInvoicesInSelectedCurrency, financeExpenseRows)
    : [];
  const overviewMoneyMovementRows = operationalSnapshot.invoices !== null && operationalSnapshot.expenses !== null
    ? overviewFinanceTrendRows.map((bucket) => {
        const cashReceived = issuedInvoicesInSelectedCurrency.reduce((sum, invoice) => sum + getPaymentRows(invoice)
          .filter((payment) => {
            const day = dateKey(payment.date);
            return isValidDashboardDate(day) && day >= bucket.startDate && day < bucket.endDate;
          })
          .reduce((paymentSum, payment) => paymentSum + Math.max(0, Number(payment.amount) || 0), 0), 0);
        const recordedExpenses = financeExpenseRows.reduce((sum, expense) => {
          const day = dateKey(expense.date || expense.expenseDate || expense.createdAt);
          if (!isValidDashboardDate(day) || day < bucket.startDate || day >= bucket.endDate) return sum;
          return sum + Math.max(0, Number(expense.amount) || 0);
        }, 0);
        return { ...bucket, cashReceived, recordedExpenses };
      })
    : [];
  const priorFinanceRange=getReportingPeriodRange(getPreviousReportingPeriodValue(overviewFinancePeriodValue,overviewFinancePeriodMode),overviewFinancePeriodMode,'en-GB');
  const priorFinanceLabel=(priorFinanceRange?.label||'Previous period')+(overviewFinancePeriodRange&&overviewFinancePeriodRange.endDate>currentDayKey?' (current period in progress)':'');
  const matchesPrior=(date:unknown)=>{const day=dateKey(date);return Boolean(priorFinanceRange&&isValidDashboardDate(day)&&day>=priorFinanceRange.startDate&&day<=priorFinanceRange.endDate);};
  const priorFinancePayments=issuedInvoicesInSelectedCurrency.flatMap(invoice=>getPaymentRows(invoice).filter(payment=>matchesPrior(payment.date)));
  const priorFinanceExpenses=financeExpenseRows.filter(expense=>matchesPrior(expense.date||expense.expenseDate||expense.createdAt));
  const cashComparison=compareRecordedKpi(overviewFinancePeriodRange&&cashValueAvailable?livePeriodCashCollected:null,priorFinanceRange&&priorFinancePayments.length?priorFinancePayments.reduce((sum,payment)=>sum+Math.max(0,Number(payment.amount)||0),0):null,priorFinanceLabel,amount=>formatLiveMoney(amount,financeCurrency),'higher-positive');
  const expensesComparison=compareRecordedKpi(overviewFinancePeriodRange&&expensesValueAvailable?livePeriodExpenses:null,priorFinanceRange&&priorFinanceExpenses.length?priorFinanceExpenses.reduce((sum,expense)=>sum+Math.max(0,Number(expense.amount)||0),0):null,priorFinanceLabel,amount=>formatLiveMoney(amount,financeCurrency),'higher-attention');
  const overviewCashMovementMaximum = Math.max(1, ...overviewMoneyMovementRows.map((bucket) => bucket.cashReceived));
  const overviewExpenseMovementMaximum = Math.max(1, ...overviewMoneyMovementRows.map((bucket) => bucket.recordedExpenses));
  const overviewFinanceTrendHasRecords = hasFinancialTrendEvidence(overviewFinanceTrendRows, issuedInvoicesInSelectedCurrency, financeExpenseRows);
  const overviewFinanceChartRows = overviewFinanceTrendHasRecords
    ? overviewFinanceTrendRows
    : [];
  const projectRiskBreakdown: DonutPoint[] = operationalSnapshot.projects === null
    ? []
    : buildProjectDeliveryBreakdown(rawProjectRows).map((item) => ({ label: item.label, value: item.value, tone: item.tone }));
  const orderedActiveDashboardProjects = activeProjectRows.slice().sort((left, right) => {
    const leftDue = dateKey(left.targetEndDate || left.endDate || left.dueDate || left.deadline);
    const rightDue = dateKey(right.targetEndDate || right.endDate || right.dueDate || right.deadline);
    const leftOverdue = isValidDashboardDate(leftDue) && leftDue < currentDayKey;
    const rightOverdue = isValidDashboardDate(rightDue) && rightDue < currentDayKey;
    if (leftOverdue !== rightOverdue) return leftOverdue ? -1 : 1;
    const leftRisk = /risk|delay|blocked|hold|issue/.test(String(left.health || left.status || '').toLowerCase());
    const rightRisk = /risk|delay|blocked|hold|issue/.test(String(right.health || right.status || '').toLowerCase());
    if (leftRisk !== rightRisk) return leftRisk ? -1 : 1;
    if (isValidDashboardDate(leftDue) && isValidDashboardDate(rightDue) && leftDue !== rightDue) return leftDue.localeCompare(rightDue);
    if (isValidDashboardDate(leftDue)) return -1;
    if (isValidDashboardDate(rightDue)) return 1;
    return String(left.name || left.title || '').localeCompare(String(right.name || right.title || ''));
  });
  const activeDashboardProjectFilterCounts = {
    all: orderedActiveDashboardProjects.length,
    creative: orderedActiveDashboardProjects.filter((project) => getDashboardServiceLine(project) === 'creative').length,
    technology: orderedActiveDashboardProjects.filter((project) => getDashboardServiceLine(project) === 'technology').length
  };
  const featuredDashboardProjects = orderedActiveDashboardProjects
    .filter((project) => overviewProjectFilter === 'all' || getDashboardServiceLine(project) === overviewProjectFilter)
    .slice(0, 4);

  // Mobile information order follows the Taskly reference: the strongest real
  // action signal leads, then the smaller summary measures. DOM order follows it.
  const [compactDashboard, setCompactDashboard] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width:599px)').matches);
  useEffect(() => {
    const media = window.matchMedia('(max-width:599px)');
    const update = () => setCompactDashboard(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const dashboardUser = getAdminSession()?.user;
  const dashboardFirstName = String(dashboardUser?.profileDisplayName || '').trim().split(/\s+/)[0];
  const dashboardHour = new Date().getHours();
  const dashboardGreeting = dashboardHour < 12 ? 'Good morning' : dashboardHour < 18 ? 'Good afternoon' : 'Good evening';
  const dashboardDayLabel = new Intl.DateTimeFormat('en-GB', {weekday:'long',day:'numeric',month:'long'}).format(new Date());
  const inboxPriorityCount = canOpenInbox && inboxTriageSummary.state === 'ready' ? inboxTriageSummary.unassignedCount ?? 0 : 0;
  const overviewContext = inboxPriorityCount > 0
    ? dashboardDayLabel + ' · ' + inboxPriorityCount + ' inbound messages need assignment.'
    : dashboardDayLabel + ' · Review your delivery priorities and client commitments.';

  const mobileLeadSignal = compactDashboard && canOpenInbox && inboxTriageSummary.state === 'ready' && (inboxTriageSummary.unassignedCount ?? 0) > 0;
  const inboxGlance = canOpenInbox ? <DashboardGlanceMetric label="Unassigned messages" series={recentKpiSeries<ContactSubmission>(operationalSnapshot.inboxLeads?.filter(m=>m.status!=='closed'&&isInboxUnassigned(m)),m=>m.createdAt)} period="30d · unassigned receipts"
              value={inboxTriageSummary.unassignedCount ?? '—'}
              detail={inboxTriageSummary.state === 'ready' ? inboxTriageSummary.newCount+' new messages' : inboxTriageSummary.state === 'loading' ? 'Loading inquiries' : 'Inbox source unavailable'}
              href="/admin/inbox?view=messages&saved=unassigned" icon={<Users size={16}/>} tone="inbox" emphasized={inboxTriageSummary.state==='ready' && (inboxTriageSummary.unassignedCount ?? 0)>0} /> : null;

  return (
    <AdminPageShell featureSlug="dashboard-module" className="ams-dashboard ams-dashboard-v2">
      <AdminModuleHeader slug="dashboard-header" variant="workspace"
        className="mb-0 ams-dashboard-page-header"
        title={view === 'analytics' ? 'Analytics' : dashboardGreeting + (dashboardFirstName ? ', ' + dashboardFirstName : '')}
        eyebrow={<span className="ams-dashboard-breadcrumb">Kapitech Agency <ChevronRight size={12} aria-hidden="true"/> Dashboard <ChevronRight size={12} aria-hidden="true"/> {view === 'analytics' ? 'Analytics' : 'Overview'}</span>}
        description={view === 'analytics' ? "Financial activity, delivery status and sales demand." : overviewContext}
        actions={(
          <div
            className="ams-dashboard-header-actions flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end"
            data-ams-feature-slug="dashboard-quick-actions"
            aria-label="Dashboard quick actions"
          >
            <div className="ams-dashboard-header-primary-actions" role="group" aria-label="Primary dashboard actions">
            {view === 'overview' ? <>
            {canOpenProjects ? (
              <DashboardControl to={canCreateProject?'/admin/projects?create=1':'/admin/projects'} variant="action" size="standard" icon={<FolderKanban size={14}/>} className="ams-dashboard-header-action ams-dashboard-header-action--project" ariaLabel={canCreateProject?'Create project':'Open projects'} title={canCreateProject?'Create a new project':'Open the Projects workspace'}>{canCreateProject?'New project':'Projects'}</DashboardControl>
            ) : null}
            {canOpenInvoiceRegister ? (
              <DashboardControl to={canCreateInvoice?'/admin/finance?tab=accounts-receivable&action=create-invoice':'/admin/finance?tab=accounts-receivable'} variant={canCreateInvoice?'primary':'action'} size="standard" icon={<ReceiptText size={14}/>} className="ams-dashboard-header-action ams-dashboard-header-action--invoice" ariaLabel={canCreateInvoice?'Create invoice':'Open invoices'} title={canCreateInvoice?'Create a new invoice':'Open the invoice register'} showArrow={false}>{canCreateInvoice?'Create invoice':'Invoices'}</DashboardControl>
            ) : null}
            </> : <>
              {canOpenDashboardRoute('/admin/finance?tab=executive-summary') ? <DashboardControl to="/admin/finance?tab=executive-summary" variant="action" size="standard" icon={<CircleDollarSign size={15}/>}>Finance overview</DashboardControl> : null}
              {canOpenDashboardRoute('/admin/finance?tab=monthly-pnl') ? <DashboardControl to="/admin/finance?tab=monthly-pnl" variant="primary" size="standard" icon={<FileText size={15}/>}>Financial reports</DashboardControl> : canOpenProjects ? <DashboardControl to="/admin/projects?projects=overview" variant="action" size="standard" icon={<FolderKanban size={15}/>}>Projects</DashboardControl> : null}
            </>}
            </div>


          </div>
        )}
      />

      <section className="ams-dashboard-toolbar flex min-w-0 flex-col gap-3 pb-2 xl:flex-row xl:items-center xl:justify-between" data-ams-feature-slug="dashboard-view-and-reporting-controls" aria-label="Dashboard view and reporting controls">
        <AdminWorkspaceTabs
          ariaLabel="Dashboard views"
          className="ams-dashboard-view-tabs-shared"
          activeKey={view}
          items={[
            {key:'overview', label:'Overview', to:'/admin/dashboard'},
            {key:'analytics', label:'Analytics', to:'/admin/dashboard?view=analytics'}
          ]}
        />
              <nav className="ams-dashboard-header-shortcuts flex min-w-0 flex-wrap items-center gap-1.5" data-ams-feature-slug="dashboard-workspace-shortcuts" aria-label="Dashboard workspace shortcuts">
                {[
                  { label: 'Tasks', icon: <CheckCircle2 size={13} aria-hidden="true" />, href: '/admin/tasks' },
                  { label: 'Clients', icon: <Users size={13} aria-hidden="true" />, href: '/admin/clients/all-clients' },
                  { label: 'Documents', icon: <FileText size={13} aria-hidden="true" />, href: '/admin/documents' }
                ].filter((action) => canOpenDashboardRoute(action.href)).map((action) => (
                  <DashboardControl key={action.href} to={action.href} variant="shortcut" size="standard" icon={action.icon} showArrow={false} className="ams-dashboard-header-shortcut" ariaLabel={'Open '+action.label} title={'Open '+action.label}>{action.label}</DashboardControl>
                ))}
              </nav>
        {(canOpenInvoiceRegister || canOpenExpenseRegister) && <DashboardReferenceCurrency state={reference}/>}
      </section>

      {view!=='analytics'&&(dashboardUser?.accessLevel==='Super Admin'||dashboardUser?.financeApprovalOwner===true)&&<div className="ams-dashboard-personal-actions">
        {dashboardUser?.accessLevel==='Super Admin'&&<PersonalOverviewPanel compact/>}
        {dashboardUser?.financeApprovalOwner===true&&<FinanceApprovalCenter/>}
      </div>}
      {isRefreshing && !dashboardOverview.loading && !operationalSnapshot.loading ? (
        <p className="sr-only" role="status" data-ams-feature-slug="dashboard-refreshing-status">
          Refreshing dashboard sources. Previously loaded values remain visible.
        </p>
      ) : null}
      {dashboardOverview.stale ? (
        <p className="rounded-control border border-warning/25 bg-warning/5 px-3 py-2 text-xs text-muted" role="status" data-ams-feature-slug="dashboard-summary-stale">
          The latest dashboard response omitted previously available summary fields. Previously loaded values remain visible and may be stale.
        </p>
      ) : null}
      {refreshNotice ? (
        <div className="rounded-control border border-warning/25 bg-warning/5 px-3 py-2 text-xs text-muted" role="status" data-ams-feature-slug="dashboard-refresh-warning">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
            <p className="min-w-0 flex-1 leading-5">
              {refreshNotice.startsWith('Could not refresh ')
                ? 'Some dashboard data could not be refreshed.'
                : 'Dashboard refresh failed.'}{' '}
              Previously loaded values remain visible; unavailable sources are not treated as zero.
            </p>
            <details className="min-w-0 max-w-full">
              <InfoDisclosureSummary compact>Refresh details</InfoDisclosureSummary>
              <p className="mt-1 max-w-full break-words leading-4">{refreshNotice}</p>
            </details>
          </div>
        </div>
      ) : null}

      {view === 'overview' ? (
        <>
          <section className="ams-dashboard-glance-grid" data-ams-feature-slug="dashboard-operational-glance" aria-label="Agency at a glance">
            {mobileLeadSignal && inboxGlance}
            {canOpenTasks ? <DashboardGlanceMetric label="Due today" series={recentKpiSeries<DashboardWorkTask>(operationalSnapshot.tasks===null?null:activeDashboardTasks,t=>t.dueDate,()=>1,currentDayKey)} period="30d · open task due dates"
              value={tasksDueToday ?? '—'}
              detail={tasksDueToday === null ? (operationalSnapshot.loading ? 'Loading tasks' : 'Task source unavailable') : allTaskOverdueCount > 0 ? allTaskOverdueCount + ' overdue' : 'Tasks with a recorded due date'}
              href="/admin/tasks?taskscope=due" icon={<CalendarDays size={17}/>} tone="finance" /> : null}
            {canOpenTasks ? <DashboardGlanceMetric label="Completed tasks" series={recentKpiSeries<DashboardWorkTask>(operationalSnapshot.tasks===null?null:dashboardWorkTasks.filter(t=>/^(done|complete|completed)$/i.test(t.status.trim())),t=>t.dueDate,()=>1,currentDayKey)} period="30d · done task due dates"
              value={completedTaskCount ?? '—'}
              detail={completedTaskCount === null ? (operationalSnapshot.loading ? 'Loading tasks' : 'Task source unavailable') : dashboardTaskSourceCount === 0 ? 'No tasks recorded' : 'Current task register'}
              href="/admin/tasks?taskscope=completed" icon={<CheckCircle2 size={17}/>} tone="delivery" /> : null}
            {canOpenFinanceOverview && !canOpenTasks ? <DashboardGlanceMetric
              label={canOpenInvoiceRegister ? 'Outstanding receivables' : 'Expenses recorded'}
              series={canOpenInvoiceRegister?recentKpiSeries<any>(outstandingValueAvailable?issuedInvoicesInSelectedCurrency:null,i=>i.issueDate||i.issue_date,i=>getInvoiceOutstanding(i)):expensesValueAvailable?overviewMoneyMovementRows.map(p=>p.recordedExpenses):undefined} period={canOpenInvoiceRegister?"30d · balance by issue date":overviewFinancePeriodLabel}
              value={canOpenInvoiceRegister ? (outstandingValueAvailable && liveOutstanding !== null ? formatLiveMoney(liveOutstanding,financeCurrency) : '—') : (expensesValueAvailable && livePeriodExpenses !== null ? formatLiveMoney(livePeriodExpenses,financeCurrency) : '—')}
              detail={canOpenInvoiceRegister ? (operationalSnapshot.invoices === null ? (operationalSnapshot.loading ? 'Loading invoices' : 'Invoice source unavailable') : outstandingValueAvailable ? 'Open issued invoices' : 'No issued invoice records') : (operationalSnapshot.expenses === null ? (operationalSnapshot.loading ? 'Loading expenses' : 'Expense source unavailable') : expensesValueAvailable ? overviewFinancePeriodLabel : 'No eligible expense records')}
              href={canOpenInvoiceRegister ? '/admin/finance?tab=accounts-receivable' : '/admin/finance?tab=expenses'} icon={canOpenInvoiceRegister?<OutstandingReceivablesIcon size={16}/>:<ExpensesIcon size={16}/>} tone="finance" /> : null}
            {canOpenProjects ? <DashboardGlanceMetric label="Active projects" series={recentKpiSeries<any>(projectSourceAvailable?activeProjectRows:null,p=>p.createdAt||p.created_at)} period="30d · active project creation"
              value={openProjectCount ?? '—'}
              detail={projectSourceAvailable ? 'Creative & IT delivery' : operationalSnapshot.loading ? 'Loading projects' : 'Project source unavailable'}
              href="/admin/projects?projects=all" icon={<FolderKanban size={16}/>} tone="projects" /> : null}
            {!mobileLeadSignal && inboxGlance}
          </section>
          <div className="ams-dashboard-work-layout" data-ams-feature-slug="dashboard-taskly-workspace">
            <section className="ams-dashboard-work-lane ams-dashboard-work-main" aria-label="Daily delivery and actions">
              {canOpenTasks ? (
<section className="min-w-0" data-ams-feature-slug="dashboard-delivery-desk" aria-label="Task delivery queue">
              <AdminPanel headerDivider={false}
                title="Today &amp; priorities"
                description={selectedTaskDueDate === null ? "Open priorities across current projects" : "Open tasks due " + (selectedTaskDueDate ? formatDashboardDate(selectedTaskDueDate) : "on the selected date")}
                className="h-full ams-overview-panel ams-overview-panel--list ams-dashboard-task-queue-panel"
                bodyClassName="ams-dashboard-task-queue-body p-0"
                actions={canOpenTasks ? <div className="ams-dashboard-card-header-actions ams-dashboard-today-controls">
                  <CustomSelect fitMenuWidth aria-label="Filter tasks by due date" value={overviewTaskDate} onChange={(value) => { setOverviewTaskDate(value); if (value === 'custom' && !overviewTaskCustomDate) setOverviewTaskCustomDate(currentDayKey); }} options={[{value:'today',label:'Today'},{value:'yesterday',label:'Yesterday'},{value:'tomorrow',label:'Tomorrow'},{value:'all',label:'All dates'},{value:'custom',label:'Choose date'}]} size="xs" className="ams-dashboard-custom-select" triggerClassName="ams-dashboard-select-trigger" menuClassName="ams-dashboard-dropdown-menu" prefixIcon={<CalendarDays size={14}/>} />
                  <DashboardCardAction to={overviewTaskQueueHref} label="Open Tasks" />
                </div> : null}
              >
                {overviewTaskDate === 'custom' ? <label className="ams-dashboard-task-date-input"><span>Due date</span><input type="date" required value={overviewTaskCustomDate} onChange={(event) => { if (event.target.value) setOverviewTaskCustomDate(event.target.value); }} /></label> : null}
                <div className="ams-dashboard-card-header-actions ams-dashboard-task-filter-toolbar" data-ams-card-filter-strip="true" hidden={operationalSnapshot.tasks !== null && activeDashboardTasks.length === 0}>
                  <DashboardFilterGroup ariaLabel="Task queue filters" value={overviewTaskFilter} onChange={(value)=>setOverviewTaskFilter(value as DashboardTaskFilter)} density="compact" disabled={!canOpenTasks} className="ams-dashboard-task-queue-filter" options={[
                    {value:'action',label:overviewTaskDate === 'all' ? 'Action needed' : 'Due',count:canOpenTasks&&operationalSnapshot.tasks!==null?taskQueueCounts.action:'—'},
                    {value:'review',label:'Review',count:canOpenTasks&&operationalSnapshot.tasks!==null?taskQueueCounts.review:'—'},
                    {value:'overdue',label:'Overdue',count:canOpenTasks&&operationalSnapshot.tasks!==null?taskQueueCounts.overdue:'—'},
                    {value:'blocked',label:'Blocked',count:canOpenTasks&&operationalSnapshot.tasks!==null?taskQueueCounts.blocked:'—'},
                    {value:'unassigned',label:'Unassigned',count:canOpenTasks&&operationalSnapshot.tasks!==null?taskQueueCounts.unassigned:'—'}
                  ]} />
                </div>
                {!canOpenTasks || operationalSnapshot.tasks === null ? (
                  <div className="p-4"><DashboardUnavailable loading={canOpenTasks && operationalSnapshot.loading} title={canOpenTasks && operationalSnapshot.loading ? 'Loading task queue' : 'Task queue unavailable'} description={canOpenTasks && operationalSnapshot.loading ? 'Retrieving current task records from AMS.' : 'The canonical Tasks source is not available to this role or did not return records.'} compact /></div>
                ) : dashboardWorkTasks.length === 0 ? (
                  <div className="ams-v2-empty-task-row px-4 py-4" role="status">
                    <DashboardEmptyState eyebrow="TASK QUEUE" icon={<CheckCircle2 size={17} aria-hidden="true" />} title="No tasks yet" description="Open Tasks to plan your next delivery." />
                  </div>
                ) : activeDashboardTasks.length === 0 ? (
                  <div className="px-4 py-4"><DashboardEmptyState eyebrow="TASK QUEUE" tone="success" icon={<CheckCircle2 size={17} aria-hidden="true" />} title="Queue cleared" description="No open tasks remain in the current register." /></div>
                ) : visibleOverviewTasks.length === 0 ? (
                  <div className="px-4 py-4"><DashboardEmptyState eyebrow="QUEUE FILTER" icon={<CheckCircle2 size={17} aria-hidden="true" />} title={selectedTaskDueDate ? "No matching tasks due on this date" : "No tasks in this queue"} description="Choose another date or queue to inspect different work." /></div>
                ) : (
                  <AdminDataTableShell embedded className="ams-dashboard-task-queue-list ams-compact-dashboard-register"><div className="overflow-x-auto" role="region" aria-label="Today and priorities register" tabIndex={0}><table role="table" className="ams-data-table ams-responsive-register w-full text-left"><thead><tr><th scope="col">Task</th><th scope="col">Project</th><th scope="col">Status</th><th scope="col">Due</th><th scope="col">Priority</th><th scope="col">Assigned</th><th scope="col" className="text-right">Action</th></tr></thead><tbody className="divide-y divide-line">
                    {visibleOverviewTasks.slice(0, 5).map((task) => {
                      const overdue = dashboardTaskIsOverdue(task, currentDayKey);
                      const dueSoon = dashboardTaskIsDueSoon(task, currentDayKey, nextSevenDaysKey);
                      const taskDestination = task.blocked
                        ? '/admin/tasks?taskscope=blocked'
                        : task.status === 'review' || task.status === 'in_review'
                          ? '/admin/tasks?taskscope=review'
                          : overdue || dueSoon
                            ? '/admin/tasks?taskscope=due'
                            : '/admin/tasks';
                      const dueLabel = !task.dueDate
                        ? 'No due date'
                        : overdue
                          ? 'Overdue · ' + formatDashboardDate(task.dueDate)
                          : task.dueDate === currentDayKey
                            ? 'Due today'
                            : dueSoon
                              ? 'Due · ' + formatDashboardDate(task.dueDate)
                              : formatDashboardDate(task.dueDate);
                      return (
                        <tr key={task.id} className="ams-dashboard-task-summary-row">
                          <td data-label="Task"><p className="truncate font-medium text-fg" title={task.title}>{task.title}</p></td>
                          <td data-label="Project"><p className="truncate" title={[task.projectName,task.clientName].filter(Boolean).join(' · ')}>{task.projectName}</p></td>
                          <td data-label="Status"><AdminStatusBadge tone={task.blocked?'danger':!task.assigned?'warning':'neutral'}>{task.blocked?'Blocked':!task.assigned?'Unassigned':dashboardTaskStatusLabel(task.status)}</AdminStatusBadge></td>
                          <td data-label="Due" className={['whitespace-nowrap tabular-nums',overdue?'text-danger':dueSoon?'text-warning':'text-muted'].join(' ')} title={dueLabel}>{dueLabel}</td>
                          <td data-label="Priority" className="whitespace-nowrap"><AdminStatusBadge tone={dashboardTaskPriorityTone(task.priority)==='danger'?'danger':dashboardTaskPriorityTone(task.priority)==='warning'?'warning':dashboardTaskPriorityTone(task.priority)==='info'?'info':'neutral'}>{task.priority.replace(/^./, char => char.toUpperCase())}</AdminStatusBadge></td>
                          <td data-label="Assigned"><p className="truncate" title={task.assigneeLabel}>{task.assigneeLabel}</p></td>
                          <td data-label="Action" className="text-right whitespace-nowrap">{canOpenDashboardRoute(taskDestination) ? <DashboardControl to={taskDestination+ (taskDestination.includes('?')?'&':'?')+'focusTask='+encodeURIComponent(task.id)} variant="icon" size="compact" icon={<ArrowUpRight size={14}/>} showArrow={false} className="ams-dashboard-table-action" ariaLabel={'Open queue for '+task.title} title="Open task queue"/> : '—'}</td>
                        </tr>
                      );
                    })}
                    </tbody></table></div>
                    {taskQueueCounts[overviewTaskFilter] > 5 ? <p className="ams-dashboard-list-footnote px-4 py-2 text-xs text-muted">Showing 5 of {taskQueueCounts[overviewTaskFilter]} matching tasks.</p> : null}
                  </AdminDataTableShell>
                )}
              </AdminPanel>
            </section>
              ) : null}
              {canOpenInbox ? (
                  <section className="min-w-0" data-ams-feature-slug="dashboard-inbox-triage" aria-label="Inbound inquiry triage">
                    <AdminPanel headerDivider={false} title="Inbox triage" description="Incoming requests that need review or assignment" className="ams-overview-panel ams-dashboard-inbox-panel" bodyClassName="p-0" actions={<DashboardCardAction to="/admin/inbox?view=messages" label="Open Inbox" />}>
                    {inboxTriageSummary.state === 'loading' ? (
                      <div className="px-4 pb-4"><DashboardUnavailable loading title="Loading Inbox" description="Retrieving current inbound records." compact /></div>
                    ) : inboxTriageSummary.state === 'unavailable' ? (
                      <div className="px-4 pb-4"><DashboardUnavailable title="Inbox data unavailable" description="Triage counts cannot be confirmed without the Inbox source." compact /></div>
                    ) : (
                      <>
                        <div className="ams-dashboard-inbox-metrics ams-dashboard-inbox-metrics--daily">
                          {[
                            { label: 'New', value: inboxTriageSummary.newCount, href: '/admin/inbox?view=messages&saved=unread' },
                            { label: 'Unassigned', value: inboxTriageSummary.unassignedCount, href: '/admin/inbox?view=messages&saved=unassigned' },
                            { label: 'High priority', value: inboxTriageSummary.highPriorityCount }
                          ].map((metric) => (
                            <div key={metric.label} className="ams-dashboard-inbox-metric min-w-0">
                              {metric.href ? (
                                <Link to={metric.href} aria-label={metric.label + ' messages: ' + metric.value} className="ams-dashboard-inbox-metric-action">
                                  <span className="ams-dashboard-inbox-metric-label">{metric.label}</span>
                                  <strong>{metric.value}<ArrowUpRight size={13} aria-hidden="true" /></strong>
                                </Link>
                              ) : (
                                <div className="ams-dashboard-inbox-metric-action is-static">
                                  <span className="ams-dashboard-inbox-metric-label">{metric.label}</span>
                                  <strong>{metric.value}</strong>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        {inboxTriageSummary.actionable.length ? (
                          <div className="ams-dashboard-inbox-list">
                            {inboxTriageSummary.actionable.slice(0, 2).map((lead) => (
                              <Link key={lead.id} to={'/admin/inbox?view=messages'+(isInboxUnassigned(lead)?'&saved=unassigned':lead.status==='new'?'&saved=unread':'')+'&message='+encodeURIComponent(lead.id)} className="ams-dashboard-inbox-item ams-v2-priority-message">
                                <span className="ams-v2-message-avatar" aria-hidden="true">{(lead.fullName || lead.company || 'M').slice(0,1).toUpperCase()}</span>
                                <span className="ams-v2-action-copy"><strong>{getInboxMessageSubject(lead)}</strong><small>{lead.fullName || lead.company || 'Inbound contact'}{lead.company && lead.fullName ? ' · '+lead.company : ''}</small></span>
                                <span className={['ams-v2-message-status',isInboxUnassigned(lead)?'is-unassigned':''].join(' ')}>{isInboxUnassigned(lead)?'Unassigned':String(lead.status || 'Status unavailable').replace(/-/g,' ')}</span>
                                <ChevronRight size={15} aria-hidden="true"/>
                              </Link>
                            ))}
                          </div>
                        ) : (
                          <div className="px-4 py-3"><DashboardEmptyState eyebrow="INBOX TRIAGE" tone="success" icon={<FileText size={16} aria-hidden="true" />} title="Inbox is clear" description="No inbound records currently need immediate triage." compact /></div>
                        )}
                      </>
                    )}
                    </AdminPanel>
                  </section>
                ) : null}
              {canOpenProjects ? (
<section className="min-w-0" data-ams-feature-slug="dashboard-delivery-commitments" aria-label="Upcoming delivery deadlines">
              <AdminPanel headerDivider={false}
                title="Upcoming deadlines"
                className="h-full ams-overview-panel ams-overview-panel--list ams-dashboard-deadlines-panel"
                bodyClassName="ams-dashboard-deadlines-body p-0"
                actions={canOpenProjects ? (
                  <DashboardCardAction to="/admin/projects?projects=planning-delivery&planningView=milestones" label="Open planning" />
                ) : undefined}
              >
                {operationalSnapshot.projects === null ? (
                  <div className="p-4"><DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading delivery schedule' : 'Delivery schedule unavailable'} description={operationalSnapshot.loading ? 'Retrieving current records from AMS.' : 'Project and milestone records were not returned. Deadlines are not inferred.'} compact /></div>
                ) : rawProjectRows.length === 0 ? (
                  <div className="ams-v2-compact-upcoming px-4 py-4"><DashboardEmptyState eyebrow="DELIVERY TIMELINE" icon={<CalendarDays size={17} aria-hidden="true" />} title="No delivery dates to display" description="No project records. Delivery dates cannot be determined." action={canOpenProjects ? <DashboardCardAction to="/admin/projects?projects=all" label="Open Projects" /> : undefined} /></div>
                ) : (
                  <>
                    <div className="ams-dashboard-deadline-summary" data-ams-feature-slug="dashboard-delivery-horizon-visualization">
                      <div className="ams-dashboard-deadline-summary__header">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted">Overdue and due within 30 days</p>
                          <p className="mt-1 text-xl font-semibold tabular-nums text-fg">{commitmentHorizonTotal}</p>
                        </div>
                        <DashboardControl
                          type="button"
                          variant="action"
                          size="compact"
                          icon={<CalendarDays size={13}/>}
                          showArrow={false}
                          className="ams-dashboard-deadline-custom-trigger"
                          ariaLabel="Filter deadlines by custom date range"
                          ariaExpanded={overviewDeadlineFilter === 'custom'}
                          ariaControls="ams-dashboard-deadline-custom-range"
                          active={overviewDeadlineFilter === 'custom'}
                          onClick={() => setOverviewDeadlineFilter((current) => current === 'custom' ? 'all' : 'custom')}
                        >
                          {overviewDeadlineFilter === 'custom' ? 'Custom dates selected' : 'Custom dates'}
                        </DashboardControl>
                      </div>
                      {commitmentHorizonTotal > 0 ? (
                        <>
                          <div className="ams-dashboard-deadline-horizon-bar" role="img" aria-label={'Delivery deadlines within 30 days: ' + overdueHorizonCount + ' overdue, ' + nextSevenDayCommitmentCount + ' due in 7 days, ' + daysEightToThirtyCommitmentCount + ' due in days 8 to 30.'}>
                            {overdueHorizonCount > 0 ? <span className="ams-dashboard-deadline-horizon-bar__overdue" style={{ width: overdueHorizonCount / commitmentHorizonTotal * 100 + '%' }} aria-hidden="true" /> : null}
                            {nextSevenDayCommitmentCount > 0 ? <span className="ams-dashboard-deadline-horizon-bar__next" style={{ width: nextSevenDayCommitmentCount / commitmentHorizonTotal * 100 + '%' }} aria-hidden="true" /> : null}
                            {daysEightToThirtyCommitmentCount > 0 ? <span className="ams-dashboard-deadline-horizon-bar__later" style={{ width: daysEightToThirtyCommitmentCount / commitmentHorizonTotal * 100 + '%' }} aria-hidden="true" /> : null}
                          </div>
                          <DashboardFilterGroup ariaLabel="Filter deadlines" value={overviewDeadlineFilter} onChange={(value)=>setOverviewDeadlineFilter(value as DashboardDeadlineFilter)} density="metric" layout="grid" className="ams-dashboard-deadline-filter-group" options={[
                            {value:'all',label:'All',metric:commitmentHorizonTotal},
                            {value:'overdue',label:'Overdue',metric:overdueHorizonCount},
                            {value:'next7',label:'Today–7 days',metric:nextSevenDayCommitmentCount},
                            {value:'days8to30',label:'Days 8–30',metric:daysEightToThirtyCommitmentCount}
                          ]} />
                        </>
                      ) : overviewDeadlineFilter !== 'custom' ? (
                        <DashboardEmptyState eyebrow="DELIVERY HORIZON" tone="success" icon={<CalendarDays size={16} aria-hidden="true" />} title="No upcoming commitments" description="No dated open commitments fall within the next 30 days." compact />
                      ) : null}
                      {overviewDeadlineFilter === 'custom' ? (
                        <div id="ams-dashboard-deadline-custom-range" className="ams-dashboard-deadline-date-range" role="group" aria-label="Custom deadline date range">
                          <label className="ams-dashboard-deadline-date">
                            <span>From</span>
                            <input type="date" aria-label="Deadline start date" value={deadlineStartDate} max={deadlineEndDate || undefined} onChange={(event) => setDeadlineStartDate(event.target.value)} />
                          </label>
                          <label className="ams-dashboard-deadline-date">
                            <span>To</span>
                            <input type="date" aria-label="Deadline end date" value={deadlineEndDate} min={deadlineStartDate || undefined} onChange={(event) => setDeadlineEndDate(event.target.value)} />
                          </label>
                          {(deadlineStartDate || deadlineEndDate) ? (
                            <DashboardControl type="button" variant="action" size="compact" icon={<RefreshCw size={12}/>} showArrow={false} className="ams-dashboard-deadline-date-range__clear" onClick={() => { setDeadlineStartDate(''); setDeadlineEndDate(''); }}>Clear dates</DashboardControl>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                    {upcomingCommitments.length === 0 ? (
                      overviewDeadlineFilter === 'custom' ? (
                        <div className="px-4 py-3">
                          <DashboardEmptyState
                            eyebrow="DEADLINE RANGE"
                            icon={<CalendarDays size={16} aria-hidden="true" />}
                            title={isDeadlineCustomRangeUnselected ? 'Choose custom dates' : isDeadlineCustomRangeInvalid ? 'Check the selected dates' : 'No commitments in this date range'}
                            description={isDeadlineCustomRangeUnselected ? 'Choose a start date, an end date, or both to inspect saved delivery dates outside the standard 30-day horizon.' : isDeadlineCustomRangeInvalid ? 'The start date must be on or before the end date.' : 'No saved project or milestone deadlines match the chosen date range.'}
                            compact
                          />
                        </div>
                      ) : commitmentHorizonTotal === 0 ? null : (
                        <div className="px-4 py-3">
                          <DashboardEmptyState
                            eyebrow="DEADLINE FILTER"
                            tone="success"
                            icon={<CalendarDays size={16} aria-hidden="true" />}
                            title={overviewDeadlineFilter === 'overdue' ? 'No overdue commitments' : overviewDeadlineFilter === 'next7' ? 'No near-term deadlines' : overviewDeadlineFilter === 'days8to30' ? 'No commitments in this window' : 'No upcoming commitments'}
                            description={overviewDeadlineFilter === 'overdue' ? 'Nothing in the current delivery window is overdue.' : overviewDeadlineFilter === 'next7' ? 'No open commitments are due today or within the next seven days.' : overviewDeadlineFilter === 'days8to30' ? 'No open commitments fall between days 8 and 30.' : 'No dated commitments fall within the next 30 days.'}
                            compact
                          />
                        </div>
                      )
                    ) : (
                      <div className="ams-dashboard-deadline-list">
                        {upcomingCommitments.slice(0, 4).map((item) => {
                          const overdue = item.dueDate < currentDayKey;
                          const dueTone: DashboardTone = overdue ? 'danger' : item.dueDate === currentDayKey ? 'warning' : 'info';
                          const projectHref = item.projectHref;
                          const projectRouteAvailable = Boolean(projectHref && canOpenProjects && canOpenDashboardRoute(projectHref));
                          return (
                            <article key={item.id} className="flex min-w-0 items-start gap-3 px-4 py-3">
                              <span className={['mt-1 h-2.5 w-2.5 shrink-0 rounded-full', dueTone === 'danger' ? 'bg-danger' : dueTone === 'warning' ? 'bg-warning' : 'bg-info'].join(' ')} aria-hidden="true" />
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-xs font-semibold text-fg">{item.projectName}</p>
                                <p className="mt-0.5 break-words text-[10px] text-muted">{item.title} · {item.kind}</p>
                                <p className="mt-1 text-[10px] text-muted">{item.owner}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className={['text-[10px] tabular-nums', overdue ? 'font-semibold text-danger' : 'text-muted'].join(' ')}>{formatDashboardDate(item.dueDate)}</p>
                                {projectRouteAvailable && projectHref ? <DashboardControl to={projectHref} variant="action" size="compact" showArrow className="ams-dashboard-record-action mt-1">Open</DashboardControl> : null}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </AdminPanel>
            </section>
              ) : null}
            </section>
            <aside className="ams-dashboard-work-lane ams-dashboard-work-context" aria-label="Delivery and operational context">
<section className="ams-dashboard-attention-section min-w-0" data-ams-feature-slug="dashboard-attention-center" aria-label="Needs attention">
              <AdminPanel headerDivider={false}
                title="Needs attention"
                description="Source-reported delivery and finance exceptions"
                className="h-full flex flex-col ams-overview-panel ams-overview-panel--attention ams-dashboard-attention-panel"
                bodyClassName="p-0"
                actions={dashboardOverview.attentionItemsDataAvailable && attentionSeveritySummary.total > 0 ? (
                  <div className="ams-dashboard-attention-header-actions">
                    {attentionSeveritySummary.total > 0 ? (
                      <div className="ams-dashboard-attention-counts">
                        {attentionSeveritySummary.urgent > 0 ? <span className="rounded-badge border border-danger/25 bg-danger/10 px-2 py-1 text-[10px] font-medium text-danger">{attentionSeveritySummary.urgent} urgent</span> : null}
                        {attentionSeveritySummary.attention > 0 ? <span className="rounded-badge border border-warning/25 bg-warning/10 px-2 py-1 text-[10px] font-medium text-warning">{attentionSeveritySummary.attention} attention</span> : null}
                      </div>
                    ) : null}
                    <CustomSelect fitMenuWidth aria-label="Filter attention by severity" value={attentionSeverityFilter} onChange={(value) => setAttentionSeverityFilter(value as DashboardAttentionSeverityFilter)} options={[{ value: 'all', label: 'All levels' }, { value: 'urgent', label: 'Urgent' }, { value: 'attention', label: 'Attention' }, { value: 'info', label: 'Info' }]} size="xs" className="ams-dashboard-custom-select ams-dashboard-attention-header-filter" triggerClassName="ams-dashboard-select-trigger" menuClassName="ams-dashboard-dropdown-menu" />
                  </div>
                ) : undefined}
              >
                <div className="ams-dashboard-attention-list" data-ams-feature-slug="dashboard-priority-exceptions" aria-label="Priority exceptions">
                  {!dashboardOverview.attentionItemsDataAvailable ? (
                    <div className="p-3 sm:p-4" role="status">
                      <DashboardUnavailable loading={dashboardOverview.loading} title={dashboardOverview.loading ? 'Loading cross-module exceptions' : 'Exception data unavailable'} description="Unconfirmed sources are kept separate from a clean-state result." compact />
                    </div>
                  ) : overviewAttentionItems.length === 0 ? (
                    <div className="p-3 sm:p-4">
                      <DashboardEmptyState
                        eyebrow="OPERATIONS CLEAR"
                        tone="success"
                        icon={<CheckCircle2 size={17} aria-hidden="true" />}
                        title="No active exceptions"
                        description="No delivery or financial exceptions reported. Inbox triage is separate."
                        compact
                      />
                    </div>
                  ) : filteredOverviewAttentionItems.length === 0 ? (
                    <div className="ams-dashboard-attention-filter-empty px-4 py-3">
                      <DashboardEmptyState
                        eyebrow="ATTENTION FILTER"
                        icon={<Filter size={16} aria-hidden="true" />}
                        title="No exceptions match this severity"
                        description="Choose another severity or show all exception levels."
                        compact
                        action={<DashboardControl type="button" variant="action" size="compact" icon={<RefreshCw size={13}/>} showArrow={false} className="ams-dashboard-card-action" onClick={() => setAttentionSeverityFilter('all')}>Show all levels</DashboardControl>}
                      />
                    </div>
                  ) : (
                    <div className="ams-dashboard-attention-list__rows">
                      {filteredOverviewAttentionItems.slice(0, 4).map((item, index) => {
                        const severity = String(item.severity || 'info').toLowerCase();
                        const tone: DashboardTone = severity === 'danger' || severity === 'critical' ? 'danger' : severity === 'warning' ? 'warning' : 'info';
                        const category = String(item.category || 'Operations');
                        const knownDestinationCandidates: Record<string, string[]> = {
                          att_invoices_overdue: ['/admin/finance?tab=accounts-receivable'],
                          att_projects_risk: ['/admin/projects?projects=all', '/admin/projects?projects=planning-delivery', '/admin/projects?projects=sprint'],
                          att_projects_health_unassessed: ['/admin/projects?projects=all', '/admin/projects?projects=planning-delivery'],
                          att_tasks_overdue: ['/admin/tasks?taskscope=due', '/admin/projects?projects=planning-delivery', '/admin/projects?projects=sprint'],
                          att_leads_new: ['/admin/inbox?view=messages']
                        };
                        const candidates = knownDestinationCandidates[String(item.id || '')] || [String(item.linkUrl || '')];
                        const safeDestination = candidates.find((candidate) => candidate.startsWith('/admin/') && canOpenDashboardRoute(candidate)) || null;
                        const severityLabel = tone === 'danger' ? 'Urgent' : tone === 'warning' ? 'Attention' : 'Info';
                        return (
                          <article key={String(item.id || category + '-' + item.title || index)} className="ams-dashboard-attention-item flex min-w-0 items-start gap-3 px-4 py-3">
                            <span className={['ams-dashboard-attention-item__marker', tone === 'danger' ? 'is-urgent' : tone === 'warning' ? 'is-warning' : 'is-info'].join(' ')} aria-hidden="true" />
                            <div className="ams-dashboard-attention-item__body min-w-0 flex-1">
                              <div className="ams-dashboard-attention-item__heading flex flex-wrap items-center gap-2">
                                <p className="break-words text-xs font-semibold text-fg">{item.title || 'Attention item'}</p>
                                <span className={['rounded-badge border px-2 py-0.5 text-[10px] font-medium', toneClasses[tone]].join(' ')}>{severityLabel}</span>
                              </div>
                              {item.description ? <p className="ams-dashboard-attention-item__description mt-1 line-clamp-2 break-words text-[11px] leading-4 text-muted">{item.description}</p> : null}
                              {safeDestination ? <DashboardControl to={safeDestination} variant="action" size="compact" showArrow className="ams-dashboard-attention-item__action">{category === 'Finance' ? 'Receivables' : category === 'Delivery' ? 'Delivery' : category === 'Sales' ? 'Inbox' : 'Review'}</DashboardControl> : null}
                            </div>
                          </article>
                        );
                      })}
                      {filteredOverviewAttentionItems.length > 4 ? <p className="ams-dashboard-attention-list__footnote px-4 py-2 text-[10px] text-muted">Showing 4 of {filteredOverviewAttentionItems.length} matching exceptions.</p> : null}
                    </div>
                  )}
                </div>


              </AdminPanel>
            </section>
              {canOpenTasks ? <section className="min-w-0" data-ams-feature-slug="dashboard-v2-work-progress">
                <AdminPanel headerDivider={false} title="Work progress" description="Current task register" className="ams-overview-panel" actions={<DashboardCardAction to="/admin/tasks" label="View Tasks" />} bodyClassName="px-4 pb-4">
                  {dashboardTaskSourceCount === null ? (
                    <DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading task progress' : 'Task progress unavailable'} description="Current task records are required to calculate progress." compact />
                  ) : dashboardTaskSourceCount === 0 ? (
                    <DashboardEmptyState eyebrow="WORK PROGRESS" icon={<CheckCircle2 size={17}/>} title="No task records yet" description="Work progress appears when tasks are recorded." compact />
                  ) : (
                    <div className="ams-dashboard-work-progress-presentation">
                      <div className="ams-v2-progress-total"><strong>{completedTaskCount ?? '—'}</strong><span>of {dashboardTaskSourceCount} completed</span></div>
                      <div className="ams-dashboard-task-state-track" role="img" aria-label={(completedTaskCount ?? 0) + ' completed, ' + activeDashboardTasks.length + ' open, ' + (otherClosedTaskCount ?? 0) + ' other closed, out of ' + dashboardTaskSourceCount + ' task records'}>
                        <span className="is-complete" style={{width:((completedTaskCount ?? 0)/dashboardTaskSourceCount*100)+'%'}}/>
                        <span className="is-open" style={{width:(activeDashboardTasks.length/dashboardTaskSourceCount*100)+'%'}}/>
                        <span className="is-closed" style={{width:((otherClosedTaskCount ?? 0)/dashboardTaskSourceCount*100)+'%'}}/>
                      </div>
                      <div className="ams-dashboard-task-state-legend">
                        <div><span><i className="is-complete"/>Completed</span><b>{completedTaskCount ?? '—'}</b></div>
                        <div><span><i className="is-open"/>Open</span><b>{activeDashboardTasks.length}</b></div>
                        {(otherClosedTaskCount ?? 0) > 0 ? <div><span><i className="is-closed"/>Other closed</span><b>{otherClosedTaskCount}</b></div> : null}
                      </div>
                    </div>
                  )}
                </AdminPanel>
              </section> : null}
              {canOpenProjects ? (
              <section className="ams-dashboard-project-progress-section min-w-0" data-ams-feature-slug="dashboard-project-progress" aria-label="Projects in progress">
                <AdminPanel headerDivider={false}
                  title="Projects in progress"
                  className="ams-overview-panel ams-overview-panel--list ams-dashboard-project-progress-panel"
                  bodyClassName="p-0"
                  actions={<DashboardCardAction to="/admin/projects?projects=all" label="Project registry" />}
                >
                  <div className="ams-project-progress-header-actions" data-ams-card-filter-strip="true" data-ams-feature-slug="dashboard-project-filters" aria-label="Project delivery filters" hidden={operationalSnapshot.projects !== null && activeProjectRows.length === 0}>
                    <DashboardFilterGroup ariaLabel="Filter projects by service line" value={overviewProjectFilter} onChange={(value)=>setOverviewProjectFilter(value as DashboardProjectFilter)} density="compact" className="ams-dashboard-project-service-filter ams-dashboard-segmented-filter" options={[
                        {value:'all',label:'All',count:operationalSnapshot.projects === null ? '—' : activeDashboardProjectFilterCounts.all},
                        {value:'creative',label:'Creative',count:operationalSnapshot.projects === null ? '—' : activeDashboardProjectFilterCounts.creative},
                        {value:'technology',label:'IT',count:operationalSnapshot.projects === null ? '—' : activeDashboardProjectFilterCounts.technology}
                      ]} />
                  </div>
                  {operationalSnapshot.projects === null ? (
                    <div className="p-4"><DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading project progress' : 'Project progress unavailable'} description={operationalSnapshot.loading ? 'Retrieving current records from AMS.' : 'The Projects source did not return current records.'} compact /></div>
                  ) : activeProjectRows.length === 0 ? (
                    <div className="px-4 pb-4"><DashboardEmptyState eyebrow="PROJECT DELIVERY" icon={<FolderKanban size={17}/>} title="No active projects yet" description="Creative and IT delivery progress will appear here when projects are active." compact /></div>
                  ) : featuredDashboardProjects.length === 0 ? (
                    <div className="px-4 py-4"><DashboardEmptyState eyebrow="PROJECT DELIVERY" icon={<FolderKanban size={17} aria-hidden="true" />} title={activeProjectRows.length === 0 ? 'No active projects yet' : 'No projects match this filter'} description={activeProjectRows.length === 0 ? 'Projects in progress appear here.' : 'Try All or choose the other service line to see matching projects.'} compact /></div>
                  ) : (
                    <div className="ams-dashboard-project-delivery-list">
                      {featuredDashboardProjects.map((project) => {
                        const due = dateKey(project.targetEndDate || project.endDate || project.dueDate || project.deadline);
                        const overdue = isValidDashboardDate(due) && due < currentDayKey;
                        const statusText = String(project.status || project.health || 'Status not set');
                        const progress = getDashboardSavedProgress(project);
                        const projectHref = getDashboardProjectHref(project);
                        const projectRouteAvailable = Boolean(projectHref && canOpenDashboardRoute(projectHref));
                        return (
                          <article key={String(project.id || project.slug || project.name)} className="space-y-2.5 px-4 py-3.5 sm:px-5">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <div className="min-w-0">
                                {projectRouteAvailable && projectHref ? (
                                  <Link to={projectHref} className="break-words text-xs font-semibold text-fg hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{project.name || project.title || 'Untitled project'} <ArrowUpRight size={11} className="inline" aria-hidden="true" /></Link>
                                ) : (
                                  <p className="break-words text-xs font-semibold text-fg">{project.name || project.title || 'Untitled project'}</p>
                                )}
                                <p className="mt-1 break-words text-[11px] text-muted">{resolveDashboardClientName(project.clientId||project.client_id,clientDirectoryById,project.clientName,project.clientCompany,project.client) || (project.clientId||project.client_id?'Linked client · name unavailable':'Client not linked')}</p>
                              </div>
                              <span className={['shrink-0 rounded-badge border px-2 py-1 text-[10px] font-medium', toneClasses[overdue ? 'danger' : /risk|delay|blocked|hold|issue/i.test(statusText) ? 'warning' : 'info']].join(' ')}>{statusText.replace(/[_-]+/g, ' ').replace(/^./, char => char.toUpperCase())}</span>
                            </div>
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="min-w-0 flex-1">
                                {progress !== null ? (
                                  <>
                                    <div className="mb-1.5 flex items-center justify-between gap-3 text-[10px] text-muted">
                                      <span>Saved progress</span><span className="font-semibold tabular-nums text-fg">{progress}%</span>
                                    </div>
                                    <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={String(project.name || project.title || 'Project') + ' saved progress: ' + progress + ' percent'}>
                                      <div className="h-full rounded-full bg-accent" style={{ width: progress + '%' }} />
                                    </div>
                                  </>
                                ) : (
                                  <p className="text-[10px] leading-4 text-muted">Progress not recorded</p>
                                )}
                              </div>
                              <div className="shrink-0 text-right">
                                <p className={['text-[10px] tabular-nums', overdue ? 'font-semibold text-danger' : 'text-muted'].join(' ')}>{due && isValidDashboardDate(due) ? formatDashboardDate(due) : 'No target date'}</p>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </AdminPanel>
              </section>
            ) : null}
          {canOpenProjects ? (
              <section
                className="min-w-0"
                data-ams-feature-slug="dashboard-project-portfolio"
                aria-label="Project portfolio"
              >
                <AdminPanel headerDivider={false}
                  title="Project portfolio insights"
                  className="ams-overview-panel ams-overview-panel--projects ams-dashboard-projects-panel"
                  bodyClassName="ams-dashboard-projects-body p-4 sm:p-5"
                  actions={(
                    <DashboardCardAction to="/admin/projects?projects=all" label="Open Projects" />
                  )}
                >
                  {operationalSnapshot.projects === null ? (
                    <DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading project portfolio' : 'Project portfolio unavailable'} description={operationalSnapshot.loading ? 'Retrieving current records from AMS.' : 'The canonical Projects source did not return current records.'} compact />
                  ) : rawProjectRows.length === 0 ? (
                    <DashboardEmptyState eyebrow="PROJECT PORTFOLIO" icon={<FolderKanban size={17} aria-hidden="true" />} title="No project records yet" description="Portfolio and service-line metrics appear when projects are recorded." compact />
                  ) : (
                    <div className="ams-project-portfolio-body space-y-4">
                      <div className="ams-project-summary-grid grid grid-cols-3 gap-2" aria-label="Current project portfolio metrics">
                        <div className="ams-project-summary-item" data-ams-feature-slug="dashboard-active-project-count">
                          <span className="ams-project-summary-item__icon" aria-hidden="true"><FolderKanban size={14} /></span>
                          <p>Active</p>
                          <strong>{activeProjectRows.length}</strong>
                        </div>
                        <div className="ams-project-summary-item ams-project-summary-item--danger" data-ams-feature-slug="dashboard-overdue-commitment-count">
                          <span className="ams-project-summary-item__icon" aria-hidden="true"><AlertTriangle size={14} /></span>
                          <p>Overdue</p>
                          <strong>{overdueCommitmentCount ?? '—'}</strong>
                        </div>
                        <div className="ams-project-summary-item ams-project-summary-item--tasks" data-ams-feature-slug="dashboard-open-task-count">
                          <span className="ams-project-summary-item__icon" aria-hidden="true"><CheckCircle2 size={14} /></span>
                          <p>Open tasks</p>
                          <strong>{activeTaskCount ?? '—'}</strong>
                        </div>
                      </div>

                      <section className="ams-dashboard-next-commitment" aria-label="Next delivery commitment">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-muted">Next delivery commitment</p>
                          {nextPortfolioCommitment ? <>
                            <p className="mt-1 break-words text-xs font-semibold text-fg">{nextPortfolioCommitment.projectName} · {nextPortfolioCommitment.title}</p>
                            <p className="mt-1 text-[11px] text-muted">{formatDashboardDate(nextPortfolioCommitment.dueDate)} · {nextPortfolioCommitment.owner}</p>
                          </> : <p className="mt-1 text-[11px] text-muted">No upcoming dated open commitment.</p>}
                        </div>
                        {nextPortfolioCommitment?.projectHref && canOpenDashboardRoute(nextPortfolioCommitment.projectHref) ? <DashboardControl to={nextPortfolioCommitment.projectHref} variant="action" size="compact" className="ams-dashboard-card-action">Open project</DashboardControl> : null}
                      </section>
                      {activeProjectRows.length === 0 ? (
                        <DashboardEmptyState eyebrow="PROJECT PORTFOLIO" icon={<FolderKanban size={17} aria-hidden="true" />} title="No active project distribution" description="Portfolio risk and workload visuals appear when active projects are available." compact />
                      ) : (
                        <>
                          <section className="ams-project-risk-section">
                            <div className="ams-project-risk-section__heading">
                              <h3>Portfolio signals</h3>
                              <span>Recorded risk flags and deadlines</span>
                            </div>
                            <div className="ams-project-risk-layout grid min-w-0 gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
                            {projectRiskBreakdown.reduce((sum, item) => sum + item.value, 0) > 0 ? (
                              <DonutChart data={projectRiskBreakdown} ariaLabel="Active projects grouped by saved risk and deadline signals" showLegend={false} centerLabel="Active" presentation="maven" />
                            ) : (
                              <div className="min-w-0"><DashboardEmptyState eyebrow="RISK DISTRIBUTION" icon={<FolderKanban size={17} aria-hidden="true" />} title="No risk signals to chart" description="No saved risk or deadline signals are available for these projects." compact /></div>
                            )}
                            <div className="min-w-0 space-y-2">
                              {projectRiskBreakdown.map((item) => {
                                const toneClass = item.tone === 'danger' ? 'bg-danger' : item.tone === 'warning' ? 'bg-warning' : 'bg-success';
                                return (
                                  <div key={item.label} className="ams-project-risk-row flex items-center justify-between gap-3 py-1.5">
                                    <span className="flex min-w-0 items-center gap-2 text-[11px] text-muted">
                                      <span className={['h-2 w-2 shrink-0 rounded-full', toneClass].join(' ')} aria-hidden="true" />
                                      <span className="break-words">{item.label}</span>
                                    </span>
                                    <span className="shrink-0 text-xs font-semibold tabular-nums text-fg">{item.value}</span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </section>

                        <section className="ams-project-workload pt-3">
                            <div className="ams-project-workload__heading mb-3 flex flex-wrap items-baseline justify-between gap-2">
                              <h3 className="text-xs font-semibold text-fg">Creative & IT workload</h3>
                              <span>Open tasks by service line</span>

                            </div>
                            <div className="ams-project-workload__rows space-y-3">
                              {serviceLineSummaries.map((line) => (
                                <div key={line.key} className="ams-project-workstream min-w-0 space-y-1.5" data-ams-feature-slug={'dashboard-workstream-open-task-load-' + line.key}>
                                  <div className="flex items-baseline justify-between gap-3">
                                    <span className="min-w-0 text-xs font-medium text-fg">{line.label}</span>
                                    <span className="shrink-0 text-[10px] tabular-nums text-muted">{line.projectCount} {line.projectCount === 1 ? 'project' : 'projects'}{canOpenTasks && operationalSnapshot.tasks !== null ? ' · ' + line.openTaskCount + (line.openTaskCount === 1 ? ' open task' : ' open tasks') : ''}</span>
                                  </div>
                                  {canOpenTasks && operationalSnapshot.tasks !== null ? (
                                    <div className="h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={'Open task load for ' + line.label + ': ' + line.openTaskCount + ' tasks.'}>
                                      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: (workstreamOpenTaskMaximum > 0 ? line.openTaskCount / workstreamOpenTaskMaximum * 100 : 0) + '%' }} />
                                    </div>
                                  ) : (
                                    <p className="text-[10px] text-muted" role="status">Task queue unavailable for this role or source.</p>
                                  )}
                                </div>
                              ))}
                            </div>
                        </section>
                        </>
                      )}
                    </div>
                  )}
                </AdminPanel>
              </section>
            ) : null}
            </aside>
          </div>
          {canOpenFinanceOverview ? (
              <section
                className="min-w-0 ams-dashboard-overview-finance-wide"
                data-ams-feature-slug="dashboard-finance-overview"
                aria-label="Finance overview"
              >
                <AdminPanel headerDivider={false}
                  title="Finance"
                  className="h-full ams-overview-panel ams-overview-panel--finance ams-dashboard-finance-panel"
                  bodyClassName="ams-dashboard-finance-body p-4 sm:p-5"
                  actions={(
                    <div className="ams-dashboard-card-header-actions ams-dashboard-finance-header-actions">
                      <div className="ams-card-period-controls" data-ams-feature-slug="dashboard-finance-period-controls">
                        <DashboardCalendarPeriodFilter caption="Period" ariaLabel="Finance reporting period" mode={overviewFinancePeriodMode} value={overviewFinancePeriodValue} periodLabel={overviewFinancePeriodLabel} options={overviewFinancePeriodOptions} onModeChange={(mode, value) => { setOverviewFinancePeriodMode(mode); setOverviewFinancePeriodValue(value); }} onValueChange={setOverviewFinancePeriodValue} />
                      </div>
                      <DashboardCardAction to={canOpenInvoiceRegister?'/admin/finance?tab=accounts-receivable':'/admin/finance?tab=expenses'} label="Open Finance" />
                    </div>
                  )}
                >
                        <div className="ams-finance-primary-grid ams-finance-review-grid grid min-w-0 gap-4">
                    <div className="ams-finance-primary-metric ams-finance-summary min-w-0">
                      <div className="ams-finance-summary__metrics">
                        <div className="ams-finance-summary__metric">
                          <div className="ams-finance-primary-metric__label">
                            <span className="ams-finance-summary__icon" aria-hidden="true">{canOpenInvoiceRegister?<OutstandingReceivablesIcon size={16}/>:<ExpensesIcon size={16}/>}</span>
                            <p>{canOpenInvoiceRegister ? 'Outstanding receivables' : 'Expenses recorded'}</p>
                          </div>
                          <p className="ams-finance-primary-metric__value" title={canOpenInvoiceRegister ? outstandingValueAvailable && liveOutstanding !== null ? formatTooltipMoney(liveOutstanding, financeCurrency) : undefined : expensesValueAvailable && livePeriodExpenses !== null ? formatTooltipMoney(livePeriodExpenses, financeCurrency) : undefined}>
                            {canOpenInvoiceRegister
                              ? outstandingValueAvailable && liveOutstanding !== null ? formatLiveMoney(liveOutstanding, financeCurrency) : '—'
                              : expensesValueAvailable && livePeriodExpenses !== null ? formatLiveMoney(livePeriodExpenses, financeCurrency) : '—'}
                          </p>
                          <p className="ams-finance-primary-metric__context ams-finance-receivables__context" role="status">
                            {canOpenInvoiceRegister
                              ? operationalSnapshot.invoices === null
                                ? operationalSnapshot.loading ? 'Loading invoice records…' : 'Invoice source unavailable.'
                                : outstandingValueAvailable
                                  ? 'Open issued invoices · current balance'
                                  : 'No issued invoice records'
                              : operationalSnapshot.expenses === null
                                ? operationalSnapshot.loading ? 'Loading expense records…' : 'Expense source unavailable.'
                                : expensesValueAvailable
                                  ? 'Eligible expenses · selected period'
                                  : 'No eligible expense records are available to confirm a selected-period total.'}
                          </p>
                        </div>
                        {canOpenInvoiceRegister && (
                          <div className="ams-finance-summary__metric ams-dashboard-finance-quick-context">
                            <div className="ams-finance-primary-metric__label"><span className="ams-finance-summary__icon" aria-hidden="true"><CircleDollarSign size={16} /></span><p>Cash received · period</p></div>
                            <p className="ams-finance-primary-metric__value" title={cashValueAvailable && livePeriodCashCollected !== null ? formatTooltipMoney(livePeriodCashCollected, financeCurrency) : undefined}>{cashValueAvailable && livePeriodCashCollected !== null ? formatLiveMoney(livePeriodCashCollected, financeCurrency) : '—'}</p>
                            <p className="ams-finance-primary-metric__context" role="status">{operationalSnapshot.invoices === null
                              ? operationalSnapshot.loading ? 'Loading invoice records…' : 'Invoice source unavailable.'
                              : cashValueAvailable ? 'Receipts · selected period' : 'No issued invoice records'}</p>
                          </div>
                        )}
                      </div>
                      {canOpenInvoiceRegister && dashboardOverview.attentionItemsDataAvailable && dashboardOverview.attentionItems?.find(item => item.id === 'att_invoices_overdue') ? <DashboardControl to="/admin/finance?tab=accounts-receivable" variant="action" size="compact" showArrow className="ams-dashboard-record-action ams-finance-overdue-link">Review overdue invoices</DashboardControl> : null}
                      <div data-ams-feature-slug="dashboard-finance-control" className="ams-finance-control-links flex flex-wrap gap-2">
                        {canOpenInvoiceRegister ? <DashboardControl to="/admin/finance?tab=accounts-receivable" variant="action" size="compact" icon={<ReceivablesIcon size={13}/>} className="ams-dashboard-card-action" showArrow={false}>Receivables</DashboardControl> : null}
                        {canOpenExpenseRegister ? <DashboardControl to="/admin/finance?tab=expenses" variant="action" size="compact" icon={<ExpensesIcon size={13}/>} className="ams-dashboard-card-action" showArrow={false}>Expenses</DashboardControl> : null}
                      </div>
                    </div>

                    <div className="ams-finance-trend-region ams-dashboard-finance-trend-region min-w-0" data-ams-feature-slug="dashboard-finance-trend">
                      <div className="ams-finance-trend-heading mb-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-xs font-semibold text-fg">Invoices vs expenses</h3>
                          <p className="ams-finance-trend-description mt-1 text-[10px] leading-4 text-muted">Issued invoices by invoice date · expenses by record date</p>
                        </div>

                      </div>
                      {operationalSnapshot.invoices === null || operationalSnapshot.expenses === null ? (
                        <div className="ams-finance-chart-stage is-empty is-unavailable">
                          <DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading financial movement' : 'Financial movement unavailable'} description={operationalSnapshot.loading ? 'Retrieving current records from AMS.' : 'Invoice and expense sources are not both available to this role or service.'} compact />
                        </div>
                      ) : (
                        <div className={['ams-finance-chart-stage', overviewFinanceTrendHasRecords ? '' : 'is-empty'].filter(Boolean).join(' ')}>
                          {overviewFinanceTrendHasRecords ? <TrendChart
                            data={overviewFinanceChartRows}
                            primaryLabel="Issued invoices"
                            secondaryLabel="Recorded expenses"
                            tertiaryLabel=""
                            primaryFormat={(value) => formatTooltipMoney(value, financeCurrency)}
                            axisFormat={(value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: financeCurrency, notation: 'compact', maximumFractionDigits: 1 }).format(value)}
                            presentation="maven"
                            ariaLabel={'Issued-invoice totals by invoice date and eligible expenses by recorded date. Scope: ' + describeFinancialTrendScope(overviewFinanceChartRows, Boolean(overviewFinancePeriodRange), overviewFinancePeriodLabel) + '. This comparison is not posted profit or cash flow.'}
                          /> : (
                            <div className="ams-finance-chart-empty-state">
                              <DashboardEmptyState eyebrow="FINANCIAL MOVEMENT" icon={<CircleDollarSign size={17} aria-hidden="true" />} title="No eligible financial records" description="No eligible dated financial values in this period." compact />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {(canOpenInvoiceRegister || canOpenExpenseRegister || canOpenQuotationRegister) ? (
                    <details className="ams-dashboard-finance-details">
                      <InfoDisclosureSummary>Cash, expenses &amp; quotation follow-up</InfoDisclosureSummary>
                  {(canOpenInvoiceRegister || canOpenExpenseRegister) ? (
                    <section className="ams-finance-movement" data-ams-feature-slug="dashboard-finance-movement" aria-label="Money movement">
                      <div className="ams-finance-movement__heading">
                        <div className="ams-finance-movement__title-group">
                          <h3>Cash &amp; expense movement</h3>
                          <p>Recorded receipts and eligible expenses by period bucket.</p>
                        </div>

                      </div>
                      <div className={['ams-finance-movement__grid', canOpenInvoiceRegister && canOpenExpenseRegister ? 'is-balanced' : 'is-single'].join(' ')}>
                        {canOpenInvoiceRegister ? (
                          <div className="ams-finance-movement-card ams-finance-movement-card--cash" data-ams-feature-slug="dashboard-cash-received" aria-label="Cash received">
                            <div className="ams-finance-movement-card__copy min-w-0">
                              <div className="ams-finance-movement-card__label">
                                <p className="text-[11px] font-medium text-muted">Cash received</p>
                                <span className="ams-finance-movement-card__icon" aria-hidden="true"><CircleDollarSign size={13} /></span>
                              </div>
                              <p className="ams-finance-movement-card__value mt-1.5 break-words text-base font-semibold tabular-nums text-fg" title={cashValueAvailable && livePeriodCashCollected !== null ? formatTooltipMoney(livePeriodCashCollected, financeCurrency) : undefined}>{cashValueAvailable && livePeriodCashCollected !== null ? formatLiveMoney(livePeriodCashCollected, financeCurrency) : '—'}</p>
                              <p className="ams-finance-movement-card__context">Receipts recorded in this period</p><KpiComparisonLabel value={cashComparison}/>

                            </div>
                            <div className="ams-finance-movement-card__chart">
                              {cashValueAvailable && overviewMoneyMovementRows.length ? (
                                <>
                                  <div className="ams-money-movement-sparkline ams-money-movement-sparkline--cash" role="img" aria-label={'Cash received by period bucket: ' + overviewMoneyMovementRows.map((bucket) => bucket.label + ' ' + formatTooltipMoney(bucket.cashReceived, financeCurrency)).join(', ')}>
                                    {overviewMoneyMovementRows.map((bucket) => {
                                      const barHeight = bucket.cashReceived > 0 ? Math.max(5, bucket.cashReceived / overviewCashMovementMaximum * 100) : 0;
                                      return <span key={bucket.startDate} className="ams-money-movement-sparkbar" style={{ height: barHeight + '%' }} title={bucket.label + ': ' + formatTooltipMoney(bucket.cashReceived, financeCurrency)} />;
                                    })}
                                  </div>
                                  <div className="ams-finance-movement-card__axis-labels mt-2 flex items-center justify-between gap-2 text-[10px] text-muted"><span>{overviewMoneyMovementRows[0].label}</span><span>{overviewMoneyMovementRows[overviewMoneyMovementRows.length - 1].label}</span></div>
                                </>
                              ) : (
                                <div className="ams-finance-movement-card__empty">
                                  {operationalSnapshot.invoices === null ? <DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading invoice records' : 'Invoice source unavailable.'} description={operationalSnapshot.loading ? 'Retrieving invoice records from AMS.' : 'The invoice source did not return records.'} compact /> : <DashboardEmptyState eyebrow="CASH RECEIVED" icon={<CircleDollarSign size={17} aria-hidden="true" />} title={cashValueAvailable ? 'Period trend unavailable.' : 'No issued invoice records'} description={cashValueAvailable ? 'No eligible dated values are available for this trend.' : 'No issued invoice records are available for this currency.'} compact />}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : null}
                        {canOpenExpenseRegister ? (
                          <div className="ams-finance-movement-card ams-finance-movement-card--expenses" data-ams-feature-slug="dashboard-expenses-recorded" aria-label="Expenses recorded">
                            <div className="ams-finance-movement-card__copy min-w-0">
                              <div className="ams-finance-movement-card__label">
                                <p className="text-[11px] font-medium text-muted">Expenses recorded</p>
                                <span className="ams-finance-movement-card__icon" aria-hidden="true"><ExpensesIcon size={13} /></span>
                              </div>
                              <p className="ams-finance-movement-card__value mt-1.5 break-words text-base font-semibold tabular-nums text-fg" title={expensesValueAvailable && livePeriodExpenses !== null ? formatTooltipMoney(livePeriodExpenses, financeCurrency) : undefined}>{expensesValueAvailable && livePeriodExpenses !== null ? formatLiveMoney(livePeriodExpenses, financeCurrency) : '—'}</p>
                              <p className="ams-finance-movement-card__context">Eligible expenses recorded in this period</p><KpiComparisonLabel value={expensesComparison}/>

                            </div>
                            <div className="ams-finance-movement-card__chart">
                              {expensesValueAvailable && overviewMoneyMovementRows.length ? (
                                <>
                                  <div className="ams-money-movement-sparkline ams-money-movement-sparkline--expenses" role="img" aria-label={'Recorded expenses by period bucket: ' + overviewMoneyMovementRows.map((bucket) => bucket.label + ' ' + formatTooltipMoney(bucket.recordedExpenses, financeCurrency)).join(', ')}>
                                    {overviewMoneyMovementRows.map((bucket) => {
                                      const barHeight = bucket.recordedExpenses > 0 ? Math.max(5, bucket.recordedExpenses / overviewExpenseMovementMaximum * 100) : 0;
                                      return <span key={bucket.startDate} className="ams-money-movement-sparkbar" style={{ height: barHeight + '%' }} title={bucket.label + ': ' + formatTooltipMoney(bucket.recordedExpenses, financeCurrency)} />;
                                    })}
                                  </div>
                                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-muted"><span>{overviewMoneyMovementRows[0].label}</span><span>{overviewMoneyMovementRows[overviewMoneyMovementRows.length - 1].label}</span></div>
                                </>
                              ) : (
                                <div className="ams-finance-movement-card__empty">
                                  {operationalSnapshot.expenses === null ? <DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading expense records' : 'Expense source unavailable.'} description={operationalSnapshot.loading ? 'Retrieving expense records from AMS.' : 'The expense source did not return records.'} compact /> : <DashboardEmptyState eyebrow="RECORDED EXPENSES" icon={<ReceiptText size={17} aria-hidden="true" />} title={expensesValueAvailable ? 'Period trend unavailable.' : 'No eligible expense records'} description={expensesValueAvailable ? 'No eligible dated values are available for this trend.' : 'No eligible expense records are available for this currency.'} compact />}
                                </div>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </section>
                  ) : null}

                  {canOpenQuotationRegister ? (
                    <section
                      className="ams-quotation-follow-up mt-4"
                      data-ams-feature-slug="dashboard-commercial-quotation-pipeline"
                      aria-label="Quotation follow-up"
                    >
                      <div className="ams-quotation-follow-up__header flex min-w-0 flex-wrap items-start gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-fg">Quotation follow-up</h3>
                            <span className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] text-muted">
                              {dashboardQuotationFilterCounts.all} active
                            </span>
                          </div>
                          <p className="ams-quotation-follow-up__description mt-1 text-[11px] leading-4 text-muted">Review pending stages and quotations nearing expiry.</p>
                        </div>
                      </div>

                      {operationalSnapshot.quotations === null ? (
                        <div className="mt-3"><DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading quotation records' : 'Quotation data unavailable'} description="The follow-up queue cannot be confirmed from the current quotation source." compact /></div>
                      ) : dashboardQuotationRows.length === 0 ? (
                        <div className="mt-3"><DashboardEmptyState eyebrow="QUOTATION REGISTER" icon={<FileText size={17} aria-hidden="true" />} title={'No quotation records in ' + financeCurrency} description="The quotation source returned no records in this currency." compact action={<DashboardCardAction to="/admin/finance?tab=quotations" label="Open quotation ledger" />} /></div>
                      ) : activeDashboardQuotations.length === 0 ? (
                        <div className="mt-3"><DashboardEmptyState eyebrow="QUOTATION FOLLOW-UP" tone="success" icon={<CheckCircle2 size={17} aria-hidden="true" />} title="No quotations need follow-up" description={overviewQuotationFilter === 'all' ? 'No active quotations currently meet the follow-up criteria.' : 'No active quotations match the selected stage.'} compact action={<DashboardCardAction to="/admin/finance?tab=quotations" label="Open quotation ledger" />} /></div>
                      ) : (
                        <>
                          <DashboardFilterGroup ariaLabel="Filter quotations by stage" value={overviewQuotationFilter} onChange={(value)=>setOverviewQuotationFilter(value as DashboardQuotationFilter)} density="comfortable" className="ams-dashboard-quotation-filter mt-3" options={[
                            {value:'all',label:'All active',count:dashboardQuotationFilterCounts.all},
                            {value:'review',label:'Review',count:dashboardQuotationFilterCounts.review},
                            {value:'approved',label:'Approved',count:dashboardQuotationFilterCounts.approved},
                            {value:'sent',label:'Sent',count:dashboardQuotationFilterCounts.sent},
                            {value:'draft',label:'Draft',count:dashboardQuotationFilterCounts.draft}
                          ]} />

                          {visibleDashboardQuotations.length === 0 ? (
                            <div className="mt-2 px-1 py-3">
                              <DashboardEmptyState
                                eyebrow="QUOTATION FILTER"
                                icon={<Filter size={17} aria-hidden="true" />}
                                title="No quotations match this stage"
                                description="Try another quotation stage or open the quotation ledger to review the full register."
                                compact
                                action={(
                                  <>
                                    <DashboardControl type="button" variant="action" size="compact" icon={<RefreshCw size={13}/>} showArrow={false} className="ams-dashboard-card-action" onClick={() => setOverviewQuotationFilter('all')}>Clear stage filter</DashboardControl>
                                    <DashboardCardAction to="/admin/finance?tab=quotations" label="Open quotation ledger" />
                                  </>
                                )}
                              />
                            </div>
                          ) : (
                            <div className="ams-finance-quotation-rows mt-2">
                              {visibleDashboardQuotations.map((quotation) => {
                                const expired = isValidDashboardDate(quotation.validUntil) && quotation.validUntil < currentDayKey;
                                const expiringSoon = isValidDashboardDate(quotation.validUntil) && quotation.validUntil >= currentDayKey && quotation.validUntil <= nextSevenDaysKey;
                                const statusTone = quotation.status === 'review'
                                  ? 'border-warning/25 bg-warning/10 text-warning'
                                  : quotation.status === 'approved'
                                    ? 'border-success/25 bg-success/10 text-success'
                                    : quotation.status === 'sent'
                                      ? 'border-info/25 bg-info/10 text-info'
                                      : 'border-line bg-bg text-muted';
                                const validityTone = expired ? 'text-danger' : expiringSoon ? 'text-warning' : 'text-muted';
                                const validityLabel = !isValidDashboardDate(quotation.validUntil)
                                  ? 'Validity not recorded'
                                  : expired
                                    ? 'Expired · ' + formatDashboardDate(quotation.validUntil)
                                    : 'Valid until ' + formatDashboardDate(quotation.validUntil);
                                return (
                                  <article key={quotation.id} className="ams-finance-quotation-row flex min-w-0 flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <p className="break-words text-xs font-semibold text-fg">{quotation.quotationNumber || quotation.title}</p>
                                        <span className={['rounded-full border px-2 py-0.5 text-[10px] font-medium', statusTone].join(' ')}>
                                          {dashboardQuotationStatusLabel(quotation.status)}
                                        </span>
                                      </div>
                                      {quotation.quotationNumber && quotation.title && quotation.title !== quotation.quotationNumber ? (
                                        <p className="mt-1 break-words text-[11px] font-medium text-fg">{quotation.title}</p>
                                      ) : null}
                                      <p className="mt-1 break-words text-[11px] text-muted">{quotation.clientCompany || quotation.clientName || 'Client not recorded'}{quotation.owner ? ' · ' + quotation.owner : ''}</p>
                                      <p className={['mt-1 text-[10px] leading-4', validityTone].join(' ')}>{validityLabel}</p>
                                    </div>
                                    <div className="shrink-0 sm:text-right">
                                      <p className="text-xs font-semibold tabular-nums text-fg" title={quotation.total === null ? undefined : formatTooltipMoney(quotation.total, quotation.currency)}>{quotation.total === null ? 'Amount not recorded' : formatNativeDashboardMoney(quotation.total, quotation.currency)}</p>
                                      {quotation.invoiceId ? <p className="mt-1 text-[10px] text-muted">Invoice linked</p> : null}
                                    </div>
                                  </article>
                                );
                              })}
                            </div>
                          )}

                        </>
                      )}
                    </section>
                  ) : null}
                    </details>
                  ) : null}
</AdminPanel>
              </section>
            ) : null}
<section className="ams-overview-card-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12" aria-label="Team and client delivery" data-ams-client-focus-empty={operationalSnapshot.projects !== null && clientDeliveryFocus.length === 0 ? "true" : undefined}>
            <section className="min-w-0 min-[1100px]:col-span-7" data-ams-feature-slug="dashboard-team-workload" aria-label="Team workload">
              <AdminPanel headerDivider={false}
                title="Team workload"
                className="ams-overview-panel ams-dashboard-team-panel ams-dashboard-team-review-panel"
                bodyClassName="p-4 sm:p-5 ams-dashboard-team-body ams-team-review-grid"
              >
                <section className="ams-dashboard-team-tasks" data-ams-feature-slug="dashboard-task-load-by-owner" aria-label="Open tasks by owner">
                  <div className="ams-dashboard-team-tasks__header mb-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-fg">Open tasks by owner</h3>
                      <p className="ams-dashboard-team-section-caption">Ranked by overdue, blocked and open tasks</p>
                    </div>
                    {canOpenTasks ? <DashboardCardAction to="/admin/tasks" label="View tasks" /> : null}
                  </div>
                  {!canOpenTasks || operationalSnapshot.tasks === null ? (
                    <DashboardUnavailable loading={canOpenTasks && operationalSnapshot.loading} title={canOpenTasks && operationalSnapshot.loading ? 'Loading task assignments' : 'Task assignment data unavailable'} description={canOpenTasks && operationalSnapshot.loading ? 'Retrieving current assignments from AMS.' : 'Owner workload cannot be shown until the task source returns.'} compact />
                  ) : taskLoadByAssignee.length === 0 ? (
                    <DashboardEmptyState eyebrow="TEAM WORKLOAD" icon={<Users size={17} aria-hidden="true" />} title="No open assignments" description="Assigned open tasks appear here by owner." compact />
                  ) : (
                    <div className="ams-dashboard-owner-list">
                      {taskLoadByAssignee.slice(0, 4).map((owner) => (
                        <div key={owner.key} className="ams-dashboard-owner-row">
                          <div className="ams-dashboard-owner-row__heading flex items-center justify-between gap-3">
                            <span className="min-w-0 truncate text-xs font-medium text-fg">{owner.label}</span>
                            <span className="ams-dashboard-owner-row__count"><strong>{owner.total}</strong><span>{owner.total === 1 ? 'task' : 'tasks'}</span></span>
                          </div>
                          <div className="ams-dashboard-owner-row__track h-2 overflow-hidden rounded-full bg-line" role="img" aria-label={'Open task load for ' + owner.label + ': ' + owner.total + ' tasks.'}>
                            <div className="ams-dashboard-owner-row__fill h-full rounded-full bg-accent" style={{ width: owner.total / taskLoadByAssigneeMaximum * 100 + '%' }} />
                          </div>
                          <div className="ams-dashboard-owner-row__signals flex flex-wrap gap-x-2 gap-y-1 text-[10px] text-muted">
                            {owner.overdue > 0 ? <span className="is-risk">{owner.overdue} overdue</span> : null}
                            {owner.blocked > 0 ? <span className="is-warning">{owner.blocked} blocked</span> : null}
                            {owner.review > 0 ? <span className="is-review">{owner.review} in review</span> : null}
                            {owner.overdue === 0 && owner.blocked === 0 ? <span className="is-clear">No overdue or blocked tasks</span> : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="ams-dashboard-team-time mt-5" data-ams-time-empty={canOpenTimeLogs && operationalSnapshot.timeLogs !== null && periodTimeRows.length === 0 ? "true" : undefined} data-ams-feature-slug="dashboard-recorded-time-by-person" aria-label="Recorded time by person">
                  <div className="ams-dashboard-team-time__header mb-3 flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-xs font-semibold text-fg">Recorded time</h3>
                      <p className="ams-dashboard-team-section-caption">Saved hours · not capacity</p>
                    </div>
                    {canOpenTimeLogs ? (
                      <div className="ams-dashboard-team-time__header-actions">
                        <div className="ams-card-period-controls ams-card-period-controls--time" data-ams-feature-slug="dashboard-time-period-controls">
                          <DashboardCalendarPeriodFilter caption="Period" ariaLabel="Recorded time reporting period" mode={overviewTimePeriodMode} value={overviewTimePeriodValue} periodLabel={overviewTimePeriodLabel} options={overviewTimePeriodOptions} onModeChange={(mode, value) => { setOverviewTimePeriodMode(mode); setOverviewTimePeriodValue(value); }} onValueChange={setOverviewTimePeriodValue} />
                        </div>
                        <DashboardCardAction to="/admin/time-logs" label="Open Time Logs" />
                      </div>
                    ) : null}
                  </div>
                  {!canOpenTimeLogs || operationalSnapshot.timeLogs === null ? (
                    <DashboardUnavailable loading={canOpenTimeLogs && operationalSnapshot.loading} title={canOpenTimeLogs && operationalSnapshot.loading ? 'Loading time records' : 'Time-log source unavailable.'} description={canOpenTimeLogs && operationalSnapshot.loading ? 'Retrieving saved time entries from AMS.' : 'Recorded hours are not estimated from task assignments.'} compact />
                  ) : periodTimeRows.length === 0 ? (
                    <DashboardEmptyState
                      eyebrow="RECORDED TIME"
                      icon={<Clock3 size={17} aria-hidden="true" />}
                      title="No recorded time in this period"
                      description="Saved time entries for this period appear here."
                      compact
                    />
                  ) : (
                    <div className="ams-dashboard-recorded-time-list">
                      {periodTimeRows.slice(0, 4).map((person) => (
                        <article key={person.name} className="ams-dashboard-recorded-time-row">
                          <div className="ams-dashboard-recorded-time-row__heading">
                            <span className="ams-dashboard-recorded-time-row__name">{person.name}</span>
                            <strong className="ams-dashboard-recorded-time-row__value">{Math.floor(person.minutes / 60)}h {person.minutes % 60}m</strong>
                          </div>
                          <div className="ams-dashboard-recorded-time-row__track ams-recorded-time-row__track" role="img" aria-label={'Recorded time for ' + person.name + ': ' + Math.floor(person.minutes / 60) + ' hours ' + (person.minutes % 60) + ' minutes'}>
                            <span style={{ width: Math.min(100, person.minutes / periodTimeRowsMaximum * 100) + '%' }} />
                          </div>
                          <p className="ams-dashboard-recorded-time-row__entries">{person.entries} {person.entries === 1 ? 'entry' : 'entries'}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              </AdminPanel>
            </section>

            {canOpenProjects ? (
              <section className="min-w-0 min-[1100px]:col-span-5" data-ams-feature-slug="dashboard-client-delivery-focus" aria-label="Client delivery focus">
                <AdminPanel headerDivider={false}
                  title="Client delivery focus"
                  className="ams-overview-panel ams-overview-panel--list"
                  bodyClassName="p-0"
                  actions={(
                    <DashboardCardAction to="/admin/projects?projects=all" label="Open project delivery" />
                  )}
                >
                  {operationalSnapshot.projects === null ? (
                    <div className="p-4"><DashboardUnavailable loading={operationalSnapshot.loading} title={operationalSnapshot.loading ? 'Loading client delivery' : 'Client delivery data unavailable'} description={operationalSnapshot.loading ? 'Retrieving current records from AMS.' : 'The Projects source did not return records. Client delivery counts are not inferred.'} compact /></div>
                  ) : clientDeliveryFocus.length === 0 ? (
                    <div className="px-4 py-4"><DashboardEmptyState eyebrow="CLIENT DELIVERY" icon={<Users size={17} aria-hidden="true" />} title="No client delivery items" description="Link active projects to clients to see delivery summaries." action={canOpenClientDirectory ? <DashboardCardAction to="/admin/clients/all-clients" label="Open Clients" /> : undefined} /></div>
                  ) : (
                    <div className="ams-dashboard-client-delivery-list">
                      {clientDeliveryFocus.slice(0, 4).map((client) => (
                        <article key={client.key} className="space-y-2.5 px-4 py-3.5 sm:px-5">
                          <div className="flex min-w-0 items-start justify-between gap-3">
                            <div className="min-w-0">
                              {client.clientRecordAvailable && canOpenClientDirectory && client.clientId ? (
                                <Link to={'/admin/clients/all-clients?client=' + encodeURIComponent(client.clientId)} className="inline-flex max-w-full items-center gap-1.5 text-xs font-semibold text-fg hover:text-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"><span className="min-w-0 break-words">{client.name}</span><ArrowUpRight size={12} className="shrink-0" aria-hidden="true" /></Link>
                              ) : (
                                <p className="break-words text-xs font-semibold text-fg">{client.name}</p>
                              )}
                              <p className="mt-0.5 text-[10px] text-muted">{client.serviceLines.join(' · ') || client.clientIdentityLabel}</p>
                            </div>
                            <span className="shrink-0 text-[10px] text-muted">{client.projectCount} active {client.projectCount === 1 ? 'project' : 'projects'}</span>
                          </div>
                          {client.openTaskCount === null ? (
                            <p className="text-[11px] leading-4 text-muted" role="status">Task signals unavailable for this role or source.</p>
                          ) : (
                            <>
                              <div className="ams-client-delivery-load space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                  <span className="text-[11px] font-medium text-muted">Open task load</span>
                                  <span className="text-xs font-semibold tabular-nums text-fg">{client.openTaskCount}</span>
                                </div>
                                <div className="ams-client-delivery-load__track" role="img" aria-label={'Open tasks for ' + client.name + ': ' + client.openTaskCount}>
                                  <span style={{ width: Math.min(100, client.openTaskCount / clientDeliveryOpenTaskMaximum * 100) + '%' }} />
                                </div>
                              </div>
                              <div className="ams-client-delivery-signals grid grid-cols-3 gap-2">
                                {[
                                  { label: 'Overdue', value: client.overdueTaskCount, tone: 'danger' },
                                  { label: 'Blocked', value: client.blockedTaskCount, tone: 'warning' },
                                  { label: 'Unassigned', value: client.unassignedTaskCount, tone: 'neutral' }
                                ].map((signal) => (
                                  <div key={signal.label} className={['min-w-0 rounded-xl border px-2.5 py-2', signal.tone === 'danger' && signal.value ? 'border-danger/20 bg-danger/5' : signal.tone === 'warning' && signal.value ? 'border-warning/20 bg-warning/5' : 'border-line bg-bg'].join(' ')}>
                                    <p className="text-[11px] text-muted">{signal.label}</p>
                                    <p className={['mt-1 text-base font-semibold tabular-nums', signal.value === null ? 'text-muted' : signal.tone === 'danger' && signal.value > 0 ? 'text-danger' : signal.tone === 'warning' && signal.value > 0 ? 'text-warning' : 'text-fg'].join(' ')}>{signal.value === null ? '—' : signal.value}</p>
                                  </div>
                                ))}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                                <span className="rounded-full border border-line bg-bg px-2.5 py-1">In review {client.reviewTaskCount === null ? '—' : client.reviewTaskCount}</span>
                              </div>
                            </>
                          )}
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                              {client.projects.slice(0, 2).map((project, index) => project.href && canOpenDashboardRoute(project.href) ? (
                                <DashboardControl key={project.href} to={project.href} variant="action" size="compact" showArrow className="ams-dashboard-record-action ams-client-project-action">{project.name}</DashboardControl>
                              ) : (
                                <span key={project.href || project.name + '-' + index} className="inline-flex min-h-8 items-center text-[11px] text-muted">{project.name}</span>
                              ))}
                            </div>
                            <span className={['text-[11px] tabular-nums', client.overdueCommitmentCount > 0 ? 'font-medium text-danger' : 'text-muted'].join(' ')}>
                              {client.overdueCommitmentCount > 0
                                ? client.overdueCommitmentCount + ' overdue commitments'
                                : client.nextCommitmentDate
                                  ? 'Next due ' + formatDashboardDate(client.nextCommitmentDate)
                                  : 'No dated commitment in 30 days'}
                            </span>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </AdminPanel>
              </section>
            ) : null}
          </section>

<section className="ams-overview-card-row grid min-w-0 gap-4 min-[1100px]:grid-cols-12" aria-label="Recent activity">
            {canViewAuditLogs ? (
              <section className="min-w-0 min-[1100px]:col-span-12" data-ams-feature-slug="dashboard-recent-activity" data-ams-slug="dashboard-recent-activity" aria-label="Recent activity">
                <AdminPanel headerDivider={false}
                  title="Recent activity"
                  className="h-full ams-overview-panel ams-overview-panel--list ams-overview-panel--activity ams-dashboard-activity-panel"
                  bodyClassName="p-0"
                  actions={(
                    <div className="ams-dashboard-card-header-actions ams-dashboard-activity-header-actions">
                      <div className={['ams-dashboard-activity-calendar-filter', activityCalendarOpen ? 'is-open' : '', activityTimeFilter === 'custom' ? 'has-custom-range' : ''].filter(Boolean).join(' ')}>
                                                <DashboardControl type="button" buttonRef={activityCalendarTriggerRef} variant="action" size="standard" icon={<CalendarDays size={14}/>} trailingIcon={<ChevronDown size={12} className={activityCalendarOpen?'is-open':''}/>} showArrow={false} className="ams-dashboard-activity-calendar-trigger" ariaLabel="Filter activity by time window" ariaExpanded={activityCalendarOpen} ariaControls={activityCalendarOpen?activityCalendarPanelId:undefined} title="Filter activity by time window" onClick={() => setActivityCalendarOpen((open)=>!open)}>{activityTimeFilter==='7'?'Last 7 days':activityTimeFilter==='30'?'Last 30 days':activityTimeFilter==='90'?'Last 90 days':activityTimeFilter==='custom'?'Custom range':'All loaded dates'}</DashboardControl>
                                                {activityCalendarOpen ? (
                                                  <DropdownPortal
                                                    open={activityCalendarOpen}
                                                    anchorRef={activityCalendarTriggerRef}
                                                    onClose={() => setActivityCalendarOpen(false)}
                                                    align="right"
                                                    className="ams-popover-surface ams-dashboard-activity-calendar-panel"
                                                  >
                                                    <div id={activityCalendarPanelId} className="ams-dashboard-activity-calendar-panel__content" role="group" aria-label="Activity calendar filter options">
                                                      <div className="ams-dashboard-activity-calendar-panel__heading">
                                                        <div><p>Time window</p><span>Choose a quick range or set exact dates</span></div>
                                                        <DashboardControl type="button" variant="action" size="compact" icon={<CheckCircle2 size={13}/>} showArrow={false} ariaLabel="Close activity calendar" onClick={() => setActivityCalendarOpen(false)}>Done</DashboardControl>
                                                      </div>
                                                      <DashboardFilterGroup ariaLabel="Activity date presets" value={activityTimeFilter} density="compact" className="ams-dashboard-activity-calendar-presets" onChange={(value)=>{const next=value as DashboardActivityTimeFilter;setActivityTimeFilter(next);setActivityPage(1);setActivityCalendarOpen(next==='custom');}} options={[
                                                        {value:'7',label:'7 days'},{value:'30',label:'30 days'},{value:'90',label:'90 days'},{value:'custom',label:'Custom'},{value:'all',label:'All dates'}
                                                      ]} />
                                                      {activityTimeFilter === 'custom' ? (
                                                        <div className="ams-dashboard-activity-date-range" role="group" aria-label="Custom activity date range">
                                                          <label className="ams-dashboard-activity-date"><span>From</span><input type="date" aria-label="Recent activity start date" value={activityStartDate} max={activityEndDate || undefined} onChange={(event) => { setActivityStartDate(event.target.value); setActivityPage(1); }} /></label>
                                                          <label className="ams-dashboard-activity-date"><span>To</span><input type="date" aria-label="Recent activity end date" value={activityEndDate} min={activityStartDate || undefined} onChange={(event) => { setActivityEndDate(event.target.value); setActivityPage(1); }} /></label>
                                                        </div>
                                                      ) : null}
                                                    </div>
                                                  </DropdownPortal>
                                                ) : null}
                                              </div>
                      <DashboardControl
                        type="button"
                        variant="action"
                        size="compact"
                        icon={<Download size={13} />}
                        showArrow={false}
                        className="ams-dashboard-card-action ams-dashboard-activity-export"
                        onClick={exportFilteredDashboardActivity}
                        disabled={!dashboardOverview.recentActivityDataAvailable || filteredDashboardRecentActivity.length === 0}
                        title="Export the matching loaded audit events as a CSV file"
                        ariaLabel="Export filtered recent activity as CSV"
                      >
                        Export CSV
                      </DashboardControl>
                      <DashboardCardAction to="/admin/settings?tab=audit" label="View audit log" />
                    </div>
                  )}
                >
                  {!dashboardOverview.recentActivityDataAvailable ? (
                    <div className="p-4" role="status">
                      <DashboardUnavailable loading={dashboardOverview.loading} title={dashboardOverview.loading ? 'Loading recent activity' : 'Recent activity unavailable'} description="The audit feed cannot be confirmed from the current source." compact />
                    </div>
                  ) : (
                    <>
                      <div className="ams-dashboard-activity-tools" aria-label="Recent activity controls" data-ams-reset-visible={hasActivityFilters ? 'true' : 'false'}>
                        <div className="ams-dashboard-activity-search-field" role="search" aria-label="Search recent activity">
                          <label className="sr-only" htmlFor="dashboard-recent-activity-search">Search recent activity</label>
                          <label className="ams-dashboard-activity-search" data-ams-focus-owner="compound">
                            <span className="sr-only">Search event, actor or severity</span>
                            <Search size={14} aria-hidden="true" />
                            <input
                              id="dashboard-recent-activity-search"
                              type="search"
                              aria-label="Search recent activity"
                              value={activitySearch}
                              onChange={(event) => { setActivitySearch(event.target.value); setActivityPage(1); }}
                              placeholder="Search event, actor or severity"
                            />
                          </label>
                        </div>

                        <div className="ams-dashboard-activity-filter-panel" role="group" aria-label="Recent activity filters and sorting">
                          <div className="ams-dashboard-activity-filter-group" role="group" aria-label="Severity, actor and sort controls">
                            <div className="ams-dashboard-activity-filter ams-dashboard-activity-filter--severity">
                              <CustomSelect fitMenuWidth aria-label="Filter activity by severity" value={activitySeverityFilter} onChange={(value) => { setActivitySeverityFilter(value as DashboardActivitySeverityFilter); setActivityPage(1); }} options={[{ value: 'all', label: 'All levels' }, { value: 'critical', label: 'Critical' }, { value: 'warning', label: 'Warning' }, { value: 'info', label: 'Info' }]} size="xs" className="ams-dashboard-custom-select" triggerClassName="ams-dashboard-select-trigger" menuClassName="ams-dashboard-dropdown-menu" />
                            </div>
                            <div className="ams-dashboard-activity-filter ams-dashboard-activity-filter--actor">
                              <CustomSelect fitMenuWidth aria-label="Filter activity by actor" value={activityActorFilter} onChange={(value) => { setActivityActorFilter(value); setActivityPage(1); }} options={dashboardActivityActorOptions} size="xs" className="ams-dashboard-custom-select" triggerClassName="ams-dashboard-select-trigger" menuClassName="ams-dashboard-dropdown-menu" />
                            </div>
                            <div className="ams-dashboard-activity-filter ams-dashboard-activity-filter--order">
                              <CustomSelect fitMenuWidth aria-label="Sort recent activity" value={activitySortOrder} onChange={(value) => { setActivitySortOrder(value as DashboardActivitySortOrder); setActivityPage(1); }} options={[{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'severity', label: 'Highest severity' }, { value: 'actor', label: 'Actor A–Z' }]} size="xs" className="ams-dashboard-custom-select" triggerClassName="ams-dashboard-select-trigger" menuClassName="ams-dashboard-dropdown-menu" />
                            </div>
                          </div>
                        </div>

                        <div className="ams-dashboard-activity-tool-actions" role="group" aria-label="Recent activity actions" hidden={!hasActivityFilters}>
                          {hasActivityFilters ? (
                            <DashboardControl
                              type="button"
                              variant="action"
                              size="standard"
                              icon={<RefreshCw size={13} />}
                              showArrow={false}
                              className="ams-dashboard-activity-reset"
                              onClick={() => {
                                setActivitySearch('');
                                setActivityActorFilter('__all_actors__');
                                setActivitySeverityFilter('all');
                                setActivityTimeFilter('30');
                                setActivityStartDate('');
                                setActivityEndDate('');
                                setActivitySortOrder('newest');
                                setActivityCalendarOpen(false);
                                setActivityPage(1);
                              }}
                            >
                              Reset filters
                            </DashboardControl>
                          ) : null}

                        </div>
                      </div>

                      {filteredDashboardRecentActivity.length === 0 ? (
                        <div className="px-4 py-4">
                          <DashboardEmptyState
                            eyebrow="AUDIT ACTIVITY"
                            icon={<Search size={17} aria-hidden="true" />}
                            title={(dashboardOverview.recentActivity || []).length === 0 ? 'No recorded activity yet' : isActivityCustomRangeUnselected ? 'Choose a custom date range' : isActivityCustomRangeInvalid ? 'Check the selected date range' : 'No activity matches these filters'}
                            description={(dashboardOverview.recentActivity || []).length === 0 ? 'New audit events will appear when workspace actions are recorded.' : isActivityCustomRangeUnselected ? 'Choose a start date, an end date, or both to filter the loaded audit events.' : isActivityCustomRangeInvalid ? 'The start date must be on or before the end date.' : 'Adjust the search, actor, severity or date range to inspect other loaded events.'}
                            compact

                          />
                        </div>
                      ) : (
                        <div className="ams-dashboard-activity-table-wrap">
                          <table className="ams-dashboard-activity-table">
                            <caption className="sr-only">Recent audit activity with actor, time and severity from the loaded audit feed.</caption>
                            <thead>
                              <tr>
                                <th scope="col">Activity</th>
                                <th scope="col">Actor</th>
                                <th scope="col">Date &amp; time (WIB)</th>
                                <th scope="col">Severity</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleDashboardRecentActivity.map((activity, index) => {
                                const severity = getDashboardActivitySeverity(activity.severity);
                                const severityClasses = severity === 'critical'
                                  ? 'border-danger/20 bg-danger/10 text-danger'
                                  : severity === 'warning'
                                    ? 'border-warning/20 bg-warning/10 text-warning'
                                    : 'border-line bg-bg text-muted';
                                const severityLabel = severity === 'critical' ? 'Critical' : severity === 'warning' ? 'Warning' : 'Info';
                                const timestamp = activity.timestamp ? new Date(activity.timestamp) : null;
                                const timestampValid = Boolean(timestamp && !Number.isNaN(timestamp.getTime()));
                                const timestampLabel = timestampValid && timestamp
                                  ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(timestamp) + ' WIB'
                                  : 'Time not recorded';
                                const timestampCompactLabel = timestampValid && timestamp
                                  ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).format(timestamp) + ' WIB'
                                  : 'No time';
                                const actor = normalizeDashboardActivityActor(activity.actor);
                                return (
                                  <tr key={String(activity.id || activity.timestamp || index)}>
                                    <td>
                                      <p className="ams-dashboard-activity-table__action" title={activity.action}>{formatDashboardActivityAction(activity.action)}</p>
                                      <p className="ams-dashboard-activity-table__mobile-actor">{actor}</p>
                                    </td>
                                    <td className="ams-dashboard-activity-table__actor">{actor}</td>
                                    <td>
                                      <time
                                        className="ams-dashboard-activity-table__time"
                                        dateTime={timestampValid && timestamp ? timestamp.toISOString() : undefined}
                                        aria-label={timestampLabel}
                                        title={timestampValid && timestamp ? timestampLabel + ' · ' + timestamp.toISOString() + ' (UTC)' : timestampLabel}
                                      >
                                        <span className="ams-dashboard-activity-table__time-full">{timestampLabel}</span>
                                        <span className="ams-dashboard-activity-table__time-compact">{timestampCompactLabel}</span>
                                      </time>
                                    </td>
                                    <td>
                                      <span className={'ams-dashboard-activity-table__severity inline-flex items-center justify-center rounded-badge border px-2 py-1 text-[10px] font-medium ' + severityClasses}>{severityLabel}</span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {filteredDashboardRecentActivity.length > 0 ? (
                        <AdminTablePagination
                          total={filteredDashboardRecentActivity.length}
                          page={currentActivityPage}
                          pageSize={activityPageSize}
                          onPageChange={setActivityPage}
                          onPageSizeChange={(size) => { setActivityPageSize(size); setActivityPage(1); }}
                          itemLabel="matching loaded events"
                          pageSizeOptions={[5, 10, 20]}
                          pageSizeAriaLabel="Recent activity rows per page"
                          fitPageSizeMenuWidth
                          showTopDivider={false}
                          slug="dashboard-recent-activity-pagination"
                        />
                      ) : null}
                    </>
                  )}
                </AdminPanel>
              </section>
            ) : null}


          </section>
        </>
      ) : (
        <AnalyticsView
          snapshot={operationalSnapshot}
          currency={financeCurrency}
          reference={reference}
          canOpenInbox={canOpenInbox}
          canOpenInvoiceRegister={canOpenInvoiceRegister}
          canOpenExpenseRegister={canOpenExpenseRegister}
          canOpenProjects={canOpenProjects}
        />
      )}
    </AdminPageShell>
  );
};

export default GlobalExecutiveDashboard;