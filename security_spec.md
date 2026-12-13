# NicheSignal Firestore Security Specification

## 1. Data Invariants
1. Every document in `users/{userId}` can only be read, created, or updated by `request.auth.uid == userId` with `request.auth.token.email_verified == true`.
2. Every document in `leads/{leadId}` and `researchRuns/{runId}` must have `ownerId == request.auth.uid`, verified email (`email_verified == true`), and immutable `ownerId` and `createdAt` fields.
3. All `list` queries on `leads` and `researchRuns` enforce `resource.data.ownerId == request.auth.uid`. Blanket collection listing is denied.
4. All string fields enforce bounded `size()` limits matching `firebase-blueprint.json`.
5. No shadow/ghost fields are accepted (`keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update).
6. Terminal state locking: once a lead's `reviewStatus` reaches `'archived'`, updates to mutable operational fields are blocked unless unarchived or kept immutable (strict state transitions).

## 2. The "Dirty Dozen" Payloads
1. Unauthenticated read on `/leads/lead_1` -> `PERMISSION_DENIED`
2. Unverified email user (`email_verified: false`) creating a lead -> `PERMISSION_DENIED`
3. Cross-user identity spoofing (`ownerId: "victim_uid"`) on create -> `PERMISSION_DENIED`
4. Shadow/ghost field injection (`{ ...validLead, isAdmin: true }`) on create -> `PERMISSION_DENIED`
5. Shadow field injection on update (`{ updatedAt: request.time, ownerId: "attacker" }`) -> `PERMISSION_DENIED`
6. Oversized `evidence` string (> 2000 chars) -> `PERMISSION_DENIED`
7. Invalid document ID containing path traversal or special chars (`../bad`) -> `PERMISSION_DENIED`
8. Spoofed past/future `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`
9. Invalid `confidence` enum value (`"Guaranteed"`) -> `PERMISSION_DENIED`
10. Unscoped `list` query across another user's leads -> `PERMISSION_DENIED`
11. Reading another user's PII in `/users/other_uid` -> `PERMISSION_DENIED`
12. Mutating an `archived` lead's `outreachBody` without changing status -> `PERMISSION_DENIED`
