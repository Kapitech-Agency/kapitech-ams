import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
test('metric cards place the actual colored comparison below the value at left, with the trend to its right',()=>{
 const s=readFileSync('src/components/admin/AdminModulePrimitives.tsx','utf8');
 const css=readFileSync('src/index.css','utf8');
 const a=s.slice(s.indexOf('export const AdminMetricCard'),s.indexOf('const getAdminMetricStripGridClassName'));
 assert.match(a,/ams-kpi-card-body[\s\S]*?ams-kpi-card-value[\s\S]*?ams-kpi-card-summary[\s\S]*?<KpiCardIndicator comparison=\{comparison\}[\s\S]*?<MetricMiniChart/);
 assert.match(s,/export const KpiCardIndicator[\s\S]*?<KpiComparisonLabel value=\{comparison\} embedded/);
 assert.match(s,/data-tone=\{tone\}/);
 assert.doesNotMatch(a,/<MetricMiniChart[^>]*comparison=/);
 assert.match(css,/\.ams-kpi-card-body>\.ams-kpi-card-summary\{grid-column:1/);
 assert.match(css,/\.ams-kpi-card-body>\.ams-kpi-mini-chart\{grid-column:2/);
 assert.match(css,/\.ams-kpi-card-summary \.ams-kpi-comparison-badge\{[^}]*border:0;background:none/);
});