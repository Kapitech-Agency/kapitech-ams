# Settings integration disposition — candidate 1 January 2027

This is a scope audit of all 51 worksheet destinations, not a declaration that preview values have been saved or that editable policies were approved. P2A connects Session & Device Management and Account Lifecycle; 15 catalog entries have existing workspaces, plus currency is connected through the specific Reference Currency workspace. 35 remaining design previews are below. Canonical link means a safe existing workflow; effective rule means potentially render authoritative code/shared rule read-only, not an invented configuration record. No change to finance, legal, HR, notification, retention, routing or provider policy is authorized by a UI approval alone.

| Worksheet | Established canonical source / candidate for connection | Missing decision or source |
|---|---|---|
| Company Profile & Legal Identity | No dedicated organization identity record found; CMS settings are public site metadata, not legal identity | Owner-approved legal entity, registration, address and tax records before persistence/use in documents |
| Company Branding | Existing approved document assets and public CMS settings | Canonical AMS document brand identity and asset authorization |
| Offices & Locations | No dedicated operational location store | Actual office/remote records and regional policies |
| Business Hours & Holiday Calendar | Resource schedule/approved absence and timesheet workflows, no shared holiday policy | Approved calendar exceptions, location and deadline semantics |
| Language, Timezone & Date Format | Existing WIB business dates in repositories and account locale preferences | Workspace-level language/date preference storage and actual approved locale changes; preserve WIB |
| Service Categories & Service Catalog | CMS Services publishing source; projects use recorded service classification | Agreed shared operational taxonomy, no duplicate CMS records |
| Departments & Job Titles | ACCESS_PROFILES in src/lib/amsAccessPolicy.ts against server account policy | Read-only effective canonical role/division list; custom HR roles need review |
| Project Types & Priorities | Existing Projects/Tasks requested workflow and canonical priority enums | Show effective classifications from actual approved constants; do not change workflow |
| Client & Vendor Classifications | Canonical client/vendor records and their actual status fields | Agreed segmentation/reference keys, no invented classifications |
| Tags, Labels & Categories | Existing module-local tags/categories | Cross-module tag store and migration compatibility |
| Inbox Defaults | Existing Inbox and canonical follow-up/qualification, routing and templates | New default response SLA / assignment rules require approval |
| Projects Defaults | Existing project drafts, delivery lifecycle and assignment source | Default milestone, buffer and responsible role rules need approval |
| Clients Defaults | Canonical onboarding and agreement lifecycle | Default review cadence and template selection require approval |
| Team & Resources Defaults | Weekly Monday timesheet boundary, schedule and absence source | Workweek/leave/payroll policy not inferred from actual schedule |
| Website CMS Defaults | Real independent editorial workflow, CMS connection | Default language/categories/ownership need approval |
| Approval Rules | server/finance-owner-authority.ts; independent owner review; actual Finance Center and other workflows | Show effective current rules only; no editable approval authority thresholds |
| Assignment & Routing Rules | Existing canonical sales ownership, resource directives and task assignment | Rule engine, automatic routing/fallback and business rules require approval |
| Escalation Rules | server/postgres-live-reminders.ts known current task/follow-up/finance reminder events | Effective read-only mapping; new timing/recipients require approval |
| Recurring Tasks | No general recurring task engine; internal reminder loop is not a recurring task generator | Cadence, templates, accountability and policy |
| Automation History | Durable internal notification outbox/delivery attempts and audit | Link actual notification history, do not imply broader automation engine events |
| Payment Terms & Methods | Quotations/invoices/payment records and actual document template terms | No universal terms/settlement method applied without owner/accountant decision |
| Fiscal Year & Reporting Defaults | Actual recorded monthly period, period lock and native-currency ledger | Approved fiscal-year/base-currency/default rules; no accounting recalculation |
| Tax Configuration | Recorded per-document tax values and existing finance source-to-journal logic | Accountant-approved rates/treatment/effective dates, no inferred tax |
| Quotation & Invoice Numbering | Existing server issuance workflows/unique record IDs | Approved prefix, period and sequence policy; immutable historical IDs |
| Document Categories | Existing private Documents register and its record classification | Reusable role-scoped category taxonomy before new configuration |
| Proposal, Quotation & Invoice Templates | src/lib/financeDocumentTemplates.ts real built-in invoice/quotation templates | Show actual read-only templates, no invented proposal, version or reviewed asset metadata |
| Contract & Agreement Templates | Existing contract, SOW and document vault records | Approved legal templates, ownership and versioning |
| Document Naming & Versioning | server/postgres-document-repository.ts current versions, checksum and ACL | New naming pattern and lifecycle policy need decision |
| Retention & Access Policy | Existing document ACL/version/integrity and retained objects | Retention duration, legal hold and disposition authorization |
| Event Notifications | Canonical task/follow-up/finance events and in-app outbox | Show actual effective events, no invented email/Telegram configuration |
| Recipient Preferences | Existing role/audience/assignee-scoped notification delivery | Digest, opt-out and organization recipient policy needs review |
| Email & Message Templates | Existing message templates in Inbox; notification delivery source is internal | External channel templates and reviewed dispatch policies |
| API & Webhooks | Redacted Integration Diagnostics and Kopra preparation; external providers disabled | Per-provider contract, credential/secret custody and activation |
| Data Import & Export | Existing module exports/document import and their permissions | Governed bulk job, validated mapping, specific authorization, no system-wide export |
| Storage & Retention | Backup & Recovery status, actual document vault, encrypted synthetic restore | Actual retention, legal hold, offsite automation/PITR and operational evidence |

Follow-up order: (1) repair actual self-profile persistence, conditional avatar projection (only authorized work identities); (2) connect effective rules/source links to existing worksheets where proven, keep decision-dependent fields explicitly disabled; (3) run technical UAT matrix and produce exact test-evidence mapping; (4) only actual unresolved stakeholder/owner policies and release/provider/DR gates remain. No production actions.
