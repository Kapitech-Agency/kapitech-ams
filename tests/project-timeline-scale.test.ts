import test from 'node:test';
import assert from 'node:assert/strict';
import {buildProjectTimelineScale,TIMELINE_DAY_MS} from '../src/lib/projectTimelineScale';
const date=(s:string)=>Date.parse(s+'T00:00:00Z');
test('timeline uses accurate daily geometry for one-day records and adaptive ticks for longer ranges',()=>{
 const d=date('2027-01-02');const scale=buildProjectTimelineScale([{startMs:d,endMs:d}])!;
 assert.equal(scale.unit,'Daily');
 assert.equal(scale.rangeDays,7);
 assert.equal(scale.ticks.length,7);
 assert.ok(Math.abs(scale.bar(d,d).width-100/7)<0.000001);
 const end=d+60*TIMELINE_DAY_MS;
 const wide=buildProjectTimelineScale([{startMs:d,endMs:end}])!;
 assert.equal(wide.unit,'Weekly');
 assert.ok(wide.ticks.every((t,i)=>i===0||t.left>wide.ticks[i-1].left));
 const monthly=buildProjectTimelineScale([{startMs:d,endMs:d+200*TIMELINE_DAY_MS}])!;
 assert.equal(monthly.unit,'Monthly');
 assert.equal(buildProjectTimelineScale([]),null);
});
