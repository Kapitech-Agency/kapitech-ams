# Secondary assigned Sales access

Head of Finance remains the primary Executive profile; the optional account-level secondary grant is default-deny, stored in existing permissions JSON, and is not a broad CRM privilege. No schema migration is needed.

This narrowly scoped amendment supersedes the Stage 12B role-only Sales rule **only for individually granted Head of Finance accounts**. Everything else remains unchanged.

To apply after release: sign in as the configured CEO (Finance approval owner), open Settings > Access & Security > Accounts (`/admin/settings?tab=security&access=accounts`), find and verify Rahayu's account by username/email (never by name alone), choose edit account, keep the existing Executive / Head of Finance profile, enable Additional access: Assigned Sales access, review the access profile, and save. The edit is audited and existing sessions are revoked; Rahayu must sign in again. Revocation follows the same path; disable the checkbox. Neither standard Super Admin nor the target account can grant or revoke this capability.

In Sales & CRM, Rahayu can switch between **My Sales records** (writable scoped owner records) and **Linked Finance records** (existing read-only linked client records). Management can assign an active granted account to an inquiry. Cross-owner edits, broad CRM access, and Finance approval remain denied. Targets, lead notifications, drafts, follow-up and qualification activity remain assigned-scoped.

This change does not implement commission calculation, approval or settlement; that is a separate business decision.
