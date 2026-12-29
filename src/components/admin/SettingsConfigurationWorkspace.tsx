import React, { useEffect, useState } from 'react';
import { ArrowUpRight, FileText, Settings, ShieldCheck, Search, Mail, Send, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AdminDataTableShell, AdminModuleNotice, AdminPanel, AdminStatusBadge } from './AdminModulePrimitives';
import { AdminFilterToolbar } from './AdminFilterToolbar';
import { DashboardControl } from './DashboardControls';
import { DashboardEmptyState } from './DashboardEmptyState';
import { Drawer } from '../ui/Drawer';
import Button from '../ui/Button';
import { CustomSelect } from '../ui/CustomSelect';
import { CustomDatePicker } from '../ui/CustomDatePicker';
import { SettingsEditorSection, SettingsField } from './SettingsEditorPrimitives';
import { searchSettings, settingsFieldSections, worksheetHref, type FieldDesign, type SettingsGroup, type WorksheetDesign } from '../../lib/settingsCatalog';
import { canAccessAmsRoute, getAmsRole } from '../../lib/amsNavigationAccess';
import { getAdminSession } from '../../lib/adminAuth';
import { api } from '../../lib/apiClient';

export function SettingsSearch({groups,query,onQueryChange}:{groups:readonly SettingsGroup[];query:string;onQueryChange:(q:string)=>void}) {
  const results=searchSettings(groups,query);
  return <div className="min-w-0 space-y-3">
    <AdminFilterToolbar slug="settings-search" searchValue={query} onSearchChange={onQueryChange} searchLabel="Search settings" searchPlaceholder="Search settings, configurations, or policies..." activeFilterCount={0} onReset={()=>onQueryChange('')}/>
    {query.trim() && <AdminPanel title="Search results" description={results.length+' matching settings worksheets'} className="ams-overview-panel" bodyClassName="divide-y divide-line">
      {!results.length ? <DashboardEmptyState inset eyebrow="Settings search" icon={<Search size={17}/>} title="No matching settings" description="Try a different worksheet, setting, or policy name."/> : results.map(({group,worksheet})=>
        <Link key={group.key+worksheet.key} to={worksheetHref(group,worksheet)} onClick={()=>onQueryChange('')} className="flex min-w-0 items-center justify-between gap-3 px-4 py-3 hover:bg-panel-hover focus-visible:outline-2 focus-visible:outline-muted">
          <div className="min-w-0"><p className="text-sm font-semibold text-fg">{worksheet.label}</p><p className="mt-1 text-xs text-muted">{group.label} · {worksheet.description}</p></div>
          <div className="flex shrink-0 items-center gap-2"><AdminStatusBadge tone="neutral">{worksheet.layout==='existing'?'Existing workspace':'Design preview'}</AdminStatusBadge><ArrowUpRight size={15} className="text-muted"/></div>
        </Link>)}
    </AdminPanel>}
  </div>;
}

const PreviewFields:React.FC<{fields:readonly FieldDesign[];withinDrawer?:boolean}> = ({fields,withinDrawer=false}) => {
  const [values,setValues]=useState<Record<string,string>>({});
  const change=(label:string,value:string)=>setValues(prev=>({...prev,[label]:value}));
  return <div className={withinDrawer ? 'ams-drawer-field-grid' : 'ams-settings-inline-grid'}>
    {fields.map((field,index)=><SettingsField key={field.label+index} label={field.label} full={field.kind==='textarea'}>
      {field.kind==='reference'||field.kind==='select'?
        <CustomSelect stable withinDrawer={withinDrawer} aria-label={field.label} className="w-full" triggerClassName="w-full h-10 min-h-10" value={values[field.label]??''} onChange={value=>change(field.label,value)} options={(field.options??[]).map(option=>({value:option,label:option}))} placeholder={field.kind==='reference'?'Source not connected':'Select option'} disabled={field.kind==='reference'}/>:
      field.kind==='date'?<CustomDatePicker stable stableDrawer={withinDrawer} aria-label={field.label} value={values[field.label]??''} onChange={value=>change(field.label,value)} className="w-full" triggerClassName="w-full h-10 min-h-10"/>:
      field.kind==='textarea'?<textarea rows={3} value={values[field.label]??''} onChange={event=>change(field.label,event.target.value)} placeholder="Preview text only" className="ams-control w-full"/>:
      <input value={values[field.label]??''} onChange={event=>change(field.label,event.target.value)} type={field.kind==='number'?'number':'text'} placeholder={field.kind==='number'?'Enter preview number':'Enter preview value'} className="ams-control w-full"/>}
    </SettingsField>)}
  </div>;
};

const PreviewEditor:React.FC<{worksheet:WorksheetDesign;withinDrawer?:boolean}> = ({worksheet,withinDrawer=false}) => (
  <div className="ams-settings-editor ams-drawer-sections">
    {settingsFieldSections(worksheet).map((section,index)=>
      <SettingsEditorSection key={section.title} title={section.title} description={section.description} divider={index>0}>
        <PreviewFields fields={section.fields} withinDrawer={withinDrawer}/>
      </SettingsEditorSection>
    )}
  </div>
);

export const SettingsConfigurationWorkspace:React.FC<{group:SettingsGroup;worksheet:WorksheetDesign}> = ({group,worksheet}) => {
  const [open,setOpen]=useState(false);
  const [resetKey,setResetKey]=useState(0);
  const groupKey=group.key;
  const key=worksheet.key;
  useEffect(()=>{setOpen(false);setResetKey(value=>value+1)},[groupKey,key]);
  const source=worksheet.sourceLink;
  const permittedSource=source&&(()=>{const url=new URL(source.to,'https://ams.kapitech.local');return canAccessAmsRoute(getAmsRole(getAdminSession()?.user),url.pathname,url.search)})();
  const context=<AdminPanel title="Configuration scope" description="Ownership and activation requirements" className="ams-overview-panel ams-operational-panel" bodyClassName="p-4 space-y-4">
    <div className="flex items-start gap-3"><span className="shrink-0 text-muted mt-0.5"><ShieldCheck size={18}/></span><div><p className="text-sm font-semibold text-fg">Source boundary</p><p className="mt-1 text-xs leading-5 text-muted">{worksheet.scope}</p></div></div>
    <div className="border-t border-line pt-3 flex items-center justify-between gap-2"><span className="text-xs text-muted">Activation</span><AdminStatusBadge tone="neutral">Not connected</AdminStatusBadge></div>
    {permittedSource&&source&&<DashboardControl className="ams-dashboard-card-action" to={source.to}>{source.label}</DashboardControl>}
  </AdminPanel>;
  return <section className="min-w-0 space-y-4" data-ams-feature-slug={'settings-preview-'+key}>
    <AdminModuleNotice tone="warning"><strong>Frontend design preview.</strong> This worksheet is not connected to a settings record or policy. Preview inputs are temporary and cannot be saved; do not enter real confidential information.</AdminModuleNotice>
    {worksheet.layout==='form' ? <div className="ams-settings-preview-columns">
      <AdminPanel title={worksheet.label} description={worksheet.description} className="ams-overview-panel ams-operational-panel" bodyClassName="p-4 space-y-4">
        <PreviewEditor key={key+resetKey} worksheet={worksheet}/>
        <div className="flex flex-wrap justify-end border-t border-line pt-3 gap-2"><Button variant="secondary" onClick={()=>setResetKey(value=>value+1)}>Reset preview</Button><Button disabled>Save settings</Button></div>
      </AdminPanel>{context}</div>:
      <>
        <AdminPanel title={worksheet.label} description={worksheet.description} className="ams-operational-panel ams-overview-panel overflow-hidden" actions={worksheet.layout==='register'?<Button icon={<FileText size={15}/>} onClick={()=>setOpen(true)}>Preview form</Button>:<AdminStatusBadge tone="neutral">Source not connected</AdminStatusBadge>}>
          <AdminDataTableShell embedded>
            <div role="region" tabIndex={0} aria-label={worksheet.label+' register layout'} className="overflow-x-auto"><table className="settings-system-table w-full min-w-max"><thead><tr>{worksheet.columns?.map(column=><th key={column} scope="col">{column}</th>)}</tr></thead></table></div>
            <DashboardEmptyState inset eyebrow={worksheet.label} icon={<Settings size={17}/>} title="Source not connected" description="The register structure is ready for review. Saved records and counts cannot be verified yet."/>
          </AdminDataTableShell>
        </AdminPanel>
        {context}
      </>}
    {worksheet.layout==='register'&&<Drawer
      open={open} onClose={()=>setOpen(false)} title={worksheet.label}
      description="Review configuration fields. No records will be saved."
      size="2xl" slug={'settings-preview-drawer-'+key}
      footer={<><Button variant="ghost" onClick={()=>setResetKey(value=>value+1)}>Reset preview</Button><Button variant="secondary" onClick={()=>setOpen(false)}>Close preview</Button><Button disabled>Save settings</Button></>}>
      <div className="ams-settings-editor ams-drawer-sections">
        <AdminModuleNotice tone="info"><strong>Design preview only.</strong> Inputs are temporary; do not enter real confidential information.</AdminModuleNotice>
        <PreviewEditor key={key+String(open)+resetKey} worksheet={worksheet} withinDrawer/>
      </div>
    </Drawer>}

  </section>;
}

type ChannelSettings = {targetEmail:string;formspreeEndpoint:string;telegramChatId:string;isEmailActive:boolean;isTelegramActive:boolean;hasTelegramToken:boolean};
const validChannelSettings=(value:unknown):value is ChannelSettings=>{
  if(!value||typeof value!=='object')return false;
  const v=value as Partial<ChannelSettings>;
  return typeof v.targetEmail==='string'&&typeof v.formspreeEndpoint==='string'&&typeof v.telegramChatId==='string'&&typeof v.isEmailActive==='boolean'&&typeof v.isTelegramActive==='boolean'&&typeof v.hasTelegramToken==='boolean';
};
export function NotificationChannelsWorkspace({authorized}:{authorized:boolean}) {
  const [settings,setSettings]=useState<ChannelSettings|null>(null);
  const [draft,setDraft]=useState<ChannelSettings|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const load=async()=>{
    if(!authorized)return;
    setLoading(true);setError('');
    try{
      const response=await api.notifications.getSettings();
      if(!response.success||!validChannelSettings(response.data?.settings))throw new Error('Notification settings could not be verified.');
      setSettings(response.data.settings);
    }catch{setError('Notification settings unavailable. Retry to review the current server values.');}
    finally{setLoading(false);}
  };
  useEffect(()=>{if(authorized)void load()},[authorized]);
  if(!authorized)return null;
  const save=async()=>{
    if(!authorized||!draft||!confirm||saving)return;
    setSaving(true);setError('');setMessage('');
    try{
      // Only the existing non-secret settings contract is submitted. A token is never accepted or returned here.
      const result=await api.notifications.updateSettings({
        targetEmail:draft.targetEmail,
        formspreeEndpoint:draft.formspreeEndpoint,
        telegramChatId:draft.telegramChatId,
        isEmailActive:draft.isEmailActive,
        isTelegramActive:draft.isTelegramActive
      });
      if(!result.success)throw new Error('Could not confirm the save. Refresh server settings before retrying.');
      setConfirm(false);setDraft(null);setMessage('Settings saved. Delivery remains unverified.');await load();
    }catch{setConfirm(false);setError('Could not confirm the save. Refresh settings before retrying.');setDraft(null);await load();setError('Could not confirm the save. Review the latest server values before retrying.');}
    finally{setSaving(false);}
  };
  const update=(patch:Partial<ChannelSettings>)=>setDraft(prev=>prev?{...prev,...patch}:null);
  return <section className="min-w-0 space-y-4" data-ams-feature-slug="settings-notification-channels">
    <AdminModuleNotice tone="info">Channel configuration is server-reported. Enabled or configured does not confirm successful delivery. Telegram tokens remain on the server.</AdminModuleNotice>
    {error&&<AdminModuleNotice tone="warning">{error} <Button variant="secondary" onClick={()=>void load()} loading={loading}>Refresh</Button></AdminModuleNotice>}
    {message&&<AdminModuleNotice tone="success"><span role="status">{message}</span></AdminModuleNotice>}
    <div className="grid gap-3 lg:grid-cols-2 items-stretch">
      {([{label:'Email notifications',icon:Mail,enabled:settings?.isEmailActive,configured:settings?Boolean(settings.targetEmail&&settings.formspreeEndpoint):undefined,lines:[['Recipient',settings?.targetEmail?'Configured':'Not configured'],['Delivery endpoint',settings?.formspreeEndpoint?'Configured':'Not configured']]},{label:'Telegram notifications',icon:Send,enabled:settings?.isTelegramActive,configured:settings?Boolean(settings.telegramChatId&&settings.hasTelegramToken):undefined,lines:[['Target chat',settings?.telegramChatId?'Configured':'Not configured'],['Server token',settings?.hasTelegramToken?'Available':'Not reported as available']]}]).map(channel=><AdminPanel key={channel.label} title={<span className="flex items-center gap-2"><channel.icon size={17} className="text-muted"/>{channel.label}</span>} description="Server-side notification channel" className="ams-overview-panel" actions={<AdminStatusBadge tone="neutral">{loading?'Checking…':error||!settings?'Unavailable':channel.enabled?'Enabled':'Disabled'}</AdminStatusBadge>} bodyClassName="px-4 py-2">
        <dl className="divide-y divide-line"><div className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">Configuration</dt><dd className="text-xs font-medium text-fg">{error||!settings?'Not verified':channel.configured?'Configured':'Incomplete'}</dd></div>{channel.lines.map(([label,value])=><div key={label} className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">{label}</dt><dd className="text-xs text-fg">{error||!settings?'Not reported':value}</dd></div>)}<div className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">Delivery success</dt><dd className="text-xs text-fg">Not verified</dd></div></dl>
      </AdminPanel>)}
    </div>
    <div className="flex justify-end gap-2"><Button variant="secondary" loading={loading} onClick={()=>void load()}>Refresh</Button><Button disabled={!settings||Boolean(error)||loading} onClick={()=>{setMessage('');setDraft(settings)}}>Configure channels</Button></div>
    <Drawer open={Boolean(draft)} onClose={()=>{if(!saving){setDraft(null);setConfirm(false)}}} size="xl" title={confirm?"Review notification channels":"Configure notification channels"} description="Update existing channel configuration. No test message is sent." slug="settings-channel-configuration" footer={confirm?<><Button variant="secondary" disabled={saving} onClick={()=>setConfirm(false)}>Back</Button><Button loading={saving} onClick={()=>void save()} icon={<CheckCircle2 size={15}/>}>Save changes</Button></>:<><Button variant="secondary" disabled={saving} onClick={()=>setDraft(null)}>Cancel</Button><Button type="submit" form="settings-notification-form" disabled={saving}>Review changes</Button></>}>
      {confirm&&draft&&<div className="ams-settings-editor ams-drawer-sections">
        <AdminModuleNotice tone="warning"><strong>Review notification changes.</strong> Changes affect workspace-level dispatch configuration. No test message will be sent.</AdminModuleNotice>
        <AdminPanel title="Review channels" bodyClassName="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted">Email notifications</span><AdminStatusBadge tone="neutral">{draft.isEmailActive?'Enabled':'Disabled'}</AdminStatusBadge></div>
          <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted">Email recipient</span><span className="text-xs text-fg break-all">{draft.targetEmail||'Not configured'}</span></div>
          <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted">Telegram notifications</span><AdminStatusBadge tone="neutral">{draft.isTelegramActive?'Enabled':'Disabled'}</AdminStatusBadge></div>
          <div className="flex items-center justify-between gap-3"><span className="text-xs text-muted">Telegram target</span><span className="text-xs text-fg">{draft.telegramChatId?'Configured':'Not configured'}</span></div>
        </AdminPanel>
        <p className="text-xs text-muted">Confirm only if these changes match your intended recipients and channels.</p>
      </div>}
      {draft&&!confirm&&<form id="settings-notification-form" className="ams-settings-editor ams-drawer-sections" onSubmit={event=>{event.preventDefault();setConfirm(true)}}>
        <SettingsEditorSection title="Email notifications" description="Manage the recipient and existing Formspree delivery endpoint.">
          <label className="ams-settings-toggle-row"><div><span className="text-sm font-medium text-fg">Enable email notifications</span><p className="mt-1 text-xs text-muted">Applies to the workspace email channel.</p></div><input type="checkbox" checked={draft.isEmailActive} onChange={e=>update({isEmailActive:e.target.checked})}/></label>
          <div className="ams-drawer-field-grid">
            <SettingsField label="Target email" full><input type="email" value={draft.targetEmail} onChange={e=>update({targetEmail:e.target.value})} className="ams-control w-full" maxLength={254} placeholder="name@company.com"/></SettingsField>
            <SettingsField label="Formspree HTTPS endpoint" full><input type="url" value={draft.formspreeEndpoint} onChange={e=>update({formspreeEndpoint:e.target.value})} className="ams-control w-full" placeholder="https://formspree.io/…"/></SettingsField>
          </div>
        </SettingsEditorSection>
        <SettingsEditorSection title="Telegram notifications" description="Manage the authorized target chat. The integration token stays on the server." divider>
          <label className="ams-settings-toggle-row"><div><span className="text-sm font-medium text-fg">Enable Telegram notifications</span><p className="mt-1 text-xs text-muted">Applies to the workspace Telegram channel.</p></div><input type="checkbox" checked={draft.isTelegramActive} onChange={e=>update({isTelegramActive:e.target.checked})}/></label>
          <div className="ams-drawer-field-grid">
            <SettingsField label="Target chat ID" full><input value={draft.telegramChatId} onChange={e=>update({telegramChatId:e.target.value})} className="ams-control w-full" maxLength={120} placeholder="Enter chat ID"/></SettingsField>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg p-3"><div><p className="text-xs font-medium text-fg">Server token</p><p className="mt-1 text-xs text-muted">Secret values are managed securely on the server.</p></div><AdminStatusBadge tone="neutral">{draft.hasTelegramToken?'Available':'Not reported'}</AdminStatusBadge></div>
        </SettingsEditorSection>
      </form>}
    </Drawer>

  </section>;
}
