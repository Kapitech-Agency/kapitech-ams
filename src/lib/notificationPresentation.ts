import { canAccessAmsRoute, type AmsRole } from './amsNavigationAccess';

export type NotificationCategory = 'lead' | 'finance' | 'approval' | 'project' | 'system' | 'other';
export type NotificationSeverity = 'info' | 'warning' | 'danger' | 'critical';
export type NotificationFilter = 'all' | 'unread' | 'priority';
export type NotificationDateGroup = 'today' | 'yesterday' | 'earlier' | 'undated';
export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  createdAt: string | null;
  isRead: boolean;
  linkUrl: string | null;
};

const CATEGORIES: NotificationCategory[] = ['lead','finance','approval','project','system'];
const SEVERITIES: NotificationSeverity[] = ['info','warning','danger','critical'];
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

/** Presentation of the already server-filtered list; never infer another user's
 * read state from global read_by, recipient data, metadata or a local date. */
export function normalizeNotifications(records: unknown[]): NotificationItem[] {
  const seen = new Set<string>();
  const items = records.flatMap(raw => {
    if (!raw || typeof raw !== 'object') return [];
    const record = raw as Record<string,unknown>;
    const id = text(record.id);
    if (!id || seen.has(id)) return [];
    seen.add(id);
    const type = text(record.type).toLowerCase();
    const severity = text(record.severity).toLowerCase();
    const timestamp = text(record.createdAt) || text(record.timestamp);
    return [{
      id, title: text(record.title), message: text(record.message),
      category: CATEGORIES.includes(type as NotificationCategory) ? type as NotificationCategory : 'other' as const,
      severity: SEVERITIES.includes(severity as NotificationSeverity) ? severity as NotificationSeverity : 'info' as const,
      createdAt: timestamp && Number.isFinite(Date.parse(timestamp)) ? timestamp : null,
      isRead: typeof record.read === 'boolean' ? record.read : typeof record.isRead === 'boolean' ? record.isRead : Boolean(record.readAt),
      linkUrl: text(record.linkUrl) || null
    }];
  });
  // Stable sort, unknown timestamps follow dated records.
  return items.sort((a,b) => (b.createdAt ? Date.parse(b.createdAt) : -Infinity) - (a.createdAt ? Date.parse(a.createdAt) : -Infinity));
}
export const isPriorityNotification = (item: NotificationItem) => item.severity !== 'info';
export function filterNotifications(items: readonly NotificationItem[], filter: NotificationFilter): NotificationItem[] {
  return items.filter(item => filter === 'unread' ? !item.isRead : filter === 'priority' ? isPriorityNotification(item) : true);
}
export function markConfirmedNotificationsRead(items: readonly NotificationItem[], ids: readonly string[]): NotificationItem[] {
  const confirmed = new Set(ids);
  return items.map(item => confirmed.has(item.id) ? {...item,isRead:true} : item);
}

const agencyDay = (date: Date): string => {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const get = (type:string) => parts.find(part => part.type === type)?.value ?? '';
  return get('year')+'-'+get('month')+'-'+get('day');
};

export function notificationDateGroup(timestamp: string | null, now = new Date()): NotificationDateGroup {
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return 'undated';
  const day = agencyDay(new Date(timestamp));
  const today = agencyDay(now);
  if (day === today) return 'today';
  const yesterday = new Date(today+'T00:00:00Z');
  yesterday.setUTCDate(yesterday.getUTCDate()-1);
  return day === yesterday.toISOString().slice(0,10) ? 'yesterday' : 'earlier';
}
export function formatNotificationTime(timestamp: string | null, language: string, now = new Date()): string {
  const isId = language === 'id';
  if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return isId ? 'Tanggal tidak tercatat' : 'Date not recorded';
  const group = notificationDateGroup(timestamp, now);
  return new Intl.DateTimeFormat(isId?'id-ID':'en-GB',{
    timeZone:'Asia/Jakarta', hour:'2-digit',minute:'2-digit',hourCycle:'h23',
    ...(group === 'earlier' ? {day:'numeric',month:'short',...(agencyDay(new Date(timestamp)).slice(0,4)!==agencyDay(now).slice(0,4)?{year:'numeric'}:{})} : {})
  }).format(new Date(timestamp));
}
export const NOTIFICATION_GROUP_ORDER: NotificationDateGroup[] = ['today','yesterday','earlier','undated'];

/** Existing internal workspace routes only. Never follow arbitrary URLs,
 * protocol-relative links, authentication, preview-only or deprecated approvals. */
const ACTIONABLE_NOTIFICATION_PATHS = new Set([
  '/admin/dashboard','/admin/inbox','/admin/projects','/admin/tasks','/admin/sales',
  '/admin/clients/all-clients','/admin/clients/retainers','/admin/clients/sla-monitoring','/admin/contracts',
  '/admin/finance','/admin/finance/quotations','/admin/vendors','/admin/team','/admin/time-logs',
  '/admin/documents','/admin/cms/projects','/admin/cms/services','/admin/cms/testimonials','/admin/cms/insights','/admin/cms/careers','/admin/settings'
]);
export function notificationDestination(raw: string | null, role: AmsRole | null): string | null {
  if (!role || !raw || !raw.startsWith('/admin/') || raw.includes('\\') || /[\x00-\x20\x7f]/.test(raw)) return null;
  try {
    const url = new URL(raw,'https://ams.kapitech.local');
    if (url.origin !== 'https://ams.kapitech.local' || !ACTIONABLE_NOTIFICATION_PATHS.has(url.pathname) || !canAccessAmsRoute(role,url.pathname,url.search)) return null;
    const params = new URLSearchParams(url.search);
    if (params.has('preview') || params.has('action') || params.has('create') || params.has('redirect')) return null;
    return url.pathname+url.search+url.hash;
  } catch { return null; }
}
