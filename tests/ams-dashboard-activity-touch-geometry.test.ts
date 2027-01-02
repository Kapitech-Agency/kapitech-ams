import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const source=readFileSync('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
const css=readFileSync('src/components/admin/DashboardTasklyWorkspace.css','utf8');
const root=postcss.parse(css);
const section=css.slice(css.lastIndexOf('/* Recent activity: one intrinsic toolbar row'));
const properties=(selectorPart:string) => {
  const rules:any[]=[];
  root.walkRules(rule => { if(rule.selector.includes(selectorPart)) rules.push(rule); });
  return rules;
};
test('Recent activity uses definite compound height for desktop and coarse-pointer Safari',()=>{
  const slot=properties('.ams-dashboard-activity-panel .ams-dashboard-activity-tools :is(.ams-dashboard-activity-search,.ams-dashboard-select-trigger,.ams-dashboard-activity-reset)').at(-1);
  assert.ok(slot,'shared control height must be the final scoped V2 rule');
  for(const prop of ['height','min-height','max-height']) assert.equal(slot.nodes.find((node:any)=>node.prop===prop)?.value,'var(--ams-activity-control-height)');
  assert.match(section,/--ams-activity-control-height:var\(--ams-space-36,2\.25rem\)/);
  assert.match(section,/@media\(max-width:899px\),\(pointer:coarse\)\{[\s\S]*?--ams-activity-control-height:var\(--ams-space-48\)/);
  const input=properties('.ams-dashboard-activity-panel .ams-dashboard-activity-search input').at(-1);
  assert.equal(input.nodes.find((node:any)=>node.prop==='height')?.value,'auto');
  assert.equal(input.nodes.find((node:any)=>node.prop==='min-height')?.value,'0');
  assert.equal(input.nodes.find((node:any)=>node.prop==='flex')?.value,'1 1 0');
  assert.doesNotMatch(css,/\.ams-dashboard-activity-tools :is\(\.ams-dashboard-activity-search,\.ams-dashboard-select-trigger\)\{\s*min-height:var\(--ams-space-48\);max-height:none;height:auto/);
  assert.match(source,/data-ams-focus-owner="compound"/);
});
test('Search expands, filters align to their slots, and invisible reset occupies no grid track',()=>{
  assert.match(source,/data-ams-reset-visible=\{hasActivityFilters \? 'true' : 'false'\}/);
  assert.match(source,/className="ams-dashboard-activity-tool-actions"[^>]*hidden=\{!hasActivityFilters\}/);
  assert.match(section,/data-ams-reset-visible="false"\]\{\s*grid-template-columns:minmax\(0,1fr\) minmax\(0,24rem\);\s*grid-template-areas:"search filters"/);
  assert.match(section,/\.ams-dashboard-activity-tool-actions\[hidden\]\{display:none\}/);
  assert.match(section,/\.ams-dashboard-activity-filter-group\{\s*display:grid;width:100%;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\) minmax\(0,1\.25fr\)/);
  assert.match(section,/@container ams-activity-toolbar \(max-width:750px\)/);
  assert.match(section,/@container ams-activity-toolbar \(max-width:500px\)/);
});
test('portfolio is directly visible and its neighbouring cards size to content',()=>{
  assert.match(source,/title="Project portfolio insights"/);
  assert.doesNotMatch(source,/<details[^>]*ams-dashboard-portfolio-disclosure/);
  assert.doesNotMatch(source,/rememberPortfolioProgressHeight/);
  assert.doesNotMatch(section,/--ams-closed-project-progress-height/);
  assert.match(section,/Owner visual review: natural content height/);
});