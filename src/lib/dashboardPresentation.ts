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
