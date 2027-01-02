import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitTaxPercent} from '../src/lib/commercialTax.ts';

test('Tax requires a deliberate valid rate; zero is accepted and blanks are never inferred',()=>{
 for(const missing of [undefined,null,'',' ',false,true,[],{},'0x0','1e1',NaN,Infinity,-1,101])assert.equal(explicitTaxPercent(missing),null);
 for(const [provided,expected] of [[0,0],['0',0],[11,11],['12.5',12.5],[100,100],[' 2.25 ',2.25]] as const)assert.equal(explicitTaxPercent(provided),expected);
});
