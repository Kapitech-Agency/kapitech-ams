import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {AdminActivityFeed} from '../src/components/admin/AdminActivityFeed';

test('shared activity feed shows supplied events and no invented events',()=>{
 const html=renderToStaticMarkup(React.createElement(AdminActivityFeed,{entries:[{key:'actual-event',title:'QA approved',time:'2 Jan 2027',description:'Verified by reviewer'}]}));
 assert.match(html,/QA approved/);assert.match(html,/2 Jan 2027/);assert.match(html,/Verified by reviewer/);
 assert.equal((html.match(/ams-activity-feed__event/g)||[]).length,1);
 const empty=renderToStaticMarkup(React.createElement(AdminActivityFeed,{entries:[]}));
 assert.match(empty,/No recorded activity/);assert.doesNotMatch(empty,/ams-activity-feed__event/);
});
test('shared component reference is applied without replacing native data controls',()=>{
 const css=readFileSync('src/index.css','utf8');
 for(const token of ['ams-data-table-shell table thead th','ams-filter-toolbar-applied-count','ams-reference-date-popover','ams-trend-tooltip','ams-drawer-header','ams-guided-flow-step-index','ams-activity-feed__event','ams-dashboard-empty:not'])assert.ok(css.includes(token),token);
 const filter=readFileSync('src/components/admin/AdminFilterToolbar.tsx','utf8');
 assert.match(filter,/onClick=\{closeFilters\}>Done/);assert.match(filter,/onChange=\{event => p.onSearchChange/);
 const picker=readFileSync('src/components/ui/CustomDatePicker.tsx','utf8');
 assert.match(picker,/ams-reference-date-trigger[\s\S]*?<CalendarDays[\s\S]*?<span className=\{label/);
 assert.match(picker,/aria-expanded=\{isOpen\}/);
 const dashboard=readFileSync('src/components/admin/GlobalExecutiveDashboard.tsx','utf8');
 assert.match(dashboard,/ams-kpi-card-value ams-dashboard-glance-card__value/);
});