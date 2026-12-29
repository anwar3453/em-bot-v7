# EM BOT Security Specification (Phase 0 TDD)

## Data Invariants
1. **Strict Owner Isolation**: Every user profile (`/users/{userId}`), bot setting (`/users/{userId}/botSettings/{configId}`), and trade record (`/users/{userId}/tradeHistory/{tradeId}`) belongs exclusively to `request.auth.uid == userId`.
2. **PII Isolation**: User email addresses are only readable by the owning verified UID (`request.auth.uid == userId`). Blanket list access on `/users` is denied.
3. **Immutable Ownership & Timestamps**: `ownerId` / `uid` and `createdAt` cannot be modified after creation. Server `request.time` is strictly required for `createdAt` / `updatedAt`.
4. **Risk Cap Enforcement**: `maxOpenTrades` is bounded `1..10`, `riskPercent` is bounded `0.1..10`, `selectedPairs` is strictly bounded `1..10` strings.
5. **No Shadow Fields or Self-Assigned Roles**: `create` enforces `hasAll` + `hasOnly` and locks `role == 'trader'`. `update` uses `affectedKeys().hasOnly(...)`.

## The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice`.
2. User `bob` reading `/users/alice` (PII leak).
3. User `bob` listing `/users` collection to scrape emails.
4. User `alice` creating `/users/alice` with `role: "admin"` (privilege escalation).
5. User `alice` creating `/users/alice` with ghost field `isVerified: true` (shadow field).
6. User `alice` creating `/users/alice/botSettings/config` with `maxOpenTrades: 50` (breaks global cap of 10).
7. User `alice` creating `/users/alice/botSettings/config` with `ownerId: "bob"` (identity spoofing).
8. User `alice` creating `/users/alice/botSettings/config` with `selectedPairs` containing 25 elements (unbounded array).
9. User `alice` updating `/users/alice/botSettings/config` with `updatedAt: "2020-01-01T00:00:00Z"` (timestamp spoofing).
10. User `alice` creating `/users/alice/tradeHistory/t1` with a 5,000-character `symbol` string (resource poisoning).
11. User `alice` updating `/users/alice/tradeHistory/t1` to rewrite immutable `pnl` or `ticket` (audit log tampering).
12. Unverified email user writing `/users/alice/botSettings/config`.
