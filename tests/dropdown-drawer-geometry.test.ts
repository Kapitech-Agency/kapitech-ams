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
  // Even a clipped viewport must not move a matched menu left of the drawer.
  const narrow=getDropdownBounds({width:850,height:700,offsetLeft:0},8,drawer);
  assert.equal(clampDropdownLeft(control.left,control.right,control.width,'left',narrow),760);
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
