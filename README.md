# Universal MikroTik Billing & ISP Management SaaS

A production-oriented, multi-tenant SaaS platform designed to manage:
1. Your own internet service provider (ISP) business.
2. Independent ISPs registering, subscribing, and managing their own customers, MikroTik routers, packages, vouchers, PPPoE accounts, invoices, and M-Pesa (PayHero) payments on the same platform.

## Architecture Overview

Modular monolith with two workspaces:
- **`api/`**: NestJS + TypeScript + Prisma ORM + Prisma Postgres + JWT/RBAC + NestJS Schedule
- **`client/`**: React + Vite + Tailwind CSS + React Router + Axios

No Redis or BullMQ in the initial version. Background work and retries are backed by PostgreSQL (`RouterOperation`) and NestJS Schedule.

See detailed docs:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)

## Quick Start

```bash
# 1. Install dependencies (from repo root)
npm install

# 2. Configure API environment
# Edit api/.env with your Prisma Postgres DATABASE_URL, JWT secrets, and ENCRYPTION_KEY

# 3. Generate Prisma client, validate schema, run migrations & seed
npm run prisma:generate
npm run prisma:validate
npm run prisma:migrate
npm run prisma:seed

# 4. Run API and Client in separate terminals
npm run dev:api
npm run dev:client
```

## Implementation Phases

- [x] **Phase 1**: Project setup, full Prisma schema, authentication (JWT + rotating refresh tokens), RBAC, multi-tenancy isolation, audit logging, and React auth/layout shells.
- [ ] **Phase 2**: Database migrations applied to Prisma Postgres, ISP dashboard analytics & UI shell completion.
- [ ] **Phase 3**: Customer & package management CRUD with historical pricing snapshots.
- [ ] **Phase 4**: MikroTik router integration (RouterOS v6/v7 adapter architecture, encrypted credentials, connectivity tests).
- [ ] **Phase 5**: Hotspot vouchers & PPPoE subscriber management + active sessions.
- [ ] **Phase 6**: Prepaid/postpaid billing, invoices, scheduled expiry/suspension, reconciliation.
- [ ] **Phase 7**: PayHero M-Pesa STK Push, callbacks, verification, idempotency.
- [ ] **Phase 8**: Super Admin portal & SaaS subscription plans/billing.
- [ ] **Phase 9**: Full E2E test suite, security hardening, deployment.

## Phase 1 Status

Phase 1 delivers real, working:
- Monorepo setup (`api` and `client`)
- Full multi-tenant Prisma schema covering all 17+ domain models
- NestJS API with:
  - JWT access tokens + rotating, revocable hashed refresh tokens in PostgreSQL
  - ISP tenant self-registration (`POST /api/v1/auth/register-isp`)
  - Login, refresh, logout, current profile, password change
  - Strict tenant isolation (never trusts frontend-supplied `tenantId`)
  - Role-based access control (`SUPER_ADMIN`, `ISP_ADMIN`, `ISP_STAFF`, `CUSTOMER`) + granular permissions
  - Tenant-scoped user/staff management (`/api/v1/users`)
  - Tenant profile & settings management (`/api/v1/tenants/me`)
  - Real PostgreSQL-backed audit logs (`/api/v1/audit`)
  - Global rate limiting (`@nestjs/throttler`), Helmet, CORS, DTO validation, standardized error responses
  - AES-256-GCM encryption utility ready for router and PayHero credentials
  - Database health endpoint (`GET /api/v1/health`)
- React + Vite + Tailwind CSS client with:
  - Real Axios client with automatic JWT attachment & silent refresh queue
  - Protected routes by role with `SuperAdminLayout`, `ISPLayout`, and `CustomerLayout`
  - Working Login, Register ISP, Tenant Settings, Staff Users, and Audit Log views wired to real Phase 1 API endpoints
