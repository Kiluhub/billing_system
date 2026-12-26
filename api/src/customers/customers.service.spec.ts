import { BadRequestException } from '@nestjs/common';
import { ConnectionType, TenantStatus, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { CustomersService } from './customers.service';

const actor: AuthUser = {
  id: 'u1',
  email: 'admin@isp.test',
  fullName: 'ISP Admin',
  tenantId: 'tenant-a',
  tenantSlug: 'tenant-a',
  tenantName: 'Tenant A',
  tenantStatus: TenantStatus.ACTIVE,
  roleId: 'r1',
  roleCode: 'ISP_ADMIN',
  roleName: 'ISP Admin',
  isPlatformRole: false,
  permissions: ['CUSTOMERS_READ', 'CUSTOMERS_WRITE'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('CustomersService tenant safety', () => {
  it('blocks assigning a router belonging to another tenant', async () => {
    const prisma = {
      customer: { findUnique: jest.fn().mockResolvedValue(null), count: jest.fn().mockResolvedValue(0) },
      tenantSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
      router: { findFirst: jest.fn().mockResolvedValue(null) },
      package: { findFirst: jest.fn() },
    };
    const crypto = { encrypt: jest.fn((v) => `enc:${v}`) } as unknown as CryptoService;
    const service = new CustomersService(
      prisma as unknown as PrismaService,
      crypto,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.create(
        actor,
        {
          fullName: 'John Doe',
          phone: '+254712000111',
          username: 'johndoe',
          connectionType: ConnectionType.PPPOE,
          routerId: 'router-from-tenant-b',
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.router.findFirst).toHaveBeenCalledWith({
      where: { id: 'router-from-tenant-b', tenantId: 'tenant-a' },
    });
  });
});
