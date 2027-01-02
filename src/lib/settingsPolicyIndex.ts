/** Safe navigation and implementation status only. These entries are not
 * editable policy records. Values/effective rules are read from server sources. */
export type SettingsPolicyKind='effective'|'linked'|'pending';
export type SettingsPolicyLink={label:string;to:string};
export type SettingsPolicyDisposition={kind:SettingsPolicyKind;decision:string;links:readonly SettingsPolicyLink[]};
const link=(label:string,to:string):SettingsPolicyLink=>({label,to});
const rule=(decision:string,...links:SettingsPolicyLink[]):SettingsPolicyDisposition=>({kind:'effective',decision,links});
const linked=(decision:string,...links:SettingsPolicyLink[]):SettingsPolicyDisposition=>({kind:'linked',decision,links});
const pending=(decision:string,...links:SettingsPolicyLink[]):SettingsPolicyDisposition=>({kind:'pending',decision,links});
const projects=link('Project Registry','/admin/projects?projects=all');
const tasks=link('Tasks & Execution','/admin/tasks');
const resources=link('Project Resources','/admin/projects?projects=resources');
const team=link('Team & Capacity','/admin/team');
const clients=link('Client Directory','/admin/clients/all-clients');
const agreements=link('Agreements','/admin/contracts');
const inbox=link('Inbox','/admin/inbox?view=messages');
const routing=link('Inbox Routing & Templates','/admin/inbox?view=routing-templates');
const followups=link('Follow-ups','/admin/sales?view=follow-ups');
const docs=link('Document Library','/admin/documents');
const finance=link('Finance workspace','/admin/finance');
const quotes=link('Quotations','/admin/finance/quotations');
const integrations=link('Integration Diagnostics','/admin/settings?tab=integrations&integration=diagnostics');
const delivery=link('Notification Delivery History','/admin/settings?tab=integrations&settingsGroup=notifications&worksheet=delivery-history');
const audit=link('Audit Log','/admin/settings?tab=audit');
const backups=link('Backup & Recovery','/admin/settings?tab=overview&system=backups');
export const SETTINGS_POLICY_INDEX:Readonly<Record<string,SettingsPolicyDisposition>>={
 'company-profile':rule('Public company reference is available for internal orientation. Official registration and tax identity still need verified source records before commercial use.'),
 'company-branding':linked('A workspace-wide document brand identity and approved logo asset selection have not been established. Public website metadata is a separate source.',docs,link('Website CMS Connection','/admin/settings?tab=integrations&integration=website-cms')),
 'locations':rule('Published headquarters is an internal reference. Office, remote and client-site rules still require approved work-location records.'),
 'business-calendar':linked('Organization-wide working hours and holiday exceptions are not configured. Use the actual team schedule and approved absence records; no default workweek is inferred.',team),
 'localization':rule('Workspace-wide language, date and time display defaults require a separate approved configuration. Existing recorded business dates are not rewritten.',link('Time logs','/admin/time-logs')),
 'service-catalog':linked('Website publishing services are not an approved shared operational taxonomy. Agree service codes and migration mapping first.',link('Website Services','/admin/cms/services'),projects),
 'departments':rule('The current server role profiles are not a configurable HR job-title or department master. New department definitions and job titles require review.',team,link('Roles & Permissions','/admin/settings?tab=security&access=roles')),
 'project-types':rule('A configurable project-type taxonomy and custom priority ordering are not approved. Existing task priorities are enforced by the server.',projects,tasks),
 'relationship-classifications':linked('Client/vendor identity and current statuses are recorded in their owning registers; shared segmentation criteria are not established.',clients,link('Vendors & Freelancers','/admin/vendors')),
 'tags':pending('A cross-module tag dictionary and migration-compatible classification policy are not configured. Current module tags remain unchanged.',projects,docs),
 'inbox':rule('Existing bounded inquiry and applicant routing is shown. Response targets, automatic routing and escalation defaults are not configured as organization policy.',inbox,routing,followups),
 'projects':rule('Default planning buffer, milestone templates, starting stage and project ownership policies need approval. Managed work uses the existing validated project and task lifecycle.',projects,tasks,resources),
 'clients':linked('A workspace-wide onboarding checklist, review cadence and default owner policy are not configured.',link('Client Onboarding','/admin/clients/all-clients?scope=onboarding'),agreements,link('Service & Health','/admin/clients/sla-monitoring')),
 'team':rule('Working calendar, standard capacity, leave and payroll policies require business approval. Recorded weekly time and schedules remain authoritative.',team,link('Time logs','/admin/time-logs')),
 'cms':rule('Default editorial language, category and assignment require approval. Existing editorial review and publishing rules stay in force.',link('Website Insights','/admin/cms/insights')),
 'approval-rules':rule('Additional approval thresholds, reviewers or workflow policies require separate reviewed authorization. Finance authority cannot be configured here.',link('Owner Approval Center','/admin/dashboard'),finance),
 'assignment':rule('A general automatic routing/assignment engine is not configured. Existing owner assignment and resource allocation actions remain canonical.',routing,followups,resources),
 'escalation':rule('Additional reminder recipients, timing and escalation policy must be approved separately. Current built-in rules are not editable here.',tasks,followups,delivery),
 'recurring':pending('A general recurring-task schedule, template and responsible owner have not been configured. Existing reminders are not recurring task creation.',tasks),
 'automation-history':linked('The general automation execution register is not configured. Actual internal delivery attempts and administrative changes remain available at their own sources.',delivery,audit),
 'payment-defaults':rule('Template payment terms are suggestions only, not statutory or organization-wide defaults. An approved payment term/method policy is still required.',finance,quotes),
 'fiscal-defaults':rule('Existing source-ledger and month-end controls are shown. Statutory fiscal-year start, reporting defaults and ledger/accounting conventions require verified Finance policy.',finance),
 'tax':rule('Tax treatment, rate and effective date require verified accounting policy. Each new commercial document requires an explicitly entered tax percentage, including zero when appropriate; recorded source documents remain authoritative.',quotes,finance),
 'numbering':rule('Current unique commercial identifiers are shown for reference; statutory sequence, prefix and reset cadence have not been configured as approved policy. Existing identifiers remain unchanged.',quotes,finance),
 'document-categories':linked('A reusable cross-module category and access taxonomy needs approval; the existing vault classifications remain the source.',docs),
 'commercial-templates':rule('Built-in invoice and quotation templates are available; proposal assets, legal review, language/version metadata and new template approvals require separate evidence.',quotes,finance,docs),
 'contract-templates':linked('Approved contract/SOW/NDA template assets and version governance need legal and owner approval.',agreements,docs),
 'document-naming':rule('A new filename or duplicate-handling convention requires approval. Existing version-bound upload and integrity checks remain in force.',docs),
 'document-retention':rule('Retention duration, legal holds and disposal authority are not configured. No automated deletion or disclosure is enabled by this worksheet.',docs,backups),
 'event-notifications':rule('New event preferences, external dispatch and digests are not configured here. Existing internal event delivery remains the canonical source.',delivery),
 'recipients':rule('Organization-wide recipient overrides, digest and opt-out rules require approved policy. Current server checks remain authoritative.',delivery),
 'message-templates':linked('New email and notification delivery templates require reviewed channels and content. Inbox response templates are managed separately.',routing,delivery),
 'api-webhooks':linked('Provider-specific API/webhook credentials, validation and activation require explicit provisioning. Do not enter secrets here.',integrations,link('Kopra preparation','/admin/settings?tab=integrations&integration=kopra-h2h')),
 'data-transfer':linked('A governed central bulk import/export job is not configured. Use existing module-specific actions under their current permissions and reviewed workflows.',projects,clients,docs,finance),
 'storage-retention':rule('Production backup cadence and measured restore evidence use the owner-approved rolling recovery policy where configured. Document legal-hold and disposal approval remain separate; this worksheet performs no storage operation.',backups,docs)
};
export type EffectivePolicySheet={key:string;source:string;rows:Array<{label:string;value:string}>};
export function settingsPolicyKind(key:string,layout:string):string{
 if(layout==='existing'||key==='currency')return 'Connected workspace';
 const kind=SETTINGS_POLICY_INDEX[key]?.kind;
 return kind==='effective'?'Current rules':kind==='linked'?'Linked workspace':'Policy required';
}
