import test from 'node:test';
import assert from 'node:assert/strict';
import {resourceAvailability} from '../src/lib/resourceAvailability.ts';
test('availability uses actual schedules and allocation; unknown schedule is never assumed available',()=>{
 const row={workMinutes:480,allocationPercent:0,approvedAbsence:false};
 assert.equal(resourceAvailability(row),'Available');
 assert.equal(resourceAvailability({...row,allocationPercent:50}),'Partial');
 assert.equal(resourceAvailability({...row,allocationPercent:100}),'Unavailable');
 assert.equal(resourceAvailability({...row,workMinutes:0}),'Unavailable');
 assert.equal(resourceAvailability({...row,approvedAbsence:true}),'Unavailable');
 assert.equal(resourceAvailability({...row,workMinutes:null}),'Unknown');
});
