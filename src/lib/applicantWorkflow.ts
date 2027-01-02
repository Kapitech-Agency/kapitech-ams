export const applicantTransitions: Readonly<Record<string, readonly string[]>> = {
  new: ['screening', 'rejected', 'withdrawn'],
  screening: ['shortlisted', 'rejected', 'withdrawn'],
  shortlisted: ['interview', 'rejected', 'withdrawn'],
  interview: ['hired', 'rejected', 'withdrawn'],
  'in-review': ['screening', 'shortlisted', 'rejected', 'withdrawn'],
  in_review: ['screening', 'shortlisted', 'rejected', 'withdrawn'],
  contacted: ['screening', 'shortlisted', 'interview', 'rejected', 'withdrawn'],
  hired: [], rejected: [], withdrawn: [], closed: []
};
export const requiresApplicantReason = (status: string) => ['hired', 'rejected', 'withdrawn'].includes(status);

export function applicantDecisionPatch(existing: any, patch: Record<string, unknown>, actorId: string | undefined, at: string): Record<string, unknown> {
  const { status, expectedStatus, decisionReason } = patch;
  const rest = patch.internalNotes === undefined ? {} : {internalNotes: patch.internalNotes};
  if (status === undefined) return rest;
  const current = String(existing.status || 'new');
  const target = String(status);
  if (target === current) return rest;
  if (expectedStatus !== current) throw Error('APPLICANT_STATUS_CONFLICT');
  if (!applicantTransitions[current]?.includes(target)) throw Error('APPLICANT_TRANSITION_INVALID');
  const reason = typeof decisionReason === 'string' ? decisionReason.trim().slice(0, 1000) : '';
  if (requiresApplicantReason(target) && !reason) throw Error('APPLICANT_REASON_REQUIRED');
  if (!actorId) throw Error('APPLICANT_REVIEWER_REQUIRED');
  const previous = Array.isArray(existing.decisionHistory) ? existing.decisionHistory : [];
  return {...rest, status: target, decisionHistory: [...previous, { from: current, to: target, reviewerId: actorId, at, reason }]};
}
