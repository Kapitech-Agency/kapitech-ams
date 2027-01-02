import {ACCESS_PROFILES} from '../src/lib/amsAccessPolicy.ts';
import {FINANCE_INVOICE_TEMPLATES,FINANCE_QUOTATION_TEMPLATES} from '../src/lib/financeDocumentTemplates.ts';
import {SETTINGS_POLICY_INDEX,type EffectivePolicySheet} from '../src/lib/settingsPolicyIndex.ts';
import {TASK_PRIORITY_VALUES,taskStatusNext} from './project-execution-workflow.ts';
import {TIMESHEET_PERIOD} from './postgres-timesheet-repository.ts';
import {LIVE_REMINDER_POLICY} from './postgres-live-reminders.ts';
import {INTERNAL_DELIVERY_POLICY} from './postgres-notification-outbox.ts';
import {editorialKinds} from './postgres-cms-editorial.ts';
import {isFinanceApprovalOwner} from './finance-owner-authority.ts';
import {getPostgresPool} from './postgres.ts';

const title=(s:string)=>s.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
const field=(label:string,value:string)=>({label,value});
const sheet=(key:string,source:string,rows:EffectivePolicySheet['rows']):EffectivePolicySheet=>({key,source,rows});
function taskFlow(){return Object.entries(taskStatusNext).map(([stage,next])=>field(title(stage),next.length?next.map(title).join(' / '):'Terminal in managed workflow'));}
function reminderRules(){const p=LIVE_REMINDER_POLICY;return [field('Task deadline reminders','Assigned, unfinished tasks: up to '+p.taskAdvanceDays+' days ahead or '+p.taskLookbackDays+' days overdue ('+p.timezone+').'),field('Sales follow-ups','Active authorized assignee, scheduled record; '+p.salesAdvanceHours+' hours ahead or '+p.salesLookbackDays+' days past due.'),field('Finance review','Eligible submitted records are directed only to the verified owner.'),field('Delivery','Internal in-app notices; repeated checks use stable source/event identities.')];}
function templateRows(withTerms:boolean){return [...FINANCE_INVOICE_TEMPLATES.map(t=>field('Invoice · '+t.label,withTerms?t.paymentTerms||'No suggested terms':t.title||'Blank starting template')),...FINANCE_QUOTATION_TEMPLATES.map(t=>field('Quotation · '+t.label,withTerms?t.paymentTerms||'No suggested terms':t.title||'Blank starting template'))];}
/** Only safe rule metadata; never exposes identities, credentials, raw records,
 * balances, configured provider endpoints or unredacted runtime variables. */
export async function settingsEffectivePolicy(key:string):Promise<EffectivePolicySheet|null>{
 const disposition=SETTINGS_POLICY_INDEX[key];if(!Object.hasOwn(SETTINGS_POLICY_INDEX,key)||!disposition)return null;
 switch(key){
  case 'localization':return sheet(key,'Server timesheet and deadline reminder rules',[field('Recorded work dates',TIMESHEET_PERIOD.timezone+' (WIB)'),field('Weekly timesheet starts',TIMESHEET_PERIOD.firstDay),field('Task deadline date basis',LIVE_REMINDER_POLICY.timezone+' (WIB)')]);
  case 'departments':return sheet(key,'Canonical server access profiles',Object.entries(ACCESS_PROFILES).map(([role,p])=>field(role,p.division+' · '+p.accessLevel)));
  case 'project-types':return sheet(key,'Enforced task priority values',[field('Task priorities',TASK_PRIORITY_VALUES.map(title).join(' · '))]);
  case 'projects':return sheet(key,'Managed project/task execution workflow',[field('Validated project plan','Client, scope notes, start/end dates and an active owner required when ready.'),...taskFlow()]);
  case 'team':return sheet(key,'Canonical weekly timesheet repository',[field('Timesheet period',TIMESHEET_PERIOD.days+' days · '+TIMESHEET_PERIOD.firstDay+' start · '+TIMESHEET_PERIOD.timezone),field('Review flow','Submitted → In review → Approved → Locked; return is supported before approval.'),field('Review separation','Independent reviewer required; valid project time and no unresolved deferred entry before submission.')]);
  case 'cms':return sheet(key,'Independent server editorial workflow',[field('Editorial content types',editorialKinds.map(title).join(' · ')),field('Publishing stages','Draft → Review → Approved → Published; reopen or return under the permitted transition.'),field('Review separation','Author/editor/submitter cannot independently approve the same review.')]);
  case 'approval-rules':{
    const ownerId=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID?.trim();
    const record=ownerId?(await getPostgresPool().query('SELECT id,status,stakeholder_type AS "stakeholderType",access_level AS "accessLevel",business_role AS "businessRole" FROM users WHERE id=$1',[ownerId])).rows[0]:null;
    const verified=isFinanceApprovalOwner(record,ownerId);
    return sheet(key,'Server Finance authority and independent-review workflow',[field('Finance approval authority','Only the reviewed active CEO owner binding; display label and Super Admin alone do not grant approval.'),field('Owner binding verification',verified?'Verified active CEO binding':'Not verified — Finance approval remains restricted'),field('Finance recording authority','Active Head of Finance with Executive access and invoice management permission.'),field('Review separation','Submission and independent approval are distinct; no self-approval.')]);
  }
  case 'escalation':return sheet(key,'Internal live reminder scheduler',reminderRules());
  case 'payment-defaults':return sheet(key,'Built-in invoice and quotation template suggestions',templateRows(true));
  case 'commercial-templates':return sheet(key,'Built-in finance document template library',templateRows(false));
  case 'document-naming':return sheet(key,'Canonical document version/upload repository',[field('Version conflict prevention','Reservation and confirmation require the expected version; stale updates are rejected.'),field('Version sequence','Confirmed new object increments the canonical stored version.'),field('Integrity evidence','Content and encrypted-storage SHA-256 hashes and provider evidence recorded at confirmation.')]);
  case 'document-retention':return sheet(key,'Document vault access and version repository',[field('Record access','Authorized record owner / access scope checks, with restricted private objects and authenticated read.'),field('Version preservation','Existing stored document versions are retained when a new version is confirmed.'),field('Disposition','No retention-day value or automatic purge policy is set by this worksheet.')]);
  case 'event-notifications':return sheet(key,'Internal live reminder and delivery engine',[...reminderRules(),field('Supported internal event types',INTERNAL_DELIVERY_POLICY.eventTypes.map(title).join(' · ')),field('Safe retry policy',INTERNAL_DELIVERY_POLICY.maxAttempts+' attempts maximum for eligible retryable failures; initial retry '+INTERNAL_DELIVERY_POLICY.initialRetrySeconds+'s, capped delay '+INTERNAL_DELIVERY_POLICY.maxRetrySeconds+'s. Uncertain delivery requires review.')]);
  case 'recipients':return sheet(key,'Server notification visibility checks',[field('Directed notice','Only the matching recipient can see a directed notice; module authorization also applies.'),field('Finance review notice','Only the verified Finance approval owner sees the owner-only review notice.'),field('Recruitment','Restricted applicant access checks apply; applicant messages are not general Inbox data.')]);
  default:return sheet(key,disposition.kind==='linked'?'Canonical workspace links':'No approved configuration source',[]);
 }
}
