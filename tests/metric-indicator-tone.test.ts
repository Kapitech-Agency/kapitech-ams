import assert from 'node:assert/strict';
import test from 'node:test';
import {resolveMetricIndicatorTone,metricIndicatorColor,metricIndicatorClass} from '../src/lib/metricIndicatorTone';
test('KPI semantic tone is colored without implying a positive or negative trend',()=>{
 assert.deepEqual(['Inquiries','Qualified','Open deals','Overdue follow-ups','Accepted quotations'].map(l=>resolveMetricIndicatorTone(l)),['info','success','accent','danger','success']);
 assert.equal(resolveMetricIndicatorTone('Overdue milestones','text-muted'),'danger');
 assert.equal(resolveMetricIndicatorTone('Recorded expenses'),'warning');
 assert.equal(resolveMetricIndicatorTone('Reconciliation exceptions'),'danger');
 assert.equal(resolveMetricIndicatorTone('Unrecognized snapshot count'),'info');
 assert.equal(resolveMetricIndicatorTone('Open tasks','text-success'),'success');
 assert.equal(metricIndicatorColor.accent,'var(--accent)');
 assert.equal(metricIndicatorClass.success,'text-success');
});
