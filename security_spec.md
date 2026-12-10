# Security Specification — MANAGER Enterprise Platform

## 1. Data Invariants
1. **Tenant Isolation**: Every organization document and all its subcollections (`/organizations/{orgId}/...`) are strictly isolated. A user who is neither `ownerId` nor an active member in `/organizations/{orgId}/members/{uid}` cannot read or write any record inside that organization.
2. **Identity Integrity**: Document creation for `/users/{userId}` requires `request.auth.uid == userId`. Organization creation requires `incoming().ownerId == request.auth.uid` and `request.auth.token.email_verified == true`.
3. **Privilege Escalation Prevention**: Non-owner members (including `accountant`, `cashier`, `inventory_manager`, etc.) cannot modify `/organizations/{orgId}/members/{memberId}` roles/permissions or promote themselves to `owner`.
4. **Immutability & Temporal Integrity**: `createdAt`, `orgId`, and `ownerId` cannot be altered after creation. Timestamps must match `request.time` on creation.
5. **PIN & Secret Isolation**: Employee PINs are never stored in plaintext—only salted `scrypt` hashes (`pinHash` + `pinSalt`) verified server-side with rate limiting and lockout.
6. **Size & Type Guards**: Every string field enforces `.size() <= maxLength`, every document ID enforces `^[a-zA-Z0-9_\-]+$` and `<= 128` chars, and every `create` uses `hasAll` + `hasOnly` to block shadow fields.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /organizations/org1/sales/sale1` with `auth == null`.
2. **Unverified email write**: `CREATE /organizations/org1` with `email_verified: false`.
3. **Cross-tenant read**: User B reads `/organizations/orgA/products/prod1` while not a member of `orgA`.
4. **Cross-tenant write**: User B creates `/organizations/orgA/sales/sale99` without membership.
5. **Identity spoofing on create**: User A creates `/organizations/org2` with `ownerId: "userB"`.
6. **Self-promotion (RBAC escalation)**: Accountant updates `/organizations/org1/members/accountantUid` setting `roleKey: "owner"`.
7. **Shadow field injection**: Member creates product with unexpected `"isAdminOverride": true` field.
8. **ID Poisoning**: Document creation with 500-character ID or `/../../admin` path characters.
9. **Resource exhaustion (1MB string)**: Creating a product with `name` > 200 chars or `description` > 2000 chars.
10. **Immutable field mutation**: Updating `/organizations/org1` to change `ownerId` or `createdAt`.
11. **Terminal state tampering**: Non-owner updating a `completed` sale invoice total after checkout.
12. **Blanket list scraping**: Querying `/organizations` without owning/filtering or querying `/users/{otherUid}/org_links`.
