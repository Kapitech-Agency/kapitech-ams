import type { ContactSubmission } from '../../../lib/submissions';

export type InboxCategory = 'messages' | 'client' | 'client-requests' | 'project-support';

export const INBOX_CATEGORY_CONTENT: Record<InboxCategory, { title: string; description: string; empty: string; icon: 'inbox' | 'sales' | 'client' | 'support' }> = {
  messages: { title: 'All Messages', description: 'One place for incoming conversations, creative briefs and technical requests.', empty: 'Incoming messages will appear here. Open a message to review its brief and coordinate the next step.', icon: 'inbox' },
  client: { title: 'Sales Inquiries', description: 'Understand the brief, qualify the scope and prepare the next conversation.', empty: 'New business inquiries will appear here with requested services, stated budget and ownership.', icon: 'sales' },
  'client-requests': { title: 'Client Requests', description: 'Review client feedback, creative revisions and requests for existing engagements.', empty: 'The current Inbox source has no linked client-request record type. Review existing inbound conversations in All Messages; no client request count can be confirmed.', icon: 'client' },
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
