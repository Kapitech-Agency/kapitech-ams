import type {StoredUser} from './db.ts';
export type LeadScope='business'|'applicant';
export const isCareerLead=(lead:{type?:unknown}|null|undefined)=>String(lead?.type||'').trim().toLowerCase()==='career';
export const isClientInquiry=(lead:{type?:unknown}|null|undefined)=>!String(lead?.type||'').trim()||String(lead?.type||'').trim().toLowerCase()==='inquiry';
export const leadMatchesScope=(lead:{type?:unknown},scope:LeadScope)=>isCareerLead(lead)===(scope==='applicant');

/** Preserve established Careers role plus CRM permission; no new RBAC grants. */
export function canManageApplicants(user:Pick<StoredUser,'id'|'stakeholderType'|'role'|'permissions'|'accessLevel'|'businessRole'>|undefined):boolean{
 if(!user)return false;
 if(user.stakeholderType==='Master'||user.id==='usr_root_admin')return true;
 // The meeting did not grant canonical non-super-admin profiles recruitment decisions or CV access.
 if(user.accessLevel||user.businessRole)return false;
 return Boolean(user.permissions?.canManageCrm)&&['pm','project manager','tier 2: project manager (pm)','finance','financial officer'].includes(String(user.role||'').trim().toLowerCase());
}
export function isPublicLeadUpload(document:any):boolean{
 return document?.publicUpload===true||document?.metadata?.publicUpload===true||
  (String(document?.relatedEntity||'')==='Public Lead Upload'&&/^doc_public_(?:resume|brief)_/.test(String(document?.id||'')));
}
export function isRecruitmentDocument(document:any):boolean{
 const uploadType=String(document?.publicUploadType||document?.metadata?.publicUploadType||'').toLowerCase();
 return String(document?.category||'').trim().toLowerCase()==='recruitment'||String(document?.type||'').trim().toLowerCase()==='resume'||uploadType==='resume'||/^doc_public_resume_/.test(String(document?.id||''));
}
export function isRecruitmentNotification(notification:{type?:unknown;title?:unknown;linkUrl?:unknown}):boolean{
 return String(notification.type||'').toLowerCase()==='recruitment'||String(notification.title||'').trim().toLowerCase()==='new job application'||String(notification.linkUrl||'').includes('/cms/careers?tab=applicants');
}
