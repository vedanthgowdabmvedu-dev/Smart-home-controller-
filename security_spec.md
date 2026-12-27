# Firestore Security Specification

## Data Invariants
1. **Strict Owner Isolation**: Every `/users/{userId}` document belongs exclusively to `request.auth.uid == userId`. No user may read, list, create, update, or delete another user's profile.
2. **Verified Identity**: All writes require `request.auth.token.email_verified == true`, and incoming `uid` / `email` must match the verified Firebase Auth token.
3. **No Privilege Escalation or Shadow Fields**: Only the exact blueprint fields (`uid`, `email`, `fullName`, `avatarUrl`, `provider`, `emailVerified`, `createdAt`, `updatedAt`) are allowed. No client-settable `role` or `isAdmin` field exists.
4. **Immutable Core Fields**: `uid`, `email`, `provider`, `emailVerified`, and `createdAt` cannot change after creation.
5. **Server Timestamps**: `createdAt` and `updatedAt` must equal `request.time`.
6. **Zero List Scraping**: `allow list` is explicitly denied for `/users` to prevent PII enumeration.
7. **Default Deny**: All unmatched paths (including `/test/connection`) deny reads and writes.

## Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated read** of `/users/alice123` -> `PERMISSION_DENIED`.
2. **Cross-user read** of `/users/bob456` by `alice123` -> `PERMISSION_DENIED`.
3. **List query** on `/users` by `alice123` -> `PERMISSION_DENIED`.
4. **Unverified email create** where `email_verified == false` -> `PERMISSION_DENIED`.
5. **Identity spoofing create** where `data.uid == "bob456"` by `alice123` -> `PERMISSION_DENIED`.
6. **Email spoofing create** where `data.email != request.auth.token.email` -> `PERMISSION_DENIED`.
7. **Shadow field injection** adding `isAdmin: true` on create -> `PERMISSION_DENIED`.
8. **Shadow field injection** adding `role: "owner"` on update -> `PERMISSION_DENIED`.
9. **Immutable field tampering** changing `createdAt` or `email` on update -> `PERMISSION_DENIED`.
10. **Forged client timestamp** passing a fake `Date` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Oversized string / ID poisoning** injecting a 200-char `userId` or 1MB `fullName` -> `PERMISSION_DENIED`.
12. **Invalid avatarUrl scheme** passing `javascript:alert(1)` -> `PERMISSION_DENIED`.
