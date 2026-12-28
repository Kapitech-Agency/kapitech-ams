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
