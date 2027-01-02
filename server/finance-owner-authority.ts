import type {StoredUser} from './db.ts';

// Set only in reviewed server provisioning. No user/account request can set
// this value; neither a display name nor a Super Admin classification suffices.
export function isFinanceApprovalOwner(user?:Pick<StoredUser,'id'|'status'|'stakeholderType'|'accessLevel'|'businessRole'>|null, ownerId=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID?.trim()):boolean{
 return Boolean(ownerId&&user&&user.id===ownerId&&user.status==='active'&&user.stakeholderType==='Master'&&user.accessLevel==='Super Admin'&&user.businessRole==='CEO');
}
export function mayRecordFinance(user?:StoredUser|null):boolean{
 if(!user||user.status!=='active')return false;
 return user.accessLevel==='Executive'&&user.businessRole==='Head of Finance'&&Boolean(user.permissions?.canManageInvoices);
}
