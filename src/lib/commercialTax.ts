/** Tax is entered for the actual commercial document, never inferred from locale,
 * a missing field, or an earlier quote. Zero is a valid deliberate choice. */
export function explicitTaxPercent(value:unknown):number|null {
 if(typeof value==='number')return Number.isFinite(value)&&value>=0&&value<=100?value:null;
 if(typeof value!=='string'||!/^\d+(?:\.\d+)?$/.test(value.trim()))return null;
 const n=Number(value);
 return Number.isFinite(n)&&n>=0&&n<=100?n:null;
}
