import type { ContactSubmission } from '../../../lib/submissions';

export type InboxCategory = 'messages' | 'client' | 'client-requests' | 'project-support' | 'vendor-intake';

export const INBOX_CATEGORY_CONTENT: Record<InboxCategory, { title: string; description: string; empty: string; icon: 'inbox' | 'sales' | 'client' | 'support' }> = {
  messages: { title: 'All Messages', description: 'One place for incoming conversations, creative briefs and technical requests.', empty: 'Incoming messages will appear here. Open a message to review its brief and coordinate the next step.', icon: 'inbox' },
  client: { title: 'Sales Inquiries', description: 'Understand the brief, qualify the scope and prepare the next conversation.', empty: 'New business inquiries will appear here with requested services, stated budget and ownership.', icon: 'sales' },
  'client-requests': { title: 'Client Requests', description: 'Review client feedback, creative revisions and requests for existing engagements.', empty: 'The current Inbox source has no linked client-request record type. Review existing inbound conversations in All Messages; no client request count can be confirmed.', icon: 'client' },
  'vendor-intake': { title: 'Vendor Intake', description: 'Review freelancer and partner applications separately from sales inquiries.', empty: 'Vendor applications will appear here when received. Review the existing directory before creating a vendor record.', icon: 'inbox' },
  'project-support': { title: 'Project & Support', description: 'Keep delivery questions, technical issues and handover conversations in context.', empty: 'The current Inbox source has no linked project or support-message record type. Review existing inbound conversations in All Messages; no support queue count can be confirmed.', icon: 'support' },
};

export function getInboxMessageSubject(item: ContactSubmission): string {
  return item.services?.join(' · ') || item.specialty || (item.type === 'vendor' ? 'Partner introduction' : item.type === 'newsletter' ? 'Newsletter message' : 'General inquiry');
}

export function getInboxMessageContext(item: ContactSubmission): string {
  return item.company || item.email;
}

/** Display saved type labels and preserve legacy inquiry semantics without changing records. */
export function getInboxRecordTypeLabel(item: Pick<ContactSubmission, 'type'>): string {
  if (item.type === 'vendor') return 'Vendor application';
  if (item.type === 'newsletter') return 'Newsletter';
  if (item.type === 'career') return 'Career application';
  return item.type === 'inquiry' ? 'Sales inquiry' : 'Legacy inquiry';
}

/** Format only an explicitly denominated plain rupiah amount; ranges/free text stay as supplied. */
export function formatInboxBudget(value?: string): string {
  const text = String(value ?? '').trim();
  const amount = /^(?:Rp\.?|IDR)\s*(\d+)(?:\s*)$/i.exec(text);
  if (!amount || !Number.isSafeInteger(Number(amount[1]))) return text;
  return 'IDR ' + new Intl.NumberFormat('id-ID').format(Number(amount[1]));
}

export type InboxSort = 'newest' | 'oldest' | 'priority';
export function sortInboxMessages(items: readonly ContactSubmission[], sort: InboxSort): ContactSubmission[] {
  const rank: Record<string, number> = {urgent:0,high:1,normal:2,low:3};
  return [...items].sort((a,b) => {
    if (sort === 'priority') {
      const difference = (rank[a.priority || 'normal'] ?? 2) - (rank[b.priority || 'normal'] ?? 2);
      if (difference) return difference;
    }
    const ad = Date.parse(a.createdAt), bd = Date.parse(b.createdAt);
    if (!Number.isFinite(ad) || !Number.isFinite(bd)) return Number.isFinite(ad) ? -1 : Number.isFinite(bd) ? 1 : 0;
    return sort === 'oldest' ? ad-bd : bd-ad;
  });
}


/** Resolve only an exact canonical record in the current authorized, filtered
 * register. Opening this route is presentation-only and never saves status. */
export function resolveInboxMessageSelection<T extends {id: string}>(records: readonly T[], id: string, pageSize: number): {record:T; page:number} | null {
  const index = records.findIndex(record => record.id === id);
  if (index < 0) return null;
  const size = Math.max(1, Math.floor(pageSize) || 1);
  return {record:records[index],page:Math.floor(index / size) + 1};
}

/** Desktop Review batches already-authorized records without changing Table pagination. */
export const INBOX_REVIEW_BATCH_SIZE = 20;
export function getInboxReviewLimit(total: number, limit: number = INBOX_REVIEW_BATCH_SIZE, selectedIndex = -1): number {
  const available = Math.max(0, Math.floor(total));
  const selectedBatch = selectedIndex < 0 ? 0 : Math.ceil((selectedIndex + 1) / INBOX_REVIEW_BATCH_SIZE) * INBOX_REVIEW_BATCH_SIZE;
  return Math.min(available, Math.max(INBOX_REVIEW_BATCH_SIZE, limit, selectedBatch));
}
