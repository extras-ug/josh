# Security Specification — VerifyLine Firestore Rules

## 1. Data Invariants

1. **Strict Ownership & PII Isolation**: Every user document (`/users/{userId}`), saved test phone number (`/users/{userId}/testNumbers/{entryId}`), and verification log (`/users/{userId}/verificationLogs/{logId}`) contains PII or personal testing configuration. Only the authenticated, verified owner (`request.auth.uid == userId`) may read or write their own records.
2. **Master Gate Sync**: Every subcollection write and single-document read verifies that the parent `/users/{userId}` document exists and its `uid` field matches `request.auth.uid`.
3. **Verified Identity**: Write operations require either a verified email (`request.auth.token.email_verified == true`) or a verified Firebase Phone Auth number (`request.auth.token.phone_number`).
4. **Strict Validation & No Shadow Fields**: Every `create` validates both `hasAll(...)` and `hasOnly(...)` keys. Every `update` wraps logic with the entity validator and restricts mutations with `affectedKeys().hasOnly(...)`.
5. **Immutable Anchors & Server Timestamps**: `uid`, `ownerId`, and `createdAt` cannot change on update. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
6. **Immutable Audit Logs**: `/users/{userId}/verificationLogs/{logId}` documents are append-only (no `update` allowed). Users may delete their own logs.
7. **ID Poisoning & String Size Guards**: Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters. All strings have explicit `.size()` bounds. Phone numbers must match E.164 (`^\+[1-9][0-9]{6,14}$`) and verification codes must match 6 digits (`^[0-9]{6}$`).

## 2. The Dirty Dozen Adversarial Payloads

1. **Unauthenticated Read of `/users/{userId}`** -> `PERMISSION_DENIED` (missing `request.auth`).
2. **Cross-User PII Read of `/users/victim/testNumbers/n1` as `attacker`** -> `PERMISSION_DENIED` (`userId != request.auth.uid`).
3. **Unscoped List Query on `/users/victim/testNumbers` as `attacker`** -> `PERMISSION_DENIED` (`resource.data.ownerId != request.auth.uid`).
4. **Spoofed `ownerId` on Create** (`ownerId: "victim"` while signed in as `attacker`) -> `PERMISSION_DENIED`.
5. **Shadow Field Injection** (`isAdmin: true` added to `UserProfile` or `TestPhoneEntry`) -> `PERMISSION_DENIED` (`hasOnly` rejects extra key).
6. **Unverified Email Write** (`email_verified: false`, no `phone_number`) -> `PERMISSION_DENIED`.
7. **Client Timestamp Forgery** (`createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`) -> `PERMISSION_DENIED`.
8. **Mutating Immutable `ownerId` or `createdAt` on Update** -> `PERMISSION_DENIED`.
9. **Value Poisoning on Update** (setting `verificationCode: "abc123456"` or 1MB `label`) -> `PERMISSION_DENIED`.
10. **Invalid Phone Format** (`phoneNumber: "555-3434"` without `+` country code) -> `PERMISSION_DENIED`.
11. **Tampering With Verification Log** (`update` on `/users/{userId}/verificationLogs/{logId}`) -> `PERMISSION_DENIED`.
12. **ID Poisoning** (document ID exceeding 128 chars or containing invalid symbols) -> `PERMISSION_DENIED`.
