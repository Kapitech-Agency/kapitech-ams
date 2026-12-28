# AMS Taskly visual and workspace standard

**User-directed visual authority, 29 December 2026.** Reference: [Taskly Task Management Web App case study](https://www.behance.net/gallery/257138265/Taskly-Task-Management-Web-App-SaaS-Explainer-Video), specifically the user's supplied desktop Dashboard image and full case-study screenshot. It supersedes conflicting prior **visual, density and relative presentation hierarchy** instructions, including Maven illustrative compositions. Existing AMS brand, permission model, domain contracts, actual records, routes, data semantics, accessibility and user-selected theme remain authoritative. This is not permission to copy Taskly branding, invented metrics, feature behavior or user data.

## Reference-derived visual rules

- Use a calm, unified application shell, persistent navigation on the left, one primary work canvas, and a narrower supporting context column when the view benefits from it. Keep a consistent page gutter and baseline; do not align unrelated cards by forcing artificial heights.
- One title, small breadcrumb, concise contextual description, two decisive header actions where authorized; place secondary navigation and utilities in the tab/filter row or their contextual surface. Avoid two simultaneous primary treatments, repeated button frames, and redundant page headers.
- Use a clear information scale: prominent key value, compact legible label, short explanatory text; 13–14px normal work labels where practicable, 12px supporting metadata, 15–16px section titles, 24–32px key metrics. Avoid shrinking labels to fit, fake badges, redundant eyebrows or decorative red elements.
- With an overview, use a short top row of equal-weight signal cards. Use one intentionally emphasized card at most for a verified action signal, otherwise stay neutral. Semantic icon tiles use existing status tokens. All cards have real contextual drill-down where authorized, not inert ellipses.
- A task/list/registry is the main working surface, not a collection of miniature dashboards. Show the actionable rows; put relevant filters directly above them. Contextual charts and progress sit beside or below the work. Use actual saved data; do not create a target, progress, weekly comparison, avatar, task or chart series solely to match the reference.
- Use one level of card framing for meaningful independent work areas, soft separators, and clear breathing room between groups. Independent rows or tightly related sections may share a surface. Do not mechanically remove every border, nest card shells, or present the entire application as an undifferentiated matrix.
- Retain the Kapitech crimson and current theme tokens, not Taskly's blue/lime brand. Light and dark must have equivalent hierarchy and interaction. The user-selectable light theme is the closest comparator to the supplied screenshot; do not silently change a user's stored theme. Reserve red for one primary CTA, an intentional action emphasis or actual semantic severity. Active view tabs use a neutral selected surface with readable text and visible keyboard focus; do not color every selected control crimson.
- Use the existing icon bridge, shared control and form contracts. Keep keyboard-visible focus, real accessible names, touch targets and responsive reflow. No invisible content, accidental horizontal scroll or misleading source status.
- Empty is a single plain state within its owning workspace: small meaningful icon, one direct title, one sentence and one real action where useful. Empty, filtered-empty, loading, inaccessible/unavailable and zero are distinct. Never fabricate data to imitate a filled design.
- Registers use one searchable work area, aligned rows with labels and status, a clear filter strip, and a contextual inspector/drawer for record details where the existing workflow provides one. Forms use the existing drawer/modal contracts.

## Dashboard Overview — concrete composition

1. Breadcrumb + page title, two primary quick actions, shared Overview/Analytics tabs, quiet secondary shortcuts and refresh.
2. Four real glance cards, where permitted: outstanding receivables (or expenses for an expense-only role), tasks needing action, active projects, unassigned inquiries. A verified positive unassigned count may receive the single accent treatment. Use the actual source status; do not infer zero from absent records.
3. Desktop: primary work lane about 65%, supporting lane about 35%. Primary work lane: task queue, upcoming commitments, real exceptions. Supporting lane: inbound inquiry triage, Finance, Projects portfolio, Projects in progress. Each region preserves its existing links, local filters, recorded values and source state. Inbound chart values are independent counts, scaled to the largest actual displayed count, not segments of a whole. Narrow layout follows DOM order in one column; omit unauthorized glance entries and unused supporting lane.
4. Team workload, client delivery context, audit activity remain accessible afterward. Do not claim this composition creates missing capabilities.
5. Analytics uses the same shell and four source-bound glance cards: issued invoices and recorded expenses in the selected financial period, current project records, and current sales inquiries. Separate chart/report cards provide the existing financial comparison, receivables, project-status and inquiry reports. Prioritize real charts, readable legends and source/date context; no dummy chart or inferred zero when evidence is absent.

## Apply module by module

- Inbox: dominant message list and real inspector; filters and assignment/status actions near the work.
- Projects: registry, board or execution workspace as primary; actual milestones, progress, resource and exception context secondary.
- Clients: searchable directory, client relationships and details; no decorative KPI unless it answers a client-management question.
- Finance: report/register primary, scoped totals and actual cash/receivable evidence nearby; accounting semantics unchanged.
- Team & Resources: roster/assignment/time workspace primary, actual workload context nearby.
- Documents and CMS: real registers/editing/preview, predictable action and status positions, quiet chrome; Settings groups real configuration by task.

## Acceptance

Compare rendered output against the **actual reference composition**, not merely a style description. Capture the same device width and theme where supported. Verify DOM reading and keyboard order, text wrapping, control alignment, current data states and routes; confirm source/permission boundaries; run build, tests and deployment checks. Do not mark a module accepted based on an isolated CSS patch or passing CI. Prior dated screenshots and implementation evidence remain historical.
