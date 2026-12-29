import { AdminComponentPeriodControl } from '../AdminReportingPeriodBar';
import { useReportingPeriod } from '../../../lib/ReportingPeriodContext';
import React, { useRef, useState } from 'react';
import { Check, ChevronDown, Download, LayoutGrid, RefreshCw, Table as TableIcon } from 'lucide-react';
import { AdminFilterToolbar, AdminFilterField } from '../AdminFilterToolbar';
import { AdminSectionTabs } from '../AdminModulePrimitives';
import { DashboardControl, DashboardFilterGroup } from '../DashboardControls';
import { CustomSelect, type SelectOption } from '../../ui/CustomSelect';
import { Link } from 'react-router-dom';
import { DropdownPortal } from '../../ui/DropdownPortal';
import type { InboxCategory, InboxSort } from './inboxPresentation';

export function InboxMessageNavigation({ category, saved, table = false, sourceUnavailable = false }: { category: InboxCategory; saved: string; table?: boolean; sourceUnavailable?: boolean }) {
  const href = (view: InboxCategory, state = 'all') => {
    const query = new URLSearchParams({ view });
    if (state !== 'all') query.set('saved', state);
    if (table) query.set('layout', 'table');
    return '/admin/inbox?' + query;
  };
  return <div className="ams-inbox2-navigation" data-ams-feature-slug="inbox-navigation">
    <div className="ams-v2-inbox-nav-block"><span className="ams-v2-inbox-nav-label">Category</span><AdminSectionTabs ariaLabel="Message categories" activeKey={category} className="ams-inbox-workspace-tabs ams-inbox2-categories" items={[
      { key: 'messages', label: 'All Messages', to: href('messages') },
      { key: 'client', label: 'Sales Inquiries', to: href('client') },
      { key: 'client-requests', label: 'Client Requests', to: href('client-requests') },
      { key: 'project-support', label: 'Project & Support', to: href('project-support') },
      { key: 'vendor-intake', label: 'Vendor Intake', to: href('vendor-intake') },
    ]} /></div>
    {!sourceUnavailable && <div className="ams-v2-inbox-nav-block ams-v2-inbox-queue-block"><span className="ams-v2-inbox-nav-label">Queue</span><AdminSectionTabs ariaLabel="Message saved views" activeKey={saved} variant="secondary" className="ams-inbox2-saved" items={[
      { key: 'all', label: 'All', to: href(category) },
      { key: 'action-needed', label: 'Action needed', to: href(category, 'action-needed') },
      { key: 'unassigned', label: 'Unassigned', to: href(category, 'unassigned') },
      { key: 'unread', label: 'Unread', to: href(category, 'unread') },
      { key: 'starred', label: 'Starred', to: href(category, 'starred') },
    ]} /></div>}
  </div>;
}

type Props = {
  search: string; onSearch: (value: string) => void;
  status: string; onStatus: (value: string) => void; statuses: SelectOption[];
  priority: string; onPriority: (value: string) => void;
  owner: string; onOwner: (value: string) => void; owners: SelectOption[];
  channel: string; onChannel: (value: string) => void; channels: SelectOption[];
  table: boolean; onView: (table: boolean) => void;
  sort: InboxSort; onSort: (value: InboxSort) => void;
  loading: boolean; canManage: boolean; busy: boolean;
  newCount: number; canExport: boolean;
  onRefresh: () => void; onReset: () => void; onExport: () => void; onProcess: () => void;
};

export const InboxMessageToolbar: React.FC<Props> = (p) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const { enabled: periodEnabled } = useReportingPeriod();
  const activeFilters = [p.status, p.priority, p.owner, p.channel].filter((value) => value !== 'all').length + Number(periodEnabled);
  return <AdminFilterToolbar slug="inbox-message-controls" actionsSlug="inbox-message-actions" ariaLabel="Message controls" columns={4}
    searchValue={p.search} onSearchChange={p.onSearch} searchLabel="Search inbound messages" searchPlaceholder="Search messages, people or briefs…"
    activeFilterCount={activeFilters} onReset={p.onReset} actions={<>
        <AdminComponentPeriodControl scopeLabel="Received dates" />
        <CustomSelect aria-label="Sort messages" value={p.sort} onChange={value=>p.onSort(value as InboxSort)} options={[{value:'newest',label:'Newest first'},{value:'oldest',label:'Oldest first'},{value:'priority',label:'Priority first'}]} size="sm" className="min-w-0" />
        <DashboardFilterGroup ariaLabel="Message register view" className="ams-inbox2-view-switch" value={p.table ? 'table' : 'split'} options={[
          { value: 'split', label: <><LayoutGrid size={14} /><span>Review</span></> },
          { value: 'table', label: <><TableIcon size={14} /><span>Table</span></> },
        ]} onChange={(value) => p.onView(value === 'table')} />
        <DashboardControl variant="icon" ariaLabel="Refresh messages" title="Refresh messages" icon={<RefreshCw size={16} />} onClick={p.onRefresh} disabled={p.loading} />
        <DashboardControl buttonRef={moreButton} ariaLabel="More message actions" ariaExpanded={moreOpen} ariaControls="inbox-more-actions" onClick={() => setMoreOpen(!moreOpen)} trailingIcon={<ChevronDown size={14} />}>More</DashboardControl>
        <DropdownPortal open={moreOpen} anchorRef={moreButton} onClose={() => setMoreOpen(false)} align="right" className="ams-inbox2-more-content">
          <div id="inbox-more-actions">
            <button type="button" onClick={() => { setMoreOpen(false); p.onExport(); }} disabled={!p.canExport} title="Exports records from the current base inbox category; saved view, search and filters are not applied."><Download size={16} />Export CSV</button>
            <button type="button" onClick={() => { setMoreOpen(false); p.onProcess(); }} disabled={!p.canManage || p.busy || !p.newCount} title="Processes all new records in the base category, not only visible filtered results."><Check size={16} />Process new records (category)</button>
            <span className="ams-inbox2-more-label">Other saved views</span>
            <button type="button" disabled title="A canonical resolved-message workflow is not connected.">Resolved · Not connected</button>
            <button type="button" disabled title="A canonical archive workflow is not connected.">Archived · Not connected</button>
            {p.canManage && <Link onClick={() => setMoreOpen(false)} to="/admin/cms/careers?tab=applicants">Careers applicants</Link>}
          </div>
        </DropdownPortal>
    </>}>
      <AdminFilterField label="Status"><CustomSelect slug="inbox-message-status-filter" aria-label="Filter messages by status" value={p.status} onChange={p.onStatus} options={p.statuses.map((option) => ({ ...option, label: option.value === 'all' ? 'All statuses' : option.label.replace(/^Status: /, '') }))} /></AdminFilterField>
      <AdminFilterField label="Priority"><CustomSelect slug="inbox-message-priority-filter" aria-label="Filter messages by priority" value={p.priority} onChange={p.onPriority} options={[{ value: 'all', label: 'All priorities' }, { value: 'urgent', label: 'Urgent' }, { value: 'high', label: 'High' }, { value: 'normal', label: 'Normal' }, { value: 'low', label: 'Low' }]} /></AdminFilterField>
      <AdminFilterField label="Owner / PIC"><CustomSelect slug="inbox-message-owner-filter" aria-label="Filter messages by owner" value={p.owner} onChange={p.onOwner} options={p.owners} /></AdminFilterField>
      <AdminFilterField label="Record type"><CustomSelect slug="inbox-message-channel-filter" aria-label="Filter messages by channel" value={p.channel} onChange={p.onChannel} options={p.channels} /></AdminFilterField>
  </AdminFilterToolbar>;
};
