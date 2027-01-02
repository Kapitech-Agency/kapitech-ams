import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {getDropdownBounds,clampDropdownLeft} from '../src/lib/dropdownGeometry';

test('zoomed visual viewport includes horizontal and vertical offset',()=>{
  const bounds=getDropdownBounds({width:850,height:600,offsetLeft:240,offsetTop:100},8);
  assert.deepEqual(bounds,{left:248,right:1082,top:108,bottom:692});
  assert.equal(clampDropdownLeft(742,1042,300,'left',bounds),742);
  assert.equal(clampDropdownLeft(742,1042,300,'right',bounds),742);
});

test('drawer-owned matched menus cannot escape the drawer or drift from a visible anchor',()=>{
  // Reproduce a wide control at the right side of a horizontally zoomed viewport.
  const drawer={left:730,right:1402,top:50,bottom:1000};
  const bounds=getDropdownBounds({width:1150,height:700,offsetLeft:240,offsetTop:60},8,drawer);
  const control={left:760,right:1362,width:602};
  assert.equal(clampDropdownLeft(control.left,control.right,control.width,'left',bounds),760);
  assert.equal(clampDropdownLeft(control.left,control.right,control.width,'right',bounds),760);
  assert.equal(bounds.top,68);
  assert.equal(bounds.bottom,752);
  // A zoomed and clipped viewport restricts the popup to the visible intersection.
  const narrow=getDropdownBounds({width:850,height:700,offsetLeft:0},8,drawer);
  assert.equal(narrow.left,738);
  assert.equal(narrow.right,842);
  const visibleWidth=Math.min(control.width,narrow.right-narrow.left);
  assert.equal(clampDropdownLeft(control.left,control.right,visibleWidth,'left',narrow),738);
  assert.deepEqual(getDropdownBounds({width:1280,height:720},8,{left:832,right:1280,top:0,bottom:720}),{left:840,right:1272,top:8,bottom:712});
});

test('Accounting selectors and dates use the same drawer-owned stable portal',async()=>{
  const read=(path:string)=>readFile(new URL('../'+path,import.meta.url),'utf8');
  const source=await read('src/pages/admin/AdminFinanceWorkspace.tsx');
  const select=await read('src/components/ui/CustomSelect.tsx');
  const portal=await read('src/components/ui/DropdownPortal.tsx');
  assert.match(source,/withinDrawer=\{accountingEditor\}/);
  assert.match(source,/<CustomSelect stable withinDrawer value=\{String\(line.accountCode/);
  assert.match(select,/withinDrawer=\{withinDrawer\}/);
  assert.match(portal,/offsetLeft: viewport\?\.offsetLeft/);
  assert.match(portal,/offsetTop: viewport\?\.offsetTop/);
  assert.match(portal,/getDropdownBounds\(/);
  assert.match(portal,/left - drawerRect.left - drawer.clientLeft/);
});

test('Drawer fields, calendar actions, and notification rows share bounded geometry',async()=>{
 const read=(path:string)=>readFile(new URL('../'+path,import.meta.url),'utf8');
 const css=await read('src/index.css');
 const date=await read('src/components/ui/CustomDatePicker.tsx');
 const portal=await read('src/components/ui/DropdownPortal.tsx');
 const capacity=await read('src/components/admin/team/CapacityContent.tsx');
 const notification=await read('src/components/admin/AdminNotificationCenter.css');
 const sales=await read('src/pages/admin/AdminSales.tsx');
 assert.match(css,/ams-schedule-editor\{display:grid;gap:20px/);
 assert.match(css,/width:100%;max-width:100%;min-width:0;height:40px;min-height:40px/);
 assert.match(date,/matchAnchorWidth=\{matchAnchorWidth && !stableDrawer\}/);
 assert.match(date,/ams-popover-surface w-\[320px\]/);
 assert.match(date,/ams-calendar-action text-xs font-medium/);
 assert.match(portal,/anchorRef.current\?\.closest\('\.ams-drawer, \.ams-modal'\)/);
 assert.match(capacity,/aria-label="Recorded schedule history"/);
 assert.match(notification,/margin:0 var\(--ams-space-12\) var\(--ams-space-8\)/);
 assert.match(sales,/<SalesScheduleFields value=\{schedule\} onChange=\{T\}/);
 assert.match(sales,/Choose a schedule date, hour and minute/);
});

test('popups inside either type of dialog share its focus and clipping boundary',async()=>{
 const portal=await import('node:fs/promises').then(fs=>fs.readFile('src/components/ui/DropdownPortal.tsx','utf8'));
 assert.match(portal,/anchor\.closest\('\.ams-drawer, \.ams-modal'\)/);
 assert.match(portal,/anchorRef.current\?\.closest\('\.ams-drawer, \.ams-modal'\)/);
 assert.doesNotMatch(portal,/Math.max\(120, availableHeight\)/);
});