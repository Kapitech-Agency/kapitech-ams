import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const bundle=buildSync({stdin:{contents:"export {AdminDocuments} from './src/pages/admin/AdminDocuments'; export {DocumentFileDropzone} from './src/components/admin/DocumentFileDropzone';",resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',alias:{'lucide-react':path.join(root,'src/lib/untitled-ui-icon-bridge.tsx')},loader:{'.css':'empty'}});
const compiled={exports:{} as any};const require=createRequire(import.meta.url);
new Function('require','module','exports',bundle.outputFiles[0].text)(require,compiled,compiled.exports);
const {AdminDocuments,DocumentFileDropzone}=compiled.exports,{MemoryRouter}=require('react-router-dom');

test('all seven document filters render a shared header, toolbar before register and truthful loading state',()=>{
 for (const [key,label] of [['all','Document Library'],['project-client','Project & Client Files'],['sops','SOPs & Policies'],['legal','Legal & Corporate'],['finance','Finance & Tax'],['hr','HR & People'],['infra','Security & Infrastructure']]) {
  const html=renderToStaticMarkup(React.createElement(MemoryRouter,{initialEntries:['/admin/documents?documents='+key]},React.createElement(AdminDocuments)));
  assert.ok(html.includes('ams-module-header-description'),key);
  assert.ok(html.includes(label.replaceAll('&','&amp;')),key);
  assert.ok(html.includes('ams-desktop-document-category ams-topnav-scroll'),key);
  assert.ok(html.indexOf('data-ams-slug="documents-filters"')<html.indexOf('data-ams-slug="documents-directory"'),key);
  assert.ok(html.includes('Loading document library…'),key);
  assert.doesNotMatch(html,/0 visible files|No documents in the vault yet/);
 }
});
test('Document category row, first-use cards and controls share existing geometry',()=>{
 const css=readFileSync(path.join(root,'src/pages/admin/AmsV2Shell.css'),'utf8');
 assert.match(css,/ams-desktop-document-category\{[^}]+overflow-x:auto/);
 assert.match(css,/ams-v2-document-category-bar \.ams-dashboard-filter-group\{[^}]+flex-wrap:nowrap/);
 assert.match(css,/ams-v2-documents-start\{[^}]+gap:var\(--ams-v2-grid-gap\);align-items:stretch/);
 const source=readFileSync(path.join(root,'src/pages/admin/AdminDocuments.tsx'),'utf8');
 assert.match(source,/Boolean\(validateFile\(uploadFile\)\)/);
 assert.match(source,/Version history and retention controls are not connected/);
 assert.match(source,/The document source returned an incomplete response/);
 assert.doesNotMatch(source,/Kapitech System/);
});

test('library and drawer use the same drop field, which stages one file without storing it',()=>{
 const props={slug:'test-dropzone',inputSlug:'test-file',browseSlug:'test-browse',accept:'.pdf',file:null,onPick:()=>{},onRemove:()=>{}};
 const empty=renderToStaticMarkup(React.createElement(DocumentFileDropzone,props));
 assert.match(empty,/Drag and drop a file here/);
 assert.match(empty,/Browse files/);
 assert.match(empty,/type="file"/);
 assert.match(empty,/accept=".pdf"/);
 assert.doesNotMatch(empty,/Selected, not uploaded/);
 const file={name:'brief.pdf',size:42,type:'application/pdf'};
 const chosen=renderToStaticMarkup(React.createElement(DocumentFileDropzone,{...props,file,fileSizeLabel:'42 B'}));
 assert.match(chosen,/brief.pdf/);
 assert.match(chosen,/Selected, not uploaded/);
 assert.match(chosen,/Replace file/);
 assert.match(chosen,/Remove selected file/);
 const source=readFileSync(path.join(root,'src/components/admin/DocumentFileDropzone.tsx'),'utf8');
 assert.match(source,/files.length!==1/);
 assert.match(source,/selectFiles\(event.dataTransfer.files\)/);
 assert.doesNotMatch(source,/api\.|uploadContent|form.submit/);
 const page=readFileSync(path.join(root,'src/pages/admin/AdminDocuments.tsx'),'utf8');
 assert.equal((page.match(/<DocumentFileDropzone /g)||[]).length,2);
 assert.match(page,/onPick=\{file=>\{pickFile\(file\);if\(canManageDocuments&&!validateFile\(file\)\)openUploadForScope\(\);\}\}/);
});
