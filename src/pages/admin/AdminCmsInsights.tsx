import {InfoDisclosureSummary} from '../../components/ui/InfoDisclosureSummary';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import {CmsEditorialDrawer,editorialLabel} from '../../components/admin/cms/CmsEditorialDrawer';
import { CmsRegisterScope } from '../../components/admin/cms/CmsRegisterScope';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  ClipboardCheck,
  ArrowDown,
  ArrowUp,
  HelpCircle,
  FileText,
  Globe,
  UploadCloud,
  Link,
  Pencil,
  Plus,
  Search,
  Trash2
} from 'lucide-react';
import { api } from '../../lib/apiClient';
import { useLanguage } from '../../lib/LanguageContext';
import {
  AdminPanel, AdminDataTableShell, AdminRegisterLoading, AdminModuleNotice,
  AdminModuleHeader, AdminWorkspaceBreadcrumb,
  AdminPageShell,
  AdminStatusBadge,
  AdminTablePagination
} from '../../components/admin/AdminModulePrimitives';
import { Drawer } from '../../components/ui/Drawer';
import ConfirmDialog from '../../components/ui/ConfirmDialog';
import Button from '../../components/ui/Button';
import { DashboardEmptyState } from '../../components/admin/DashboardEmptyState';
import { AdminFilterToolbar, AdminFilterField } from '../../components/admin/AdminFilterToolbar';
import { CustomSelect } from '../../components/ui/CustomSelect';
import CustomDatePicker from '../../components/ui/CustomDatePicker';
import { insightPublicationInstant,insightPublicationParts } from '../../lib/insightPublicationDate';
import type {
  InsightBlock,
  InsightBlockType,
  InsightCategory,
  InsightFaqItem,
  InsightItem,
  InsightStatus,
  InsightLanguage,
  InsightAuthor
} from '../../data/insightTypes';

const BLOCK_TYPES: Array<{ value: InsightBlockType; label: string }> = [
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'heading', label: 'Heading' },
  { value: 'list', label: 'List' },
  { value: 'quote', label: 'Quote' },
  { value: 'image', label: 'Image' },
  { value: 'table', label: 'Table' },
  { value: 'callout', label: 'Callout' },
  { value: 'code', label: 'Code' },
  { value: 'link', label: 'Link' },
  { value: 'divider', label: 'Divider' },
  { value: 'checklist', label: 'Checklist' },
  { value: 'promo', label: 'Contextual Promo' }
];

const makeEmptyBlock = (type: InsightBlockType): InsightBlock => {
  switch (type) {
    case 'heading':
      return { type, level: 2, text: '' };
    case 'list':
      return { type, ordered: false, items: [''] };
    case 'quote':
      return { type, text: '', attribution: '' };
    case 'image':
      return { type, url: '', alt: '', caption: '', width: undefined, height: undefined };
    case 'table':
      return { type, headers: ['Column 1', 'Column 2'], rows: [['', '']] };
    case 'callout':
      return { type, tone: 'neutral', title: '', text: '' };
    case 'code':
      return { type, language: '', code: '' };
    case 'link':
      return { type, label: '', url: '' };
    case 'checklist':
      return { type, title: '', items: [''] };
    case 'promo':
      return { type, eyebrow: '', title: '', description: '', ctaLabel: '', ctaUrl: '', serviceReference: '' };
    case 'divider':
      return { type };
    default:
      return { type: 'paragraph', text: '' };
  }
};

const emptyInsight = (language: InsightLanguage, contentGroupId?: string): InsightItem => ({
  id: '',
  contentGroupId: contentGroupId || '',
  language,
  title: '',
  slug: '',
  excerpt: '',
  content: [makeEmptyBlock('paragraph')],
  coverImage: '',
  categoryId: null,
  authorId: null,
  tags: [],
  status: 'draft',
  isFeatured: false,
  readingTime: 5,
  publishedAt: null,
  keyTakeaways: [],
  faq: [],
  relatedInsightIds: [],
  seoTitle: '',
  seoDescription: '',
  ogImage: '',
  canonicalUrl: ''
});

function slugify(value: string): string {
  return value.trim().toLowerCase().normalize('NFKD').replace(/[^\x00-\x7F]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);
}

function formatDate(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function statusTone(status: InsightStatus): 'success' | 'warning' | 'danger' {
  if (status === 'published') return 'success';
  if (status === 'archived') return 'danger';
  return 'warning';
}

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => {
  const id=React.useId();
  return <div className="ams-accounting-field">
    <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
    {React.isValidElement(children)?React.cloneElement(children as React.ReactElement<{id?:string}>,{id}):children}
  </div>;
};

const SectionTitle: React.FC<{ icon: React.ReactNode; title: string }> = ({ icon, title }) => (
  <div className="flex items-center gap-2 text-xs font-semibold text-fg">
    <span className="flex h-7 w-7 items-center justify-center rounded-control border border-line bg-panel text-muted">{icon}</span>
    <span>{title}</span>
  </div>
);

/** Keep draft delimiters visible while storing the original canonical array contract. */
const InsightDelimitedInput:React.FC<{values:string[];onChange:(items:string[])=>void;label:string;delimiter?:string;rows?:number;placeholder?:string}>=({values,onChange,label,delimiter='\n',rows=4,placeholder})=>{
 const canonical=values.join(delimiter);
 const [raw,setRaw]=useState(canonical);
 const emitted=useRef(canonical);
 useEffect(()=>{if(canonical!==emitted.current){emitted.current=canonical;setRaw(canonical);}},[canonical]);
 return <textarea aria-label={label} value={raw} onChange={e=>{const next=e.target.value;setRaw(next);const items=next.split(delimiter).map(item=>item.trim()).filter(Boolean);emitted.current=items.join(delimiter);onChange(items);}} rows={rows} className="ams-control w-full" placeholder={placeholder}/>;
};

const InsightTableBlock:React.FC<{item:InsightBlock;onChange:(patch:Partial<InsightBlock>)=>void}>=({item,onChange})=>{
 const headers=item.headers||[],rows=item.rows||[];
 const columns=Math.max(1,headers.length,...rows.map(row=>row.length));
 const fill=(row:string[])=>Array.from({length:columns},(_,i)=>row[i]||'');
 return <div className="ams-insight-table-editor">
  <div className="overflow-x-auto" role="region" aria-label="Editable article table" tabIndex={0}>
   <table className="ams-insight-block-table"><thead><tr>{Array.from({length:columns},(_,column)=><th key={column}><div className="ams-insight-table-cell"><input aria-label={'Column '+(column+1)+' heading'} value={headers[column]||''} onChange={e=>onChange({headers:fill(headers).map((old,i)=>i===column?e.target.value:old)})} className="ams-control w-full" placeholder={'Column '+(column+1)}/><button type="button" className="ams-table-action" disabled={columns===1} aria-label={'Remove column '+(column+1)} onClick={()=>onChange({headers:fill(headers).filter((_,i)=>i!==column),rows:rows.map(row=>fill(row).filter((_,i)=>i!==column))})}><Trash2 size={13}/></button></div></th>)}<th scope="col"><span className="sr-only">Row actions</span></th></tr></thead>
    <tbody>{rows.map((row,rowIndex)=><tr key={rowIndex}>{Array.from({length:columns},(_,column)=><td key={column}><input aria-label={'Row '+(rowIndex+1)+', column '+(column+1)} value={row[column]||''} onChange={e=>onChange({rows:rows.map((old,i)=>i===rowIndex?fill(old).map((cell,j)=>j===column?e.target.value:cell):old)})} className="ams-control w-full" placeholder="Cell value"/></td>)}<td><button type="button" className="ams-table-action" aria-label={'Remove row '+(rowIndex+1)} onClick={()=>onChange({rows:rows.filter((_,i)=>i!==rowIndex)})}><Trash2 size={13}/></button></td></tr>)}</tbody>
   </table>
  </div>
  <div className="ams-insight-add-block"><Button type="button" variant="secondary" icon={<Plus size={14}/>} onClick={()=>onChange({headers:[...fill(headers),''],rows:rows.map(row=>[...fill(row),''])})}>Add column</Button><Button type="button" variant="secondary" icon={<Plus size={14}/>} onClick={()=>onChange({rows:[...rows,Array.from({length:columns},()=> '')]})}>Add row</Button></div>
 </div>;
};

const BlockEditor: React.FC<{
  blocks: InsightBlock[];
  onChange: (blocks: InsightBlock[]) => void;
}> = ({ blocks, onChange }) => {
  const update = (index: number, patch: Partial<InsightBlock>) => {
    onChange(blocks.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  };

  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {blocks.map((item, index) => (
        <section key={index} className="rounded-card border border-line bg-bg p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <CustomSelect stable withinDrawer
              size="xs"
              value={item.type}
              onChange={(value) => onChange(blocks.map((block, blockIndex) => blockIndex === index ? makeEmptyBlock(value as InsightBlockType) : block))}
              options={BLOCK_TYPES}
              aria-label={'Block type ' + (index + 1)}
            />
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" className="h-9 w-9 px-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" disabled={index === 0} onClick={() => move(index, -1)} aria-label="Move block up"><ArrowUp size={15} aria-hidden="true" /></Button>
              <Button type="button" variant="ghost" className="h-9 w-9 px-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" disabled={index === blocks.length - 1} onClick={() => move(index, 1)} aria-label="Move block down"><ArrowDown size={15} aria-hidden="true" /></Button>
              <Button
                type="button"
                variant="ghost"
                className="h-9 w-9 px-0 text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                onClick={() => onChange(blocks.filter((_, itemIndex) => itemIndex !== index))}
                aria-label="Remove block"
              >
                <Trash2 size={13} />
              </Button>
            </div>
          </div>

          {item.type === 'paragraph' && (
            <textarea value={item.text || ''} onChange={(e) => update(index, { text: e.target.value })} rows={5} className="ams-control w-full text-xs leading-5" placeholder="Write the paragraph. Basic markdown such as **bold**, *italic*, and [links](https://example.com) is supported." />
          )}

          {item.type === 'heading' && (
            <div className="grid gap-2 sm:grid-cols-[120px_1fr]">
              <CustomSelect stable withinDrawer size="xs" value={String(item.level || 2)} onChange={(value) => update(index, { level: Number(value) as 2 | 3 })} options={[{ value: '2', label: 'H2' }, { value: '3', label: 'H3' }]} />
              <input value={item.text || ''} onChange={(e) => update(index, { text: e.target.value })} className="ams-control w-full text-xs" placeholder="Heading text" />
            </div>
          )}

          {item.type === 'list' && (
            <div className="space-y-2">
              <CustomSelect stable withinDrawer size="xs" value={item.ordered ? 'ordered' : 'unordered'} onChange={(value) => update(index, { ordered: value === 'ordered' })} options={[{ value: 'unordered', label: 'Bulleted list' }, { value: 'ordered', label: 'Numbered list' }]} />
              <InsightDelimitedInput label="List items" values={item.items||[]} onChange={items=>update(index,{items})} rows={5} placeholder="One list item per line"/>
            </div>
          )}

          {item.type === 'quote' && (
            <div className="space-y-2">
              <textarea value={item.text || ''} onChange={(e) => update(index, { text: e.target.value })} rows={4} className="ams-control w-full text-xs" placeholder="Quote or commentary" />
              <input value={item.attribution || ''} onChange={(e) => update(index, { attribution: e.target.value })} className="ams-control w-full text-xs" placeholder="Attribution (optional)" />
            </div>
          )}

          {item.type === 'image' && (
            <div className="space-y-2">
              <input type="url" value={item.url || ''} onChange={(e) => update(index, { url: e.target.value })} className="ams-control w-full text-xs" placeholder="https://..." />
              <input value={item.alt || ''} onChange={(e) => update(index, { alt: e.target.value })} className="ams-control w-full text-xs" placeholder="Descriptive alt text" />
              <input value={item.caption || ''} onChange={(e) => update(index, { caption: e.target.value })} className="ams-control w-full text-xs" placeholder="Caption (optional)" />
              <div className="grid gap-2 sm:grid-cols-2">
                <input type="number" min="1" max="6000" value={item.width || ''} onChange={(e) => update(index, { width: e.target.value ? Number(e.target.value) : undefined })} className="ams-control w-full text-xs" placeholder="Width (optional)" />
                <input type="number" min="1" max="6000" value={item.height || ''} onChange={(e) => update(index, { height: e.target.value ? Number(e.target.value) : undefined })} className="ams-control w-full text-xs" placeholder="Height (optional)" />
              </div>
            </div>
          )}

          {item.type === 'table' && <InsightTableBlock item={item} onChange={patch=>update(index,patch)}/>}

          {item.type === 'callout' && (
            <div className="space-y-2">
              <CustomSelect stable withinDrawer
                size="xs"
                value={item.tone || 'neutral'}
                onChange={(value) => update(index, { tone: value as InsightBlock['tone'] })}
                options={[
                  { value: 'neutral', label: 'Neutral' },
                  { value: 'info', label: 'Info' },
                  { value: 'success', label: 'Success' },
                  { value: 'warning', label: 'Warning' }
                ]}
              />
              <input value={item.title || ''} onChange={(e) => update(index, { title: e.target.value })} className="ams-control w-full text-xs" placeholder="Callout title (optional)" />
              <textarea value={item.text || ''} onChange={(e) => update(index, { text: e.target.value })} rows={4} className="ams-control w-full text-xs" placeholder="Callout text" />
            </div>
          )}

          {item.type === 'code' && (
            <div className="space-y-2">
              <input value={item.language || ''} onChange={(e) => update(index, { language: e.target.value })} className="ams-control w-full text-xs" placeholder="Language, e.g. typescript" />
              <textarea value={item.code || ''} onChange={(e) => update(index, { code: e.target.value })} rows={8} className="ams-control w-full font-mono text-[11px]" placeholder="Code snippet" />
            </div>
          )}

          {item.type === 'link' && (
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={item.label || ''} onChange={(e) => update(index, { label: e.target.value })} className="ams-control w-full text-xs" placeholder="Link label" />
              <input type="url" value={item.url || ''} onChange={(e) => update(index, { url: e.target.value })} className="ams-control w-full text-xs" placeholder="https://..." />
            </div>
          )}

          {item.type === 'checklist' && (
            <div className="space-y-2">
              <input value={item.title || ''} onChange={(e) => update(index, { title: e.target.value })} className="ams-control w-full text-xs" placeholder="Checklist title (optional)" />
              <InsightDelimitedInput label="Checklist items" values={item.items||[]} onChange={items=>update(index,{items})} rows={6} placeholder="One checklist item per line"/>
            </div>
          )}

          {item.type === 'promo' && (
            <div className="space-y-2">
              <input value={item.eyebrow || ''} onChange={(e) => update(index, { eyebrow: e.target.value })} className="ams-control w-full text-xs" placeholder="Eyebrow, e.g. MVP & Product Design" />
              <input value={item.title || ''} onChange={(e) => update(index, { title: e.target.value })} className="ams-control w-full text-xs" placeholder="Promotion title" />
              <textarea value={item.description || ''} onChange={(e) => update(index, { description: e.target.value })} rows={4} className="ams-control w-full text-xs leading-5" placeholder="Short contextual description" />
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={item.ctaLabel || ''} onChange={(e) => update(index, { ctaLabel: e.target.value })} className="ams-control w-full text-xs" placeholder="CTA label" />
                <input type="url" value={item.ctaUrl || ''} onChange={(e) => update(index, { ctaUrl: e.target.value })} className="ams-control w-full text-xs" placeholder="https://..." />
              </div>
              <input value={item.serviceReference || ''} onChange={(e) => update(index, { serviceReference: e.target.value })} className="ams-control w-full text-xs" placeholder="Service reference (optional)" />
            </div>
          )}

          {item.type === 'divider' && <p className="text-[11px] text-muted">A semantic divider will separate the surrounding content.</p>}
        </section>
      ))}

      <div className="ams-insight-add-block">
        <Button type="button" variant="secondary" icon={<Plus size={14}/>} onClick={()=>onChange([...blocks,makeEmptyBlock('paragraph')])}>Add paragraph</Button>
        <CustomSelect stable withinDrawer value="" onChange={value=>value&&onChange([...blocks,makeEmptyBlock(value as InsightBlockType)])} options={BLOCK_TYPES.filter(item=>item.value!=='paragraph')} placeholder="Add other block" aria-label="Add content block"/>
      </div>
    </div>
  );
};

type InsightEditorStep = 'basics'|'content'|'editorial'|'media'|'publishing';
const INSIGHT_EDITOR_STEPS: Array<{key:InsightEditorStep;label:string;description:string}>=[
  {key:'basics',label:'Article',description:'Name the article, choose its language and write an excerpt.'},
  {key:'content',label:'Content',description:'Write the article using structured blocks, takeaways and FAQs.'},
  {key:'editorial',label:'Editorial',description:'Assign the author, classification, review details and related articles.'},
  {key:'media',label:'Media & SEO',description:'Prepare cover images and metadata used by the public article.'},
  {key:'publishing',label:'Publishing',description:'Review the saved content state before requesting publication.'},
];

export const InsightEditor: React.FC<{
  value: InsightItem;
  categories: InsightCategory[];
  authors: InsightAuthor[];
  availableInsights: InsightItem[];
  onChange: (value: InsightItem) => void;
  language: InsightLanguage;
  variantMode: boolean;
  step:InsightEditorStep;
  onStepChange:(step:InsightEditorStep)=>void;
}> = ({ value, categories, authors, availableInsights, onChange, language, variantMode,step,onStepChange }) => {
  const latest=useRef(value);latest.current=value;
  const update = (patch: Partial<InsightItem>) => onChange({ ...latest.current, ...patch });
  const [tagsInput,setTagsInput]=useState(()=> (value.tags || []).map(tag => tag.name).join(', '));
  const [slugManuallyEdited,setSlugManuallyEdited]=useState(Boolean(value.slug));
  const faqs: InsightFaqItem[] = value.faq || [];
  const [mediaError, setMediaError] = useState('');
  const [draggingMedia,setDraggingMedia]=useState<'coverImage'|'ogImage'|null>(null);
  const editorRef=useRef<HTMLDivElement>(null);
  const publication=insightPublicationParts(value.publishedAt);
  const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Local time';
  const activeStep=INSIGHT_EDITOR_STEPS.find(item=>item.key===step)!;
  useEffect(()=>{editorRef.current?.closest('.ams-drawer-body')?.scrollTo({top:0,behavior:'auto'});},[step]);
  const associatedIds=value.relatedInsightIds||[];
  const candidateInsights=availableInsights.filter(item=>item.id&&item.id!==value.id&&!associatedIds.includes(item.id));
  const showStep=(next:InsightEditorStep)=>{
    onStepChange(next);
    editorRef.current?.closest('.ams-drawer-body')?.scrollTo({top:0,behavior:'auto'});
  };

  const handleImageUpload = (file: File, field: 'coverImage' | 'ogImage') => {
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.type)) {
      setMediaError('Only PNG, JPG, and WebP images are supported.');
      return;
    }
    if (file.size > 350 * 1024) {
      setMediaError('Local image uploads are limited to 350KB. Use a hosted image URL for larger assets.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setMediaError('The image could not be processed.');
    reader.onload = (event) => {
      const result = event.target?.result;
      if (typeof result === 'string') {
        setMediaError('');
        update({ [field]: result } as Partial<InsightItem>);
      }
    };
    reader.readAsDataURL(file);
  };

  return <div ref={editorRef} className="ams-drawer-sections ams-cms-editor ams-insight-editor">
    <nav role="tablist" aria-label="Insight editor sections" className="ams-insight-editor-tabs ams-section-tabs ams-section-tabs--scroll ams-topnav-scroll">
      {INSIGHT_EDITOR_STEPS.map((item,index)=><button type="button" key={item.key} role="tab" id={'insight-editor-tab-'+item.key} aria-selected={step===item.key} aria-controls={'insight-editor-panel-'+item.key} tabIndex={step===item.key?0:-1} className="ams-worksheet-tab"
        onClick={()=>showStep(item.key)} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?INSIGHT_EDITOR_STEPS.length-1:(index+(event.key==='ArrowRight'?1:-1)+INSIGHT_EDITOR_STEPS.length)%INSIGHT_EDITOR_STEPS.length;showStep(INSIGHT_EDITOR_STEPS[next].key);document.getElementById('insight-editor-tab-'+INSIGHT_EDITOR_STEPS[next].key)?.focus();}}>{item.label}</button>)}
    </nav>
    <div role="tabpanel" id={'insight-editor-panel-'+step} aria-labelledby={'insight-editor-tab-'+step} className="ams-insight-step" tabIndex={0}>
      <div className="ams-insight-step-heading">
        <h3 className="text-sm font-semibold text-fg">{activeStep.label}</h3>
        <p className="text-xs text-muted">{activeStep.description}</p>
      </div>
      {step==='basics'&&<>
        <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
          <Field label="Article title *"><input required value={value.title} onChange={e=>update({title:e.target.value,...(!slugManuallyEdited?{slug:slugify(e.target.value)}:{})})} className="ams-control w-full" placeholder={language==='id'?'Judul Insight':'Insight title'}/></Field>
          <div className="ams-drawer-field-grid">
            <Field label="Language"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" value={value.language} onChange={next=>update({language:next as InsightLanguage})} options={[{value:'id',label:'Bahasa Indonesia'},{value:'en',label:'English'}]}/></Field>
            <Field label="URL slug *"><input required value={value.slug} onChange={e=>{setSlugManuallyEdited(true);update({slug:slugify(e.target.value)});}} className="ams-control w-full" placeholder="article-slug"/></Field>
          </div>
          <Field label="Excerpt"><textarea rows={3} value={value.excerpt||''} onChange={e=>update({excerpt:e.target.value})} className="ams-control w-full" placeholder="A concise summary for the article listing."/></Field>
        </section>
        <details className="ams-insight-advanced">
          <InfoDisclosureSummary compact>Language grouping</InfoDisclosureSummary>
          <div className="ams-drawer-form-section">
            {variantMode&&<AdminModuleNotice tone="info">This is a new language variant of the selected article. Its content remains independent.</AdminModuleNotice>}
            <Field label="Content group ID"><input value={value.contentGroupId} onChange={e=>update({contentGroupId:e.target.value})} className="ams-control w-full" placeholder="Generated automatically when blank"/></Field>
            <p className="text-xs text-muted">Leave blank for a new article. Linked translations share the existing group.</p>
          </div>
        </details>
      </>}
      {step==='content'&&<>
        <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
          <SectionTitle icon={<FileText size={14}/>} title="Article body"/>
          <BlockEditor blocks={value.content||[]} onChange={content=>update({content})}/>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<Pencil size={14}/>} title="Key takeaways"/>
          <InsightDelimitedInput label="Key takeaways" values={value.keyTakeaways||[]} onChange={keyTakeaways=>update({keyTakeaways})} rows={4} placeholder="One takeaway per line"/>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<HelpCircle size={14}/>} title="Frequently asked questions"/>
          {faqs.length===0&&<p className="text-xs text-muted">Add questions only when they help readers.</p>}
          {faqs.map((item,index)=><div key={index} className="ams-insight-faq">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Question {index+1}</span><Button type="button" variant="ghost" icon={<Trash2 size={14}/>} onClick={()=>update({faq:faqs.filter((_,i)=>i!==index)})}>Remove</Button></div>
            <Field label="Question"><input value={item.question} onChange={e=>update({faq:faqs.map((entry,i)=>i===index?{...entry,question:e.target.value}:entry)})} className="ams-control w-full" placeholder="Question"/></Field>
            <Field label="Answer"><textarea value={item.answer} onChange={e=>update({faq:faqs.map((entry,i)=>i===index?{...entry,answer:e.target.value}:entry)})} rows={3} className="ams-control w-full" placeholder="Answer"/></Field>
          </div>)}
          <Button type="button" variant="secondary" icon={<Plus size={14}/>} className="self-start" onClick={()=>update({faq:[...faqs,{question:'',answer:''}]})}>Add FAQ</Button>
        </section>
      </>}
      {step==='editorial'&&<>
        <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
          <SectionTitle icon={<FileText size={14}/>} title="Classification & author"/>
          <div className="ams-drawer-field-grid">
            <Field label="Category"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" value={value.categoryId||''} onChange={next=>update({categoryId:next||null})} options={[{value:'',label:'No category'},...categories.map(category=>({value:category.id,label:category.displayName||category.name.en||category.name.id||category.slug}))]}/></Field>
            <Field label="Author"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" value={value.authorId||''} onChange={next=>update({authorId:next||null})} options={[{value:'',label:'No author'},...authors.map(author=>({value:author.id,label:author.name}))]}/></Field>
            <Field label="Editorial type"><input value={value.editorialMeta?.editorialType||''} onChange={e=>update({editorialMeta:{...(value.editorialMeta||{}),editorialType:e.target.value}})} className="ams-control w-full" placeholder="Guide, analysis, perspective"/></Field>
            <Field label="Reading time (minutes)"><input type="number" min={1} max={180} value={value.readingTime||5} onChange={e=>update({readingTime:Number(e.target.value)||1})} className="ams-control w-full"/></Field>
          </div>
          <Field label="Tags (comma separated)"><input value={tagsInput} onChange={e=>{const raw=e.target.value;setTagsInput(raw);update({tags:raw.split(',').map(name=>name.trim()).filter(Boolean).map(name=>(value.tags||[]).find(tag=>tag.name===name)||{slug:slugify(name),name})});}} className="ams-control w-full" placeholder="Add article tags"/></Field>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<Check size={14}/>} title="Editorial review"/>
          <p className="text-xs text-muted">Record only actual reviewer and fact-checker details. Blank means not recorded.</p>
          <div className="ams-drawer-field-grid">
            <Field label="Reviewed by"><input value={value.editorialMeta?.reviewedBy||''} onChange={e=>update({editorialMeta:{...(value.editorialMeta||{}),reviewedBy:e.target.value}})} className="ams-control w-full" placeholder="Reviewer name"/></Field>
            <Field label="Fact checked by"><input value={value.editorialMeta?.factCheckedBy||''} onChange={e=>update({editorialMeta:{...(value.editorialMeta||{}),factCheckedBy:e.target.value}})} className="ams-control w-full" placeholder="Fact-checker name"/></Field>
          </div>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<Link size={14}/>} title="Related Insights"/>
          <Field label="Link an existing article"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" value="" placeholder={candidateInsights.length?'Select an article':'No additional articles available'} options={candidateInsights.map(item=>({value:item.id,label:item.title+' · '+item.language.toUpperCase()}))} disabled={!candidateInsights.length} onChange={id=>{if(id&&candidateInsights.some(item=>item.id===id))update({relatedInsightIds:[...associatedIds,id]});}}/></Field>
          {associatedIds.map((id,index)=><div key={id+'-'+index} className="ams-insight-related-row"><div className="min-w-0"><p className="text-xs font-semibold text-fg break-words">{availableInsights.find(item=>item.id===id)?.title||'Linked record unavailable'}</p><p className="text-[11px] text-muted break-all">{id}</p></div><Button type="button" variant="ghost" icon={<Trash2 size={14}/>} onClick={()=>update({relatedInsightIds:associatedIds.filter((_,i)=>i!==index)})}>Remove</Button></div>)}
          <details className="ams-insight-advanced"><InfoDisclosureSummary compact>Advanced: related record IDs</InfoDisclosureSummary><p className="text-xs text-muted">Related record IDs (comma separated)</p><InsightDelimitedInput label="Related record IDs" values={associatedIds} onChange={relatedInsightIds=>update({relatedInsightIds})} delimiter="," rows={2}/></details>
        </section>
      </>}
      {step==='media'&&<>
        <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
          <SectionTitle icon={<UploadCloud size={14}/>} title="Article images"/>
          {mediaError&&<AdminModuleNotice tone="danger">{mediaError}</AdminModuleNotice>}
          <div className="ams-insight-media-grid">
            {(['coverImage','ogImage'] as const).map(field=>{
              const label=field==='coverImage'?'Cover image':'Open Graph image',currentValue=value[field]||'';
              return <div key={field} className="ams-insight-media-card">
                <h4 className="text-xs font-semibold text-fg">{label}</h4>
                <div className="ams-file-dropzone" data-drag-active={draggingMedia===field} onDragOver={e=>{e.preventDefault();setDraggingMedia(field);}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDraggingMedia(null);}} onDrop={e=>{e.preventDefault();setDraggingMedia(null);const file=e.dataTransfer.files?.[0];if(file)handleImageUpload(file,field);}}>
                  {currentValue?<img src={currentValue} alt={label+' preview'} className="ams-insight-media-preview"/>:<span className="ams-file-dropzone-icon"><UploadCloud size={22}/></span>}
                  <div className="ams-file-dropzone-copy"><strong>{draggingMedia===field?'Release to select image':'Drag and drop image'}</strong><p>PNG, JPG, WebP · Up to 350 KB</p></div>
                  <input id={'cms-insight-file-'+field} type="file" accept="image/png,image/jpeg,image/webp" aria-label={'Choose '+label.toLowerCase()} tabIndex={-1} className="sr-only" onChange={e=>{const file=e.target.files?.[0];if(file)handleImageUpload(file,field);e.currentTarget.value='';}}/>
                  <Button type="button" variant="secondary" onClick={()=>document.getElementById('cms-insight-file-'+field)?.click()}>{currentValue?'Replace image':'Browse files'}</Button>
                </div>
                <Field label="Hosted image URL"><input type="url" value={currentValue.startsWith('data:image/')?'':currentValue} onChange={e=>update({[field]:e.target.value})} className="ams-control w-full" placeholder="https://…"/></Field>
                {currentValue&&<Button type="button" variant="ghost" icon={<Trash2 size={14}/>} onClick={()=>update({[field]:''})}>Remove image</Button>}
              </div>;
            })}
          </div>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<Search size={14}/>} title="Search metadata"/>
          <Field label="SEO title"><input value={value.seoTitle||''} onChange={e=>update({seoTitle:e.target.value})} className="ams-control w-full" placeholder="Localized search result title"/></Field>
          <Field label="SEO description"><textarea rows={3} value={value.seoDescription||''} onChange={e=>update({seoDescription:e.target.value})} className="ams-control w-full" placeholder="Localized meta description"/></Field>
          <Field label="Canonical URL"><input type="url" value={value.canonicalUrl||''} onChange={e=>update({canonicalUrl:e.target.value})} className="ams-control w-full" placeholder="Leave blank to use the localized public URL"/></Field>
        </section>
      </>}
      {step==='publishing'&&<>
        <section className="ams-drawer-form-section" data-ams-drawer-layout="sections">
          <SectionTitle icon={<Globe size={14}/>} title="Publication settings"/>
          <Field label="Status"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" value={value.status} onChange={next=>update({status:next as InsightStatus})} options={[{value:'draft',label:'Draft'}]}/></Field>
          <div className="ams-drawer-field-grid">
            <Field label="Publish date"><CustomDatePicker stableDrawer type="date" aria-label="Publish date" className="w-full" triggerClassName="w-full h-10 min-h-10" value={publication.date} onChange={date=>update({publishedAt:insightPublicationInstant(date,publication.hour,publication.minute)})}/></Field>
            <div className="ams-insight-time">
              <Field label="Hour"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" disabled={!publication.date} value={publication.hour} onChange={hour=>update({publishedAt:insightPublicationInstant(publication.date,hour,publication.minute)})} options={Array.from({length:24},(_,i)=>String(i).padStart(2,'0')).map(value=>({value,label:value}))}/></Field>
              <Field label="Minute"><CustomSelect stable withinDrawer className="w-full" triggerClassName="w-full h-10 min-h-10" disabled={!publication.date} value={publication.minute} onChange={minute=>update({publishedAt:insightPublicationInstant(publication.date,publication.hour,minute)})} options={Array.from({length:60},(_,i)=>String(i).padStart(2,'0')).map(value=>({value,label:value}))}/></Field>
            </div>
          </div>
          <p className="text-xs text-muted">Time zone: {tz} · date/time is stored as an ISO instant. Setting a date does not configure automatic publishing.</p>
          <label className="ams-insight-toggle"><input type="checkbox" checked={Boolean(value.isFeatured)} onChange={e=>update({isFeatured:e.target.checked})} className="accent-accent"/><span className="min-w-0"><strong className="block text-xs text-fg">Featured Insight</strong><span className="text-xs text-muted">Mark this article for featured placement.</span></span></label>
        </section>
        <section className="ams-drawer-form-section border-t border-line">
          <SectionTitle icon={<ClipboardCheck size={14}/>} title="Review article"/>
          <div className="ams-insight-review"><span>Title</span><strong>{value.title||'Not entered'}</strong><span>URL slug</span><strong>{value.slug||'Not entered'}</strong><span>Language</span><strong>{value.language.toUpperCase()}</strong><span>Content blocks</span><strong>{(value.content||[]).length}</strong></div>
          <AdminModuleNotice tone="info">{'Save as draft; request independent review from the Editorial workflow.'}</AdminModuleNotice>
          {value.status==='published'&&value.slug&&<a href={'https://kapitech.id/insights/'+value.slug} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-info hover:text-fg">Open public article <ArrowUpRight size={13}/></a>}
        </section>
      </>}
    </div>
  </div>;
};

export const AdminCmsInsights: React.FC = () => {
  const { language } = useLanguage();
  const [items, setItems] = useState<InsightItem[]>([]);
  const [categories, setCategories] = useState<InsightCategory[]>([]);
  const [authors, setAuthors] = useState<InsightAuthor[]>([]);
  const [search, setSearch] = useState('');
  const [languageFilter, setLanguageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [authorFilter, setAuthorFilter] = useState('');
  const [featuredFilter, setFeaturedFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [foregroundLoading, setLoading] = useState(true);
  const [loadedScope,setLoadedScope]=useState<string|null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorStep,setEditorStep]=useState<InsightEditorStep>('basics');
  const [variantMode, setVariantMode] = useState(false);
  const [editing, setEditing] = useState<InsightItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InsightItem | null>(null);
  const [total, setTotal] = useState(0);
  const loadRequestId = useRef(0);
  const scopeKey=JSON.stringify([page,pageSize,languageFilter,statusFilter,categoryFilter,authorFilter,featuredFilter,search]);
  const loading=foregroundLoading||(!loadError&&loadedScope!==scopeKey);
  const liveReading=useRef(false);

  const load = async (background=false) => {
    const requestId = ++loadRequestId.current;
    if(!background||loadError||loadedScope!==scopeKey)setLoading(true);
    liveReading.current=true;
    setLoadError(null);
    try {
      const res = await api.cms.getInsights({
        page,
        pageSize,
        language: languageFilter || undefined,
        status: statusFilter || undefined,
        categoryId: categoryFilter || undefined,
        authorId: authorFilter || undefined,
        featured: featuredFilter === '' ? undefined : featuredFilter === 'true',
        search: search || undefined
      });
      if (requestId !== loadRequestId.current) return;
      if (!res.success) throw new Error(res.error || 'Unable to load Insights.');

      const nextTotal = Math.max(0, Number(res.data?.meta?.total) || 0);
      const lastPage = Math.max(1, Math.ceil(nextTotal / pageSize));
      setTotal(nextTotal);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }

      setItems((res.data?.insights || []) as InsightItem[]);setLoadedScope(scopeKey);
    } catch (error) {
      if (requestId === loadRequestId.current) {
        setItems([]);setTotal(0);setLoadedScope(null);setLoadError(error instanceof Error ? error.message : 'Unable to load Insights.');
      }
    } finally {
      if (requestId === loadRequestId.current){setLoading(false);liveReading.current=false;}
    }
  };

  const loadTaxonomy = async () => {
    const [categoryRes, authorRes] = await Promise.all([
      api.cms.getInsightCategories('en'),
      api.cms.getInsightAuthors()
    ]);
    if (categoryRes.success) setCategories((categoryRes.data?.categories || []) as InsightCategory[]);
    if (authorRes.success) setAuthors((authorRes.data?.authors || []) as InsightAuthor[]);
  };

  useLiveRefresh(['cms'],async()=>{await Promise.all([load(true),loadTaxonomy()]);},{defer:()=>editorOpen||liveReading.current});
  useEffect(() => { void loadTaxonomy(); }, []);
  useEffect(() => {
    void load();
    return () => {
      // A response from an obsolete page/filter request must never replace newer results.
      loadRequestId.current += 1;
    };
  }, [page, pageSize, languageFilter, statusFilter, categoryFilter, authorFilter, featuredFilter, search]);


  const statusOptions = useMemo(() => [
    { value: '', label: 'All statuses' },
    { value: 'draft', label: 'Draft' },
    { value: 'published', label: 'Published' },
    { value: 'archived', label: 'Archived' }
  ], []);

  const languageOptions = useMemo(() => [
    { value: '', label: 'All languages' },
    { value: 'id', label: 'ID' },
    { value: 'en', label: 'EN' }
  ], []);

  const handleOpenAdd = () => {
    setStatusMessage(null);
    setVariantMode(false);
    setEditing(emptyInsight(language === 'id' ? 'id' : 'en'));
    setEditorStep('basics');
    setEditorOpen(true);
  };

  const handleOpenEdit = async (item: InsightItem) => {
    setStatusMessage(null);
    setVariantMode(false);
    const res = await api.cms.getInsightBySlug(item.slug);
    setEditing(res.success && res.data?.insight ? res.data.insight as InsightItem : item);
    setEditorStep('basics');
    setEditorOpen(true);
  };

  const handleOpenVariant = (item: InsightItem) => {
    setStatusMessage(null);
    setVariantMode(true);
    setEditing({
      ...emptyInsight(item.language === 'id' ? 'en' : 'id', item.contentGroupId),
      categoryId: item.categoryId || null,
      authorId: item.authorId || null,
      relatedInsightIds: item.relatedInsightIds || [],
      status: 'draft'
    });
    setEditorStep('basics');
    setEditorOpen(true);
  };

  const [editorialId,setEditorialId]=useState<string|null>(null);
  const handleSave = async () => {
    if (!editing?.title.trim() || !editing.slug.trim()) {
      setStatusMessage('Title and slug are required.');
      setEditorStep('basics');
      return;
    }

    setSaving(true);
    try {
      const body = {
        ...editing, status:'draft' as const, publishedAt:null,
        content: editing.content || [],
        keyTakeaways: editing.keyTakeaways || [],
        faq: editing.faq || [],
        tags: (editing.tags || []).filter(tag => tag.name.trim()),
        relatedInsightIds: editing.relatedInsightIds || []
      };
      const res = editing.id
        ? await api.cms.updateInsight(editing.id, body)
        : await api.cms.createInsight(body);

      if (!res.success) {
        setStatusMessage(res.error || 'Insight could not be saved.');
        return;
      }

      setEditorOpen(false);
      setEditing(null);
      setStatusMessage('Insight saved as a draft. Open Editorial workflow to request review.');
      await load();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Insight could not be saved.');
    } finally {
      setSaving(false);
      window.setTimeout(() => setStatusMessage(null), 3500);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await api.cms.deleteInsight(deleteTarget.id);
      if (!res.success) {
        setStatusMessage(res.error || 'Insight could not be deleted.');
        return;
      }
      setDeleteTarget(null);
      setStatusMessage('Insight deleted.');
      await load();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Insight could not be deleted.');
    } finally {
      setSaving(false);
      window.setTimeout(() => setStatusMessage(null), 3500);
    }
  };

  return (
    <AdminPageShell featureSlug="cms-insights-module" className="ams-cms-module">
      <AdminModuleHeader
        slug="cms-insights-header"
        className="mb-0"
        title="Insights"
        eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency','Website CMS','Insights']}/>}
        description={language === 'id'
          ? 'Kelola artikel editorial, SEO, bahasa, taxonomy, dan publishing workflow Kapitech Insight.'
          : 'Manage editorial articles, SEO, language variants, taxonomy, and the Kapitech Insight publishing workflow.'}
        actions={<Button type="button" variant="primary" icon={<Plus size={14} />} onClick={handleOpenAdd}>Create Insight</Button>}
      />
      <AdminPanel title="Editorial directory" className="ams-operational-panel ams-overview-panel ams-cms-register" actions={<span role="status" className="text-xs text-muted tabular-nums">{loading ? 'Loading Insights…' : loadError ? 'Register unavailable' : <>{total} {total === 1 ? 'Insight' : 'Insights'}</>}</span>}>
      <CmsRegisterScope slug="cms-insights-publication-filter" ariaLabel="Insight publication status" value={statusFilter} onChange={value=>{setStatusFilter(value);setPage(1);}} options={statusOptions.map(option=>({...option,label:option.value===''?'All':option.label}))}/>
      <AdminFilterToolbar compactFields
        slug="cms-insights-filters"
        searchValue={search}
        onSearchChange={(value) => { setSearch(value); setPage(1); }}
        searchPlaceholder="Search title, excerpt, slug, or tags..."
        searchLabel="Search Insights"
        activeFilterCount={[languageFilter,categoryFilter,authorFilter,featuredFilter].filter(Boolean).length}
        onReset={() => { setSearch(''); setLanguageFilter(''); setStatusFilter(''); setCategoryFilter(''); setAuthorFilter(''); setFeaturedFilter(''); setPage(1); }}
        columns={3}
      >
        <AdminFilterField label="Language"><CustomSelect stable aria-label="Filter Insights by language" size="sm" value={languageFilter} onChange={(value) => { setLanguageFilter(value); setPage(1); }} options={languageOptions} /></AdminFilterField>
        <AdminFilterField label="Category"><CustomSelect stable aria-label="Filter Insights by category"
              size="sm"
              value={categoryFilter}
              onChange={(value) => { setCategoryFilter(value); setPage(1); }}
              options={[{ value: '', label: 'All categories' }, ...categories.map(category => ({
                value: category.id,
                label: category.displayName || category.name.en || category.name.id || category.slug
              }))]}
            /></AdminFilterField>
        <AdminFilterField label="Author"><CustomSelect stable aria-label="Filter Insights by author"
              size="sm"
              value={authorFilter}
              onChange={(value) => { setAuthorFilter(value); setPage(1); }}
              options={[{ value: '', label: 'All authors' }, ...authors.map(author => ({ value: author.id, label: author.name }))]}
            /></AdminFilterField>
        <AdminFilterField label="Featured"><CustomSelect stable aria-label="Filter Insights by featured"
              size="sm"
              value={featuredFilter}
              onChange={(value) => { setFeaturedFilter(value); setPage(1); }}
              options={[
                { value: '', label: 'All content' },
                { value: 'true', label: 'Featured' },
                { value: 'false', label: 'Not featured' }
              ]}
            /></AdminFilterField>
      </AdminFilterToolbar>

{statusMessage && (
        <AdminModuleNotice
          tone={/failed|could not|unable|error|gagal|wajib|required/i.test(statusMessage) ? 'danger' : 'success'}
          onDismiss={() => setStatusMessage(null)}
        >
          {statusMessage}
        </AdminModuleNotice>
      )}





      {loading ? (
        <AdminRegisterLoading embedded label="Loading Insights" columns={["Title", "Language", "Category", "Status", "Author", "Published", "Updated", "Actions"]} rows={4} />
      ) : loadError ? (
        <div className="rounded-card border border-danger/20 bg-danger/10 p-5">
          <p className="text-sm font-semibold text-fg">Unable to load Insights</p>
          <p className="mt-1 text-xs leading-5 text-muted">{loadError}</p>
          <Button className="mt-4" variant="secondary" onClick={() => void load()}>Retry</Button>
        </div>
      ) : items.length === 0 ? (
        <AdminDataTableShell embedded>
          <DashboardEmptyState inset eyebrow="Editorial directory" icon={<FileText size={17} />}
            title={!search && !languageFilter && !statusFilter && !categoryFilter && !authorFilter && !featuredFilter ? 'No Insights yet' : 'No matching Insights'}
            description={!search && !languageFilter && !statusFilter && !categoryFilter && !authorFilter && !featuredFilter ? 'Editorial drafts and published articles appear here.' : 'Adjust the search, language, publication status, category, author, or featured filter.'}
            action={!(!search && !languageFilter && !statusFilter && !categoryFilter && !authorFilter && !featuredFilter) ? <Button type="button" variant="secondary" onClick={() => { setSearch(''); setLanguageFilter(''); setStatusFilter(''); setCategoryFilter(''); setAuthorFilter(''); setFeaturedFilter(''); setPage(1); }}>Reset filters</Button> : undefined} />
        </AdminDataTableShell>
      ) : (
        <AdminDataTableShell embedded slug="cms-insights-directory">
          <div className="grid gap-3 p-3 min-[1280px]:hidden sm:p-4" data-ams-feature-slug="cms-insights-mobile-register" role="list" aria-label="Insight cards">
              {items.map(item => (
                <article key={item.id} role="listitem" data-ams-slug={'cms-insight-card-' + item.id} className="min-w-0 rounded-card border border-line bg-bg p-3.5">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void handleOpenEdit(item)}>
                      <h2 className="break-words text-sm font-semibold text-fg">{item.title || 'Untitled'}</h2>
                      <p className="mt-1 break-all font-mono text-[10px] text-muted">{item.slug}</p>
                    </button>
                    <AdminStatusBadge tone={statusTone(item.status)}>{editorialLabel(item,item.status==='published')}</AdminStatusBadge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <AdminStatusBadge tone="info">{item.language.toUpperCase()}</AdminStatusBadge>
                    {item.alternateLanguages && item.alternateLanguages.length > 1 && <span className="inline-flex items-center gap-1 text-[10px] text-muted"><Globe size={12} /> Linked language variants</span>}
                    <span className="rounded-badge border border-line bg-panel px-2 py-1 text-[10px] text-muted">{item.category?.displayName || item.category?.slug || 'Uncategorized'}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3 border-y border-line py-3">
                    <div className="min-w-0"><p className="text-[10px] text-muted">Author</p><p className="mt-1 break-words text-xs text-fg">{item.author?.name || '—'}</p></div>
                    <div className="min-w-0"><p className="text-[10px] text-muted">Published</p><p className="mt-1 text-xs text-fg">{formatDate(item.publishedAt)}</p></div>
                    <div className="min-w-0 col-span-2"><p className="text-[10px] text-muted">Last updated</p><p className="mt-1 text-xs text-fg">{formatDate(item.updatedAt)}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-end gap-1.5">
                    <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" onClick={() => void handleOpenEdit(item)} aria-label={'Edit ' + item.title} title="Edit insight"><Pencil size={13} /></button>
                    <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" onClick={() => handleOpenVariant(item)} aria-label={'Create language variant for ' + item.title} title="Create language variant"><Copy size={13} /></button>
                    <Button type="button" variant="secondary" onClick={()=>setEditorialId(item.id)}>Editorial</Button>
                    {item.status === 'published' && <a href={'https://kapitech.id/insights/' + item.slug} target="_blank" rel="noreferrer" className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={'Open public insight ' + item.title} title="Open public insight"><ArrowUpRight size={13} /></a>}
                    <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-panel text-muted hover:border-danger/30 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" onClick={() => setDeleteTarget(item)} aria-label={'Delete ' + item.title} title="Delete insight"><Trash2 size={13} /></button>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden min-[1280px]:block overflow-x-auto custom-scrollbar" tabIndex={0} role="region" aria-label="Scrollable insights register">
            <table className="ams-data-table w-full min-w-[960px] table-fixed text-left">
              <thead>
                <tr className="border-b border-line bg-bg text-[10px] font-medium text-muted">
                  <th className="px-3 py-3">Title</th>
                  <th className="w-[7%] px-2 py-3">Language</th>
                  <th className="w-[10%] px-2 py-3">Category</th>
                  <th className="w-[10%] px-2 py-3">Status</th>
                  <th className="w-[10%] px-2 py-3">Author</th>
                  <th className="w-[10%] px-2 py-3">Published</th>
                  <th className="w-[10%] px-2 py-3">Updated</th>
                  <th className="px-2 py-3 text-right ams-register-actions-cell ams-cms-actions-5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map(item => (
                  <tr key={item.id} className="h-12 transition-colors hover:bg-bg/60">
                    <td className="max-w-[360px] px-4 py-2.5">
                      <button type="button" className="block max-w-full text-left" onClick={() => void handleOpenEdit(item)}>
                        <span className="ams-v2-cms-record-title">{item.title || 'Untitled'}</span>
                        <span className="mt-0.5 block truncate text-[10px] text-muted">{item.slug}</span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="inline-flex items-center gap-1.5">
                        <AdminStatusBadge tone="info">{item.language.toUpperCase()}</AdminStatusBadge>
                        {item.alternateLanguages && item.alternateLanguages.length > 1 && <Globe size={12} className="text-muted" aria-label="Language variant linked" />}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-muted">{item.category?.displayName || item.category?.slug || '—'}</td>
                    <td className="px-3 py-2.5"><AdminStatusBadge tone={statusTone(item.status)}>{editorialLabel(item,item.status==='published')}</AdminStatusBadge></td>
                    <td className="px-3 py-2.5 text-muted">{item.author?.name || '—'}</td>
                    <td className="px-3 py-2.5 text-muted">{formatDate(item.publishedAt)}</td>
                    <td className="px-3 py-2.5 text-muted">{formatDate(item.updatedAt)}</td>
                    <td className="ams-register-actions-cell ams-cms-actions-5 px-3 py-2.5">
                      <div className="ams-register-action-group">
                        <button type="button" className="ams-register-action" onClick={() => void handleOpenEdit(item)} aria-label="Edit Insight" title="Edit Insight"><Pencil size={13} /></button>
                        <button type="button" className="ams-register-action" onClick={()=>setEditorialId(item.id)} aria-label="Editorial workflow" title="Editorial workflow"><FileText size={13}/></button>
                        <button type="button" className="ams-register-action" onClick={() => handleOpenVariant(item)} aria-label="Create language variant" title="Create language variant"><Copy size={13} /></button>
                        {item.status === 'published' && <a href={'https://kapitech.id/insights/' + item.slug} target="_blank" rel="noreferrer" className="ams-register-action" aria-label="Open public Insight" title="Open public Insight"><ArrowUpRight size={13} /></a>}
                        <button type="button" className="ams-register-action" onClick={() => setDeleteTarget(item)} aria-label="Delete Insight" title="Delete Insight" data-action-tone="danger"><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AdminTablePagination total={total} page={page} pageSize={pageSize} onPageChange={setPage} onPageSizeChange={setPageSize} itemLabel="insights" slug="cms-insights-pagination" />
        </AdminDataTableShell>
      )}


      </AdminPanel>
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Insight?"
        description={deleteTarget ? 'This will permanently remove "' + deleteTarget.title + '" from the CMS.' : ''}
        confirmLabel="Delete"
        onConfirm={() => void handleDelete()}
        onClose={() => !saving && setDeleteTarget(null)}
        loading={saving}
      />

      <Drawer
        slug="cms-insight-editor-drawer"
        open={editorOpen && Boolean(editing)}
        onClose={() => !saving && setEditorOpen(false)}
        closeOnEscape={!saving}
        size="2xl"
        title={editing?.id ? 'Edit Insight' : variantMode ? 'Create Language Variant' : 'Create Insight'}
        description="Prepare article content, metadata and publication settings."
        footer={editing ? (
          <>
            <Button type="button" variant="secondary" onClick={() => setEditorOpen(false)} disabled={saving}>Cancel</Button>
            {editorStep!=='basics'&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>setEditorStep(INSIGHT_EDITOR_STEPS[INSIGHT_EDITOR_STEPS.findIndex(item=>item.key===editorStep)-1].key)}>Previous</Button>}
            {editorStep!=='publishing'&&<Button type="button" variant="secondary" disabled={saving} onClick={()=>setEditorStep(INSIGHT_EDITOR_STEPS[INSIGHT_EDITOR_STEPS.findIndex(item=>item.key===editorStep)+1].key)}>Next</Button>}
            <Button type="button" variant="primary" onClick={() => void handleSave()} loading={saving}>{'Save Draft'}</Button>
          </>
        ) : null}
      >
        {statusMessage&&<AdminModuleNotice tone="danger" onDismiss={()=>setStatusMessage(null)}>{statusMessage}</AdminModuleNotice>}
        {editing && <InsightEditor value={editing} categories={categories} authors={authors} availableInsights={items} onChange={setEditing} language={editing.language} variantMode={variantMode} step={editorStep} onStepChange={setEditorStep} />}
      </Drawer>
    <CmsEditorialDrawer kind="insight" id={editorialId} onClose={()=>setEditorialId(null)} onChanged={load}/>
    </AdminPageShell>
  );
};

export default AdminCmsInsights;
