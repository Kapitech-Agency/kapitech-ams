import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeInvoiceAmounts,isIssuedInvoice,jakartaDate,isRecordedExpense} from '../src/lib/issuedInvoiceMetrics.ts';
test('native invoice metrics exclude quotations, drafts, cancellations, recognise partial overdue and WIB day',()=>{
 const today=jakartaDate(new Date('2026-12-30T19:00:00Z'));assert.equal(today,'2026-12-31');
 const base={type:'invoice',status:'sent',total:1000,payments:[{amount:250}],dueDate:'2026-12-30'};
 assert.deepEqual(nativeInvoiceAmounts(base,today),{issued:true,total:1000,paid:250,balance:750,overdue:true});
 for(const inv of [{...base,type:'quotation'},{...base,status:'draft'},{...base,status:'cancelled'}])assert.equal(isIssuedInvoice(inv),false);
 assert.equal(nativeInvoiceAmounts({...base,dueDate:today},today).overdue,false);
 assert.equal(isRecordedExpense({status:'voided'}),false);
});

test('no configured display reference is a non-convertible state',async()=>{
 const {UNAVAILABLE_REFERENCE,referenceRateStatus,convertReferenceAmount}=await import('../src/lib/displayExchangeRates.ts');
 const now=new Date('2026-12-31T00:00:00Z');
 assert.equal(referenceRateStatus(UNAVAILABLE_REFERENCE,now),'invalid');
 assert.equal(convertReferenceAmount(100,'USD','IDR',UNAVAILABLE_REFERENCE,now),null);
});
