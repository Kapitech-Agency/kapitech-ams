/** Evidence attestation, not direct access to infrastructure or independently verified provider state. */
export function providerEncryptionEvidence(env:NodeJS.ProcessEnv=process.env,now=Date.now()){
 const reviewedAt=env.KAPITECH_POSTGRES_ENCRYPTION_REVIEWED_AT?.trim()||'';
 const sha=env.KAPITECH_POSTGRES_ENCRYPTION_EVIDENCE_SHA256?.trim()||'';
 const provider=env.KAPITECH_POSTGRES_ENCRYPTION_PROVIDER?.trim()||'';
 const review=Date.parse(reviewedAt);
 const valid=Boolean(provider&&/^[a-f0-9]{64}$/.test(sha)&&Number.isFinite(review)&&review<=now&&now-review<=90*86400000);
 return {reviewedEvidence:valid,reviewedAt:valid?reviewedAt:null,provider:valid?provider:null};
}
