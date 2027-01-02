/** Read-only presentation of saved statement evidence. Not a live bank balance or a posting calculation. */
type EvidenceRecord = { status: string; payload: Record<string, unknown> };
export type CashEvidence = { amount: number; asOf: string } | null;

export function getLatestMatchedCashEvidence(accountCode: string, statements: readonly EvidenceRecord[], journals: readonly EvidenceRecord[], unavailable: boolean): CashEvidence {
  if (unavailable) return null;
  const latest = statements.filter(record => record.status !== 'archived' && String(record.payload.accountCode) === accountCode)
    .sort((a, b) => String(b.payload.statementDate).localeCompare(String(a.payload.statementDate)))[0];
  if (!latest || latest.status !== 'verified' || latest.payload.verificationState !== 'verified') return null;
  const asOf = String(latest.payload.statementDate ?? '').slice(0, 10);
  const raw = latest.payload.statementBalance;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || raw === null || raw === undefined || raw === '' || !Number.isFinite(Number(raw)) || !String(latest.payload.statementReference ?? '').trim()) return null;
  let ledger = 0;
  let matchingLines=0;
  for (const journal of journals) {
    const date = String(journal.payload.date ?? '').slice(0, 10);
    if (journal.status !== 'posted' || !date || date > asOf || !Array.isArray(journal.payload.lines)) continue;
    for (const line of journal.payload.lines) {
      if (String(line.accountCode ?? '') === accountCode) {matchingLines++;ledger += Math.round((Number(line.debit) || 0)*100)-Math.round((Number(line.credit) || 0)*100);}
    }
  }
  const amount = Number(raw);
  return matchingLines>0 && ledger===Math.round(amount*100) ? { amount, asOf } : null;
}
