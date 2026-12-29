import assert from 'node:assert/strict';
import test from 'node:test';
import {insightPublicationInstant,insightPublicationParts} from '../src/lib/insightPublicationDate';

test('Published time is displayed and edited in the same local zone without changing the stored instant',()=>{
 const prior=process.env.TZ;
 try{
  process.env.TZ='Asia/Jakarta';
  const utc='2026-12-30T05:15:00.000Z';
  const parts=insightPublicationParts(utc);
  assert.deepEqual(parts,{date:'2026-12-30',hour:'12',minute:'15'});
  assert.equal(insightPublicationInstant(parts.date,parts.hour,parts.minute),utc);
  assert.equal(insightPublicationInstant('',parts.hour,parts.minute),null);
  assert.deepEqual(insightPublicationParts(null),{date:'',hour:'00',minute:'00'});
 }finally{if(prior===undefined)delete process.env.TZ;else process.env.TZ=prior;}
});
