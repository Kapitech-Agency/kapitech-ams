import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
const read=(file:string)=>fs.readFile(new URL('../'+file,import.meta.url),'utf8');
test('Sales keeps register layout during revalidation and never displays a prior query as new results',async()=>{
 const source=await read('src/pages/admin/AdminSales.tsx');
 assert.match(source,/queryKey=JSON.stringify\(\[view,filter.search,filter.status,filter.sort,filter.page,filter.pageSize\]\)/);
 assert.match(source,/setSnapshotKey\(queryKey\)/);
 assert.match(source,/pendingScope=snapshotKey!==queryKey/);
 assert.match(source,/pendingScope\?<tr>[\s\S]*?Loading authorized records/);
 assert.match(source,/pendingScope\?'Loading records…':updating\?'Updating records…'/);
 assert.match(source,/setSnapshot\(null\);setSnapshotKey\(null\)/);
 assert.match(source,/className="ams-sales-kpi-strip"/);
 assert.match(source,/className="ams-sales-target-actions"/);
});
test('Inbox follows the real-time queue without routine refresh and preserves query boundaries',async()=>{
 const source=await read('src/components/admin/inbox/InboxFollowUps.tsx');
 assert.match(source,/useLiveRefresh\(\['inbox','sales','clients'\]/);
 assert.doesNotMatch(source,/Refresh follow-ups|RefreshCw/);
 assert.match(source,/pendingScope=loadedScope!==scopeKey/);
 assert.match(source,/setLoadedScope\(scopeKey\)/);
 assert.match(source,/pendingScope\|\|error\|\|rows.length===0/);
 assert.match(source,/setRows\(\[\]\);setTotal\(0\);setLoadedScope\(null\)/);
 assert.match(source,/className="ams-register-search-field"/);
});
