export type ProjectDeadlineFilter = 'all' | 'overdue' | 'next-7-days' | 'days-8-30' | 'no-deadline';

export interface ProjectDeadlineRecord {
  targetEndDate?: string | null;
  status?: string | null;
}

const parseLocalDateOnly = (value: unknown): string | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const candidate = value.trim().slice(0, 10);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(candidate);
  if (!parts) return null;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const date = new Date(year, month - 1, day, 12);
  if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) return null;
  return candidate;
};

export const getLocalDateOnly = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
};

export const shiftLocalDateOnly = (value: string, dayOffset: number): string | null => {
  const validDate = parseLocalDateOnly(value);
  if (!validDate || !Number.isInteger(dayOffset)) return null;
  const [year, month, day] = validDate.split('-').map(Number);
  const shifted = new Date(year, month - 1, day, 12);
  shifted.setDate(shifted.getDate() + dayOffset);
  return getLocalDateOnly(shifted);
};

export const matchesProjectDeadlineFilter = (
  project: ProjectDeadlineRecord,
  filter: ProjectDeadlineFilter,
  today: string = getWorkspaceDateOnly()
): boolean => {
  if (filter === 'all') return true;
  const deadline = parseLocalDateOnly(project.targetEndDate);
  if (filter === 'no-deadline') return deadline === null;
  if (!deadline || project.status === 'completed') return false;
  const currentDate = parseLocalDateOnly(today);
  if (!currentDate) return false;
  if (filter === 'overdue') return deadline < currentDate;
  const next7Days = shiftLocalDateOnly(currentDate, 7);
  const next30Days = shiftLocalDateOnly(currentDate, 30);
  if (!next7Days || !next30Days) return false;
  if (filter === 'next-7-days') return deadline >= currentDate && deadline <= next7Days;
  return deadline > next7Days && deadline <= next30Days;
};

/** Calendar day difference for workspace UI only; WIB midnight, not elapsed 24-hour periods. */
export const getWorkspaceDateOnly = (now:Date=new Date()):string => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
/** One calendar-day definition for task attention and dashboard queues. A date
 * due today in WIB is not overdue until the next WIB calendar day. */
export const isTaskCalendarOverdue = (task:{dueDate?:unknown;status?:unknown}, today:string=getWorkspaceDateOnly()):boolean => {
 const due=parseLocalDateOnly(task.dueDate), current=parseLocalDateOnly(today);
 return Boolean(due&&current&&due<current&&!/^(done|complete|completed|closed|archived)$/i.test(String(task.status||'').trim()));
};
export const calendarDaysUntil = (value:unknown,now:Date=new Date()):number|null => {
 const date=parseLocalDateOnly(value);
 if(!date||!Number.isFinite(now.getTime())) return null;
 const today=getWorkspaceDateOnly(now);
 return Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
};
