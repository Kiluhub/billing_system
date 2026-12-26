import { BadRequestException, NotFoundException } from '@nestjs/common';
import { TenantStatus, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { UsersService } from './users.service';

const actor: AuthUser = {
  id: 'admin-1',
  email: 'admin@tenant-a.test',
  fullName: 'Tenant A Admin',
  tenantId: 'tenant-a',
  tenantSlug: 'tenant-a',
  tenantName: 'Tenant A',
  tenantStatus: TenantStatus.ACTIVE,
  roleId: 'role-isp-admin',
  roleCode: 'ISP_ADMIN',
  roleName: 'ISP Administrator',
  isPlatformRole: false,
  permissions: ['USERS_READ', 'USERS_CREATE', 'USERS_UPDATE', 'USERS_DELETE'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('UsersService tenant isolation', () => {
  let service: UsersService;
  let prisma: {
    user: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      user: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
      $transaction: jest.fn(async (arg) => (Array.isArray(arg) ? Promise.all(arg) : arg(prisma))),
    };
    service = new UsersService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
    );
  });

  it('always scopes user lookups to actor tenantId', async () => {
    prisma.user.findFirst.mockResolvedValue(null);

    await expect(service.findOne(actor, 'user-from-tenant-b')).rejects.toThrow(NotFoundException);
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-from-tenant-b', tenantId: 'tenant-a' },
      }),
    );
  });

  it('prevents an admin from deactivating their own account', async () => {
    await expect(service.deactivate(actor, actor.id, {})).rejects.toThrow(BadRequestException);
  });
});
