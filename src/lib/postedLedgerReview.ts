/** Read-only accounting reports derived exclusively from posted IDR journal lines. */
type LedgerLine={accountCode:unknown;debit:unknown;credit:unknown};
type Journal={id:string;status:string;payload:Record<string,any>};
type Account={code:string;name:string;type:string;cashFlowClass?:string};
export const ledgerMinor=(value:unknown)=>{const s=String(value??'');if(!/^\d+(\.\d{1,2})?$/.test(s))throw Error('Invalid ledger amount');const n=Math.round(Number(s)*100);if(!Number.isSafeInteger(n))throw Error('Invalid ledger amount');return n;};
export const ledgerSigned=(minor:number)=>minor/100;
export function buildPostedLedgerReview(journals:Journal[],accounts:Account[],startDate:string,endDate:string){
 const catalog=new Map(accounts.map(a=>[a.code,a])),balances=new Map<string,{opening:number;debit:number;credit:number}>(),details:Array<{id:string;date:string;reference:string;code:string;debit:number;credit:number;running:number}>=[];
 const issues:string[]=[];const ordered=journals.filter(j=>j.status==='posted'&&String(j.payload.date||'')<=endDate).sort((a,b)=>String(a.payload.date).localeCompare(String(b.payload.date))||a.id.localeCompare(b.id));
 const cashCodes=new Set(['1000','1100','1200']),flow={operating:0,investing:0,financing:0,unclassified:0,inflow:0,outflow:0};let revenue=0,expense=0,cashMovingCount=0;
 for(const journal of ordered){
  const date=String(journal.payload.date||'');
  try{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(journal.payload.lines)||journal.payload.lines.length<2)throw Error('Missing journal lines or date');
   const lines=(journal.payload.lines as LedgerLine[]).map(l=>({code:String(l.accountCode),debit:ledgerMinor(l.debit),credit:ledgerMinor(l.credit)}));
   const debit=lines.reduce((s,l)=>s+l.debit,0),credit=lines.reduce((s,l)=>s+l.credit,0);
   if(debit<=0||debit!==credit||lines.some(l=>(l.debit>0)===(l.credit>0)||!catalog.has(l.code)))throw Error('Unbalanced or unmapped journal');
   if(journal.payload.debitTotal!=null&&ledgerMinor(journal.payload.debitTotal)!==debit||journal.payload.creditTotal!=null&&ledgerMinor(journal.payload.creditTotal)!==credit)throw Error('Saved journal totals differ');
   for(const [i,l] of lines.entries()){
    const b=balances.get(l.code)||{opening:0,debit:0,credit:0};
    if(date<startDate)b.opening+=l.debit-l.credit;else{
     b.debit+=l.debit;b.credit+=l.credit;details.push({id:journal.id+':'+i,date,reference:String(journal.payload.reference||journal.id),code:l.code,debit:l.debit,credit:l.credit,running:b.opening+b.debit-b.credit});
     const type=catalog.get(l.code)?.type;if(type==='Revenue')revenue+=l.credit-l.debit;if(type==='Expense')expense+=l.debit-l.credit;
    }
    balances.set(l.code,b);
   }
   if(date<startDate||['cash-bank-opening','balance-sheet-opening'].includes(String(journal.payload.sourceType)))continue;
   const net=lines.filter(l=>cashCodes.has(l.code)).reduce((s,l)=>s+l.debit-l.credit,0);
   if(!net)continue;cashMovingCount++;
   const classify=(code:string):keyof Pick<typeof flow,'operating'|'investing'|'financing'|'unclassified'>=>{
    const a=catalog.get(code);if(['operating','investing','financing'].includes(a?.cashFlowClass||''))return a!.cashFlowClass as any;
    if(['1010','1300','1400','2000','2100','2200'].includes(code)||['Revenue','Expense'].includes(a?.type||''))return 'operating';
    if(['3000','3100'].includes(code))return 'financing';
    return 'unclassified';
   };
   const classes=new Set(lines.filter(l=>!cashCodes.has(l.code)).map(l=>classify(l.code)));
   const group=classes.size===1?[...classes][0]:'unclassified';flow[group]+=net;
   if(net>0)flow.inflow+=net;else flow.outflow-=net;
  }catch(error){issues.push(String(journal.payload.reference||journal.id)+': '+(error instanceof Error?error.message:'Invalid journal'));}
 }
 const trial=[...balances].sort(([a],[b])=>a.localeCompare(b)).map(([code,b])=>({code,name:catalog.get(code)?.name||code,openingDebit:Math.max(0,b.opening),openingCredit:Math.max(0,-b.opening),debit:b.debit,credit:b.credit,closingDebit:Math.max(0,b.opening+b.debit-b.credit),closingCredit:Math.max(0,-(b.opening+b.debit-b.credit))}));
 const totals=trial.reduce((s,r)=>({openingDebit:s.openingDebit+r.openingDebit,openingCredit:s.openingCredit+r.openingCredit,debit:s.debit+r.debit,credit:s.credit+r.credit,closingDebit:s.closingDebit+r.closingDebit,closingCredit:s.closingCredit+r.closingCredit}),{openingDebit:0,openingCredit:0,debit:0,credit:0,closingDebit:0,closingCredit:0});
 return {trial,details,totals,issues,flow,revenue,expense,cashMovingCount,journalCount:ordered.length};
}
