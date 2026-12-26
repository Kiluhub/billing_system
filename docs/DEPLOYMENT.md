# Deployment Guide

## 1. Prerequisites
- Node.js 20+ (tested on Node 24)
- Prisma Postgres database (SSL enabled)
- Secure reverse proxy (Nginx / Caddy / Cloudflare) with TLS termination

## 2. Environment Variables (`api/.env`)

Generate strong secrets before deploying:

```bash
# 64-byte hex JWT secrets
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 32-byte (64 hex chars) AES-256-GCM encryption key
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Required variables:
- `DATABASE_URL` — Prisma Postgres connection string (`postgres://...@db.prisma.io:5432/postgres?sslmode=require`)
- `JWT_ACCESS_SECRET` — Strong random secret (>= 32 chars)
- `JWT_REFRESH_SECRET` — Distinct strong random secret (>= 32 chars)
- `ENCRYPTION_KEY` — 64 hex chars (32 bytes) for encrypting router & PayHero credentials
- `CORS_ORIGINS` — Comma-separated allowed frontend origins (e.g., `https://app.example.com`)
- `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` — Used only by initial seed script

## 3. Database Migration & Seed

```bash
cd api
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

## 4. Build & Run

```bash
# From repository root
npm install
npm run build

# Start production API
NODE_ENV=production node api/dist/main.js
```

Serve `client/dist/` via Nginx, Cloudflare Pages, or Vercel with SPA fallback to `index.html`, and configure `VITE_API_BASE_URL` to point to `https://api.example.com/api/v1`.

## 5. MikroTik Network Security Checklist
- Never expose RouterOS API (`8728`), API-SSL (`8729`), Winbox (`8291`), or REST (`443`) directly to the public internet.
- Connect routers to the SaaS host through WireGuard / IPSec / OpenVPN private tunnels.
- Restrict MikroTik API user groups to the minimum required permissions (`read`, `write`, `api`, `rest-api`).
- Rotate `ENCRYPTION_KEY` only with a planned re-encryption migration.
