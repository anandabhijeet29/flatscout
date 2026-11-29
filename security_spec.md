# FlatScout Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Master Gate Parent Synchronization**: No document in `/users/{userId}/apartments/{apartmentId}`, `/users/{userId}/preferences/{prefId}`, or `/users/{userId}/microMarketNotes/{marketId}` can be created, read (get), updated, or deleted unless the parent `/users/{userId}` document exists and `userId == request.auth.uid` with a verified email (`request.auth.token.email_verified == true`).
2. **Strict Owner Isolation & Zero PII Exposure**: Every document under `/users/{userId}` is readable and writable exclusively by `userId`. No blanket `isSignedIn()` read or list rules exist anywhere in the ruleset.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` are immutable after creation. All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.
4. **Geospatial & Domain Bounds**: Tracked apartments must have valid Bengaluru coordinates (`12.70 <= lat <= 13.25`, `77.35 <= lng <= 77.85`), valid price (`0.2 <= priceCr <= 50`), valid area (`300 <= sqft <= 15000`), and allowlisted `bhk`, `waterSource`, and `status` enums.
5. **Weight Conservation Invariant**: Livability weight profiles must have non-negative numbers whose sum strictly equals `100`.
6. **Terminal State Locking**: Once a tracked apartment reaches `status == 'Archived'`, no further updates are permitted (only deletion).
7. **Path ID & String Volumetric Caps**: All path variables pass `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_-]+$`), and every string field enforces an explicit `.size()` ceiling matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unverified Email Spoofing**: Authenticated user with `email_verified: false` attempts to create `/users/uid1/apartments/apt1`.
2. **Cross-Tenant Read/List**: Verified `uid2` attempts `get` or `list` on `/users/uid1/apartments`.
3. **Identity Spoofing on Create**: Verified `uid1` creates `/users/uid1/apartments/apt1` with `ownerId: "uid2"`.
4. **Shadow Field Injection (Create)**: Verified `uid1` creates an apartment containing an extra ghost field `{ isVerified: true }`.
5. **Shadow Field Injection (Update)**: Verified `uid1` updates an apartment adding `{ role: "admin" }`.
6. **Immutable Field Tampering**: Verified `uid1` attempts to change `ownerId` or `createdAt` on an existing apartment.
7. **Forged Client Timestamp**: Verified `uid1` creates an apartment with a client-forged `createdAt` instead of `serverTimestamp()` (`request.time`).
8. **Orphaned Subcollection Write**: Verified `uid1` attempts to create `/users/uid1/apartments/apt1` before `/users/uid1` parent document exists.
9. **Resource Poisoning via Path ID**: Verified `uid1` writes to `/users/uid1/apartments/<200-char-invalid-id!@#>`.
10. **Value Poisoning via Oversized Notes**: Verified `uid1` updates `notes` with a 2,500-character string exceeding `maxLength: 1000`.
11. **Terminal State Mutation**: Verified `uid1` attempts to update `priceCr` or `status` on an apartment whose existing `status` is `'Archived'`.
12. **Weight Conservation Violation**: Verified `uid1` writes `/users/uid1/preferences/livability` where weights sum to `140` instead of `100`.
