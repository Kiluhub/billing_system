import { TenantStatus, UserStatus } from '@prisma/client';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  tenantId: string | null;
  tenantSlug: string | null;
  tenantName: string | null;
  tenantStatus: TenantStatus | null;
  roleId: string;
  roleCode: string;
  roleName: string;
  isPlatformRole: boolean;
  permissions: string[];
  status: UserStatus;
  tokenVersion: number;
}

export interface JwtAccessPayload {
  sub: string;
  tenantId: string | null;
  role: string;
  tokenVersion: number;
  type: 'access';
}

export interface JwtRefreshPayload {
  sub: string;
  jti: string;
  tokenVersion: number;
  type: 'refresh';
}
