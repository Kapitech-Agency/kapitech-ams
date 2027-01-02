/** Native-currency hundredths, with no conversion and no silent cent rounding. */
export function minorUnits(value:unknown):number{
 const raw=String(value??'').trim();if(!/^\d+(?:\.\d{1,2})?$/.test(raw))throw Error('FINANCE_AMOUNT_PRECISION_INVALID');
 const [whole,fraction='']=raw.split('.');const cents=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
 if(cents>BigInt(Number.MAX_SAFE_INTEGER))throw Error('FINANCE_AMOUNT_PRECISION_INVALID');return Number(cents);
}
export const fromMinor=(value:number)=>{if(!Number.isSafeInteger(value)||value<0)throw Error('FINANCE_AMOUNT_PRECISION_INVALID');return value/100;};
export const financeCalendarDate=(value:unknown)=>value==null?'':value instanceof Date?`${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`:String(value).slice(0,10);
export const validFinanceDay=(v:unknown)=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
export const financeToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
