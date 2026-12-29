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
test('only genuine empty collapsed project portfolio aligns the desktop lanes; disclosure stays natural',()=>{
  assert.match(source,/data-ams-feature-slug="dashboard-portfolio-disclosure" data-ams-empty=\{operationalSnapshot\.projects !== null && rawProjectRows\.length === 0 \? 'true' : 'false'\}/);
  const layout=section.slice(section.indexOf('/* When the project portfolio'));
  assert.match(layout,/@media\(min-width:1200px\)/);
  assert.match(layout,/\.ams-dashboard-portfolio-disclosure\[data-ams-empty="true"\]:not\(\[open\]\)\)\{\s*align-items:stretch/);
  assert.match(layout,/\.ams-dashboard-work-context>\.ams-dashboard-project-progress-section,[\s\S]*?\.ams-dashboard-work-main>section:last-child\{\s*flex:1 1 auto;display:flex;min-height:0/);
  assert.doesNotMatch(layout,/\.ams-dashboard-portfolio-disclosure\[data-ams-empty="true"\]:not\(\[open\]\)\)>.ams-dashboard-portfolio-disclosure\{/);
});
