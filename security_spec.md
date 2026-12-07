# Security Specification & Threat Invariants

## 1. Data Invariants
1. **Strict RBAC Boundary**: Only authenticated club accounts (Name + Password credentials mapped via single-doc `login_aliases` or verified bootstrapped Admin) whose identifier appears in `member_directory` can access internal dashboard collections (`pending_projects`, `budget_entries`, `activity_logs`). Initial Admin claim (`auth_bootstrap/admin`) locks atomically on first setup.
2. **Budget Mutability Gate**: Only the Admin or a member whose verified directory role is `Treasurer` (under `top-board`) can create or delete `budget_entries`. Committee members and non-Treasurer Top Board members have read-only budget access.
3. **PII Isolation**: Student registrations (`registrations`) contain PII (full name, grade, contact) and can ONLY be read, listed, updated, or deleted by an Admin. Public users can only submit new registrations (`status == 'pending'`, `guardianConsent == true`) paired with a non-PII `registration_hashes/{hashId}` index document.
4. **Immutable Audit Trail**: `activity_logs` are append-only (`update` and `delete` denied for all users) and enforce `actorUid == request.auth.uid` and `createdAt == request.time`.
5. **No Self-Escalation**: Non-admins cannot create, update, or list `member_directory` entries.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unverified Email Spoof**: Request with `email_verified: false` claiming admin email -> `PERMISSION_DENIED`.
2. **Self-Admin Escalation**: Committee member attempts `set` on `member_directory/{theirEmailKey}` with `{ tier: "admin" }` -> `PERMISSION_DENIED`.
3. **Public PII Scrape**: Unauthenticated or Committee user attempts `list` or `get` on `registrations` -> `PERMISSION_DENIED`.
4. **Pre-Approved Registration Injection**: Unauthenticated student submits `registrations/{id}` with `{ status: "approved" }` -> `PERMISSION_DENIED`.
5. **Missing Guardian Consent**: Student submits `registrations/{id}` with `{ guardianConsent: false }` -> `PERMISSION_DENIED`.
6. **Budget Tampering by Non-Treasurer**: President or Committee member attempts `create` or `delete` on `budget_entries` -> `PERMISSION_DENIED`.
7. **Committee Project Mutation**: Committee member attempts `create` or `update` on `pending_projects` or `events` -> `PERMISSION_DENIED`.
8. **Shadow Field Injection**: Top Board user updates `pending_projects/{id}` with an undeclared field `{ secretFlag: true }` -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Write to `events/{1500_char_invalid_id}` or path containing `$` -> `PERMISSION_DENIED`.
10. **Timestamp Spoofing**: Create `budget_entries/{id}` with backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
11. **Audit Log Deletion**: Admin or Top Board attempts `delete` or `update` on `activity_logs/{id}` -> `PERMISSION_DENIED`.
12. **Orphan Photo Write**: Top Board attempts `create` on `completed_projects/nonexistent/photos/p1` -> `PERMISSION_DENIED`.
