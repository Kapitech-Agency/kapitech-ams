import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {buildSync} from 'esbuild';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({stdin:{contents:`export * from './src/components/admin/clients/ClientWorkspace';export * from './src/components/admin/clients/ClientDirectoryRegister';export * from './src/pages/admin/AdminClientSlaMonitoring';export * from './src/components/admin/clients/ClientOnboardingWorkspace';export * from './src/components/admin/DashboardEmptyState';export { Client360Surface } from './src/pages/admin/AdminClients';`,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};const require=createRequire(import.meta.url);
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {ClientDirectoryRegister,ClientSourceWorkspace,ClientAgreementTabs,CLIENT_AGREEMENT_TABS,CLIENT_ONBOARDING_TABS,CLIENT_SERVICE_TABS,AdminClientSlaMonitoring,ClientOnboardingWorkspace,ClientOnboardingEvidence,ClientOnboardingChecklistBoundary,clientOnboardingHref,DashboardEmptyState,Client360Surface}=compiled.exports;
const {MemoryRouter}=require('react-router-dom');
const render=(component:any,props:Record<string,unknown>,url='/admin/clients/all-clients')=>renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:[url]},React.createElement(component,props)));
const noop=()=>{};
const account={id:'qa-canonical-id',slug:'different-readable-slug',company:'QA creative & technology',name:'QA contact',email:'qa@example.invalid',phone:'',status:'lead',industry:'Creative services',location:'Jakarta',contactPersonRole:'Stakeholder',projectsCount:9,createdAt:'2026-01-01',updatedAt:'2026-11-01'};
const props={total:1,loadedTotal:1,controls:React.createElement('div',null,'Register filters'),records:[account],loading:false,unavailable:false,hasAccounts:true,contacts:false,onboarding:false,canManage:false,sortKey:'company',direction:'asc',onSort:noop,onInspect:noop,onEdit:noop,onReset:noop,onRetry:noop,formatDate:(s:string)=>s,serviceContext:()=> 'Service not recorded',spendContext:()=> 'Spend cap not configured',pagination:React.createElement('p',null,'Canonical pagination')};

test('Client register keeps aligned semantic columns and source identity without inferred account tiers',()=>{
  const html=render(ClientDirectoryRegister,props);
  const table=html.slice(html.indexOf('<table'),html.indexOf('</table>'));
  assert.equal((table.match(/<th scope="col"/g)||[]).length,7);
  const row=table.slice(table.indexOf('<tbody'));
  assert.equal((row.match(/<td /g)||[]).length,6);
  assert.match(row,/<th scope="row"/);
  assert.ok(html.indexOf('Company directory') < html.indexOf('Register filters'));
  assert.ok(html.indexOf('Register filters') < html.indexOf('<table'));
  assert.match(html,/1 of 1 accounts/);
  assert.match(html,/aria-sort="ascending"/);
  assert.match(html,/Service not recorded/);
  assert.match(html,/Spend cap not configured/);
  assert.match(html,/mailto:qa@example.invalid/);
  assert.match(html,/Phone not recorded/);
  assert.doesNotMatch(html,/Tier 1|Retainer Core|relationship owner/i);
  assert.match(html,/tabindex="0" role="region" aria-label="Scrollable company directory"/);
});

test('Directory inspection remains available without management actions',()=>{
  const readonly=render(ClientDirectoryRegister,props);
  assert.match(readonly,/Client 360/);
  assert.doesNotMatch(readonly,/aria-label="Manage /);
  assert.match(render(ClientDirectoryRegister,{...props,canManage:true}),/aria-label="Manage QA creative/);
});

test('Contacts is a primary-contact view of the same company identity',()=>{
  const html=render(ClientDirectoryRegister,{...props,contacts:true});
  assert.match(html,/Primary contacts/);
  assert.match(html,/One primary contact per canonical client account/);
  assert.match(html,/Primary contact \/ company/);
  assert.match(html,/Role \/ business context/);
  assert.match(html,/Stakeholder/);
  assert.match(html,/QA contact/);
  assert.doesNotMatch(html,/New contact|Add contact/);
});

test('Onboarding rows prioritize lead identity and contactability over financial indicators',()=>{
  const html=render(ClientDirectoryRegister,{...props,onboarding:true});
  assert.match(html,/Lead accounts/);
  assert.match(html,/Added 2026-01-01/);
  assert.match(html,/Contact channels/);
  assert.doesNotMatch(html,/Service not recorded|Spend cap not configured|Billed value/);
  const table=html.slice(html.indexOf('<table'),html.indexOf('</table>'));
  assert.equal((table.match(/<th scope="col"/g)||[]).length,6);
  assert.match(html,/worksheet=required-documents&amp;onboardingClient=qa-canonical-id/);
  assert.doesNotMatch(render(ClientDirectoryRegister,{...props,onboarding:true,canManage:true}),/aria-label="Manage /);
});

test('Unavailable and loading client sources never render stale account rows or pagination',()=>{
  const unavailable=render(ClientDirectoryRegister,{...props,unavailable:true});
  assert.match(unavailable,/Client directory unavailable/);
  assert.match(unavailable,/Retry loading/);
  assert.match(unavailable,/ams-dashboard-empty--compact/);
  assert.doesNotMatch(unavailable,/QA creative|Canonical pagination|<table|1 of 1 accounts/);
  const loading=render(ClientDirectoryRegister,{...props,loading:true});
  assert.match(loading,/Loading client directory/);
  assert.doesNotMatch(loading,/QA creative|Canonical pagination|No client accounts/);
});

test('Valid empty and filtered empty account collections give distinct recovery guidance',()=>{
  const empty=render(ClientDirectoryRegister,{...props,records:[],hasAccounts:false});
  const filtered=render(ClientDirectoryRegister,{...props,records:[]});
  assert.match(empty,/No client accounts recorded/);
  assert.match(empty,/canonical client account/);
  assert.match(filtered,/No accounts match this view/);
  assert.match(filtered,/Adjust the search or filters/);
  assert.match(render(ClientDirectoryRegister,{...props,records:[],hasAccounts:false,onCreate:noop}),/Create client account/);
  assert.doesNotMatch(empty,/Reset filters/);
  assert.match(render(ClientDirectoryRegister,{...props,contacts:true,sortKey:'name'}),/aria-sort="ascending"/);
});

test('All agreement worksheets have unique navigable routes and exactly one current link',()=>{
  for(const tab of CLIENT_AGREEMENT_TABS){
    const html=render(ClientAgreementTabs,{activeKey:tab.key},tab.to);
    assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
    assert.match(html,/ams-operational-tabs/);
    assert.doesNotMatch(html,/aria-disabled="true"/);
  }
  for(const tabs of [CLIENT_AGREEMENT_TABS,CLIENT_ONBOARDING_TABS,CLIENT_SERVICE_TABS]) assert.equal(new Set(tabs.map((x:any)=>x.to)).size,tabs.length);
});

test('All four service routes render their own evidence boundary with one selected worksheet',()=>{
  for(const tab of CLIENT_SERVICE_TABS){
    const html=render(AdminClientSlaMonitoring,{},tab.to);
    assert.match(html,/Service &amp; Health/);
    assert.ok(html.includes('data-ams-slug="client-source-'+tab.key+'"'));
    assert.equal((html.match(/aria-current="page"/g)||[]).length,1);
    assert.doesNotMatch(html,/99\.9|\d+% uptime|aria-disabled="true"/);
  }
  const invalid=render(AdminClientSlaMonitoring,{},'/admin/clients/sla-monitoring?view=invalid');
  assert.match(invalid,/client-source-sla-monitoring/);
});

test('Unimplemented evidence has compact Overview states and real next actions, never simulated records',()=>{
  for(const worksheet of ['history','sla-monitoring','service-issues','client-health','service-history']){
    const html=render(ClientSourceWorkspace,{worksheet});
    assert.match(html,/ams-operational-panel ams-overview-panel/);
    assert.match(html,/ams-dashboard-empty__action/);
    assert.match(html,/ams-dashboard-empty--compact/);
    assert.match(html,/href="\/admin\//);
    assert.doesNotMatch(html,/Design preview|sample account|All checks complete|100%|<table/);
  }
  assert.match(render(ClientOnboardingEvidence,{...onboardingEvidenceProps,worksheet:'kickoff-readiness',clientId:account.id}),/cannot authorize a kickoff/);
  assert.match(render(ClientSourceWorkspace,{worksheet:'history'}),/not reconstructed into a timeline/);
});


test('Onboarding worksheet links retain canonical account scope and encode IDs safely',()=>{
  for(const worksheet of ['onboarding-checklist','required-documents','kickoff-readiness']){
    const url=new URL(clientOnboardingHref(worksheet,'canonical/id & context'),'https://ams.example.invalid');
    assert.equal(url.searchParams.get('scope'),'onboarding');
    assert.equal(url.searchParams.get('onboardingClient'),'canonical/id & context');
    assert.equal(url.searchParams.get('worksheet'),worksheet==='onboarding-checklist'?null:worksheet);
  }
});

const onboardingEvidenceProps={records:[{contract_id:'contract-fixture',contract_number:'SOW-001',client_id:account.id,company:account.company,name:account.name,contract_status:'signed',document_name:'Signature fixture',document_id:'doc-fixture',storage_version:2}],loading:false,error:'',clientId:'',contractId:'',canReview:true,canHandoff:true,onClient:noop,onContract:noop,onSelect:noop,onRetry:noop,onReview:noop,onHandoff:noop};

test('Onboarding documents and kickoff require selected canonical agreement and actual signature evidence',()=>{
 for(const worksheet of ['required-documents','kickoff-readiness']){
  const base={...onboardingEvidenceProps,worksheet};
  assert.match(render(ClientOnboardingEvidence,base),/Choose an agreement to review/);
  const selected=render(ClientOnboardingEvidence,{...base,clientId:account.id});
  assert.match(selected,/QA creative &amp; technology/);
  assert.match(selected,/Signature fixture · version 2/);
  assert.match(selected,/id="onboarding-account"/);
  assert.doesNotMatch(selected,/100%|Create planning project/);
  const invalid=render(ClientOnboardingEvidence,{...base,clientId:'active-account'});
  assert.match(invalid,/Selected account unavailable/);
  assert.doesNotMatch(invalid,/Signature fixture|Review onboarding/);
 }
 const verified={...onboardingEvidenceProps.records[0],status:'reviewed',version:1,contact_verified:true,scope_verified:true,owner_name:'Fixture owner',internal_budget:'10000'};
 const props={...onboardingEvidenceProps,worksheet:'kickoff-readiness',records:[verified],clientId:account.id};
 assert.match(render(ClientOnboardingEvidence,props),/Create planning project/);
 assert.doesNotMatch(render(ClientOnboardingEvidence,{...props,canHandoff:false}),/Create planning project/);
 assert.doesNotMatch(render(ClientOnboardingEvidence,{...props,records:[{...verified,linked_project_id:'existing',status:'handed_off'}]}),/Create planning project|Review onboarding/);
});
test('Onboarding evidence distinguishes unavailable, loading and valid-empty agreement sources',()=>{
 const base={...onboardingEvidenceProps,worksheet:'required-documents'};
 const failure=render(ClientOnboardingEvidence,{...base,error:'Unavailable'});
 assert.match(failure,/Onboarding records could not be verified/);
 assert.match(failure,/Retry loading/);
 assert.doesNotMatch(failure,/Signature fixture/);
 assert.match(render(ClientOnboardingEvidence,{...base,loading:true}),/Loading onboarding records/);
 assert.match(render(ClientOnboardingEvidence,{...base,records:[]}),/No signed agreements recorded/);
 const boundary=render(ClientOnboardingChecklistBoundary,{});
 assert.match(boundary,/Profile review does not approve onboarding/);
 assert.match(boundary,/review guidance, not a completion status/);
});

test('Production Clients navigation uses the same header workspace row on desktop and mobile',()=>{
  const layout=readFileSync(path.join(root,'src/pages/admin/AdminLayout.tsx'),'utf8');
  const primitives=readFileSync(path.join(root,'src/components/admin/AdminModulePrimitives.tsx'),'utf8');
  assert.match(layout,/<AdminWorkspaceNavigationContext.Provider/);
  assert.doesNotMatch(layout,/workspace-topbar-navigation|<AdminTopbarTabs/);
  assert.match(primitives,/className="ams-workspace-navigation-group[\s\S]*?\{header\}[\s\S]*?<AdminWorkspaceTabs/);
  const css=readFileSync(path.join(root,'src/components/admin/OperationalWorkspace.css'),'utf8');
  assert.match(css,/\.ams-workspace-tab,\.ams-worksheet-tab\)[^{]*\{[^}]*padding:6px 12px/);
  assert.doesNotMatch(css,/\.ams-workspace-tab\[aria-current="page"\][^{]*\{[^}]*padding:/);
});



test('Panel empty states opt into one Overview inset while the approved default markup stays unchanged',()=>{
  const state={eyebrow:'Source',title:'No records',description:'Review the canonical source.'};
  assert.doesNotMatch(render(DashboardEmptyState,state),/data-ams-empty-inset/);
  const inset=render(DashboardEmptyState,{...state,inset:true});
  assert.match(inset,/<div class="min-w-0 p-4" data-ams-empty-inset="true"><div class="ams-dashboard-empty/);
  assert.equal((inset.match(/data-ams-empty-inset/g)||[]).length,1);
  for(const html of [render(ClientDirectoryRegister,{...props,records:[]}),render(ClientSourceWorkspace,{worksheet:'history'}),render(ClientOnboardingEvidence,{...onboardingEvidenceProps,worksheet:'required-documents',records:[]})]){
    assert.equal((html.match(/data-ams-empty-inset/g)||[]).length,1,'The owning panel supplies one shared inset per visible state.');
    assert.match(html,/ams-dashboard-empty--compact/);
  }
});

test('Client 360 can expand into a single workspace using existing detail content',()=>{
 const html=render(Client360Surface,{open:true,expanded:true,title:'QA client',description:'Recorded account',onClose:noop,footer:React.createElement('button',null,'Back to directory'),children:React.createElement('p',null,'Recorded account evidence')});
 assert.match(html,/client-360-full-workspace/);
 assert.match(html,/QA client/);
 assert.match(html,/Recorded account evidence/);
 assert.match(html,/Back to directory/);
 assert.doesNotMatch(html,/role="dialog"/);
});
test('Onboarding guidance does not present completion status without evidence',()=>{
 const html=render(ClientOnboardingChecklistBoundary,{});
 for(const label of ['Lead account','Qualification','Agreement','Kickoff']) assert.match(html,new RegExp(label));
 assert.match(html,/review guidance, not a completion status/);
 assert.doesNotMatch(html,/100%|aria-valuenow/);
});

test('V2 first-use clients keeps search and pagination out of a verified empty register, with permitted next actions',()=>{
  const empty=render(ClientDirectoryRegister,{...props,records:[],hasAccounts:false,total:0,loadedTotal:0,onCreate:noop,canReviewInquiries:true,canViewAgreements:true});
  assert.match(empty,/ams-v2-client-start/);
  assert.match(empty,/Create client account/);
  assert.match(empty,/href="\/admin\/inbox\?view=client"/);
  assert.match(empty,/href="\/admin\/contracts"/);
  assert.doesNotMatch(empty,/Register filters|Canonical pagination|Reset filters|<table/);
  const readonly=render(ClientDirectoryRegister,{...props,records:[],hasAccounts:false,total:0,loadedTotal:0});
  assert.doesNotMatch(readonly,/Create client account|Review sales inquiries|Review agreements/);
  const leads=render(ClientDirectoryRegister,{...props,records:[],hasAccounts:false,total:0,loadedTotal:0,onboarding:true,onCreate:noop,onboardingGuidance:React.createElement(ClientOnboardingChecklistBoundary)});
  assert.match(leads,/ams-v2-client-primary-lane[\s\S]*ams-v2-onboarding-guidance/);
  assert.equal((leads.match(/ams-v2-onboarding-guidance/g)||[]).length,1);
  const wiring=readFileSync(path.join(root,'src/pages/admin/AdminClients.tsx'),'utf8');
  assert.ok(wiring.includes("onboardingGuidance={statusScope === 'lead' ? <ClientOnboardingChecklistBoundary /> : undefined}"));
  assert.match(leads,/No lead accounts recorded/);
  assert.match(leads,/worksheet=required-documents/);
  assert.match(leads,/worksheet=kickoff-readiness/);
  assert.doesNotMatch(leads,/No client accounts recorded/);
  const filtered=render(ClientDirectoryRegister,{...props,records:[],total:0});
  assert.match(filtered,/Register filters/);
  assert.doesNotMatch(filtered,/ams-v2-client-start/);
});
