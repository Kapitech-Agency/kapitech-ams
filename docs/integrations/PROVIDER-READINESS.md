# AMS provider readiness and first release boundary

Settings → Integrations → Integration Diagnostics is a read-only, redacted diagnostic. It does not issue a provider request, a verification message, or a bank transaction. A configured credential does not prove connectivity.

| Area | Evidence available in diagnostics | Activation or readiness boundary |
| --- | --- | --- |
| PostgreSQL | Local DB read | Actual production validation is separate |
| Migration schema | Required and applied checksum comparison | No migration run from diagnostics |
| Encryption | Application key validity | Provider encryption review separately |
| Document vault | Required configuration presence | No object-storage probe from diagnostics |
| Backup/recovery | Reviewed metadata and restore evidence | No backup or restore initiated |
| Firebase | Configuration and explicit enabled state | No Firebase call from diagnostics |
| Notification Center | Internal outbox read and stale count | Internal only |
| Telegram | Configuration presence, disabled | No external messages |
| Email/Formspree | Configuration presence, disabled | No external messages |
| Gemini | Configuration presence, disabled | No provider inference |
| Website CMS | Local settings read | No external synchronization implied |
| FX display reference | Review dated reference validity | No accounting conversion or provider call |
| Kopra Mandiri H2H | Not connected | Official enrollment and sandbox, separate review |

Provider requests with credentials must reject redirects. Never expose credential material, endpoint paths, recipient identifiers or raw remote errors in diagnostics. Release enabling any external provider requires separate review, not simply setting a credential.

The candidate is for isolated testing. This document is not a production approval, data migration approval or provider enrollment.

## Notification Center delivery history

Each in-app event uses a stable event identity independent of recipient changes. Event and business writes commit together; delivery and its attempt audit record commit together. A confirmed rollback of retryable SQL failures schedules bounded retry (five attempts, increasing backoff). Identity mismatch is uncertain and is never automatically retried. Failed or uncertain events can be reviewed by an authorized administrator; the review does not resend or mark a message delivered. Historical deliveries appear with no invented attempt history. Telegram and email remain disabled.
