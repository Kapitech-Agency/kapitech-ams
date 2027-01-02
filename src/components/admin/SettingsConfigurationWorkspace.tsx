import {SETTINGS_POLICY_INDEX,settingsPolicyKind,type EffectivePolicySheet} from '../../lib/settingsPolicyIndex';
import {useLiveRefresh} from '../../lib/liveWorkspace';
import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Search, Mail, Send, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AdminDataTableShell, AdminModuleNotice, AdminPanel, AdminStatusBadge } from './AdminModulePrimitives';
import { AdminFilterToolbar } from './AdminFilterToolbar';
import { DashboardControl } from './DashboardControls';
import { DashboardEmptyState } from './DashboardEmptyState';
import { Drawer } from '../ui/Drawer';
import Button from '../ui/Button';
import { CustomSelect } from '../ui/CustomSelect';
import { SettingsEditorSection, SettingsField } from './SettingsEditorPrimitives';
import { searchSettings, settingsFieldSections, worksheetHref, type SettingsGroup, type WorksheetDesign } from '../../lib/settingsCatalog';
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
          <div className="flex shrink-0 items-center gap-2"><AdminStatusBadge tone="neutral">{settingsPolicyKind(worksheet.key,worksheet.layout)}</AdminStatusBadge><ArrowUpRight size={15} className="text-muted"/></div>
        </Link>)}
    </AdminPanel>}
  </div>;
}

export const SettingsConfigurationWorkspace:React.FC<{group:SettingsGroup;worksheet:WorksheetDesign}> = ({group,worksheet}) => {
  const key=worksheet.key;
  const disposition=SETTINGS_POLICY_INDEX[key];
  const [policy,setPolicy]=useState<EffectivePolicySheet|null>(null);
  const [loading,setLoading]=useState(true),[error,setError]=useState('');
  const sequence=React.useRef(0),mounted=React.useRef(false);
  const load=async()=>{
    const serial=++sequence.current;setLoading(true);setError('');
    const result=await api.system.effectiveSettings(key);
    if(!mounted.current||sequence.current!==serial)return;
    const value=result.data?.policy;
    if(result.success&&value?.key===key&&typeof value.source==='string'&&Array.isArray(value.rows)&&value.rows.every(row=>typeof row.label==='string'&&typeof row.value==='string')){
      setPolicy(value);
    }else{setPolicy(null);setError(result.error||'The authoritative policy source could not be verified.');}
    setLoading(false);
  };
  useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;++sequence.current}},[group.key,key]);
  useLiveRefresh(['settings'],load,{defer:()=>loading,minInterval:2000});
  if(!disposition)return <AdminModuleNotice tone="warning">This worksheet has no verified configuration source.</AdminModuleNotice>;
  const links=disposition.links.filter(source=>{const url=new URL(source.to,'https://ams.kapitech.local');return canAccessAmsRoute(getAmsRole(getAdminSession()?.user),url.pathname,url.search)});
  const sections=settingsFieldSections(worksheet);
  const sourceBadge=loading&&!policy?'Checking source':error?'Source unavailable':settingsPolicyKind(key,worksheet.layout);
  return <section className="min-w-0 space-y-4" data-ams-feature-slug={'settings-policy-'+key}>
    <AdminPanel title="Configuration status" description="Current implementation and approval boundary" className="ams-overview-panel ams-operational-panel ams-settings-scope-panel" headerDivider={false} actions={<AdminStatusBadge tone={error?'warning':'neutral'}>{sourceBadge}</AdminStatusBadge>} bodyClassName="ams-settings-scope-summary">
      <AdminModuleNotice tone="warning"><strong>{disposition.kind==='effective'?'Custom policy not configured.':'Policy not configured.'}</strong> {disposition.decision} No changes are applied from this worksheet.</AdminModuleNotice>
      {links.length>0&&<div className="mt-3 flex flex-wrap gap-2">{links.map(source=><DashboardControl key={source.to} to={source.to} variant="action" showArrow>{source.label}</DashboardControl>)}</div>}
    </AdminPanel>
    {loading&&!policy?<AdminPanel title="Current implementation" bodyClassName="p-4"><p role="status" className="text-sm text-muted">Checking authoritative source…</p></AdminPanel>:error?<AdminModuleNotice tone="warning"><div className="flex items-center justify-between flex-wrap gap-2"><span>{error}</span><Button variant="secondary" onClick={()=>void load()}>Retry</Button></div></AdminModuleNotice>:
    policy&&policy.rows.length>0?<AdminPanel title="Current system rules" description={policy.source+' · Read-only'} className="ams-overview-panel ams-operational-panel" bodyClassName="divide-y divide-line px-4">
      <dl className="divide-y divide-line">{policy.rows.map((row,index)=><div key={row.label+index} className="grid grid-cols-1 gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:gap-4"><dt className="min-w-0 text-xs font-semibold text-fg break-words">{row.label}</dt><dd className="min-w-0 text-xs leading-5 text-muted break-words">{row.value}</dd></div>)}</dl>
    </AdminPanel>:policy&&disposition.kind==='effective'?<AdminModuleNotice tone="warning">No effective rules were returned. Open the source workspace rather than assuming an active policy.</AdminModuleNotice>:null}
    <AdminPanel title="Configuration requirements" description="Fields to be reviewed before a future policy can be activated" className="ams-overview-panel ams-operational-panel" bodyClassName="p-4 space-y-4">
      {sections.length?sections.map((section,index)=><SettingsEditorSection key={section.title} title={section.title} description={section.description} divider={index>0}>
        <ul className="grid gap-2 sm:grid-cols-2">{section.fields.map((field,n)=><li key={field.label+n} className="rounded-control border border-line bg-bg p-3 min-w-0"><p className="text-xs font-medium text-fg break-words">{field.label}</p><p className="mt-1 text-xs text-muted break-words">{field.options?.length?'Candidate values: '+field.options.join(' / '):field.kind==='reference'?'Authorized source required':'Not configured'}</p></li>)}</ul>
      </SettingsEditorSection>):<div className="space-y-2"><p className="text-xs text-muted">A broader execution register has not been activated. Its future evidence fields:</p><ul className="grid gap-2 sm:grid-cols-2">{worksheet.columns?.map(column=><li key={column} className="rounded-control border border-line bg-bg px-3 py-2 text-xs text-muted">{column}</li>)}</ul></div>}
    </AdminPanel>
  </section>;
};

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
  useLiveRefresh(['settings'],load,{defer:()=>!authorized||Boolean(draft)||loading||saving||confirm});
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
    <AdminModuleNotice tone="info">Notification Center is the only active first-release delivery channel. Email and Telegram activation are disabled; configuration does not confirm delivery. Telegram tokens remain on the server.</AdminModuleNotice>
    {error&&<AdminModuleNotice tone="warning">{error} <span>Reconnecting automatically.</span></AdminModuleNotice>}
    {message&&<AdminModuleNotice tone="success"><span role="status">{message}</span></AdminModuleNotice>}
    <div className="grid gap-3 lg:grid-cols-2 items-stretch">
      {([{label:'Email notifications',icon:Mail,enabled:settings?.isEmailActive,configured:settings?Boolean(settings.targetEmail&&settings.formspreeEndpoint):undefined,lines:[['Recipient',settings?.targetEmail?'Configured':'Not configured'],['Delivery endpoint',settings?.formspreeEndpoint?'Configured':'Not configured']]},{label:'Telegram notifications',icon:Send,enabled:settings?.isTelegramActive,configured:settings?Boolean(settings.telegramChatId&&settings.hasTelegramToken):undefined,lines:[['Target chat',settings?.telegramChatId?'Configured':'Not configured'],['Server token',settings?.hasTelegramToken?'Available':'Not reported as available']]}]).map(channel=><AdminPanel key={channel.label} title={<span className="flex items-center gap-2"><channel.icon size={17} className="text-muted"/>{channel.label}</span>} description="Server-side notification channel" className="ams-overview-panel" actions={<AdminStatusBadge tone="neutral">{loading?'Checking…':error||!settings?'Unavailable':channel.enabled?'Enabled':'Disabled'}</AdminStatusBadge>} bodyClassName="px-4 py-2">
        <dl className="divide-y divide-line"><div className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">Configuration</dt><dd className="text-xs font-medium text-fg">{error||!settings?'Not verified':channel.configured?'Configured':'Incomplete'}</dd></div>{channel.lines.map(([label,value])=><div key={label} className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">{label}</dt><dd className="text-xs text-fg">{error||!settings?'Not reported':value}</dd></div>)}<div className="flex items-center justify-between gap-3 py-3"><dt className="text-xs text-muted">Delivery success</dt><dd className="text-xs text-fg">Not verified</dd></div></dl>
      </AdminPanel>)}
    </div>
    <div className="flex justify-end gap-2"><Button disabled={!settings||Boolean(error)||loading} onClick={()=>{setMessage('');setDraft(settings)}}>Configure channels</Button></div>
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
          <label className="ams-settings-toggle-row"><div><span className="text-sm font-medium text-fg">Enable email notifications</span><p className="mt-1 text-xs text-muted">Applies to the workspace email channel.</p></div><input type="checkbox" checked={false} disabled onChange={e=>update({isEmailActive:e.target.checked})}/></label>
          <div className="ams-drawer-field-grid">
            <SettingsField label="Target email" full><input type="email" value={draft.targetEmail} onChange={e=>update({targetEmail:e.target.value})} className="ams-control w-full" maxLength={254} placeholder="name@company.com"/></SettingsField>
            <SettingsField label="Formspree HTTPS endpoint" full><input type="url" value={draft.formspreeEndpoint} onChange={e=>update({formspreeEndpoint:e.target.value})} className="ams-control w-full" placeholder="https://formspree.io/…"/></SettingsField>
          </div>
        </SettingsEditorSection>
        <SettingsEditorSection title="Telegram notifications" description="Manage the authorized target chat. The integration token stays on the server." divider>
          <label className="ams-settings-toggle-row"><div><span className="text-sm font-medium text-fg">Enable Telegram notifications</span><p className="mt-1 text-xs text-muted">Applies to the workspace Telegram channel.</p></div><input type="checkbox" checked={false} disabled onChange={e=>update({isTelegramActive:e.target.checked})}/></label>
          <div className="ams-drawer-field-grid">
            <SettingsField label="Target chat ID" full><input value={draft.telegramChatId} onChange={e=>update({telegramChatId:e.target.value})} className="ams-control w-full" maxLength={120} placeholder="Enter chat ID"/></SettingsField>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg p-3"><div><p className="text-xs font-medium text-fg">Server token</p><p className="mt-1 text-xs text-muted">Secret values are managed securely on the server.</p></div><AdminStatusBadge tone="neutral">{draft.hasTelegramToken?'Available':'Not reported'}</AdminStatusBadge></div>
        </SettingsEditorSection>
      </form>}
    </Drawer>

  </section>;
}

export function NotificationDeliveryHistoryWorkspace({authorized}:{authorized:boolean}){
 const [state,setState]=useState('all'),[offset,setOffset]=useState(0),[rows,setRows]=useState<any[]>([]),[hasMore,setHasMore]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(''),[review,setReview]=useState<{id:string;note:string}|null>(null),[saving,setSaving]=useState(false);
 const load=async()=>{if(!authorized)return;setLoading(true);setError('');try{const r=await api.notifications.deliveryHistory(state,offset);if(!r.success||!r.data)throw Error('Delivery history unavailable.');setRows(r.data.records);setHasMore(r.data.hasMore);}catch{setError('Delivery history unavailable. Retry before relying on these results.');}finally{setLoading(false);}};
 useLiveRefresh(['settings','notifications'],load,{defer:()=>!authorized||loading||Boolean(review)});
 useEffect(()=>{void load()},[authorized,state,offset]);
 if(!authorized)return null;
 return <section className="space-y-4" data-ams-feature-slug="settings-notification-delivery-history">
 <AdminModuleNotice tone="info">Internal Notification Center delivery only. External email and Telegram are disabled. Failed or uncertain events may be reviewed without resending.</AdminModuleNotice>
 {error&&<AdminModuleNotice tone="warning">{error}</AdminModuleNotice>}
 <AdminPanel title="Delivery History" description="Recorded in-app delivery states, attempts and safe correlation references.">
 <div className="p-4 space-y-3">
 <CustomSelect value={state} onChange={v=>{setState(v);setOffset(0)}} options={['all','pending','retry_scheduled','delivered','failed','uncertain','reviewed'].map(v=>({value:v,label:v.replaceAll('_',' ')}))} aria-label="Delivery status"/>
 <AdminDataTableShell><table className="w-full text-xs text-left"><thead><tr className="text-muted border-b border-line"><th className="p-3">Created</th><th className="p-3">Event</th><th className="p-3">State</th><th className="p-3">Attempts</th><th className="p-3">Reference</th><th className="p-3">Action</th></tr></thead><tbody>{rows.map(r=><tr key={r.id} className="border-b border-line last:border-0"><td className="p-3">{new Date(r.createdAt).toLocaleString()}</td><td className="p-3">{r.eventType} · in-app</td><td className="p-3"><AdminStatusBadge tone={r.status==='delivered'?'success':r.status==='failed'||r.status==='uncertain'?'warning':'neutral'}>{String(r.status).replaceAll('_',' ')}</AdminStatusBadge>{r.nextAttemptAt&&<div className="mt-1 text-muted">Next: {new Date(r.nextAttemptAt).toLocaleString()}</div>}</td><td className="p-3"><details><summary>{r.attemptCount} of 5</summary>{(r.attempts||[]).map((a:any)=><p key={a.attempt} className="mt-1 text-muted">{a.attempt} · {a.outcome} {a.code||''} · {new Date(a.at).toLocaleString()}</p>)}</details></td><td className="p-3 break-all text-muted">{String(r.id).slice(0,24)}…</td><td className="p-3">{['failed','uncertain'].includes(r.status)&&<Button variant="secondary" onClick={()=>setReview({id:r.id,note:''})}>Review</Button>}</td></tr>)}</tbody></table>{!rows.length&&!loading&&<DashboardEmptyState title={error?'History unavailable':'No matching events'} description="No delivery attempt is inferred from configuration."/>}</AdminDataTableShell>
 <div className="flex justify-between"><Button variant="secondary" disabled={offset===0||loading} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</Button><Button variant="secondary" disabled={!hasMore||loading} onClick={()=>setOffset(offset+50)}>Next</Button></div></div></AdminPanel>
 <Drawer open={Boolean(review)} onClose={()=>{if(!saving)setReview(null)}} size="lg" title="Review delivery" description="Review does not resend a message or mark it delivered." footer={<><Button variant="secondary" disabled={saving} onClick={()=>setReview(null)}>Cancel</Button><Button disabled={!review?.note.trim()||saving} loading={saving} onClick={async()=>{if(!review)return;setSaving(true);try{const r=await api.notifications.reviewDelivery(review.id,review.note);if(!r.success)throw Error(r.error||'Review unavailable');setReview(null);await load();}catch{setError('Could not confirm review. Refresh history before retrying.');}finally{setSaving(false);}}}>Record review</Button></>}>{review&&<label className="block"><span className="text-xs text-muted">Review note *</span><textarea className="ams-control mt-2 w-full" value={review.note} onChange={e=>setReview({...review,note:e.target.value})} maxLength={500}/></label>}</Drawer></section>;
}
