import type {StoredUser} from './db.ts';

// Existing permissions JSON is account-level and server-assigned; no new role or migration.
export function isFinanceSalesEligible(user?:Pick<StoredUser,'accessLevel'|'businessRole'>|null):boolean{
 return user?.accessLevel==='Executive'&&user.businessRole==='Head of Finance';
}
export function hasAssignedSales(user?:Pick<StoredUser,'status'|'accessLevel'|'businessRole'|'permissions'>|null):boolean{
 return Boolean(user?.status==='active'&&((user.accessLevel==='Staff'&&user.businessRole==='Sales Officer')||(isFinanceSalesEligible(user)&&user.permissions?.canAccessAssignedSales===true)));
}
// Use only for trusted SQL templates against the users table, not user-controlled input.
export const assignedSalesOwnerSQL="((access_level='Staff' AND business_role='Sales Officer') OR (access_level='Executive' AND business_role='Head of Finance' AND permissions->'canAccessAssignedSales'='true'::jsonb))";
