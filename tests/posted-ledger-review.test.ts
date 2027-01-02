import test from 'node:test';import assert from 'node:assert/strict';import {buildPostedLedgerReview} from '../src/lib/postedLedgerReview';
const accounts=[{code:'1000',name:'Bank',type:'Asset'},{code:'1100',name:'Cash',type:'Asset'},{code:'1300',name:'Receivable',type:'Asset'},{code:'1500',name:'Equipment',type:'Asset',cashFlowClass:'investing'},{code:'3000',name:'Capital',type:'Equity'},{code:'4000',name:'Revenue',type:'Revenue'},{code:'5600',name:'Expense',type:'Expense'}];
const j=(id:string,date:string,d:string,c:string,amount:number,status='posted')=>({id,status,payload:{date,reference:id,lines:[{accountCode:d,debit:amount,credit:0},{accountCode:c,debit:0,credit:amount}]}});
test('Posted ledger trial balance and general ledger keep exact opening, movement, closing and cash-flow classification',()=>{
 const records=[j('opening','2026-01-01','1000','3000',100),j('receipt','2026-02-01','1000','4000',20.01),j('fee','2026-02-02','5600','1000',0.01),j('asset','2026-02-03','1500','1000',50),j('funding','2026-02-04','1000','3000',25),j('internal','2026-02-05','1100','1000',10),j('draft','2026-02-06','1000','4000',999,'draft')];
 const r=buildPostedLedgerReview(records,accounts,'2026-02-01','2026-02-28');
 assert.equal(r.issues.length,0);assert.equal(r.totals.openingDebit,10000);assert.equal(r.totals.openingCredit,10000);assert.equal(r.totals.closingDebit,r.totals.closingCredit);
 assert.equal(r.revenue,2001);assert.equal(r.expense,1);assert.equal(r.flow.operating,2000);assert.equal(r.flow.investing,-5000);assert.equal(r.flow.financing,2500);assert.equal(r.flow.inflow-r.flow.outflow,-500);
 const bank=r.trial.find(a=>a.code==='1000')!;assert.equal(bank.closingDebit,8500);assert.equal(r.details.filter(d=>d.code==='1000').at(-1)?.running,8500);
});
test('A posted one-cent imbalance is flagged, never treated as a valid report',()=>{
 const bad=j('bad','2026-02-03','1000','4000',1);bad.payload.lines[1].credit=0.99;
 const r=buildPostedLedgerReview([bad],accounts,'2026-02-01','2026-02-28');assert.ok(r.issues[0].includes('Unbalanced'));assert.equal(r.trial.length,0);
});
