import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(file:string)=>readFile(file,'utf8');

test('Finance presentation moves only supported creation actions into the header and retains legacy routes',async()=>{
 const page=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
 const child=await read('src/pages/admin/AdminInvoicing.tsx');
 assert.match(page,/embeddedView="quotations" headerCreateAction/);
 assert.match(page,/embeddedView="invoices" headerCreateAction/);
 assert.match(page,/activeTab.key==='quotations'.*hasAdminPermission\('canManageCrm'\).*canManageFinanceRecords.*action=create-quotation/);
 assert.match(page,/activeTab.key==='revenue' && canManageFinanceRecords.*action=create-invoice/);
 assert.match(child,/embeddedView!=='quotations' \|\| !canManageProposals \|\| loading \|\| quotationLoading/);
 assert.match(child,/canManageProposals && !headerCreateAction/);
 assert.match(child,/embeddedView !== 'receivables' && embeddedView !== 'invoices'/);
 assert.match(child,/if \(invoiceSourceBlocked\)/);
});
test('comparison display withholds unavailable values without altering existing finance formulas',async()=>{
 const page=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
 assert.match(page,/dashboardRange && previousDashboardRange \? dashboardComparisonRows.map/);
 assert.match(page,/cash-bank-transaction:/);
 assert.match(page,/cells:\[row.cells\[0\],'Unavailable','Unavailable','Unavailable'\]/);
 assert.match(page,/rows=\{comparisonSourceRows\}/);
 assert.match(page,/Selected: \{dashboardRange/);
 assert.match(page,/Previous: \{previousDashboardRange/);
});
test('Team directory fits desktop content and resource/time filters use same disclosure toolbar while totals keep their source',async()=>{
 const team=await read('src/pages/admin/AdminTeams.tsx');
 const time=await read('src/pages/admin/AdminTimeLogs.tsx');
 assert.match(team,/ams-team-directory-table ams-team-compact-roster w-full min-w-\[960px\]/);
 assert.match(team,/<AdminFilterToolbar\s+slug="capacity-allocation-filters"/);
 assert.match(team,/<AdminFilterToolbar slug="time-logs-filters"/);
 assert.match(time,/<AdminFilterToolbar slug="time-tracking-filters"/);
 assert.match(time,/const totalMinutes = useMemo\(\(\) => scopedLogs.reduce/);
 assert.match(time,/registerSearch.trim\(\).toLowerCase/);
 assert.match(time,/text search narrows the register only/);
 assert.match(time,/source needs review/i);
});
