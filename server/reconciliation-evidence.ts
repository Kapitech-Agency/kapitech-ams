export const REQUIRED_RECONCILIATION_CHECKS = [
  'sourceReadable','duplicateIds','brokenReferences','postgresReachable',
  'countParity','financialParity','cmsSettingsParity','notificationSettingsParity',
  'auditChainIntegrity','privateDocumentIntegrity','recordFieldParity','clientSpendParity','financeIntegrity'
] as const;
export function completeReconciliationChecks(value:unknown):boolean{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const checks=value as Record<string,unknown>;
  return REQUIRED_RECONCILIATION_CHECKS.every(key=>Object.hasOwn(checks,key)&&checks[key]===true)
    &&Object.values(checks).every(v=>v===true);
}
export function validReconciliationTime(completed:unknown, signed:unknown, now=Date.now()):boolean{
  if(typeof completed!=='string'||typeof signed!=='string')return false;
  const a=Date.parse(completed),b=Date.parse(signed);
  return Number.isFinite(a)&&Number.isFinite(b)&&a<=b&&b<=now;
}
