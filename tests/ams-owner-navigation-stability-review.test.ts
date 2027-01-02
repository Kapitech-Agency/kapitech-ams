import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {getAmsModuleSubnavigation,isAmsModuleSubnavigationItemActive} from '../src/lib/amsModuleSubnavigation';
import {canAccessAmsRoute} from '../src/lib/amsNavigationAccess';
const read=(path:string)=>readFileSync(path,'utf8');
test('Recorded time is an authorized Team & Capacity drill-down, not a standalone workspace',()=>{
 const items=getAmsModuleSubnavigation('team','Admin');
 assert.deepEqual(items.map(i=>i.key),['team','people-ops','vendors']);
 assert.equal(isAmsModuleSubnavigationItemActive(items[0],'/admin/time-logs','?preview=timesheet-control'),true);
 assert.equal(canAccessAmsRoute('PM','/admin/time-logs'),true);
 assert.match(read('src/pages/admin/AdminTeams.tsx'),/View recorded time/);
 const logs=read('src/pages/admin/AdminTimeLogs.tsx');
 assert.match(logs,/Back to Team & Capacity/);
 assert.match(logs,/Open Tasks & Execution/);
 assert.match(logs,/preview=timesheet-control/);
});
test('Inbox queue alignment and fixed register geometry do not depend on message selection',()=>{
 const css=read('src/components/admin/inbox/MessageWorkspace.css');
 assert.match(css,/ams-v2-inbox-queue-block\{margin-inline-start:auto/);
 assert.match(css,/ams-message-workspace\.is-review-split>\.ams-message-register\{align-self:start;overflow-anchor:none/);
 assert.doesNotMatch(css,/:has\(\.ams-v2-inbox-review\) \.ams-message-(?:panel-heading|row-select|rows|review-footer)/);
});
test('Route placeholder uses static non-data heading geometry and retains the access gate',()=>{
 const frame=read('src/components/admin/AdminWorkspaceTransitionFrame.tsx');
 assert.match(frame,/ams-transition-header-line--title/);
 assert.doesNotMatch(frame,/clientTitles|Loading authorized workspace records/);
 assert.match(read('src/pages/admin/AdminLayout.tsx'),/verifyingAccess\?<AdminWorkspaceTransitionFrame label="Verifying module access" \/>:<Outlet \/>/);
 assert.match(read('index.html'),/rel="preload" href="\/fonts\/DM-Sans-Regular.ttf"/);
});
test('Dashboard only removes decorative heading icons',()=>{
 assert.match(read('src/components/admin/PersonalOverview.tsx'),/title="My priorities"/);
 assert.match(read('src/components/admin/FinanceApprovalCenter.tsx'),/title="Finance Approval Center"/);
});
