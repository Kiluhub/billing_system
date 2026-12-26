# API Documentation

Base URL: `/api/v1`

All responses use JSON. Errors follow a consistent envelope:

```json
{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "details": ["email must be an email"],
  "path": "/api/v1/auth/login",
  "timestamp": "2026-12-25T17:35:00.000Z"
}
```

## Authentication

Protected endpoints require:
```
Authorization: Bearer <accessToken>
```

---

## Phase 1 Endpoints

### Health
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/health` | Public | API + PostgreSQL connectivity health check |

### Auth (`/auth`)
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/auth/register-isp` | Public | Self-register a new ISP tenant + `ISP_ADMIN` user |
| `POST` | `/auth/login` | Public | Authenticate with email (or username) and password; optional `tenantSlug` |
| `POST` | `/auth/refresh` | Public | Rotate refresh token and issue a new access/refresh pair |
| `POST` | `/auth/logout` | Bearer | Revoke refresh token(s) |
| `GET` | `/auth/me` | Bearer | Return current user, tenant summary, role, and permissions |
| `POST` | `/auth/change-password` | Bearer | Change current user password and revoke existing refresh tokens |

#### `POST /auth/register-isp` Request Body
```json
{
  "businessName": "Safari Fiber Ltd",
  "slug": "safari-fiber",
  "contactEmail": "admin@safarifiber.co.ke",
  "contactPhone": "+254712345678",
  "adminName": "Jane Doe",
  "password": "StrongPassword123!"
}
```

### Tenants (`/tenants`)
| Method | Endpoint | Auth / Permission | Description |
|--------|----------|-------------------|-------------|
| `GET` | `/tenants/me` | Bearer (`TENANT_READ`) | View current user's ISP tenant profile & settings |
| `PATCH` | `/tenants/me` | Bearer (`TENANT_UPDATE`) | Update current ISP business profile & settings |
| `GET` | `/tenants/me/summary` | Bearer (`TENANT_READ`) | Real DB counts (staff, customers, routers, packages, active subscriptions) |

### Users & Staff (`/users`)
| Method | Endpoint | Auth / Permission | Description |
|--------|----------|-------------------|-------------|
| `GET` | `/users` | Bearer (`USERS_READ`) | Paginated list of users in current tenant |
| `GET` | `/users/roles` | Bearer (`USERS_READ`) | List assignable tenant roles and permissions |
| `POST` | `/users` | Bearer (`USERS_CREATE`) | Create a new staff user inside current tenant |
| `GET` | `/users/:id` | Bearer (`USERS_READ`) | Fetch single tenant user by ID |
| `PATCH` | `/users/:id` | Bearer (`USERS_UPDATE`) | Update user details, role, or active status |
| `DELETE` | `/users/:id` | Bearer (`USERS_DELETE`) | Deactivate/soft-delete a tenant user (cannot delete self) |

### Audit Logs (`/audit`)
| Method | Endpoint | Auth / Permission | Description |
|--------|----------|-------------------|-------------|
| `GET` | `/audit` | Bearer (`AUDIT_READ`) | Paginated audit logs scoped to current tenant (or platform-wide for `SUPER_ADMIN`) |

---

## Planned Endpoints (Phases 2–8)

- **Phase 3**: `/customers`, `/packages`
- **Phase 4**: `/routers`, `/routers/:id/test`, `/routers/:id/info`
- **Phase 5**: `/hotspot/vouchers`, `/pppoe/subscribers`, `/sessions`
- **Phase 6**: `/subscriptions`, `/invoices`, `/billing`
- **Phase 7**: `/payments`, `/payments/payhero/stk-push`, `/payments/payhero/callback`, `/payments/config`
- **Phase 8**: `/super-admin/tenants`, `/super-admin/plans`, `/super-admin/metrics`, `/super-admin/saas-payments`
