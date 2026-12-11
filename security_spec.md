# DRIP WIRE Security Specification

## 1. Data Invariants
1. **Identity Isolation**: Every `/userSessions/{sessionId}` document must have `sessionId == request.auth.uid` and `ownerId == request.auth.uid`.
2. **Email Verification**: All write operations (`create`, `update`, `delete`) require `request.auth.token.email_verified == true`.
3. **Strict Schema & Bounds**: Every string field has strict `.size()` bounds (`productKey <= 64`, `selectedServer <= 64`, `deviceName <= 80`, `markerType <= 32`) and `markerType` is restricted to the allowed enum list.
4. **Temporal & Ownership Immutability**: `ownerId` and `createdAt` are immutable on `update`; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
5. **No Blanket List**: Collection-wide `list` queries are disabled (`allow list: if false;`).

## 2. The "Dirty Dozen" Payloads
1. **Unauthenticated Write**: `auth = null` attempting `create` on `/userSessions/user_1` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `auth = { uid: 'user_1', token: { email_verified: false } }` attempting `create` -> `PERMISSION_DENIED`.
3. **Cross-User Identity Spoofing**: `auth.uid = 'user_1'` attempting `create` on `/userSessions/user_2` or setting `ownerId: 'user_2'` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (Create)**: Adding `isAdmin: true` to `/userSessions/user_1` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection (Update)**: Updating `/userSessions/user_1` with `extraField: 'hack'` -> `PERMISSION_DENIED`.
6. **Owner Hijack on Update**: Changing `ownerId` from `'user_1'` to `'user_2'` during `update` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery (Create)**: Setting `createdAt` to a past/future client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
8. **CreatedAt Mutation (Update)**: Modifying `createdAt` on `update` -> `PERMISSION_DENIED`.
9. **Marker Enum Bypass**: Setting `markerType: 'InvalidMarker'` -> `PERMISSION_DENIED`.
10. **Oversized String DoW**: Setting `productKey` to a 500-character string (> 64 max) -> `PERMISSION_DENIED`.
11. **Invalid Document ID Poisoning**: Targeting document ID with special characters or > 128 chars -> `PERMISSION_DENIED`.
12. **Unauthorized Collection Scraping**: Calling `list` on `/userSessions` -> `PERMISSION_DENIED`.
