/** Display evidence, not financial arithmetic: empty bucket boundaries and missing values do not prove a zero. */
export function hasDatedDashboardValue(
  buckets: ReadonlyArray<{ startDate: string; endDate: string }>,
  date: unknown,
  amount: unknown,
): boolean {
  const day = String(date ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return false;
  if (!(typeof amount === 'number' || (typeof amount === 'string' && amount.trim() !== '')) || !Number.isFinite(Number(amount))) return false;
  return buckets.some((bucket) => day >= bucket.startDate && day < bucket.endDate);
}

/** Presentation-only daily glance counts. Use status and due date as recorded;
 * completion history is not inferred from modification timestamps. */
export function getDashboardDailySignals(tasks: ReadonlyArray<{status: string; dueDate: string}> | null, today: string) {
  if (tasks === null) return { dueToday: null, completed: null, total: null, otherClosed: null };
  const finished = (state: string) => /^(done|complete|completed|closed|archived)$/i.test(state.trim());
  const completed = tasks.filter(task => /^(done|complete|completed)$/i.test(task.status.trim())).length;
  const otherClosed = tasks.filter(task => finished(task.status)).length - completed;
  return {
    dueToday: tasks.filter(task => !finished(task.status) && task.dueDate === today).length,
    completed,
    total: tasks.length,
    otherClosed,
  };
}
