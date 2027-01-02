import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
const read=(path:string)=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('Team and Capacity separates saved plans and actual time, using the shared toolbar and source guards',async()=>{
 const s=await read('src/pages/admin/AdminTeams.tsx');
 assert.match(s,/AdminWorkspaceBreadcrumb/);
 assert.ok(s.indexOf('slug="team-directory-filters"')<s.indexOf('title="Team roster"'));
 assert.match(s,/slug="team-role-directory-search"/);
 assert.match(s,/visibleRoleDepartmentRows/);
 assert.match(s,/ariaLabel="Allocation workspace"/);
 assert.match(s,/capacitySurface==='plans'/);
 assert.match(s,/capacitySurface==='history'/);
 assert.match(s,/slug="team-capacity-history-search"/);
 assert.match(s,/slug="team-recorded-weekly-summary"/);
 assert.match(s,/sourceAvailability.members===true && sourceAvailability.timeLogs===true/);
 assert.match(s,/filteredCapacityRows.reduce\(\(total,row\)=>total\+row.weeks\[index\].minutes,0\)/);
 assert.match(s,/title="Recorded time by member"/);
 assert.match(s,/No matching members/);
 assert.match(s,/ams-team-history-legend/);
 assert.match(s,/exportCapacityComparison/);
 assert.match(s,/sourceAvailability\.timeLogs === true \? week\.referencePercent/);
 assert.match(s,/slug="team-assignments-search"/);
 assert.doesNotMatch(s,/project\.status !== 'completed'\)\.slice\(0, 12\)/);
 assert.match(s,/CustomDatePicker stableDrawer type="date" value=\{draft.startDate\}/);
 assert.match(s,/CustomDatePicker stableDrawer type="date" value=\{draft.endDate\}/);
 assert.match(s,/calendar[s]? are not connected/i);
 assert.match(s,/defer:\(\)=>loading\|\|refreshing\|\|Boolean\(memberDetail\|\|allocationTarget/);
 assert.match(s,/ariaLabel="Skills workspace"/);
 assert.match(s,/visibleRoleMatrixMembers/);
 assert.match(s,/visibleSkillRows/);
 assert.match(s,/Role focus and linked project technologies/);
});

test('Time Tracking uses drawer-scoped controls, source-backed empty states and a distinct toolbar row',async()=>{
 const s=await read('src/pages/admin/AdminTimeLogs.tsx');
 assert.ok(s.indexOf('slug="time-tracking-filters"')<s.indexOf('data-ams-feature-slug="time-tracking-ledger"'));
 assert.match(s,/scopeLabel="Entry dates" matchDesktopWidth/);
 assert.match(s,/setTimeSourceAvailable\(Boolean\(logsLoaded\)\)/);
 assert.match(s,/!loading && timeSourceAvailable===true && logs.length===0/);
 assert.match(s,/ams-drawer-field-grid/);
 assert.match(s,/CustomSelect stable withinDrawer aria-label="Project"/);
 assert.match(s,/CustomDatePicker stableDrawer aria-label="Entry date"/);
 assert.match(s,/projectSourceAvailable!==true/);
 assert.match(s,/Discard unsaved time entry/);
 assert.match(s,/api\.timeLogs\.create/);
 assert.match(s,/canDeleteAll \|\| log.userId === getAdminSession\(\)\?\.user\?\.id/);
});

test('Vendor directory keeps one canonical register and standalone/embedded filters outside that register',async()=>{
 const s=await read('src/pages/admin/AdminVendors.tsx');
 const register=s.indexOf('<VendorDirectorySurface embedded=');
 assert.ok(s.indexOf('{embedded && directoryFilters}')<register);
 assert.ok(s.indexOf('{!embedded && directoryFilters}')<register);
 assert.match(s,/actions=\{embedded \? actions : undefined\}/);
 assert.match(s,/stable withinDrawer=\{!embedded\}/);
 assert.match(s,/if \(supplierDirty\) setDiscardSupplier\(true\)/);
 assert.match(s,/defer:\(\)=>!canViewVendors\|\|isLoading\|\|isModalOpen\|\|isDrawerOpen\|\|Boolean\(deleteTarget\)/);
 assert.doesNotMatch(s,/useReportingPeriod/);
});
