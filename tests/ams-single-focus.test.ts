import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import postcss from 'postcss';
const read=(file:string)=>fs.readFile(file,'utf8');
async function cssFiles(dir:string):Promise<string[]> {
  const children=await fs.readdir(dir,{withFileTypes:true});
  return (await Promise.all(children.map(entry=>entry.isDirectory()?cssFiles(path.join(dir,entry.name)):Promise.resolve(entry.name.endsWith('.css')?[path.join(dir,entry.name)]:[])))).flat();
}
test('AMS has one global named focus layer with field-border and inset-action treatments',async()=>{
  const source=await read('src/index.css');
  assert.match(source,/^@layer ams-focus, theme, base, components, utilities;/);
  const root=postcss.parse(source);
  const layer=root.nodes.find(n=>n.type==='atrule'&&n.name==='layer'&&n.params==='ams-focus'&&n.nodes?.length);
  assert.ok(layer?.type==='atrule');
  const rules=layer.nodes?.filter(n=>n.type==='rule')??[];
  const rule=(part:string)=>{const r=rules.find(n=>n.type==='rule'&&n.selector.includes(part));assert.ok(r?.type==='rule',part);return r};
  const declaration=(r:ReturnType<typeof rule>,name:string,value:string)=>{const d=r.nodes.find(n=>n.type==='decl'&&n.prop===name);assert.ok(d?.type==='decl',name);assert.equal(d.value,value);assert.equal(d.important,true);};
  const fields=rule('textarea,select):focus');
  declaration(fields,'border-color','var(--ams-focus-color)');declaration(fields,'outline','none');declaration(fields,'box-shadow','none');
  const invalid=rule('[aria-invalid="true"]:focus');
  declaration(invalid,'border-color','var(--danger)');declaration(invalid,'outline','none');
  const owner=rule('[data-ams-focus-owner="compound"]:has(:is(input,textarea):focus)');
  declaration(owner,'border-color','var(--ams-focus-color)');declaration(owner,'outline','none');
  const inner=rule('[data-ams-focus-owner="compound"] :is(input,textarea)');
  declaration(inner,'border-color','transparent');declaration(inner,'outline','none');declaration(inner,'box-shadow','none');
  const action=rule(':focus-visible:not(:where(');
  declaration(action,'outline','2px solid var(--ams-focus-color)');declaration(action,'outline-offset','-2px');declaration(action,'box-shadow','none');
  const trigger=rule('.ams-stable-period-trigger):is(:focus');
  declaration(trigger,'border-color','var(--ams-focus-color)');declaration(trigger,'outline','none');declaration(trigger,'box-shadow','none');
});
test('no competing focus-paint declarations remain in module CSS; compound and popup fields identify one owner',async()=>{
  for(const file of await cssFiles('src')){
    if(path.normalize(file)===path.normalize('src/index.css'))continue;
    const css=postcss.parse(await read(file));
    css.walkRules(rule=>{
      if(!/:focus(?:-visible|-within)?\b/.test(rule.selector)||rule.selector.includes('::after')||rule.selector.includes('::before')||rule.selector.includes('circle:focus-visible'))return;
      rule.walkDecls(/^(outline(?:-.+)?|box-shadow|border-color)$/,(decl)=>assert.fail(file+': '+rule.selector+' '+decl.prop));
    });
  }
  for(const [file,owner] of [
    ['src/components/admin/AdminFilterToolbar.tsx','compound'],
    ['src/components/ui/CustomCombobox.tsx','compound'],
    ['src/components/admin/CommandPalette.tsx','compound'],
    ['src/components/admin/GlobalExecutiveDashboard.tsx','compound'],
    ['src/components/admin/UserProfileSettingsModal.tsx','compound']
  ])assert.ok((await read(file)).includes('data-ams-focus-owner="'+owner+'"'),file);
  for(const file of ['CustomSelect','CustomDatePicker','InvoiceStatusDropdown'])assert.ok((await read('src/components/ui/'+file+'.tsx')).includes('data-ams-focus-control="field"'),file);
  assert.doesNotMatch(await read('src/components/ui/InvoiceStatusDropdown.tsx'),/isOpen \? 'outline/);
});
