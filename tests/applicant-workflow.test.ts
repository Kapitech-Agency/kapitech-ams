import test from 'node:test';
import assert from 'node:assert/strict';
import {applicantDecisionPatch} from '../src/lib/applicantWorkflow.ts';

test('applicant transition requires valid source, reviewer and decision evidence',()=>{
 const at='2026-12-31T00:00:00.000Z';
 const current={status:'interview',decisionHistory:[{from:'shortlisted',to:'interview'}]};
 const patch={status:'hired',expectedStatus:'interview',decisionReason:' Approved after interview '};
 assert.throws(()=>applicantDecisionPatch(current,{...patch,expectedStatus:'screening'},'reviewer',at),/STATUS_CONFLICT/);
 assert.throws(()=>applicantDecisionPatch({...current,status:'new'},{...patch,expectedStatus:'new'},'reviewer',at),/TRANSITION_INVALID/);
 assert.throws(()=>applicantDecisionPatch(current,{...patch,decisionReason:' '},'reviewer',at),/REASON_REQUIRED/);
 assert.throws(()=>applicantDecisionPatch(current,patch,undefined,at),/REVIEWER_REQUIRED/);
 const changed=applicantDecisionPatch(current,{...patch,decisionHistory:[]},'reviewer',at);
 assert.deepEqual(changed.decisionHistory,[{from:'shortlisted',to:'interview'},{from:'interview',to:'hired',reviewerId:'reviewer',at,reason:'Approved after interview'}]);
 assert.deepEqual(applicantDecisionPatch({...current,...changed},patch,'reviewer',at),{});
 assert.deepEqual(applicantDecisionPatch(current,{internalNotes:'note',decisionHistory:[]},'reviewer',at),{internalNotes:'note'});
});
