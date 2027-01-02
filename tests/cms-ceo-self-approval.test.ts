import test from 'node:test';
import assert from 'node:assert/strict';
import {mayCeoSelfApproveCms} from '../server/postgres-cms-editorial.ts';
import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
test('CMS self-approval requires active canonical CEO profile; every other profile fails closed',()=>{
 for(const [role,profile] of Object.entries(ACCESS_PROFILES)){
  assert.equal(mayCeoSelfApproveCms({...profile,businessRole:role,status:'active'} as Parameters<typeof mayCeoSelfApproveCms>[0]),role==='CEO',role);
 }
 const ceo={...ACCESS_PROFILES.CEO,businessRole:'CEO' as const,status:'active' as const};
 assert.equal(mayCeoSelfApproveCms(ceo),true);
 assert.equal(mayCeoSelfApproveCms({...ceo,status:'suspended'} as Parameters<typeof mayCeoSelfApproveCms>[0]),false);
 assert.equal(mayCeoSelfApproveCms({...ceo,stakeholderType:'Executive'}),false);
 assert.equal(mayCeoSelfApproveCms({...ceo,businessRole:'AMS Administration'}),false);
 assert.equal(mayCeoSelfApproveCms(null),false);
});
