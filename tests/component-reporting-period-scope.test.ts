import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReportingPeriodProvider, useReportingPeriod } from '../src/lib/ReportingPeriodContext';

test('legacy global period never filters a new component; each persisted register scope is independent', () => {
  const values = new Map<string, string>([
    ['kapitech_ams_reporting_period_v1', JSON.stringify({mode:'month',value:'2024-01',enabled:true})],
    ['kapitech_ams_component_period_v2:' + encodeURIComponent('finance:monthly-pnl'), JSON.stringify({mode:'quarter',value:'2025-Q2',enabled:true})],
    ['kapitech_ams_component_period_v2:' + encodeURIComponent('inbox:client'), JSON.stringify({mode:'month',value:'2026-11',enabled:true})]
  ]);
  const orig = Object.getOwnPropertyDescriptor(globalThis,'window');
  Object.defineProperty(globalThis,'window',{configurable:true,value:{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}}});
  try {
    function Probe() {
      const data=useReportingPeriod();
      return React.createElement('span',{ 'data-mode':data.mode, 'data-value':data.value, 'data-enabled':String(data.enabled), 'data-april':String(data.matchesDate('2025-04-15')), 'data-november':String(data.matchesDate('2026-11-15')), 'data-undated':String(data.matchesDate(null)) });
    }
    const render=(scope:string)=>renderToStaticMarkup(React.createElement(ReportingPeriodProvider,{scope},React.createElement(Probe)));
    assert.match(render('finance:monthly-pnl'), /data-mode="quarter" data-value="2025-Q2" data-enabled="true" data-april="true" data-november="false" data-undated="true"/);
    assert.match(render('inbox:client'), /data-mode="month" data-value="2026-11" data-enabled="true" data-april="false" data-november="true" data-undated="true"/);
    assert.match(render('projects:registry'), /data-enabled="false" data-april="true" data-november="true" data-undated="true"/);
    assert.match(render('finance:annual-summary'), /data-mode="year"/);
  } finally {
    if(orig) Object.defineProperty(globalThis,'window',orig);
    else Reflect.deleteProperty(globalThis,'window');
  }
});
