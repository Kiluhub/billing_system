import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantStatus, UserStatus } from '@prisma/client';
import { AuthUser } from '../types/auth-user.type';
import { PermissionsGuard } from './permissions.guard';
import { RolesGuard } from './roles.guard';
import { TenantStatusGuard } from './tenant-status.guard';

function mockContext(user?: AuthUser): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

const baseIspUser: AuthUser = {
  id: 'u1',
  email: 'admin@isp.test',
  fullName: 'ISP Admin',
  tenantId: 't1',
  tenantSlug: 'isp-one',
  tenantName: 'ISP One',
  tenantStatus: TenantStatus.ACTIVE,
  roleId: 'r1',
  roleCode: 'ISP_ADMIN',
  roleName: 'ISP Admin',
  isPlatformRole: false,
  permissions: ['TENANT_READ', 'USERS_READ'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('Security Guards', () => {
  describe('TenantStatusGuard', () => {
    it('allows active tenant users', () => {
      const reflector = { getAllAndOverride: jest.fn(() => false) } as unknown as Reflector;
      const guard = new TenantStatusGuard(reflector);
      expect(guard.canActivate(mockContext(baseIspUser))).toBe(true);
    });

    it('blocks suspended tenant users', () => {
      const reflector = { getAllAndOverride: jest.fn(() => false) } as unknown as Reflector;
      const guard = new TenantStatusGuard(reflector);
      expect(() =>
        guard.canActivate(mockContext({ ...baseIspUser, tenantStatus: TenantStatus.SUSPENDED })),
      ).toThrow(ForbiddenException);
    });

    it('allows platform super admin with null tenantId', () => {
      const reflector = { getAllAndOverride: jest.fn(() => false) } as unknown as Reflector;
      const guard = new TenantStatusGuard(reflector);
      expect(
        guard.canActivate(
          mockContext({
            ...baseIspUser,
            tenantId: null,
            tenantStatus: null,
            isPlatformRole: true,
            roleCode: 'SUPER_ADMIN',
          }),
        ),
      ).toBe(true);
    });
  });

  describe('RolesGuard', () => {
    it('blocks user without required role', () => {
      const reflector = {
        getAllAndOverride: jest.fn(() => ['SUPER_ADMIN']),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);
      expect(() => guard.canActivate(mockContext(baseIspUser))).toThrow(ForbiddenException);
    });

    it('allows user with required role', () => {
      const reflector = {
        getAllAndOverride: jest.fn(() => ['ISP_ADMIN', 'SUPER_ADMIN']),
      } as unknown as Reflector;
      const guard = new RolesGuard(reflector);
      expect(guard.canActivate(mockContext(baseIspUser))).toBe(true);
    });
  });

  describe('PermissionsGuard', () => {
    it('blocks user missing required permission', () => {
      const reflector = {
        getAllAndOverride: jest.fn(() => ['USERS_DELETE']),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      expect(() => guard.canActivate(mockContext(baseIspUser))).toThrow(ForbiddenException);
    });

    it('allows platform admin with PLATFORM_ADMIN permission', () => {
      const reflector = {
        getAllAndOverride: jest.fn(() => ['USERS_DELETE']),
      } as unknown as Reflector;
      const guard = new PermissionsGuard(reflector);
      expect(
        guard.canActivate(
          mockContext({
            ...baseIspUser,
            isPlatformRole: true,
            permissions: ['PLATFORM_ADMIN'],
          }),
        ),
      ).toBe(true);
    });
  });
});
