# AMS design audit — Taste-guided refinement

**Scope:** all nine module landing workspaces, with continuing worksheet-by-worksheet acceptance; frontend only. The existing Kapitech identity, role boundaries, source semantics, available workflows, and approved module architecture remain authoritative.

**Reference reviewed:** design-taste-frontend 2.6, workspace and operations guidance from Leonxlnx/taste-skill (commit 033b4aa63209158a6a8dd90c8a20bc2e782efbca). Read-only guidance was used; no external asset browser, download workflow, automated hook, or third-party script was run. Principles: open on work, place evidence next to decisions, distinguish no records from a recorded zero, label scope/period/units, preserve keyboard access, remove redundant framing, badges, and repeated labels.

## Live baseline at 1363px desktop

| Workspace | Observed concern | First correction |
|---|---|---|
| Dashboard Overview / Analytics | Empty reports consume space ahead of available analysis; legacy controls differ by module. | Keep Finance first, make empty Analytics reports compact; preserve actual data and filters. |
| Inbox Messages | Primary and secondary navigation both look boxed; unselected inspector repeats a centered nested empty card. | Shared quieter navigation and left-aligned task prompt; no automatic read/selection. |
| Projects Overview | Genuine empty portfolio shows a redundant framed state. | Shared contextual, readable empty state; keep the real New project and registry actions. |
| Clients Directory | Three levels of boxed navigation and nested empty card. | Shared navigation, filters and empty-state hierarchy. |
| Finance Executive Summary | A centered empty chart overlay competes with the real Finance report; source states must remain distinct. | Compact empty chart surface, no fabricated axes or data, same source descriptions and available actions. |
| Team Directory | Small compact controls compete with roster details. | Shared readable action/filter typography; retain members, status and real table. |
| Documents | Empty library and upload affordances belong to one workflow; redundant framing distracts. | Common empty state and primary actions; preserve vault/drop/picker/upload permissions. |
| Website CMS Case Studies | Red service-pillar chips imply urgency despite being category metadata. | Neutral category text, preserve publish/featured status and row action labels. |
| Settings System overview | The production-readiness source did not load in the observed session; status cards and backup empty states need clear hierarchy. | Preserve warning/retry and all security semantics; apply shared empty state only. No backend remediation in this visual pass. |

## Acceptance

- All nine entry workspaces viewed, remaining worksheets/drawers/roles require targeted verification before a full production-readiness claim.
- No new mock/dummy records, dependencies, financial calculations, DB, API, auth, RBAC or persistence changes.
- One clear primary action, semantic status colors, readable labels, visible neutral keyboard focus, shared empty-state geometry and compact genuine empty reports.
- Verify exact-SHA tests, UI inventory, build, deploy, and manually inspect entry points with actual records; report remaining gaps rather than marking unverified views final.


## Second pass: primary worksheets, pending states and register evidence

Audit visited Dashboard (both tabs), Inbox Messages/Follow-ups/Routing/Response Templates; all seven Projects parent areas including Tasks & Execution; four Clients parent areas; six Finance parent areas; Team Directory/Vendors/Time Tracking; Documents; the five CMS directories; and four Settings parent areas. Nested worksheet permutations, narrow viewport, role permutations and destructive/save flows still need their own acceptance. People Operations is not routed for this observed workspace.

- Dashboard briefly showed source-unavailable warnings during initial loading and presented project filter counts as zero before records arrived. Projects' delivery context similarly reported an unavailable source while its own loader was visible. Time Tracking displayed an initial zero. Use existing loading flags for neutral pending copy and unavailable/zero distinctions; keep actual source logic unchanged.
- CMS Services/Case Studies/Testimonials/Careers initially used card skeletons, then showed tables. All six register-loading branches now share a responsive table/list skeleton, with accessible loading status and no simulated records or actions. Loaded register action icons were measured at 36 × 36 px across Services, Insights, Testimonials and Careers.
- Service capability previews now wrap readable actual text. Client onboarding evidence is an unboxed review sequence, not a set of pseudo completion badges. Preserve guidance and source-boundary warnings.
- Data-source gaps observed: inbox scheduled follow-ups/automatic routing, client SLA telemetry, People Operations, production readiness source. These are not visual mistakes and cannot be implemented by frontend-only styling. Keep visible boundaries and real alternative workflow links.

## Third pass: Taskly-inspired calm operational workspaces

The user supplied the complete screenshot of [Taskly's design case study](https://www.behance.net/gallery/257138265/Taskly-Task-Management-Web-App-SaaS-Explainer-Video). The actual product screens, rather than its promotional graphics, are the visual reference: a consistent shell, work and next actions in the main area, supporting progress and context nearby, readable lists, contextual task details in a drawer, and restrained emphasis. Its blue/lime marketing palette, typography, logo, illustrations, sample records, and product functionality are not AMS assets or requirements.

Adaptation for Kapitech retains the approved dark/crimson identity, canonical geometry, navigation, finance-first executive composition, real creative/IT delivery records and per-section filters. The Dashboard is the first acceptance surface. Reduce competing rectangles: the Overview decision grid and the Analytics reports use one shared surface with simple separators rather than individual framed cards; primary actions remain prominent and secondary register links become quiet. Preserve role-aware fallbacks, focus/accessibility, actual data and empty/loading/error distinctions. Broader reuse should follow verified dashboard acceptance, then prioritize Inbox and Projects as list/detail workflows, followed by Clients, Finance, Team, Documents, CMS and Settings. No backend or business rules change.

The first Taskly slice was verified on [0e1dd77](https://github.com/Kapitech-Agency/kapitech-ams/commit/0e1dd77b81b582e949d60f0f7aecb60b4d8f9bbc): all CI workflows passed, the production bundle matched the local build, and the authenticated desktop (1363px) displayed all six Overview regions and four Analytics reports without per-panel outlines or horizontal overflow. The financial calendar opened without being clipped. The real Inquiry pipeline still showed 3 records, 3 open and 0 linked. Further refinement differentiates the open primary decision canvas from the single supporting project/attention rail on desktop, shortens the Analytics header description for a stable tab baseline, and reduces height only for compact genuine empty summaries. Narrow or restricted-role layouts keep independent grouped sections; avoid using render success as final user acceptance.
