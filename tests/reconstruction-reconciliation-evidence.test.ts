import test from 'node:test';
import assert from 'node:assert/strict';
import {REQUIRED_RECONCILIATION_CHECKS,completeReconciliationChecks,validReconciliationTime} from '../server/reconciliation-evidence.ts';
test('readiness rejects partial or malformed reconciliation evidence and future signoff',()=>{
 const all=Object.fromEntries(REQUIRED_RECONCILIATION_CHECKS.map(key=>[key,true]));
 assert.equal(completeReconciliationChecks(all),true);
 assert.equal(completeReconciliationChecks({sourceReadable:true}),false);
 for(const key of REQUIRED_RECONCILIATION_CHECKS){assert.equal(completeReconciliationChecks({...all,[key]:false}),false);const missing={...all};delete missing[key];assert.equal(completeReconciliationChecks(missing),false);}
 assert.equal(completeReconciliationChecks({...all,unexpected:false}),false);
 assert.equal(completeReconciliationChecks({...all,financialParity:'true'}),false);
 assert.equal(validReconciliationTime('2026-12-30','2026-12-31',Date.parse('2027-01-01')),true);
 assert.equal(validReconciliationTime('2026-12-31','2026-12-30',Date.parse('2027-01-01')),false);
 assert.equal(validReconciliationTime('2026-12-30','2026-12-31',Date.parse('2026-12-30')),false);
});
