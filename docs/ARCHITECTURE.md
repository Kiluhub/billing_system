# System Architecture

## 1. Architectural Style: Modular Monolith

The platform is engineered as a **multi-tenant modular monolith** using NestJS (API) and React + Vite (Client), backed by Prisma Postgres via Prisma ORM. There is intentionally no Redis or BullMQ in v1:
- **Scheduled tasks** run via `@nestjs/schedule` with idempotent PostgreSQL state transitions.
- **Router provisioning reliability** uses a transactional outbox table (`RouterOperation`) so a failed router call never loses a confirmed payment.

```
┌────────────────────────────────────────────────────────────────┐
│                  React + Vite + Tailwind Client                │
│   ┌──────────────┐   ┌──────────────────┐   ┌──────────────┐   │
│   │ Super Admin  │   │    ISP Admin     │   │   Customer   │   │
│   │    Layout    │   │  & Staff Layout  │   │    Portal    │   │
│   └──────────────┘   └──────────────────┘   └──────────────┘   │
└───────────────────────────────┬────────────────────────────────┘
                                │ HTTPS / REST (JWT + Refresh Cookie/Token)
                                ▼
┌────────────────────────────────────────────────────────────────┐
│                       NestJS API (/api/v1)                     │
│  Global: Helmet • CORS • Throttler • ValidationPipe • Filter   │
│                                                                │
│  Phase 1 Core:   auth • users • tenants • audit • database     │
│                  common (crypto, guards, decorators, context)  │
│                                                                │
│  Future Phases:  super-admin • customers • packages • routers  │
│                  router-integration (v6/v7 adapters)           │
│                  hotspot • pppoe • radius • billing • invoices │
│                  subscriptions • payments/payhero • jobs       │
│                  notifications • reports                       │
└───────────────┬───────────────────┬──────────────────┬─────────┘
                │                   │                  │
                ▼                   ▼                  ▼
          Prisma Postgres      MikroTik Routers     PayHero API
         via Prisma ORM      (VPN / REST / API)   (M-Pesa STK)
```

## 2. Multi-Tenancy Model (Shared Database, Discriminator Column)

Every tenant-owned business entity stores a non-nullable `tenantId` FK referencing `tenants.id` with composite indexes starting with `tenantId`.

### Isolation Rules
1. **Never trust client-supplied `tenantId`**. The active `tenantId` is extracted exclusively from the verified JWT payload (`req.user.tenantId`) loaded and validated against the database on every request.
2. **Tenant Status Enforcement**: Requests from users belonging to a `SUSPENDED` or `CANCELLED` tenant are rejected (`403 Forbidden`) with a clear error message, except for `SUPER_ADMIN`.
3. **Platform vs Tenant Scope**:
   - `SUPER_ADMIN` has `tenantId = null` and `isPlatformRole = true`.
   - `ISP_ADMIN`, `ISP_STAFF`, and `CUSTOMER` always belong to exactly one `Tenant`.
4. **Scoped Queries**: All repository/service methods for tenant-owned data accept `tenantId: string` as a required parameter and include it in every `where` clause.
5. **Cross-tenant references blocked**: When assigning a router, package, or customer to a subscription/voucher/invoice, services verify that every referenced record belongs to the exact same `tenantId`.

## 3. Authentication & RBAC

- **Passwords**: Hashed with `bcryptjs` (cost factor 12).
- **Access Token**: Short-lived JWT (default `15m`) signed with `JWT_ACCESS_SECRET`. Contains `sub` (userId), `tenantId`, `role`, `permissions`, `tokenVersion`, and `type: 'access'`.
- **Refresh Token**: Long-lived JWT (default `7d`) signed with `JWT_REFRESH_SECRET` with a unique `jti`, persisted in `refresh_tokens` as a SHA-256 hash. Every refresh rotates the token and revokes the previous one. Reuse of a revoked token triggers revocation of the user's active refresh tokens.
- **Role-Based Access Control (RBAC)**:
  - `RolesGuard` checks `@Roles(...)`.
  - `PermissionsGuard` checks `@Permissions(...)` against the user's effective permissions resolved from `role_permissions` in PostgreSQL.
  - Default seeded roles: `SUPER_ADMIN`, `ISP_ADMIN`, `ISP_STAFF`, `CUSTOMER`.

## 4. Credential Security (AES-256-GCM)

`CryptoService` (`api/src/common/crypto/crypto.service.ts`) encrypts sensitive secrets at rest using AES-256-GCM with a random 12-byte IV per secret and authenticated tag:
- MikroTik router usernames/passwords/API keys (`routers`)
- PayHero API credentials and channel secrets (`payment_configurations`)

Ciphertext format: `v1:<iv_base64>:<authTag_base64>:<ciphertext_base64>`.
Secrets are never returned in API responses or serialized into logs.

## 5. MikroTik Router Adapter Design (Phase 4 Preview)

```
router-integration/
├── interfaces/
│   └── router-adapter.interface.ts   # Common contract (test, hotspot, pppoe, sessions, disconnect)
├── adapters/
│   ├── routeros-v6.adapter.ts        # Binary RouterOS API protocol (8728/8729 TLS)
│   └── routeros-v7.adapter.ts        # RouterOS REST API (HTTPS) + binary fallback
└── services/
    └── router-connection.service.ts  # Selects adapter by detected version & capabilities
```

Connectivity prefers private WireGuard/VPN tunnels so router management ports (8728/8729/443) are never exposed to the public internet.

## 6. Financial Integrity & PayHero Design (Phases 6–7 Preview)

- Subscriptions snapshot package pricing, duration, bandwidth, and data allowance at purchase time so later package edits never alter active subscriptions.
- Payments enforce `idempotencyKey` and `reference` uniqueness at the database level.
- STK Push initiation creates a `PENDING` payment only; subscriptions activate **only** after a verified callback or server-to-server transaction verification inside a Prisma `$transaction`.
- Router provisioning runs via a persisted `RouterOperation` record so transient network failures retry safely without losing payments.
- SaaS subscription billing (`saas_plans`, `tenant_subscriptions`, `saas_payments`) is completely separated from ISP customer billing (`packages`, `subscriptions`, `invoices`, `payments`).

## 7. Directory Structure

See [README.md](../README.md) and the monorepo layout:
- `api/src/`: NestJS modules
- `client/src/`: React application with feature folders and role-based layouts
- `docs/`: Architecture, API, and Deployment guides
