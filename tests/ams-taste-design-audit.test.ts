import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Taste audit: shared workspace uses one unboxed, readable empty-state contract', async () => {
  const css = await readFile('src/components/admin/DashboardEmptyState.css','utf8');
  assert.match(css,/container:ams-workspace-empty \/ inline-size/);
  assert.match(css,/min-height:92px;[\s\S]*?border:0;[\s\S]*?background:transparent/);
  assert.match(css,/ams-dashboard-empty__eyebrow[\s\S]*?clip:rect\(0,0,0,0\)/);
  assert.match(css,/ams-dashboard-empty__title[\s\S]*?font-size:14px/);
  assert.match(css,/ams-dashboard-empty__description[\s\S]*?font-size:13px/);
  assert.match(css,/@container ams-workspace-empty \(min-width:450px\)/);
  assert.match(css,/ams-dashboard-empty--success[\s\S]*?var\(--success\)/);
});

test('Taste audit: utility controls have readable labels, flat icons and non-red keyboard focus', async () => {
  const css = await readFile('src/components/admin/DashboardControls.css','utf8');
  assert.match(css,/--ams-dashboard-instance-padding:0 10px/);
  assert.match(css,/width: 16px;\n  height: 16px;[\s\S]*?background: transparent/);
  assert.match(await readFile('src/index.css','utf8'), /outline:2px solid var\(--ams-focus-color\) !important; outline-offset:-2px !important; box-shadow:none !important/);
  assert.match(css,/Dashboard card-action baseline[\s\S]*?height: 36px;[\s\S]*?font-size: 12px/);
});

test('Taste audit: compact empty Finance chart, unselected Inbox inspector, and CMS pillar labels remain semantic', async () => {
  const [finance, chart, inbox, cms] = await Promise.all([
    readFile('src/components/admin/OperationalWorkspace.css','utf8'),
    readFile('src/components/charts/DashboardCharts.tsx','utf8'),
    readFile('src/components/admin/inbox/MessageWorkspace.css','utf8'),
    readFile('src/pages/admin/AdminCmsProjects.tsx','utf8'),
  ]);
  assert.match(finance,/ams-finance-trend-empty[^}]*min-height:116px/);
  assert.match(chart,/ams-trend-chart__empty-overlay/);
  assert.match(inbox,/ams-message-workspace > \.ams-message-register \{ grid-column:1\/-1/);
  assert.doesNotMatch(cms,/border-accent\/25[^"]*">\{project\.pillar/);
  assert.match(cms,/handleTogglePublished\(project\)/);
  assert.match(cms,/handleDelete\(project\.id, project\.title\)/);
});

test('Taste audit: a loading Dashboard source is displayed as pending, never as a failed source or zero count', async () => {
  const src=await readFile('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
  const css=await readFile('src/components/admin/GlobalExecutiveDashboard.css','utf8');
  assert.match(src,/aria-busy=\{loading \|\| undefined\}/);
  assert.match(src,/loading \? <RefreshCw[\s\S]*?: <AlertTriangle/);
  assert.match(src,/operationalSnapshot\.loading \? 'Loading project portfolio' : 'Project portfolio unavailable'/);
  assert.match(src,/count:operationalSnapshot\.projects === null \? '—' : activeDashboardProjectFilterCounts\.all/);
  assert.match(css,/ams-dashboard-state--loading \.ams-dashboard-state__icon \{[\s\S]*?color:var\(--muted\)/);
});

test('Taste audit: register loading is a responsive, accessible, inert table/list surface', async () => {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createRequire } = await import('node:module');
  const { buildSync } = await import('esbuild');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
  const bundle=buildSync({entryPoints:[path.join(root,'src/components/admin/AdminModulePrimitives.tsx')],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
  const compiled={exports:{} as any};
  new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),compiled,compiled.exports);
  const markup=renderToStaticMarkup(createElement(compiled.exports.AdminRegisterLoading,{label:'Loading register',columns:['Title','Status','Actions'],rows:2}));
  assert.match(markup,/role="status" aria-label="Loading register" aria-busy="true"/);
  assert.match(markup,/min-\[1280px\]:block/);
  assert.match(markup,/min-\[1280px\]:hidden/);
  assert.match(markup,/<table/);
  assert.doesNotMatch(markup,/<button|<a href=/);
  for (const module of ['Projects','Services','Insights','Testimonials','Careers']) {
    const src=await readFile('src/pages/admin/AdminCms'+module+'.tsx','utf8');
    assert.match(src,/<AdminRegisterLoading/);
  }
});

test('Taste audit: pending project and time sources cannot be confused with unavailable or recorded zero', async () => {
  const projects=await readFile('src/components/admin/projects/ProjectDeliveryWorkspaces.tsx','utf8');
  const time=await readFile('src/pages/admin/AdminTimeLogs.tsx','utf8');
  assert.match(projects,/p\.loading \? 'Loading project records…' : 'Project source unavailable'/);
  assert.match(time,/loading && logs\.length===0 \? \{\.\.\.metric,value:'—',context:'Loading time entries'\}/);
});
