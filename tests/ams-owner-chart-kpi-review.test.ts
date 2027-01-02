import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { compareRecordedKpi, recentKpiSeries } from '../src/lib/kpiComparison';
const money=(v:number)=>'IDR '+v;
test('KPI comparison is signed, directional, and never assumes missing prior records are zero',()=>{
 assert.deepEqual(compareRecordedKpi(60e6,50e6,'Nov 2026',money,'higher-attention'),{direction:'up',label:'vs Nov 2026',tone:'warning',text:'+20.0%'});
 assert.equal(compareRecordedKpi(40,50,'prior',money,'higher-attention')?.text,'−20.0%');
 assert.equal(compareRecordedKpi(0,50,'prior',money)?.text,'−100.0%');
 assert.equal(compareRecordedKpi(60,null,'prior',money),null);
 assert.equal(compareRecordedKpi(60,NaN,'prior',money),null);
 assert.equal(compareRecordedKpi(60,0,'prior',money)?.text,'+IDR 60');
 assert.equal(compareRecordedKpi(0,0,'prior',money)?.text,'0');
 assert.equal(compareRecordedKpi(50,50,'prior',money)?.text,'0');
 assert.equal(compareRecordedKpi(-5,0,'prior',String)?.text,'−5');
});
test('Responsive chart markers stay in screen geometry and actual missing series stay missing',async()=>{
 const chart=await fs.readFile(new URL('../src/components/charts/DashboardCharts.tsx',import.meta.url),'utf8');
 assert.match(chart,/data-ams-chart-marker/);
 assert.match(chart,/x: viewBoxX/);
 assert.match(chart,/index: nearestIndex/);
 assert.match(chart,/strokeDasharray="6 4"/);
 assert.match(chart,/areaPatternId/);
 assert.match(chart,/point.secondary===undefined\?'—'/);
 const primitives=await fs.readFile(new URL('../src/components/admin/AdminModulePrimitives.tsx',import.meta.url),'utf8');
 assert.match(primitives,/sparkline.every\(Number.isFinite\)/);
 assert.doesNotMatch(primitives,/return \[0, 0\]/);
});

test('Mini KPI chart renders finite dated evidence, never progress bars', async()=>{
 const React = (await import('react')).default;
 const {renderToStaticMarkup} = await import('react-dom/server');
 const {createRequire}=await import('node:module');
 const {buildSync}=await import('esbuild');
 const path=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
 const bundle=buildSync({entryPoints:[path.join(root,'src/components/admin/AdminModulePrimitives.tsx')],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
 const compiled={exports:{} as any};
 new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),compiled,compiled.exports);
 const {MetricMiniChart}=compiled.exports;
 const render=(props:any)=>renderToStaticMarkup(React.createElement(MetricMiniChart,{label:'Example',...props}));
 assert.match(render({values:[0,0,0],periodLabel:'Recorded days'}),/ams-kpi-sparkline/);
 assert.match(render({values:[1,NaN]}),/Trend unavailable/);
 assert.doesNotMatch(render({values:[1]}),/ams-kpi-sparkline/);
 assert.match(render({}),/No dated trend data/);
 assert.doesNotMatch(render({values:[0,4,2]}),/ams-kpi-share-track/);
 assert.match(render({values:[0,4,2]}),/preserveAspectRatio="none"/);
});

test('30-day KPI time buckets distinguish real zero records from unknown and partial data',()=>{
 assert.deepEqual(recentKpiSeries([], ()=>null,()=>1,'2027-01-01'),[0,0,0,0,0]);
 assert.equal(recentKpiSeries(null,()=>null,()=>1,'2027-01-01'),undefined);
 const records=[{date:'2026-12-31T18:30:00Z',amount:2},{date:'2026-12-02',amount:3}];
 assert.deepEqual(recentKpiSeries(records,r=>r.date,r=>r.amount,'2027-01-01'),[0,0,0,0,2]);
 assert.equal(recentKpiSeries([{date:''}],r=>r.date,()=>1,'2027-01-01'),undefined);
 assert.equal(recentKpiSeries([{date:'2026-02-31'}],r=>r.date,()=>1,'2027-01-01'),undefined);
});
