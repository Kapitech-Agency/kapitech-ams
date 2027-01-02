import {useLiveRefresh} from '../../lib/liveWorkspace';
import {RetainerCycleRegister} from '../../components/admin/clients/ClientServiceControls';
import { AdminComponentPeriodControl } from '../../components/admin/AdminReportingPeriodBar';
import { Users, FileText } from 'lucide-react';
import { ClientAgreementTabs } from '../../components/admin/clients/ClientWorkspace';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { DashboardControl } from '../../components/admin/DashboardControls';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import React, { useEffect, useMemo, useState } from 'react';
import { useReportingPeriod } from '../../lib/ReportingPeriodContext';
import { formatRetainerRenewalDate, getDefaultRetainerRenewalDate, getRetainerRenewalDays } from '../../lib/retainerDateDefaults';
import { ArrowUp, ArrowUpDown, CalendarDays, Clock3, Download, Plus, Pencil, TriangleAlert, X } from 'lucide-react';
import { useLanguage } from '../../lib/LanguageContext';
import { hasAdminPermission } from '../../lib/adminAuth';
import { api } from '../../lib/apiClient';
import type { AgencyClient } from '../../lib/clientStore';
import { Button } from '../../components/ui/Button';
import { CustomDatePicker } from '../../components/ui/CustomDatePicker';
import { CustomSelect } from '../../components/ui/CustomSelect';
import { Drawer } from '../../components/ui/Drawer';
import { AdminDataTableShell, AdminPanel, AdminMetricStrip, AdminModuleHeader, AdminPageShell, AdminTablePagination, AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';

type Health = 'healthy' | 'near-cap' | 'overage-risk' | 'not-configured';
type Cycle = 'monthly' | 'quarterly' | 'annual';
type Tier = 'tier-1' | 'tier-2' | 'tier-3';
type SortKey = 'client' | 'monthlyValue' | 'committedHours' | 'usedHours' | 'renewal' | 'health';

type Retainer = {
  id: string;
  clientId?: string;
  initials: string;
  client: string;
  tier: Tier;
  monthlyValue: number;
  committedHours: number;
  usedHours: number;
  overageRate: number;
  cycle: Cycle;
  renewal: string;
  health: Health;
  tierRecorded: boolean;
  cycleRecorded: boolean;
  monthlyValueRecorded: boolean;
  committedHoursRecorded: boolean;
  usedHoursRecorded: boolean;
  overageRateRecorded: boolean;
  renewalRecorded: boolean;
};

const tierLabel: Record<Tier, string> = { 'tier-1': 'Tier 1 Strategic', 'tier-2': 'Tier 2 Enterprise', 'tier-3': 'Tier 3 Growth' };
const cycleLabel: Record<Cycle, string> = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' };
const healthMeta: Record<Health, { label: string; dot: string; className: string }> = {
  healthy: { label: 'Within recorded hours', dot: 'bg-success', className: 'border-success/20 bg-success/10 text-success' },
  'near-cap': { label: 'Near Cap', dot: 'bg-warning', className: 'border-warning/20 bg-warning/10 text-warning' },
  'overage-risk': { label: 'Overage Risk', dot: 'bg-danger', className: 'border-danger/20 bg-danger/10 text-danger' },
  'not-configured': { label: 'Usage unavailable', dot: 'bg-line', className: 'border-line bg-bg text-muted' }
};
const money = (value: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);
const formatDate = (value: string) => formatRetainerRenewalDate(value);
const renewalDays = (value: string) => getRetainerRenewalDays(value);
const isRenewalHighlighted = (value: string) => {
  const days = renewalDays(value);
  return days !== null && days <= 30;
};
const isRecordedFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const mapClientRetainer = (client: AgencyClient): Retainer => {
  const committedHoursRecorded = isRecordedFiniteNumber(client.retainerCommittedHours) && client.retainerCommittedHours >= 0;
  const usedHoursRecorded = false; // legacy metadata is not verified usage
  const monthlyValueRecorded = isRecordedFiniteNumber(client.retainerMonthlyValue) && client.retainerMonthlyValue >= 0;
  const overageRateRecorded = isRecordedFiniteNumber(client.retainerOverageRate) && client.retainerOverageRate >= 0;
  const tierRecorded = client.retainerTier === 'tier-1' || client.retainerTier === 'tier-2' || client.retainerTier === 'tier-3';
  const cycleRecorded = client.retainerCycle === 'monthly' || client.retainerCycle === 'quarterly' || client.retainerCycle === 'annual';
  const renewal = String(client.retainerRenewal || '');
  const renewalRecorded = Boolean(renewal.trim());
  const committedHours = committedHoursRecorded ? client.retainerCommittedHours as number : 0;
  const usedHours = usedHoursRecorded ? client.retainerUsedHours as number : 0;
  const tier: Tier = client.retainerTier === 'tier-1' || client.retainerTier === 'tier-3' ? client.retainerTier : 'tier-2';
  const cycle: Cycle = client.retainerCycle === 'quarterly' || client.retainerCycle === 'annual' ? client.retainerCycle : 'monthly';
  const usageIsConfigured = committedHoursRecorded && committedHours > 0 && usedHoursRecorded;
  const burnRatio = usageIsConfigured ? usedHours / committedHours : null;
  const clientName = String(client.company || client.name || 'Unnamed client');
  return {
    id: String(client.retainerId || ('RET-' + client.id)),
    clientId: client.id,
    initials: clientName.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || 'CL',
    client: clientName,
    tier,
    monthlyValue: monthlyValueRecorded ? client.retainerMonthlyValue as number : 0,
    committedHours,
    usedHours,
    overageRate: overageRateRecorded ? client.retainerOverageRate as number : 0,
    cycle,
    renewal,
    health: burnRatio === null ? 'not-configured' : burnRatio > 1 ? 'overage-risk' : burnRatio >= 0.85 ? 'near-cap' : 'healthy',
    tierRecorded,
    cycleRecorded,
    monthlyValueRecorded,
    committedHoursRecorded,
    usedHoursRecorded,
    overageRateRecorded,
    renewalRecorded
  };
};

const getRetainerUsage = (item: Retainer): number | null =>
  item.committedHoursRecorded && item.committedHours > 0 && item.usedHoursRecorded
    ? Math.round(item.usedHours / item.committedHours * 100)
    : null;

const getRetainerRemainingHours = (item: Retainer): number | null =>
  getRetainerUsage(item) === null ? null : item.committedHours - item.usedHours;

const sortValue = (item: Retainer, key: SortKey): string | number => {
  if (key === 'client') return item.client;
  if (key === 'monthlyValue') return item.monthlyValue;
  if (key === 'committedHours') return item.committedHours;
  if (key === 'usedHours') return item.usedHours / Math.max(1, item.committedHours);
  if (key === 'renewal') { const timestamp = new Date(item.renewal).getTime(); return Number.isFinite(timestamp) ? timestamp : Number.MAX_SAFE_INTEGER; }
  return item.health;
};

const SortButton: React.FC<{ label: string; sortKey: SortKey; activeKey: SortKey; direction: 'asc' | 'desc'; onSort: (key: SortKey) => void }> =
  ({ label, sortKey, activeKey, direction, onSort }) => (
    <button type="button" onClick={() => onSort(sortKey)} className="inline-flex min-h-9 items-center gap-1.5 font-medium hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`Sort by ${label}`}>
      <span>{label}</span>
      {activeKey === sortKey ? (direction === 'asc' ? <ArrowUp size={13} /> : <ArrowUp size={13} className="rotate-180" />) : <ArrowUpDown size={13} />}
    </button>
  );

export const AdminClientRetainers: React.FC = () => {
  const { matchesDate, value: reportPeriodValue, enabled: reportPeriodEnabled, clearFilter: clearRetainerPeriod } = useReportingPeriod();
  const { language } = useLanguage();
  const canManageRetainers = hasAdminPermission('canManageClients');
  const [clients, setClients] = useState<AgencyClient[]>([]);
  const [selectedRetainer, setSelectedRetainer] = useState<Retainer | null>(null);
  const [records, setRecords] = useState<Retainer[]>([]);
  const [query, setQuery] = useState('');
  const [cycle, setCycle] = useState<'all' | Cycle>('all');
  const [tier, setTier] = useState<'all' | Tier>('all');
  const [health, setHealth] = useState<'all' | Health>('all');
  const [sortKey, setSortKey] = useState<SortKey>('renewal');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [sourceAvailable, setSourceAvailable] = useState(false);
  const [loadRevision, setLoadRevision] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(10);

  const retainerEpoch=React.useRef(0);
  const retainerBusy=React.useRef(false);
  retainerBusy.current=Boolean(selectedRetainer);
  const liveRetainerRead=React.useRef<(()=>Promise<void>)|null>(null);
  useLiveRefresh(['clients','finance','projects'],()=>liveRetainerRead.current?.(),{defer:()=>retainerBusy.current||isLoading});
  useEffect(() => {
    let mounted = true;
    let active=false;
    let lastAt=0;
    const loadRetainers = async (foreground=true) => {
      if(!foreground&&(active||retainerBusy.current||document.visibilityState!=='visible')) return;
      const epoch=++retainerEpoch.current;active=true;lastAt=Date.now();
      const valid=()=>mounted&&epoch===retainerEpoch.current&&(foreground||!retainerBusy.current);
      if(foreground)setIsLoading(true);
      try {
        const response = await api.clients.getAll();
        if (!response.success || !Array.isArray(response.data?.clients)) {
          throw new Error(response.error || 'Client records could not be loaded.');
        }
        const rows = response.data.clients as AgencyClient[];
        if (valid()) {
          setSourceAvailable(true);
          setClients(rows);
          setRecords(rows.filter((client) => client.activeRetainer === true).map(mapClientRetainer));
          if(foreground)setMessage(null);
        }
      } catch (error) {
        if (valid()) {
          setSourceAvailable(false);
          setClients([]);
          setRecords([]);
          setMessage(error instanceof Error ? error.message : 'Client records could not be loaded.');
        }
      } finally {
        active=false;
        if (valid() && foreground) setIsLoading(false);
      }
    };

    void loadRetainers();
    liveRetainerRead.current=()=>loadRetainers(false);
    return()=>{mounted=false;retainerEpoch.current++;liveRetainerRead.current=null;};
  }, [loadRevision]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return records.filter((item) => {
      if (!matchesDate(item.renewal)) return false;
      const searchable = `${item.client} ${item.id} ${tierLabel[item.tier]} ${cycleLabel[item.cycle]}`.toLowerCase();
      return (!normalized || searchable.includes(normalized)) && (cycle === 'all' || item.cycle === cycle) && (tier === 'all' || item.tier === tier) && (health === 'all' || item.health === health);
    }).sort((a, b) => {
      const av = sortValue(a, sortKey);
      const bv = sortValue(b, sortKey);
      const comparison = typeof av === 'number' && typeof bv === 'number' ? av - bv : String(av).localeCompare(String(bv), undefined, { sensitivity: 'base' });
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [records, query, cycle, tier, health, sortKey, sortDirection, matchesDate]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [query, cycle, tier, health, sortKey, sortDirection, reportPeriodValue, reportPeriodEnabled, pageSize]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const mrrRecorded = records.every((item) => item.monthlyValueRecorded);
  const mrr = mrrRecorded ? records.reduce((sum, item) => sum + item.monthlyValue, 0) : null;
  const usageTotalsRecorded = records.every((item) => item.committedHoursRecorded && item.committedHours > 0 && item.usedHoursRecorded);
  const allocated = usageTotalsRecorded ? records.reduce((sum, item) => sum + item.committedHours, 0) : null;
  const used = usageTotalsRecorded ? records.reduce((sum, item) => sum + item.usedHours, 0) : null;
  const burn = allocated !== null && used !== null && allocated > 0 ? (used / allocated) * 100 : null;
  const renewalDateCount = records.filter((item) => item.renewalRecorded && renewalDays(item.renewal) !== null).length;
  const renewalDatesComplete = renewalDateCount === records.length;
  const renewals = records.filter((item) => {
    const days = item.renewalRecorded ? renewalDays(item.renewal) : null;
    return days !== null && days >= 0 && days <= 30;
  });
  const renewalsValueRecorded = renewals.every((item) => item.monthlyValueRecorded);
  const renewalsValue = renewalsValueRecorded ? renewals.reduce((sum, item) => sum + item.monthlyValue, 0) : null;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDirection((current) => current === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDirection(key === 'renewal' ? 'asc' : 'desc'); }
  };

  const reset = () => {
    clearRetainerPeriod();
    setQuery(''); setCycle('all'); setTier('all'); setHealth('all'); setSortKey('renewal'); setSortDirection('asc'); setPage(1);
  };

  const exportReport = () => {
    const rows = [
      ['Retainer ID', 'Client', 'Tier', 'Monthly Value', 'Committed Hours', 'Used Hours', 'Burn Rate', 'Overage Rate', 'Cycle', 'Renewal', 'Health'],
      ...filtered.map((item) => [item.id, item.client, tierLabel[item.tier], item.monthlyValue, item.committedHoursRecorded?item.committedHours:'', item.usedHoursRecorded?item.usedHours:'', getRetainerUsage(item)===null?'':getRetainerUsage(item)+'%', item.overageRateRecorded?item.overageRate:'', cycleLabel[item.cycle], item.renewal, healthMeta[item.health].label])
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'kapitech-retainer-report.csv'; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  };


  const retainerEmpty = <DashboardEmptyState inset eyebrow={!sourceAvailable ? 'Source unavailable' : 'Service commitments'} title={!sourceAvailable ? 'Retainer source unavailable' : records.length ? 'No matching retainers' : 'No active retainer agreements'} description={!sourceAvailable ? 'Reload the client source before reviewing saved retainer terms or totals.' : records.length ? 'Adjust the search, cycle, tier or usage filter.' : 'Create a retainer against an existing canonical client account.'} icon={<CalendarDays size={17} />} action={!sourceAvailable || records.length ? <DashboardControl variant="quiet" onClick={!sourceAvailable ? () => setLoadRevision(value => value + 1) : reset}>{!sourceAvailable ? 'Retry loading' : 'Reset filters'}</DashboardControl> : !clients.length ? <DashboardControl to="/admin/clients/all-clients" variant="quiet">Open client directory</DashboardControl> : undefined} />;

  return (
    <AdminPageShell featureSlug="client-retainers-module" className="ams-clients-module">
      <AdminModuleHeader slug="client-retainers-header"
        className="mb-0"
        title="Client Agreements"
        description="Manage saved retainer terms, committed hours, and renewal dates."
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Clients','Agreements','Retainers & Service Commitments']}/>}
        actions={(
          <>
            <DashboardControl variant="action" size="standard" onClick={exportReport} disabled={isLoading || !sourceAvailable || !filtered.length} icon={<Download size={14} />}>Export legacy terms</DashboardControl>

          </>
        )}
      />

<ClientAgreementTabs activeKey="retainers" />
      <RetainerCycleRegister canManage={canManageRetainers}/>

      {records.length > 0 && <div className="flex items-start gap-3 rounded-card border border-warning/25 bg-warning/5 px-3 py-3 text-xs text-muted" role="status" aria-live="polite" data-ams-slug="retainer-time-log-reconciliation-state">
        <TriangleAlert size={15} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
        <p className="leading-5">Historical Client Directory terms are read-only and are not verified billing cycles. Review the verified cycle register above before using service utilization.</p>
      </div>}

      {message && <div className="flex items-center justify-between rounded-card border border-line bg-panel px-3 py-2.5 text-xs text-fg" role="status" aria-live="polite"><span>{message}</span><button type="button" onClick={() => setMessage(null)} className="inline-flex h-9 w-9 items-center justify-center rounded-control text-muted hover:bg-bg hover:text-fg" aria-label="Dismiss"><X size={14} /></button></div>}







      {records.length>0&&<AdminPanel slug="retainers-directory" className="ams-operational-panel ams-overview-panel" title="Legacy service terms" description="Historical account terms; usage is not verified." >
        {(!isLoading && sourceAvailable && records.length > 0) && <AdminFilterToolbar compactFields slug="client-retainers-filters" searchValue={query} onSearchChange={setQuery} searchLabel="Search retainers" searchPlaceholder="Search client, retainer or billing cycle…" activeFilterCount={[cycle,tier,health].filter(value => value !== 'all').length + Number(reportPeriodEnabled)} onReset={reset} actions={<AdminComponentPeriodControl scopeLabel="Renewal dates" matchDesktopWidth />}>
        <AdminFilterField label="Billing cycle"><CustomSelect stable fitMenuWidth value={cycle} onChange={(value) => setCycle(value as 'all' | Cycle)} options={[{ value: 'all', label: 'All cycles' }, { value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' }, { value: 'annual', label: 'Annual' }]} aria-label="Billing cycle" className="w-full" triggerClassName="w-full" /></AdminFilterField>
        <AdminFilterField label="Retainer tier"><CustomSelect stable fitMenuWidth value={tier} onChange={(value) => setTier(value as 'all' | Tier)} options={[{ value: 'all', label: 'All tiers' }, { value: 'tier-1', label: 'Tier 1 Strategic' }, { value: 'tier-2', label: 'Tier 2 Enterprise' }, { value: 'tier-3', label: 'Tier 3 Growth' }]} aria-label="Retainer tier" className="w-full" triggerClassName="w-full" /></AdminFilterField>
        <AdminFilterField label="Usage signal"><CustomSelect stable fitMenuWidth value={health} onChange={(value) => setHealth(value as 'all' | Health)} options={[{ value: 'all', label: 'All usage signals' }, { value: 'healthy', label: 'Within recorded hours' }, { value: 'near-cap', label: 'Near cap' }, { value: 'overage-risk', label: 'Overage risk' }, { value: 'not-configured', label: 'Usage unavailable' }]} aria-label="Retainer usage signal" className="w-full" triggerClassName="w-full" /></AdminFilterField>
      </AdminFilterToolbar>}

        <AdminDataTableShell embedded className="ams-v2-client-table">
        {isLoading ? <div role="status" aria-label="Loading retainers"><DashboardEmptyState inset eyebrow="Checking source" title="Loading retainers" description="Checking recorded service commitments." icon={<CalendarDays size={17}/>} /></div> : visible.length === 0 ? retainerEmpty : (
        <div className="min-w-0">
          <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="retainers-compact-cards" role="list" aria-label="Retainer agreement cards">
            {isLoading ? Array.from({ length: pageSize }).map((_, index) => (
              <div key={index} className="rounded-card border border-line bg-bg p-4" role="status" aria-label="Loading retainer">
                <div className="h-3 w-36 animate-pulse rounded-badge bg-line" />
                <div className="mt-3 h-3 w-24 animate-pulse rounded-badge bg-line" />
                <div className="mt-4 h-8 animate-pulse rounded-control bg-line/60" />
              </div>
            )) : visible.map((item) => {
              const usage = getRetainerUsage(item);
              const meta = healthMeta[item.health];
              return (
                <article key={item.id} data-ams-slug={'client-retainer-card-' + item.id.toLowerCase()} role="listitem" className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-line bg-panel text-[11px] font-semibold text-fg">{item.initials}</div>
                      <div className="min-w-0">
                        <h3 className="break-words text-sm font-semibold text-fg">{item.client}</h3>
                        <p className="mt-1 break-words text-[10px] text-muted">{item.id} · {item.tierRecorded ? tierLabel[item.tier] : 'Tier not recorded'}</p>
                      </div>
                    </div>
                    <span className={'inline-flex shrink-0 items-center gap-1.5 rounded-badge border px-2 py-1 text-[10px] font-medium ' + meta.className}>
                      <span className={'h-1.5 w-1.5 rounded-full ' + meta.dot} />{meta.label}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                    <div className="min-w-0"><p className="text-[10px] text-muted">Monthly value</p><p className="mt-1 break-words text-xs font-semibold tabular-nums text-fg">{item.monthlyValueRecorded ? money(item.monthlyValue) : 'Not recorded'}{item.monthlyValueRecorded && <span className="ml-0.5 text-[10px] font-normal text-muted">/mo</span>}</p></div>
                    <div className="min-w-0"><p className="text-[10px] text-muted">Overage rate</p><p className="mt-1 break-words text-xs font-medium tabular-nums text-fg">{item.overageRateRecorded ? money(item.overageRate) : 'Not recorded'}{item.overageRateRecorded && <span className="ml-0.5 text-[10px] font-normal text-muted">/hr</span>}</p></div>
                    <div className="min-w-0"><p className="text-[10px] text-muted">Committed hours</p><p className="mt-1 text-xs tabular-nums text-fg">{item.committedHoursRecorded ? item.committedHours + ' hrs' : 'Not recorded'}</p></div>
                    <div className="min-w-0"><p className="text-[10px] text-muted">Cycle / renewal</p><p className="mt-1 text-xs text-fg">{item.cycleRecorded ? cycleLabel[item.cycle] : 'Cycle not recorded'}</p><p className={'mt-1 break-words text-[10px] font-medium ' + (isRenewalHighlighted(item.renewal) ? 'text-warning' : 'text-muted')}>{item.renewalRecorded ? 'Renews ' + formatDate(item.renewal) : 'Renewal date not recorded'}</p></div>
                  </div>
                  <div className="mt-3" data-ams-slug="retainer-usage-context">
                    {usage === null ? (
                      <p className="text-xs leading-5 text-muted" role="status">Usage unavailable. Record committed hours above zero and used hours to show utilization or remaining hours.</p>
                    ) : (
                      <>
                        <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] tabular-nums">
                          <span className="text-muted">Hours used</span>
                          <span className={usage >= 95 ? 'font-semibold text-danger' : usage >= 80 ? 'font-semibold text-warning' : 'font-medium text-fg'}>{item.usedHours} / {item.committedHours} hrs · {usage}%</span>
                        </div>
                        <p className="mb-2 text-[10px] text-muted">{getRetainerRemainingHours(item)! >= 0 ? 'Remaining ' + getRetainerRemainingHours(item) + ' hrs' : 'Over commitment by ' + Math.abs(getRetainerRemainingHours(item)!) + ' hrs'}</p>
                        <div className="h-1.5 overflow-hidden rounded-full bg-line/70"><div className={'h-1.5 rounded-full ' + (usage >= 95 ? 'bg-danger' : usage >= 80 ? 'bg-warning' : 'bg-success')} style={{ width: Math.min(100, usage) + '%' }} /></div>
                      </>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-line pt-3"><DashboardControl variant="quiet" onClick={() => setSelectedRetainer(item)}>View commitment</DashboardControl>

                  </div>
                </article>
              );
            })}
          </div>
          <div className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar" role="region" aria-label="Scrollable retainer register" tabIndex={0}>
          <table className="w-full min-w-[1020px] border-collapse text-left"><caption className="sr-only">Saved retainer terms and recorded usage</caption>
            <thead className="bg-bg"><tr className="border-b border-line text-[11px] font-medium text-muted">
              <th className="px-4 py-2.5"><SortButton label="Client & contract" sortKey="client" activeKey={sortKey} direction={sortDirection} onSort={toggleSort} /></th>
              <th className="px-4 py-2.5 text-right"><SortButton label="Monthly value" sortKey="monthlyValue" activeKey={sortKey} direction={sortDirection} onSort={toggleSort} /></th>
              <th className="px-4 py-2.5 text-right"><SortButton label="Committed hours" sortKey="committedHours" activeKey={sortKey} direction={sortDirection} onSort={toggleSort} /></th>
              <th className="px-4 py-2.5"><SortButton label="Hours used" sortKey="usedHours" activeKey={sortKey} direction={sortDirection} onSort={toggleSort} /></th>
              <th className="px-4 py-2.5 text-right">Overage rate</th><th className="px-4 py-2.5">Cycle / renewal</th>
              <th className="px-4 py-2.5 text-center"><SortButton label="Status" sortKey="health" activeKey={sortKey} direction={sortDirection} onSort={toggleSort} /></th><th className="px-4 py-2.5 text-right">Actions</th>
            </tr></thead>
            <tbody>
              {isLoading ? Array.from({ length: pageSize }).map((_, index) => <tr key={index} className="border-b border-line last:border-0">{Array.from({ length: 8 }).map((__, cell) => <td key={cell} className="px-4 py-4"><div className="h-3 w-full max-w-28 animate-pulse rounded-badge bg-line" /></td>)}</tr>) :
               visible.map((item) => {
                 const usage = getRetainerUsage(item); const meta = healthMeta[item.health];
                 return <tr key={item.id} data-ams-slug={'client-retainer-' + item.id.toLowerCase()} className="border-b border-line last:border-0 transition-colors hover:bg-bg/70">
                                      <td className="px-4 py-3"><div className="flex items-center gap-2.5"><div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control border border-line bg-bg text-[11px] font-semibold text-fg">{item.initials}</div><div className="min-w-0"><div className="truncate text-xs font-semibold text-fg">{item.client}</div><div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted"><span className="tabular-nums">{item.id}</span><span>•</span><span>{item.tierRecorded ? tierLabel[item.tier] : 'Tier not recorded'}</span></div></div></div></td>
                   <td className="px-4 py-3 text-right text-xs font-medium tabular-nums text-fg">{item.monthlyValueRecorded ? money(item.monthlyValue) + '/mo' : 'Not recorded'}</td>
                   <td className="px-4 py-3 text-right text-xs font-medium tabular-nums text-fg">{item.committedHoursRecorded ? item.committedHours + ' hrs' : 'Not recorded'}</td>
                   <td className="px-4 py-3"><div className="w-32 max-w-full">{usage === null ? <span className="text-xs text-muted" role="status">Usage unavailable</span> : <><div className="mb-1 flex items-center justify-between text-[10px] tabular-nums"><span className="font-medium text-fg">{item.usedHours} / {item.committedHours} hrs</span><span className={usage >= 95 ? 'font-semibold text-danger' : usage >= 80 ? 'font-semibold text-warning' : 'text-muted'}>{usage}%</span></div><p className="mb-1 text-[10px] text-muted">{getRetainerRemainingHours(item)! >= 0 ? 'Remaining ' + getRetainerRemainingHours(item) + ' hrs' : 'Over commitment by ' + Math.abs(getRetainerRemainingHours(item)!) + ' hrs'}</p><div className="h-1.5 overflow-hidden rounded-full bg-line/70"><div className={'h-1.5 rounded-full ' + (usage >= 95 ? 'bg-danger' : usage >= 80 ? 'bg-warning' : 'bg-success')} style={{ width: Math.min(100, usage) + '%' }} /></div></>}</div></td>
                   <td className="px-4 py-3 text-right text-xs font-medium tabular-nums text-fg">{item.overageRateRecorded ? money(item.overageRate) + '/hr' : 'Not recorded'}</td>
                   <td className="px-4 py-3 text-[11px] text-muted"><div>{item.cycleRecorded ? cycleLabel[item.cycle] : 'Cycle not recorded'}</div><div className={(isRenewalHighlighted(item.renewal) ? 'text-warning ' : 'text-fg ') + 'mt-0.5 font-medium'}>{item.renewalRecorded ? 'Renews ' + formatDate(item.renewal) : 'Renewal date not recorded'}</div></td>
                   <td className="px-4 py-3 text-center"><span className={'inline-flex min-h-6 items-center gap-1.5 rounded-badge border px-2 py-0.5 text-[10px] font-medium ' + meta.className}><span className={'h-1.5 w-1.5 rounded-full ' + meta.dot} />{meta.label}{usage !== null && usage >= 80 ? ' · ' + usage + '%' : ''}</span></td>
<td className="px-4 py-3 text-right"><div className="ams-table-actions flex items-center justify-end gap-1"><DashboardControl variant="quiet" size="compact" onClick={() => setSelectedRetainer(item)}>View commitment</DashboardControl>

                   </div></td>
                 </tr>;
               })}
            </tbody>
          </table>
          </div>
        </div>)}
        {!isLoading && sourceAvailable && records.length > 0 && <AdminTablePagination stablePageSizeMenu fitPageSizeMenuWidth total={filtered.length} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="retainers" slug="retainers-pagination" />}
              </AdminDataTableShell>
      </AdminPanel>}



      <Drawer slug="retainer-inspection-drawer" open={Boolean(selectedRetainer)} onClose={() => setSelectedRetainer(null)} size="xl" title={selectedRetainer?.client || 'Service commitment'} description="Saved retainer terms · client-owned record" footer={<><Button variant="secondary" onClick={() => setSelectedRetainer(null)}>Close</Button></>}>
        {selectedRetainer && <div className="space-y-4">
          <AdminPanel title="Commercial commitment" className="ams-operational-panel ams-overview-panel" bodyClassName="p-4">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div><dt className="text-xs text-muted">Monthly value</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.monthlyValueRecorded ? money(selectedRetainer.monthlyValue) : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Billing cycle</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.cycleRecorded ? cycleLabel[selectedRetainer.cycle] : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Committed hours</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.committedHoursRecorded ? selectedRetainer.committedHours + ' hrs' : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Recorded hours used</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.usedHoursRecorded ? selectedRetainer.usedHours + ' hrs' : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Overage rate</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.overageRateRecorded ? money(selectedRetainer.overageRate) + '/hr' : 'Not recorded'}</dd></div>
              <div><dt className="text-xs text-muted">Renewal</dt><dd className="mt-1 text-sm text-fg">{selectedRetainer.renewalRecorded ? formatDate(selectedRetainer.renewal) : 'Not recorded'}</dd></div>
            </dl>
          </AdminPanel>
          <p className="text-xs leading-5 text-muted">Legacy usage is not verified and cannot be used for billing or client-health decisions. A dedicated service owner is not recorded on the retainer itself; review service scope and billing obligations in the signed agreement.</p>
          <div className="flex flex-wrap gap-2">{selectedRetainer.clientId && <DashboardControl to={'/admin/clients/all-clients?client=' + encodeURIComponent(selectedRetainer.clientId)} icon={<Users size={14} />}>Client 360</DashboardControl>}<DashboardControl to="/admin/contracts" icon={<FileText size={14} />}>Contracts & SOWs</DashboardControl></div>
        </div>}
      </Drawer>

    </AdminPageShell>
  );
};

export default AdminClientRetainers;
