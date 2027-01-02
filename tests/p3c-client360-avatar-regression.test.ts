import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({entryPoints:[path.join(root,'src/components/admin/tasks/TaskExecutionViews.tsx')],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};
new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),compiled,compiled.exports);
const {taskStageAllowed}=compiled.exports;
// Bundle the rendered component with the same CSS handling as the task view.
const avatarBundle=buildSync({entryPoints:[path.join(root,'src/components/admin/AvatarGroup.tsx')],bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const avatarCompiled={exports:{} as any};
new Function('require','module','exports',avatarBundle.outputFiles[0].text)(createRequire(import.meta.url),avatarCompiled,avatarCompiled.exports);
const {AvatarGroup}=avatarCompiled.exports;
import {linkedBilledValue,linkedProjectCount,scopedClientLinkedRecords} from '../src/lib/client360Records';
test('Client 360 counts actual scoped links and never shows records from the previous account or restricted source',()=>{
 const ready={clientId:'a',status:'ready' as const,records:[{id:'actual-project'}]};
 assert.equal(linkedProjectCount(scopedClientLinkedRecords(ready,'a',true)),1);
 assert.equal(linkedProjectCount(scopedClientLinkedRecords(ready,'b',true)),'Loading…');
 assert.equal(linkedProjectCount(scopedClientLinkedRecords(ready,'a',false)),'Restricted');
 assert.equal(scopedClientLinkedRecords(ready,'b',true).records.length,0);
 assert.equal(scopedClientLinkedRecords(ready,'a',false).records.length,0);
 assert.equal(linkedProjectCount({status:'error',records:[]}), 'Unavailable');
 assert.equal(linkedProjectCount({status:'ready',records:[]}),0);
});
test('Billed context separately displays only valid issued native currencies, not stored client metadata or drafts',()=>{
 assert.equal(linkedBilledValue({status:'ready',records:[{type:'invoice',status:'sent',currency:'IDR',total:15000},{type:'invoice',status:'paid',currency:'USD',total:12.5},{type:'invoice',status:'draft',currency:'IDR',total:999999},{type:'quotation',status:'sent',currency:'IDR',total:999999}]}),'Rp 15.000 · $12.50');
 for(const record of [{status:'sent',currency:'EUR',total:10},{status:'paid',currency:'IDR'},{status:'sent',currency:'IDR',total:-10}])assert.equal(linkedBilledValue({status:'ready',records:[record]}),'Unavailable');
 assert.equal(linkedBilledValue({status:'ready',records:[]}),'No issued invoices');
 assert.equal(linkedBilledValue({status:'ready',records:[{status:'sent',currency:'IDR',total:0}]}),'Rp 0');
 assert.equal(linkedBilledValue({status:'restricted',records:[]}),'Restricted');
});
test('Assigned avatar group renders four permitted identities and an exact overflow, with accessible names for all unique people',()=>{
 const people=Array.from({length:6},(_,i)=>({id:'id'+i,name:'Synthetic Person '+i,...(i===0?{imageUrl:'/api/auth/profile/avatar/id0?v=1'}:{})}));
 const html=renderToStaticMarkup(React.createElement(AvatarGroup,{people:[...people,people[0],{id:'empty',name:'Unassigned'}]}));
 assert.match(html,/aria-label="Assigned team: Synthetic Person 0, Synthetic Person 1, Synthetic Person 2, Synthetic Person 3, Synthetic Person 4, Synthetic Person 5"/);
 assert.match(html,/ams-avatar-group-overflow[^>]*>\+2</);
 assert.equal((html.match(/ams-avatar-group-member/g)||[]).length,4);
 assert.equal((html.match(/<img /g)||[]).length,1);
 assert.match(html,/aria-expanded="false"/);
});
test('Managed task controls reject skip and blocked prerequisites before optimistic mutation',()=>{
 assert.equal(taskStageAllowed({status:'todo',executionVersion:1,dependencyBlocked:true},'in_progress'),false);
 assert.equal(taskStageAllowed({status:'todo',executionVersion:1,dependencyBlocked:false},'done'),false);
 assert.equal(taskStageAllowed({status:'todo',executionVersion:1,dependencyBlocked:false},'in_progress'),true);
 assert.equal(taskStageAllowed({status:'review',executionVersion:1,dependencyBlocked:false},'done'),true);
});
