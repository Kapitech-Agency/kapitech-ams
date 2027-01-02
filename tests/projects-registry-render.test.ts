import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bundle = buildSync({ entryPoints: [path.join(root, 'src/components/admin/projects/ProjectRegistryRecords.tsx')], bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', alias: { 'lucide-react': path.join(root, 'src/lib/untitled-ui-icon-bridge.tsx') }, loader: { '.css': 'empty' } });
const compiled = { exports: {} as any };
const require = createRequire(import.meta.url);
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, compiled, compiled.exports);
const Records = compiled.exports.ProjectRegistryRecords;
const { MemoryRouter } = require('react-router-dom');
const noop = () => {};
const project = {
  id: 'qa-project', slug: 'qa-project', name: 'QA brand and storefront', clientName: 'QA contact', clientCompany: 'QA client',
  serviceCategory: 'Branding and web development', status: 'review', health: 'At Risk', teamLead: 'QA project lead',
  startDate: '2030-01-01', targetEndDate: '2030-03-01', progressPercent: 35, budget: 100,
  tasks: [{ id: 'qa-done', status: 'done' }, { id: 'qa-review', status: 'review' }],
  milestones: [{ id: 'qa-old', title: 'QA completed phase', dueDate: '2020-01-01', completed: true }, { id: 'qa-later', title: 'QA later milestone', dueDate: '2030-02-20', completed: false }, { id: 'qa-next', title: 'QA next milestone', dueDate: '2030-02-01', completed: false }],
};
const defaults = { rows: [project], available: true, loading: false, hasRecords: true, hasFilters: false, onReset: noop, getRecordedCost: () => null, formatDate: (value: string) => value, formatMoney: (value: number) => '$' + value, isOverdue: () => false, onOpen: noop, onDelivery: noop };
const render = (overrides = {}) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Records, { ...defaults, ...overrides })));

test('Registry table is concise while companion cards preserve ownership, milestones and recorded progress', () => {
  const html = render();
  for (const label of ['Project &amp; client', 'Status &amp; health', 'Owner', 'Assigned team', 'Target deadline', 'Delivery &amp; budget', 'QA brand and storefront', 'QA client', 'QA project lead', 'Branding and web development']) assert.ok(html.includes(label), label);
  assert.match(html, /Next: QA next milestone/);
  assert.doesNotMatch(html, /Next: QA completed phase|Next: QA later milestone/);
  assert.match(html, /aria-valuenow="35"/);
  assert.match(html, /1\/2 tasks done/);
  const table=html.slice(html.indexOf('<table'),html.indexOf('</table>'));
  assert.match(table,/<th[^>]*class="ams-registry-owner-cell">Owner<\/th><th[^>]*class="ams-registry-team-cell">Assigned team<\/th>/);
  assert.match(table,/<td class="ams-registry-owner-cell">[\s\S]*?<\/td><td class="ams-registry-team-cell">/);
  assert.match(table,/ams-registry-compact-progress/);
  const ownerCell=table.match(/<td class="ams-registry-owner-cell">[\s\S]*?<\/td>/)?.[0]||'';
  assert.match(ownerCell,/aria-label="Open profile for QA project lead"/);
  assert.match(ownerCell,/title="QA project lead"/);
  assert.doesNotMatch(ownerCell,/ams-profile-identity-label/);
  assert.doesNotMatch(table,/Next: QA next milestone|Start:|1\/2 tasks done/);
});

test('Unknown Finance cost is distinct from a verified zero and budget never becomes actual cost', () => {
  assert.match(render(), /Finance data unavailable/);
  const verified = render({ getRecordedCost: () => 0 });
  assert.doesNotMatch(verified, /Finance data unavailable/);
  assert.match(verified, /\$0.*\/.*\$100/);
});

test('Edit is absent in read-only presentation and only appears when the existing permission gate supplies it', () => {
  assert.doesNotMatch(render(), /aria-label="Edit project/);
  assert.match(render({ onEdit: noop }), /aria-label="Edit project QA brand and storefront"/);
  assert.match(render(), /aria-label="View project QA brand and storefront"/);
  assert.match(render(), /aria-label="Open delivery for QA brand and storefront"/);
});

test('Archived records preserve incomplete delivery evidence without inventing completion timestamps', () => {
  const html = render({ archived: true, rows: [{ ...project, status: 'completed', progressPercent: 60, figmaUrl: 'https://example.invalid/design', repositoryUrl: 'https://example.invalid/code', liveStagingUrl: 'https://example.invalid/staging' }] });
  assert.match(html, /aria-valuenow="60"/);
  assert.match(html, /Target deadlines are not completion timestamps/);
  assert.match(html, /Next: QA next milestone/);
  assert.match(html, /projects-archived-cards/);
  assert.match(html, /Saved references: Design \/ Repository \/ Staging/);
  assert.doesNotMatch(html, /<th[^>]*>Completed<\/th>|Final progress|Restore|Unarchive/);
});

test('Loading, unavailable, empty source and filtered-empty states remain distinct', () => {
  assert.match(render({ loading: true }), /Loading project registry/);
  const unavailable = render({ available: false });
  assert.match(unavailable, /Project records unavailable/);
  assert.doesNotMatch(unavailable, /QA brand and storefront|No projects have been created/);
  assert.match(render({ rows: [], hasRecords: false }), /No projects have been created yet/);
  assert.match(render({ rows: [], archived: true, hasRecords: false }), /No completed projects yet/);
  assert.match(render({ rows: [], hasFilters: true }), /No projects match this view/);
  assert.match(render({ rows: [], hasFilters: true }), /Reset filters/);
});

test('Unfiltered empty register has no duplicate header creation action', () => {
  const html = render({ rows: [], hasRecords: false });
  assert.match(html, /No projects have been created yet/);
  assert.doesNotMatch(html, />New project</);
  assert.match(render({ available: false, onRetry: noop }), /Retry projects/);
  assert.match(render({ rows: [], hasFilters: true }), /Reset filters/);
});


test('Grid cards render the actual project once, without a hidden duplicate table, preserving its delivery evidence and permissions', () => {
  const html = render({ layout: 'grid', showCreateTile: true });
  assert.match(html, /data-ams-feature-slug="projects-grid-cards"/);
  assert.equal((html.match(/data-ams-slug="project-portfolio-card-qa-project"/g) || []).length, 1);
  assert.doesNotMatch(html, /<table|Scrollable project register table|aria-label="New project"|aria-label="Edit project/);
  assert.match(html, /QA project lead/);
  assert.match(html, /Next: QA next milestone/);
  assert.match(html, /aria-valuenow="35"/);
  assert.match(html, /1\/2 tasks done/);
  assert.match(html, /Finance data unavailable/);
  assert.match(render({ layout: 'grid', showCreateTile: true, onCreate: noop, onEdit: noop }), /aria-label="New project"/);
  assert.match(render({ layout: 'grid', onEdit: noop }), /aria-label="Edit project QA brand and storefront"/);
  assert.doesNotMatch(render({ layout: 'grid', hasFilters: true, showCreateTile: true, onCreate: noop }), /aria-label="New project"/);
  assert.doesNotMatch(render({ layout: 'grid', archived: true, showCreateTile: true, onCreate: noop }), /aria-label="New project"/);
});

test('Grid empty, loading, and unavailable states use real source distinctions and a permission-gated creation tile', () => {
  const empty = render({ layout: 'grid', rows: [], hasRecords: false, showCreateTile: true, onCreate: noop });
  assert.match(empty, /No projects have been created yet/);
  assert.equal((empty.match(/aria-label="New project"/g) || []).length, 1);
  assert.doesNotMatch(empty, /QA brand and storefront/);
  assert.doesNotMatch(render({ layout: 'grid', rows: [], hasRecords: false, showCreateTile: true }), /aria-label="New project"/);
  assert.match(render({ layout: 'grid', loading: true, showCreateTile: true, onCreate: noop }), /aria-busy="true"/);
  assert.doesNotMatch(render({ layout: 'grid', loading: true, showCreateTile: true, onCreate: noop }), /aria-label="New project"/);
  const unavailable = render({ layout: 'grid', available: false, showCreateTile: true, onCreate: noop, onRetry: noop });
  assert.match(unavailable, /Project records unavailable/);
  assert.match(unavailable, /Retry projects/);
  assert.doesNotMatch(unavailable, /aria-label="New project"/);
});

test('project summary uses actual assigned identities with compact overflow and accessible names',()=>{
 const members=['QA creative one','QA developer two','QA designer three','QA developer four','QA creative five'];
 const html=render({rows:[{...project,teamMembers:members}]});
 assert.match(html,/aria-label="Assigned team: QA creative one, QA developer two, QA designer three, QA developer four, QA creative five"/);
 assert.match(html,/ams-avatar-group-overflow">\+1</);
 assert.match(render({rows:[{...project,teamMembers:['QA project lead',...members]}]}),/Assigned team: QA project lead, QA creative one/);
 assert.match(render({rows:[{...project,teamMembers:[]}]}),/Unassigned/);
});

// Browser UAT also measures actual owner, deadline and avatar geometry.
test('registry confines long owner identity and stacks card context at narrow viewport',()=>{
 const css=readFileSync(path.join(root,'src/components/admin/projects/ProjectRegistry.css'),'utf8');
 assert.match(css,/\.ams-registry-card-context dd > \.relative\.inline-flex > button\s*\{max-width:100%/);
 assert.match(css,/\.ams-registry-card-context \.ams-profile-identity-label > span\s*\{white-space:normal;overflow-wrap:anywhere/);
 assert.match(css,/@media\(max-width:599px\)\s*\{\s*\.ams-shell \.ams-registry-card-context\s*\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/@container registry-card \(max-width:340px\)\s*\{\s*\.ams-shell \.ams-registry-card-context\s*\{grid-template-columns:minmax\(0,1fr\)/);
 const html=render({layout:'grid',rows:[{...project,teamLead:'A deliberately long project owner identity'}]});
 assert.match(html,/aria-label="Open profile for A deliberately long project owner identity"/);
});