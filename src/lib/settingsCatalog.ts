/** Settings presentation catalog. No policies, records, permissions, or values are created here. */
export type SettingsGroupKey = 'organization' | 'master-data' | 'modules' | 'workflow' | 'finance' | 'documents' | 'security' | 'notifications' | 'integrations' | 'system';
export type SettingsTabKey = 'overview' | 'security' | 'integrations' | 'audit';
export type FieldDesign = { label: string; kind: 'text' | 'number' | 'textarea' | 'select' | 'date' | 'reference'; options?: readonly string[] };
export type WorksheetDesign = {
  key: string; label: string; description: string; to?: string;
  layout: 'existing' | 'form' | 'register' | 'history';
  fields?: readonly FieldDesign[]; columns?: readonly string[];
  scope?: string; sourceLink?: { label: string; to: string };
};
export type SettingsGroup = { key: SettingsGroupKey; label: string; description: string; tab: SettingsTabKey; worksheets: readonly WorksheetDesign[] };
const field = (label: string, options?: readonly string[]): FieldDesign => ({label, kind: options ? 'select' : 'text', options});
const number = (label: string): FieldDesign => ({label,kind:'number'});
const note = (label: string): FieldDesign => ({label,kind:'textarea'});
const date = (label: string): FieldDesign => ({label,kind:'date'});
const ref = (label: string): FieldDesign => ({label,kind:'reference'});
const source = (label: string,to: string) => ({label,to});
const form = (key: string,label: string,description: string,fields: FieldDesign[],scope: string,sourceLink?: WorksheetDesign['sourceLink']): WorksheetDesign => ({key,label,description,layout:'form',fields,scope,sourceLink});
const register = (key: string,label: string,description: string,columns: string[],fields: FieldDesign[],scope: string,sourceLink?: WorksheetDesign['sourceLink']): WorksheetDesign => ({key,label,description,layout:'register',columns,fields,scope,sourceLink});
const history = (key: string,label: string,description: string,columns: string[],scope: string): WorksheetDesign => ({key,label,description,layout:'history',columns,scope});
const existing = (key: string,label: string,description: string,to: string): WorksheetDesign => ({key,label,description,layout:'existing',to});
const base = '/admin/settings?tab=';
const state = ['Active','Inactive'];
const modes = ['Manual','Requires review'];
export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {key:'organization',label:'Organization & Workspace',description:'Manage agency identity, branding and regional defaults.',tab:'overview',worksheets:[
    form('company-profile','Company Profile & Legal Identity','Maintain the agency identity used across internal and commercial documents.',[field('Registered company name'),field('Trading name'),field('Registration number'),field('Tax registration reference'),field('Business email'),field('Business phone'),field('Website'),note('Registered address')],'Company identity is not yet backed by a dedicated organization record.'),
    form('company-branding','Company Branding','Define the shared identity for operational and client-facing documents.',[ref('Approved logo asset'),field('Display name'),field('Primary brand color'),field('Secondary brand color'),field('Document header title'),note('Brand usage notes')],'Document assets and approval remain managed in Documents.',source('Open Documents','/admin/documents')),
    register('locations','Offices & Locations','Configure work locations and their regional context.',['Location','Type','City / region','Timezone','Status'],[field('Location name'),field('Location type',['Office','Remote','Client site']),field('City or region'),field('Timezone'),field('Status',state),note('Location address')],'Work location definitions do not create separate legal entities.'),
    register('business-calendar','Business Hours & Holiday Calendar','Define operating hours, working days and holiday exceptions.',['Calendar / holiday','Type','Date or schedule','Location','Status'],[field('Calendar name'),ref('Location'),field('Calendar type',['Weekly schedule','Holiday','Exception']),field('Working days'),field('Start time'),field('End time'),date('Exception date'),field('Status',state)],'Calendar policy must be connected before changing deadlines or capacity calculations.'),
    form('localization','Language, Timezone & Date Format','Define workspace defaults without changing personal appearance preferences.',[field('Default language',['English','Bahasa Indonesia']),field('Default timezone',['Asia/Jakarta','Asia/Makassar','Asia/Jayapura','UTC']),field('Date format',['DD/MM/YYYY','YYYY-MM-DD','DD MMM YYYY']),field('Time format',['24-hour','12-hour']),field('First day of week',['Monday','Sunday'])],'Formatting defaults are design-only until workspace-level persistence exists.')
  ]},
  {key:'master-data',label:'Master Data',description:'Define reference classifications shared across agency workflows.',tab:'overview',worksheets:[
    register('service-catalog','Service Categories & Service Catalog','Design a shared service taxonomy without duplicating commercial records.',['Service / category','Service family','Code','Status'],[field('Service or category name'),field('Service family',['Creative','IT Development']),field('Service code'),note('Service description'),field('Status',state)],'The existing Website CMS service catalog remains its own publishing source. A shared operational taxonomy requires an approved canonical record.',source('Open Website Services','/admin/cms/services')),
    register('departments','Departments & Job Titles','Standardize department and job-title reference values.',['Department','Job title','Code','Status'],[field('Department name'),field('Job title'),field('Reference code'),ref('Department lead'),field('Status',state)],'Team Directory remains the employee identity source; no staff records are created here.',source('Open Team & Resources','/admin/team')),
    register('project-types','Project Types & Priorities','Define delivery classifications and priority labels.',['Name','Classification type','Service family','Priority order','Status'],[field('Classification name'),field('Type',['Project type','Priority']),field('Service family',['Creative','IT Development']),number('Display order'),field('Status',state)],'Existing Projects lifecycle and task priority rules are unchanged.',source('Open Projects','/admin/projects')),
    register('relationship-classifications','Client & Vendor Classifications','Design consistent relationship types and segments.',['Classification','Record type','Code','Status'],[field('Classification name'),field('Record type',['Client','Vendor','Freelancer']),field('Code'),note('Criteria'),field('Status',state)],'Client and vendor identities remain in their owning directories.',source('Open Clients','/admin/clients/all-clients')),
    register('tags','Tags, Labels & Categories','Define reusable labels scoped to approved modules.',['Label','Scope','Category','Status'],[field('Label name'),field('Scope',['Inbox','Projects','Clients','Team','Documents','Website CMS']),field('Category'),field('Status',state)],'A shared tag store is not yet connected; existing record tags are not overwritten.')
  ]},
  {key:'modules',label:'Module Configuration',description:'Design default working rules for the operational modules.',tab:'overview',worksheets:[
    form('inbox','Inbox Defaults','Configure proposed classification, routing and response expectations.',[ref('Default inquiry category'),ref('Default responsible team'),number('First response target (hours)'),field('Unassigned inquiry handling',modes),ref('Response template'),note('Escalation conditions')],'Existing Inbox records and response templates remain authoritative.',source('Open Inbox','/admin/inbox')),
    form('projects','Projects Defaults','Specify delivery defaults for new work without altering existing project states.',[ref('Default project type'),ref('Default starting stage'),ref('Default milestone template'),number('Default planning buffer (days)'),ref('Default responsible role'),note('Deadline and handover policy')],'Projects and Tasks & Execution retain their current record and lifecycle logic.',source('Open Projects','/admin/projects')),
    form('clients','Clients Defaults','Design onboarding and relationship-review preferences.',[ref('Onboarding checklist'),ref('Initial relationship classification'),number('Account review interval (days)'),ref('Responsible team'),note('Acceptance and handover criteria')],'Client identity, agreements and onboarding records remain in Clients.',source('Open Clients','/admin/clients/all-clients')),
    form('team','Team & Resources Defaults','Define proposed schedule, capacity and leave settings.',[ref('Working calendar'),number('Standard weekly hours'),field('Timesheet cadence',['Weekly','Monthly']),field('Review mode',modes),ref('Leave type policy'),note('Capacity and time-off rules')],'People Operations policy must be approved and connected; no leave or payroll calculation changes.',source('Open Team & Resources','/admin/team')),
    form('cms','Website CMS Defaults','Design editorial defaults for new content.',[field('Editorial language',['English','Bahasa Indonesia']),ref('Default category'),ref('Responsible editorial role'),field('Review requirement',modes),note('Publishing and quality checklist')],'The real CMS publishing workflow and settings remain unchanged.',source('Open Insights','/admin/cms/insights'))
  ]},
  {key:'workflow',label:'Workflow & Automation',description:'Plan governed approvals, routing and recurring work.',tab:'overview',worksheets:[
    register('approval-rules','Approval Rules','Design maker-checker policy by workflow and authority.',['Rule','Module','Trigger','Reviewer role','Status'],[field('Rule name'),field('Module',['Inbox','Projects','Clients','Finance','Team','Documents','Website CMS']),field('Trigger'),ref('Reviewer role'),number('Threshold (where applicable)'),note('Approval conditions'),field('Status',['Draft','Inactive'])],'Existing authorization and finance posting rules remain server-owned. No policy is applied in this preview.'),
    register('assignment','Assignment & Routing Rules','Define prospective routing criteria and responsible teams.',['Rule','Module','Condition','Destination','Status'],[field('Rule name'),field('Module',['Inbox','Projects','Clients','Team']),field('Trigger condition'),ref('Destination team'),ref('Fallback owner'),field('Status',['Draft','Inactive'])],'No records are automatically reassigned until a canonical rule engine is implemented.'),
    register('escalation','Escalation Rules','Define reminders and escalation conditions.',['Rule','Trigger','Delay','Escalation role','Status'],[field('Rule name'),field('Trigger type',['Overdue task','Response due','Review pending','Payment due']),number('Delay (hours)'),ref('Escalation recipient role'),note('Exception handling'),field('Status',['Draft','Inactive'])],'Escalations require server-side event and permission checks.'),
    register('recurring','Recurring Tasks','Design reusable schedules for internal recurring work.',['Schedule','Task type','Cadence','Owner','Status'],[field('Schedule name'),ref('Task template'),field('Cadence',['Daily','Weekly','Monthly','Quarterly']),date('Start date'),ref('Responsible role'),field('Status',['Draft','Inactive'])],'No recurring jobs will be scheduled by the preview.'),
    history('automation-history','Automation History','Inspect the intended audit layout for future automated workflow events.',['Timestamp','Rule','Trigger','Affected record','Outcome','Reference'],'Execution history requires a connected automation engine; no events are inferred.')
  ]},
  {key:'finance',label:'Finance Settings',description:'Configure proposed financial defaults without changing accounting rules.',tab:'overview',worksheets:[
    form('currency','Currencies & Exchange Rates','Plan display currency, verified exchange-rate source and freshness.',[field('Default display currency',['IDR','USD']),field('Source currency coverage',['IDR / USD','IDR / USD / EUR / GBP']),field('Rate provider',['Verified source','Authorized recorded rate']),field('Refresh policy',['Manual review','Scheduled refresh']),number('Maximum rate age (hours)')],'Display conversion must preserve original currency and native ledger amounts. No verified FX feed is connected; the legacy fixed rate is not live evidence.'),
    register('payment-defaults','Payment Terms & Methods','Design reusable payment term and settlement-method definitions.',['Name','Type','Due interval','Status'],[field('Name'),field('Type',['Payment term','Payment method']),number('Due interval (days)'),note('Instructions'),field('Status',state)],'Existing quotations, invoices and payments retain their recorded terms.',source('Open Finance','/admin/finance')),
    form('fiscal-defaults','Fiscal Year & Reporting Defaults','Specify proposed reporting periods and fiscal defaults.',[field('Fiscal year start month',['January','February','March','April','May','June','July','August','September','October','November','December']),field('Reporting period',['Monthly','Quarterly','Annual']),field('Reporting timezone',['Asia/Jakarta','UTC']),field('Base ledger currency',['IDR']),note('Period-close policy reference')],'No books, fiscal period, period locks or accounting calculations are changed.',source('Open Finance','/admin/finance')),
    register('tax','Tax Configuration','Design role-restricted tax configuration, with effective dates and evidence.',['Tax label','Treatment','Rate','Effective date','Status'],[field('Tax label'),field('Treatment',['Tax inclusive','Tax exclusive','Exempt / not applicable']),number('Rate (%)'),date('Effective date'),note('Policy or regulatory reference'),field('Status',['Draft','Inactive'])],'Tax policy must be verified by Finance before backend activation. No rate is prefilled or applied.'),
    form('numbering','Quotation & Invoice Numbering','Design document sequence policy for future records.',[field('Document type',['Quotation','Invoice']),field('Prefix'),field('Sequence format'),number('Sequence length'),field('Reset cadence',['Never','Annual','Monthly']),note('Uniqueness and existing-document rules')],'Existing issued document IDs and server numbering remain immutable; changes require validated sequencing.')
  ]},
  {key:'documents',label:'Documents & Templates',description:'Define document standards and approved template metadata.',tab:'overview',worksheets:[
    register('document-categories','Document Categories','Plan a standardized document taxonomy.',['Category','Owning module','Access scope','Status'],[field('Category name'),field('Owning module',['Projects','Clients','Finance','Team','Organization']),ref('Access policy'),field('Status',state)],'Documents owns the private vault and existing category assignments.',source('Open Documents','/admin/documents')),
    register('commercial-templates','Proposal, Quotation & Invoice Templates','Design approved template metadata for commercial documents.',['Template','Document type','Language','Version','Review status'],[field('Template name'),field('Document type',['Proposal','Quotation','Invoice']),field('Language',['English','Bahasa Indonesia']),field('Version'),ref('Approved document asset'),note('Required fields and layout'),field('Review status',['Draft','Review required'])],'Existing document generation and issued records are not changed in this preview.'),
    register('contract-templates','Contract & Agreement Templates','Define authorized agreement template metadata.',['Template','Agreement type','Language','Version','Review status'],[field('Template name'),field('Agreement type',['Service agreement','Retainer','Statement of work','NDA']),field('Language',['English','Bahasa Indonesia']),field('Version'),ref('Approved document asset'),note('Review notes')],'Legal review and authorized agreement records stay in Clients.'),
    form('document-naming','Document Naming & Versioning','Design consistent filename and version conventions.',[field('Document category'),field('Naming pattern'),field('Versioning pattern'),field('Required metadata'),field('Duplicate handling',['Review required','Reject duplicate reference']),note('Archived revision rule')],'No file names, versions or stored document paths are changed.'),
    form('document-retention','Retention & Access Policy','Define target document access and lifecycle policy.',[ref('Document category'),ref('Authorized role'),number('Retention period (days)'),field('Expiry treatment',['Review before archive','Retain until approved']),note('Legal hold and exception rule')],'No files are deleted, exposed or moved; formal policy and server controls are required.')
  ]},
  {key:'security',label:'Users & Security',description:'Manage authorized accounts, permissions and identity protection.',tab:'security',worksheets:[
    existing('user-accounts','User Accounts','Review server-managed administrator accounts.',base+'security'),
    existing('roles','Roles & Permissions','Inspect effective permissions for saved accounts.',base+'security&access=roles'),
    existing('mfa','Security & MFA','Manage existing personal password and authenticator controls.',base+'security&access=security'),
    history('devices','Session & Device Management','Review the intended restricted session and device register.',['Device / session','Account','Last activity','Authentication state','Status'],'Session inventory and revocation are not exposed by the current contract; no session actions run here.'),
    register('account-lifecycle','Account Lifecycle','Design account invitation, suspension and deprovisioning controls.',['Account','Lifecycle event','Effective date','Reviewer','Status'],[ref('Account'),field('Requested lifecycle event',['Invite','Suspend','Restore','Deactivate']),date('Effective date'),ref('Approver'),note('Business justification')],'Existing authentication and account handlers remain unchanged; lifecycle actions in this preview cannot execute.')
  ]},
  {key:'notifications',label:'Notifications & Communication',description:'Configure dispatch channels and plan alert policies.',tab:'integrations',worksheets:[
    existing('channels','Notification Channels','Review real server-managed email and Telegram configuration.',base+'integrations&settingsGroup=notifications&worksheet=channels'),
    register('event-notifications','Event Notifications','Design event-specific alerts and delivery preferences.',['Event','Module','Channel','Enabled state','Owner scope'],[field('Event name'),field('Module',['Inbox','Projects','Clients','Finance','Team','System']),field('Channel',['Email','Telegram','In-app']),ref('Recipient role'),field('Delivery timing',['Immediate','Digest']),note('Notification conditions')],'Notification delivery rules need a connected event policy. No messages are sent here.'),
    form('recipients','Recipient Preferences','Design recipient routing by role or department.',[ref('Recipient role or team'),field('Event category'),field('Delivery channel',['Email','Telegram','In-app']),field('Frequency',['Immediate','Daily digest','Weekly digest']),note('Override and escalation policy')],'Personal choices and organization-wide settings are distinct. No recipient is configured in preview.'),
    register('message-templates','Email & Message Templates','Design reusable notification message metadata and placeholders.',['Template','Event','Channel','Language','Review status'],[field('Template name'),field('Event type'),field('Channel',['Email','Telegram','In-app']),field('Language',['English','Bahasa Indonesia']),field('Subject'),note('Message body / permitted variables')],'Inbox response templates remain in Inbox; notification templates are separate delivery policy.'),
    history('delivery-history','Delivery History','Review an intended delivery register with safe references.',['Timestamp','Event','Channel','Recipient scope','Delivery state','Reference'],'The current settings API does not provide delivery evidence. No sent or failed notifications are inferred.')
  ]},
  {key:'integrations',label:'Integrations',description:'Review connection status and approved service configuration.',tab:'integrations',worksheets:[
    existing('integration-overview','Integration Overview','Review server readiness and supported connection surfaces.',base+'integrations'),
    existing('website-cms','Website CMS Connection','Manage existing CMS metadata settings.',base+'integrations&integration=website-cms'),
    existing('kopra-h2h','Kopra Mandiri H2H','Review five safe provider integration design sections.',base+'integrations&integration=kopra-h2h'),
    register('api-webhooks','API & Webhooks','Design restricted integration endpoint metadata without secrets.',['Integration','Event / scope','Environment','Verification','Status'],[field('Integration name'),field('Event or API scope'),field('Environment',['Sandbox','Production']),ref('Authorized server configuration'),note('Redaction and verification policy')],'No keys, tokens, credentials or endpoints containing secrets may be entered. No external operation is performed.'),
    history('diagnostics','Integration Diagnostics','Design redacted service diagnostics and synchronization history.',['Timestamp','Integration','Operation','Correlation reference','Outcome'],'Third-party connection and delivery evidence are not available through the current readiness contract.')
  ]},
  {key:'system',label:'System & Audit',description:'Review platform status, recovery evidence and administrative audit.',tab:'overview',worksheets:[
    existing('status','System Status','Review actual health and server readiness.',base+'overview'),
    existing('migrations','Database Migrations','Inspect required and applied migration versions.',base+'overview&system=migrations'),
    existing('backups','Backup & Recovery','Review backup, integrity and restore evidence.',base+'overview&system=backups'),
    register('data-transfer','Data Import & Export','Design a governed import/export request register.',['Request','Data scope','Operation','Validation','Status'],[field('Data scope',['Clients','Projects','Finance','Team','Documents']),field('Operation',['Import','Export']),ref('Approved source file'),note('Mapping and validation notes'),ref('Authorizing role')],'No import, export, transfer or database action is initiated by the preview. Existing module exports remain available.'),
    form('storage-retention','Storage & Retention','Design storage lifecycle and retention evidence controls.',[field('Data classification',['Operational records','Private documents','Audit records','Backups']),number('Retention period (days)'),field('Disposition',['Review before removal','Retain until approval']),ref('Responsible role'),note('Legal hold and recovery policy')],'Storage and backups remain managed by the server. No deletion or retention change is applied.'),
    existing('audit','Audit Log','Read existing administrative and security event history.',base+'audit')
  ]}
];
export type SettingsCapabilities = {canAccessServer: boolean;canManageAdminAccounts: boolean;canViewAuditLogs: boolean;mfaSetupRequired: boolean};
export function worksheetHref(group:SettingsGroup,worksheet:WorksheetDesign):string {
  return worksheet.to ?? base+group.tab+'&settingsGroup='+group.key+'&worksheet='+worksheet.key;
}
export function visibleSettingsGroups(c:SettingsCapabilities):SettingsGroup[] {
  return SETTINGS_GROUPS.flatMap(group=>{
    const worksheets=group.worksheets.filter(sheet=>{
      if(c.mfaSetupRequired) return group.key==='security'&&sheet.key==='mfa';
      if(group.key==='security') return sheet.key==='mfa' ? c.canManageAdminAccounts||c.canAccessServer : c.canManageAdminAccounts;
      if(group.key==='system'&&sheet.key==='audit') return c.canViewAuditLogs;
      return c.canAccessServer;
    });
    return worksheets.length?[{...group,worksheets}]:[];
  });
}
export function resolveSettingsWorksheet(groups:readonly SettingsGroup[],params:URLSearchParams,tab:SettingsTabKey):{group:SettingsGroup;worksheet:WorksheetDesign}|null {
  const requestedGroup=params.get('settingsGroup'), requestedWorksheet=params.get('worksheet');
  const explicit=groups.find(group=>group.key===requestedGroup&&group.tab===tab);
  if(explicit) {
    const worksheet=explicit.worksheets.find(sheet=>sheet.key===requestedWorksheet);
    if(worksheet && (worksheet.layout!=='existing' || explicit.key==='notifications')) return {group:explicit,worksheet};
    // Only explicitly scoped groups may select preview worksheets.
    if(!requestedWorksheet && explicit.worksheets[0]?.layout!=='existing') return {group:explicit,worksheet:explicit.worksheets[0]};
  }
  const groupKey=tab==='security'?'security':tab==='integrations'?'integrations':'system';
  const group=groups.find(g=>g.key===groupKey);
  if(!group) return null;
  const key=tab==='audit'?'audit':tab==='overview'?(params.get('system')==='backups'?'backups':params.get('system')==='migrations'?'migrations':'status'):tab==='security'?(params.get('access')==='security'||params.get('tab')==='profile'?'mfa':params.get('access')==='roles'||params.get('tab')==='rbac'?'roles':'user-accounts'):(params.get('integration')==='website-cms'?'website-cms':params.get('integration')==='kopra-h2h'?'kopra-h2h':'integration-overview');
  const worksheet=group.worksheets.find(sheet=>sheet.key===key)??group.worksheets[0];
  return worksheet?{group,worksheet}:null;
}
export function searchSettings(groups:readonly SettingsGroup[],query:string) {
 const normalized=query.trim().toLowerCase();
 if(!normalized)return [];
 return groups.flatMap(group=>group.worksheets.filter(sheet=>[group.label,sheet.label,sheet.description,...(sheet.fields??[]).map(f=>f.label)].some(label=>label.toLowerCase().includes(normalized))).map(worksheet=>({group,worksheet})));
}

/** Presentation grouping only. Every original field is retained once; no
 * requiredness, validation, configuration value, or policy is inferred. */
type SectionDefinition = { title:string; description:string; indices:readonly number[] };
const part=(title:string,description:string,...indices:number[]):SectionDefinition=>({title,description,indices});
const FIELD_SECTIONS:Readonly<Record<string,readonly SectionDefinition[]>> = {
 'company-profile':[part('Company identity','Registered and public-facing names.',0,1,2,3),part('Business contact','Contact and registered address.',4,5,6,7)],
 'company-branding':[part('Brand identity','Approved visual asset and display name.',0,1,2,3),part('Document presentation','Document header and brand guidelines.',4,5)],
 'locations':[part('Location identity','Name and type of workplace.',0,1,4),part('Regional information','Location, time zone and address.',2,3,5)],
 'business-calendar':[part('Calendar details','Identify the calendar and applicable location.',0,1,2,7),part('Working schedule','Define the intended weekly hours and exceptions.',3,4,5,6)],
 'localization':[part('Regional defaults','Workspace language and time zone.',0,1),part('Display formats','Consistent calendar and time formatting.',2,3,4)],
 'service-catalog':[part('Service identity','Classify the proposed service.',0,1,2,4),part('Service context','Describe its intended scope.',3)],
 'departments':[part('Department and role','Reference identity and code.',0,1,2),part('Ownership','Responsible team lead and status.',3,4)],
 'project-types':[part('Classification','Identify the taxonomy value.',0,1,2),part('Presentation and availability','Order and lifecycle of the reference.',3,4)],
 'relationship-classifications':[part('Relationship identity','Name, record type and reference code.',0,1,2),part('Classification criteria','Eligibility and availability.',3,4)],
 'tags':[part('Label identity','Choose a label and its module scope.',0,1),part('Classification','Category and availability.',2,3)],
 'inbox':[part('Routing defaults','Inquiry category and responsible team.',0,1,3),part('Response expectations','Response timing, template and escalation.',2,4,5)],
 'projects':[part('Delivery defaults','Type, initial stage and milestone reference.',0,1,2),part('Planning and ownership','Planning buffer, responsible role and handover.',3,4,5)],
 'clients':[part('Onboarding defaults','Checklist and initial classification.',0,1),part('Account management','Review cadence, ownership and handover.',2,3,4)],
 'team':[part('Working arrangements','Calendar, standard hours and timesheet cadence.',0,1,2),part('Review and availability','Review mode, leave policy and capacity.',3,4,5)],
 'cms':[part('Editorial defaults','Language, category and editorial owner.',0,1,2),part('Review and publishing','Quality checks and review requirements.',3,4)],
 'approval-rules':[part('Rule identity','Name, module and trigger.',0,1,2,6),part('Review conditions','Reviewer, threshold and approval criteria.',3,4,5)],
 'assignment':[part('Rule and condition','Scope and triggering event.',0,1,2,5),part('Assignment destination','Primary team and fallback owner.',3,4)],
 'escalation':[part('Rule and trigger','Identify the escalation criteria.',0,1,2,5),part('Escalation handling','Recipient and exception policy.',3,4)],
 'recurring':[part('Schedule identity','Identify the schedule and task template.',0,1,5),part('Recurrence and ownership','Cadence, start date and owner.',2,3,4)],
 'currency':[part('Currency presentation','Display and supported source currencies.',0,1),part('Rate verification','Source, refresh and permitted age.',2,3,4)],
 'payment-defaults':[part('Payment definition','Reference name and term or method type.',0,1,4),part('Terms and instructions','Due interval and intended instructions.',2,3)],
 'fiscal-defaults':[part('Reporting periods','Fiscal start, reporting cadence and time zone.',0,1,2),part('Ledger boundary','Base currency and close-policy reference.',3,4)],
 'tax':[part('Tax identity','Label and treatment.',0,1,5),part('Effective rate and evidence','Rate, effective date and policy reference.',2,3,4)],
 'numbering':[part('Document sequence','Document type, prefix and format.',0,1,2,3),part('Sequence controls','Reset cadence and uniqueness rules.',4,5)],
 'document-categories':[part('Category identity','Name and owning module.',0,1),part('Access and availability','Policy reference and status.',2,3)],
 'commercial-templates':[part('Template identity','Document type, language and version.',0,1,2,3),part('Template content and review','Approved asset, layout and review status.',4,5,6)],
 'contract-templates':[part('Agreement identity','Template type, language and version.',0,1,2,3),part('Review information','Approved asset and review notes.',4,5)],
 'document-naming':[part('Naming and version format','Document category and naming conventions.',0,1,2),part('Record integrity','Required metadata, duplicates and archival.',3,4,5)],
 'document-retention':[part('Document scope','Category and authorized role.',0,1),part('Lifecycle policy','Retention, expiry and legal hold.',2,3,4)],
 'account-lifecycle':[part('Account request','Account, requested event and effective date.',0,1,2),part('Review information','Approver and justification.',3,4)],
 'event-notifications':[part('Event definition','Event and module scope.',0,1),part('Delivery policy','Channel, recipients, timing and conditions.',2,3,4,5)],
 'recipients':[part('Recipient scope','Role or team, event and channel.',0,1,2),part('Delivery preferences','Frequency and escalation.',3,4)],
 'message-templates':[part('Template identity','Event, channel and language.',0,1,2,3),part('Message content','Subject and permitted template variables.',4,5)],
 'api-webhooks':[part('Integration identity','Integration name, scope and environment.',0,1,2),part('Authorization and verification','Server configuration reference and redaction policy.',3,4)],
 'data-transfer':[part('Request details','Data scope, operation and approved file.',0,1,2),part('Validation and authorization','Mapping and authorizing role.',3,4)],
 'storage-retention':[part('Storage policy','Classification, retention and disposition.',0,1,2),part('Governance','Responsible role and legal hold.',3,4)]
};
export function settingsFieldSections(worksheet:WorksheetDesign):{title:string;description:string;fields:readonly FieldDesign[]}[] {
  if (!worksheet.fields?.length) return [];
  const fields=worksheet.fields;
  const definitions=FIELD_SECTIONS[worksheet.key];
  if (!definitions) return [{title:'Configuration details',description:worksheet.description,fields}];
  return definitions.map(({title,description,indices})=>({title,description,fields:indices.map(index=>fields[index]).filter(Boolean)}));
}
