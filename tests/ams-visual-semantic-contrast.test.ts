import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const css=readFileSync('src/index.css','utf8');
const rgb=(hex:string)=>hex.replace('#','').match(/../g)!.map(x=>parseInt(x,16));
const luminance=(v:number[])=>v.map(x=>{const c=x/255;return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
const ratio=(a:number[],b:number[])=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05)};
const mix=(a:number[],b:number[],opacity:number)=>a.map((x,i)=>x*opacity+b[i]*(1-opacity));
const blocks=[css.match(/:root\s*\{([^}]+)\}/)![1],css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)![1]];
for(const [i,block] of blocks.entries()) test(`semantic foreground contrast in ${i?'dark':'light'} theme, including tint`,()=>{
 const tokens=(key:string)=>rgb(block.match(new RegExp('--'+key+':\\s*(#[a-fA-F0-9]{6})'))![1]);
 for(const tone of ['success','warning','danger','info']){
  const text=tokens(`badge-${tone}-text`);assert.ok(ratio(text,tokens('panel'))>=4.5,tone+' on panel');assert.ok(ratio(text,mix(tokens(tone),tokens('panel'),.15))>=4.5,tone+' on tint');
 }
 assert.ok(ratio(tokens('accent-text'),mix(tokens('accent'),tokens('bg'),.15))>=4.5,'accent avatar');
 assert.ok(ratio(tokens('muted'),mix(tokens('danger'),tokens('panel'),.1))>=4.5,'muted error explanation');
});
test('selection focus uses valid combobox and date button descriptions',()=>{
 for(const name of ['CustomSelect','InvoiceStatusDropdown']){const source=readFileSync(`src/components/ui/${name}.tsx`,'utf8');assert.match(source,/role="combobox"[\s\S]*aria-activedescendant/);assert.match(source,/role="option"\s+tabIndex=\{-1\}/);}
 const date=readFileSync('src/components/ui/CustomDatePicker.tsx','utf8');assert.doesNotMatch(date,/aria-required=/);assert.match(date,/aria-description=\{\[label, required/);
});
test('guided drawer uses a responsive connected step rail and field gaps',()=>{
 const header=readFileSync('src/components/admin/finance/FinanceGuide.tsx','utf8');
 const form=readFileSync('src/components/admin/projects/GuidedProjectCreation.tsx','utf8');
 assert.match(header,/data-step-count=\{steps.length\}/);
 assert.match(css,/grid-auto-flow:column;grid-auto-columns:minmax\(0,1fr\)/);
 assert.match(header,/data-ams-guide-heading tabIndex=\{-1\}/);
 assert.equal((header.match(/data-ams-guide-heading tabIndex/g)||[]).length,1);
 assert.match(css,/\.ams-guided-project-form\{display:grid;gap:var\(--ams-space-16\)/);
 assert.match(form,/className="ams-guided-field-with-help"/);
 assert.match(form,/\(drafts.length>0\|\|listError\)&&<div/);
});
test('follow-up toolbar does not absorb the page shell vertical free space',()=>{
 const followup=readFileSync('src/components/admin/inbox/InboxFollowUps.css','utf8');
 assert.match(followup,/\.ams-inbox-follow-ups > \.ams-inbox-follow-up-toolbar\s*\{\s*flex: 0 0 auto;/);
});
test('table and card actions use compact outlined controls with accessible labels',()=>{
 const actions=readFileSync('src/components/admin/tasks/TaskExecutionViews.tsx','utf8');
 const style=readFileSync('src/components/admin/tasks/TaskExecution.css','utf8');
 assert.match(actions,/<td><TaskActions \{\.\.\.props\} task=\{task\} compact \/><\/td>/);
 assert.match(actions,/compact\?"icon":"action"/);
 assert.match(actions,/title=\{'Open project delivery for ' \+ task.title\}/);
 assert.match(style,/ams-task-actions--compact \{flex-wrap:nowrap/);
});
