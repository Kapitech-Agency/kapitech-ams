import React, { useEffect } from 'react';
import { CalendarDays, MessageSquare } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { AdminModuleHeader, AdminPageShell, AdminPanel, AdminSectionTabs, AdminStatusBadge, AdminWorkspaceBreadcrumb } from '../AdminModulePrimitives';
import { DashboardControl } from '../DashboardControls';
import { DashboardEmptyState } from '../DashboardEmptyState';
import './InboxFollowUps.css';

const FOLLOW_UP_VIEWS = [
  { key: 'today', label: 'Due Today', description: 'Scheduled conversations that need attention today.' },
  { key: 'upcoming', label: 'Upcoming', description: 'Upcoming conversations and agreed next steps.' },
  { key: 'overdue', label: 'Overdue', description: 'Follow-ups whose scheduled time has passed.' },
  { key: 'completed', label: 'Completed', description: 'Follow-ups with a recorded completion.' },
] as const;

/** Presentation only: no reminder contract exists in the current Inbox source. */
export const InboxFollowUps: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const requested = params.get('followup');
  const view = FOLLOW_UP_VIEWS.find((item) => item.key === requested) || FOLLOW_UP_VIEWS[0];

  useEffect(() => {
    if ((!requested || FOLLOW_UP_VIEWS.some((item) => item.key === requested)) && !params.has('preview')) return;
    const next = new URLSearchParams(params);
    next.delete('preview');
    if (requested && !FOLLOW_UP_VIEWS.some((item) => item.key === requested)) next.delete('followup');
    setParams(next, { replace: true });
  }, [params, requested, setParams]);

  return <AdminPageShell featureSlug="inbox-follow-ups-workspace" className="ams-inbox-message-redesign ams-inbox-follow-ups">
    <AdminModuleHeader slug="inbox-follow-ups-header" variant="workspace" title="Follow-ups"
      eyebrow={<AdminWorkspaceBreadcrumb items={['Kapitech Agency', 'Inbox', 'Follow-ups', view.label]} />}
      description="Scheduled conversations, creative feedback and technical next steps."
    />
    <AdminSectionTabs ariaLabel="Follow-up views" activeKey={view.key} className="ams-inbox-workspace-tabs ams-inbox-follow-ups-tabs" items={FOLLOW_UP_VIEWS.map((item) => ({
      key: item.key, label: item.label, to: `/admin/inbox?view=follow-ups&followup=${item.key}`,
    }))} />
    <section className="min-w-0" data-source-status="unavailable">
      <AdminPanel slug="inbox-follow-ups-register" ariaLabel={view.label} title={<span id="inbox-follow-ups-register-title">{view.label}</span>} description={view.description}
        headerDivider={false} className="ams-inbox-panel ams-inbox-follow-ups-register ams-inbox-availability-panel"
        bodyClassName="ams-inbox-follow-ups-state" actions={<AdminStatusBadge tone="neutral">Unavailable</AdminStatusBadge>}>
        <DashboardEmptyState eyebrow="FOLLOW-UP QUEUE" icon={<CalendarDays size={17} aria-hidden="true" />}
          title="Follow-ups are not available yet"
          description="Scheduled dates and completion records are not connected. Review current conversations in Messages."
          action={<DashboardControl to="/admin/inbox?view=messages" icon={<MessageSquare size={14} />}>Review messages</DashboardControl>}
        />
      </AdminPanel>
    </section>
  </AdminPageShell>;
};
