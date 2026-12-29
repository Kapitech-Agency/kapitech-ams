import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, FileText, WalletCards, CircleDollarSign } from 'lucide-react';
import { api } from '../../lib/apiClient';
import { AdminModuleHeader, AdminModuleNotice, AdminPageShell } from '../../components/admin/AdminModulePrimitives';
import { AdminDataTableShell, AdminPanel, AdminMetricStrip, AdminTablePagination } from '../../components/admin/AdminModulePrimitives';
import { AdminFilterToolbar } from '../../components/admin/AdminFilterToolbar';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { FinanceRecordSurface } from '../../components/admin/finance/FinanceRecordSurface';
import { AdminWorkspaceBreadcrumb } from '../../components/admin/AdminModulePrimitives';

type ProjectProfitabilityRow = {
  projectId: string;
  projectName: string;
  clientName: string;
  projectStatus: string;
  currency: string;
  budget: number | null;
  invoiced: number;
  collected: number;
  outstanding: number;
  recordedCosts: number;
  contribution: number;
  marginPercent: number | null;
};

const currencyFormatter = (currency: string, value: number) => {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'IDR';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: safeCurrency,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
};

const statusLabel = (value: string) => value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

export const AdminProjectProfitability: React.FC = () => {
  const [projects, setProjects] = useState<ProjectProfitabilityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [page,setPage] = useState(1);
  const [pageSize,setPageSize] = useState(10);

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await api.finance.getProjectProfitability();
      if (!response.success || !Array.isArray(response.data?.projects)) {
        setError(response.error || 'Project profitability data is temporarily unavailable.');
        return;
      }
      setProjects(response.data.projects);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Project profitability data is temporarily unavailable.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible' && !loading && !refreshing) void load(true); };
    const timer = window.setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange',refresh); };
  }, [load,loading,refreshing]);

  const visibleProjects = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query) return projects;
    return projects.filter((project) =>
      [project.projectName, project.clientName, project.projectStatus, project.currency]
        .some((value) => String(value || '').toLowerCase().includes(query))
    );
  }, [projects, searchText]);

  const currentPage=Math.min(page,Math.max(1,Math.ceil(visibleProjects.length/pageSize)));
  useEffect(()=>setPage(1),[searchText,pageSize]);
  useEffect(()=>{if(page!==currentPage)setPage(currentPage);},[page,currentPage]);
  const visiblePage=visibleProjects.slice((currentPage-1)*pageSize,currentPage*pageSize);

  const idrRows = useMemo(() => projects.filter((project) => project.currency === 'IDR'), [projects]);
  const idrCollected = idrRows.reduce((sum, project) => sum + project.collected, 0);
  const idrOutstanding = idrRows.reduce((sum, project) => sum + project.outstanding, 0);
  const idrCosts = idrRows.reduce((sum, project) => sum + project.recordedCosts, 0);
  const idrContribution = idrRows.reduce((sum, project) => sum + project.contribution, 0);
  const projectCount = new Set(projects.map((project) => project.projectId)).size;

  return (
    <AdminPageShell featureSlug="project-profitability-aggregate-workspace" className="ams-operational-workspace ams-finance-spend-workspace">
      <AdminModuleHeader
        slug="project-profitability-header"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Finance','Projects & Budgets','Project Financials']}/>}
        title="Project Financials"
        description="Project-level commercial performance and recorded costs. Individual vendor and employee rates are not shown in this workspace."
        className="mb-0"

      />

      {error && (
        <AdminModuleNotice tone="danger" slug="project-profitability-error">
          <div className="flex min-w-0 items-start gap-2">
            <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error} Previously loaded rows may be stale; summary amounts are withheld.</span>
          </div>
          <button type="button" className="ml-auto text-xs font-semibold text-fg underline underline-offset-2" onClick={() => void load()}>
            Retry
          </button>
        </AdminModuleNotice>
      )}



      <div className="min-w-0 space-y-4">
      <AdminFilterToolbar slug="project-profitability-search" searchValue={searchText} onSearchChange={setSearchText} searchLabel="Search project profitability" searchPlaceholder="Search project or client" activeFilterCount={0} onReset={() => setSearchText('')} />
      <AdminPanel className="ams-operational-panel ams-overview-panel" slug="project-profitability-table" title="Project-level financial summary" description="Figures remain separated by currency; only project aggregates are returned to this view."><AdminDataTableShell embedded>
      {loading ? <div className="p-4 text-xs text-muted" role="status">Loading aggregate project data…</div> : !visibleProjects.length ? <DashboardEmptyState inset eyebrow="Project finance" title={error ? 'Project data unavailable' : 'No matching projects'} description={error ? 'Retry to load the aggregate project source.' : 'No project profitability records match this search.'} /> : (
        <FinanceRecordSurface caption="Project-level financial summary">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-bg/60 text-[10px] font-semibold uppercase tracking-wide text-muted">
                <th scope="col" className="px-4 py-3 sm:px-5">Project / Client</th>
                <th scope="col" className="px-3 py-3">Status</th>
                <th scope="col" className="px-3 py-3 text-right">Budget</th>
                <th scope="col" className="px-3 py-3 text-right">Invoiced</th>
                <th scope="col" className="px-3 py-3 text-right">Collected</th>
                <th scope="col" className="px-3 py-3 text-right">Outstanding</th>
                <th scope="col" className="px-3 py-3 text-right">Recorded costs</th>
                <th scope="col" className="px-3 py-3 text-right">Contribution</th>
                <th scope="col" className="px-4 py-3 text-right sm:px-5">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visiblePage.map((project) => (
                <tr key={project.projectId + ':' + project.currency} className="transition-colors hover:bg-bg/40">
                  <td className="px-4 py-3 sm:px-5">
                    <p className="font-medium text-fg">{project.projectName || 'Untitled project'}</p>
                    <p className="mt-1 text-[10px] text-muted">{project.clientName || 'No client linked'} · {project.currency}</p>
                  </td>
                  <td className="px-3 py-3 text-muted">{statusLabel(project.projectStatus)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-muted">{project.budget == null ? '—' : currencyFormatter(project.currency, project.budget)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-fg">{currencyFormatter(project.currency, project.invoiced)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-fg">{currencyFormatter(project.currency, project.collected)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-muted">{currencyFormatter(project.currency, project.outstanding)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-muted">{currencyFormatter(project.currency, project.recordedCosts)}</td>
                  <td className="px-3 py-3 text-right tabular-nums font-medium text-fg">{currencyFormatter(project.currency, project.contribution)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg sm:px-5">{project.marginPercent == null ? '—' : project.marginPercent.toFixed(1) + '%'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </FinanceRecordSurface>)}

        {visibleProjects.length > 0 && <AdminTablePagination slug="project-profitability-pagination" total={visibleProjects.length} page={currentPage} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="projects"/>}
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <p className="text-[10px] leading-4 text-muted">
            Aggregate formula: collected revenue minus recorded expenses. This is a management contribution indicator, not a fully allocated accounting profit unless all project costs have been recorded and classified.
          </p>
        </div>
</AdminDataTableShell></AdminPanel>

      <section aria-label="Aggregate profitability metrics">
        <AdminMetricStrip className="gap-4" metrics={[
          {id:'profitability-project-count',label:'Projects in report',value:loading||error?'—':String(projectCount),context:'Distinct projects across currencies',icon:<FileText size={15}/>},
          {id:'profitability-collected-idr',label:'Collected · IDR only',value:loading||error?'—':currencyFormatter('IDR', idrCollected),context:'Recorded invoice payments',icon:<WalletCards size={15}/>},
          {id:'profitability-outstanding-idr',label:'Outstanding · IDR only',value:loading||error?'—':currencyFormatter('IDR', idrOutstanding),context:'Open issued invoice balances',icon:<WalletCards size={15}/>},
          {id:'profitability-contribution-idr',label:'Contribution · IDR only',value:loading||error?'—':currencyFormatter('IDR', idrContribution),context:'Collected less recorded expenses ('+(loading||error?'—':currencyFormatter('IDR', idrCosts))+' costs)',icon:<CircleDollarSign size={15}/>}
        ]}/>
      </section>
      </div>
    </AdminPageShell>
  );
};

export default AdminProjectProfitability;
