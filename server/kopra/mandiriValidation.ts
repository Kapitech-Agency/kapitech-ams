import {minorUnits,financeToday,validFinanceDay} from '../finance-minor-units.ts';
export type Rail='intrabank'|'interbank'|'skn'|'rtgs'|'bi-fast';
export function accountNumber(value:unknown):string{if(typeof value!=='string'||!/^\d{6,24}$/.test(value))throw Error('KOPRA_ACCOUNT_FORMAT_INVALID');return value;}
export function bankCode(value:unknown):string{if(typeof value!=='string'||!/^\d{3}$/.test(value))throw Error('KOPRA_BANK_CODE_INVALID');return value;}
export function exactIdr(value:unknown,allowZero=false):{minor:number;value:string;currency:'IDR'}{
 // Local amount model uses the existing AMS precision guard, not floating
 // rounding. FSD-specific currency/rails limits are intentionally unverified.
 if(typeof value!=='string'||!/^\d{1,12}(?:\.\d{1,2})?$/.test(value))throw Error('KOPRA_AMOUNT_FORMAT_INVALID');
 const minor=minorUnits(value);if((!allowZero&&minor<1)||minor>100_000_000_000_00)throw Error('KOPRA_AMOUNT_RANGE_INVALID');
 return {minor,value:Math.floor(minor/100)+'.'+String(minor%100).padStart(2,'0'),currency:'IDR'};
}
export function partnerReference(value:unknown):string{if(typeof value!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(value))throw Error('KOPRA_REFERENCE_INVALID');return value;}
export function statementWindow(start:unknown,end:unknown):{startDate:string;endDate:string}{
 if(typeof start!=='string'||typeof end!=='string'||!validFinanceDay(start)||!validFinanceDay(end)||start>end||end>financeToday()||(Date.parse(end)-Date.parse(start))/86400000>30)throw Error('KOPRA_DATE_RANGE_INVALID');
 return {startDate:start,endDate:end};
}
export function transferRail(value:unknown):Rail{if(typeof value!=='string'||!['intrabank','interbank','skn','rtgs','bi-fast'].includes(value))throw Error('KOPRA_RAIL_INVALID');return value as Rail;}
export function bankReference(value:unknown):string{if(typeof value!=='string'||!/^[A-Za-z0-9_.-]{1,100}$/.test(value))throw Error('KOPRA_BANK_REFERENCE_INVALID');return value;}
