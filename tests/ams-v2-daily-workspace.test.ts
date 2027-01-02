import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDashboardDailySignals } from '../src/lib/dashboardPresentation';

test('daily glance distinguishes unavailable versus true empty and does not count closed tasks as completed', () => {
  const today = '2026-12-29';
  assert.deepEqual(getDashboardDailySignals(null,today),{dueToday:null,completed:null,total:null,otherClosed:null});
  assert.deepEqual(getDashboardDailySignals([],today),{dueToday:0,completed:0,total:0,otherClosed:0});
  const records=[{status:'open',dueDate:today},{status:'in_review',dueDate:today},{status:'open',dueDate:'2026-12-28'},{status:'open',dueDate:''},{status:'done',dueDate:today},{status:'archived',dueDate:today},{status:'closed',dueDate:'2026-12-27'}];
  assert.deepEqual(getDashboardDailySignals(records,today),{dueToday:2,completed:1,total:7,otherClosed:2});
});
test('V2 default theme is light, preserves explicit V2 selection and does not read the legacy forced dark setting', async()=>{
 const layout=await readFile('src/pages/admin/AdminLayout.tsx','utf8');
 const start=layout.indexOf("const [theme, setTheme]"),end=layout.indexOf("useEffect(() => {\n    setMobileMenuOpen",start);
 const theme=layout.slice(start,end);
 assert.match(theme,/getItem\('kapitech_ams_theme_v2'\)/);
 assert.match(theme,/if \(saved === 'light' \|\| saved === 'dark'\) return saved;/);
 assert.match(theme,/return 'light';/);
 assert.match(theme,/setItem\('kapitech_ams_theme_v2', theme\)/);
 assert.doesNotMatch(theme,/getItem\('kapitech_ams_theme'\)/);
});
test('V2 daily workspace separates task priorities from a single actionable Inbox triage and source-backed progress',async()=>{
 const overview=await readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
 const focus=overview.indexOf('data-ams-feature-slug="dashboard-delivery-desk"');
 const taskFilters=overview.indexOf('ariaLabel="Task queue filters"',focus);
 const inbox=overview.indexOf('data-ams-feature-slug="dashboard-inbox-triage"',taskFilters);
 const deadlines=overview.indexOf('data-ams-feature-slug="dashboard-delivery-commitments"',inbox);
 const progress=overview.indexOf('data-ams-feature-slug="dashboard-v2-work-progress"',deadlines);
 const projects=overview.indexOf('data-ams-feature-slug="dashboard-project-progress"',progress);
 assert.ok(focus>=0&&taskFilters>focus&&inbox>taskFilters&&deadlines>inbox&&progress>deadlines&&projects>progress);
 assert.doesNotMatch(overview.slice(focus,inbox),/inboxTriageSummary|Priority inbox work/);
 assert.match(overview.slice(inbox,deadlines),/saved=unassigned/);
 assert.match(overview.slice(inbox,deadlines),/saved=unread/);
 assert.match(overview.slice(inbox,deadlines),/getInboxMessageSubject\(lead\)/);
 assert.match(overview.slice(focus,inbox),/hidden=\{operationalSnapshot.tasks !== null && activeDashboardTasks.length === 0\}/);
 assert.match(overview.slice(progress,projects),/dashboardTaskSourceCount === 0/);
 assert.match(overview.slice(progress,projects),/ams-dashboard-task-state-track/);
});
test('V2 Analytics reveals actual pipeline detail on demand, keeps independent lanes and gates reports by authorization',async()=>{
 const source=await readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
 const start=source.indexOf('const AnalyticsView: React.FC');
 const end=source.indexOf('type DashboardCalendarPeriodFilterProps',start);
 const a=source.slice(start,end);
 const css=await readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
 const main=a.indexOf('aria-label="Financial analysis"'), context=a.indexOf('aria-label="Project and sales analysis"');
 const financial=a.indexOf('dashboard-analytics-financial-report'), projects=a.indexOf('dashboard-analytics-project-status-report'), inquiry=a.indexOf('dashboard-v2-inquiry-summary'), recv=a.indexOf('dashboard-analytics-receivables-report'), details=a.indexOf('id="dashboard-inquiry-details"');
 assert.ok(main>=0&&financial>main&&recv>financial&&context>recv&&projects>context&&inquiry>projects&&details>inquiry);
 assert.match(a,/\{canOpenInbox \? \(\s*<details id="dashboard-inquiry-details"/);
 assert.match(a,/<DashboardControl variant="action"[\s\S]*?ariaExpanded=\{inquiryDetailsOpen\} ariaControls="dashboard-inquiry-details"/);
 assert.match(a,/<InfoDisclosureSummary>Detailed sales inquiry analysis<\/InfoDisclosureSummary>/);
 const shared = await readFile('src/components/admin/DashboardControls.tsx','utf8');
 assert.match(shared,/aria-expanded=\{ariaExpanded\} aria-controls=\{ariaControls\}/);
 assert.match(a,/\{\(canOpenInvoiceRegister \|\| canOpenExpenseRegister\) \? \(/);
 assert.match(a,/\{canOpenProjects \? \(\s*<section className="min-w-0" data-ams-feature-slug="dashboard-analytics-project-status-report"/);
 assert.match(a,/\{canOpenInvoiceRegister \? \(\s*<section className="min-w-0" data-ams-feature-slug="dashboard-analytics-receivables-report"/);
 assert.match(css,/ams-v2-analytics-layout:has\(\.ams-v2-analytics-main:not\(:empty\)\):has\(\.ams-v2-analytics-context:not\(:empty\)\)\{grid-template-columns:minmax\(0,1.9fr\) minmax\(0,1fr\)/);
 assert.match(a,/aria-busy="true" aria-label="Loading analytics"/);
});
test('V2 Analytics parent stacks the two-lane layout and disclosure instead of retaining the legacy two-column parent grid',async()=>{
 const css=await readFile('src/components/admin/DashboardTasklyWorkspace.css','utf8');
 assert.match(css,/\.ams-shell\.ams-v2 \.ams-dashboard-v2 \.ams-dashboard-analytics-workspace\[data-ams-feature-slug="dashboard-analytics-workspace"\] \{[\s\S]*?display:flex;flex-direction:column;align-items:stretch;gap:16px;[\s\S]*?grid-template-columns:none;grid-template-areas:none;/);
 assert.match(css,/> :is\(\.ams-v2-analytics-layout,\.ams-v2-analysis-disclosure\) \{[\s\S]*?width:100%;min-width:0;max-width:none;height:auto;align-self:stretch;/);
});
