import { BadRequestException } from '@nestjs/common';
import { ConnectionType, Prisma, TenantStatus, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { HotspotService } from './hotspot.service';

const actor: AuthUser = {
  id: 'u1',
  email: 'admin@isp.test',
  fullName: 'ISP Admin',
  tenantId: 'tenant-1',
  tenantSlug: 'isp-1',
  tenantName: 'ISP 1',
  tenantStatus: TenantStatus.ACTIVE,
  roleId: 'r1',
  roleCode: 'ISP_ADMIN',
  roleName: 'ISP Admin',
  isPlatformRole: false,
  permissions: ['CUSTOMERS_READ', 'CUSTOMERS_WRITE'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('HotspotService', () => {
  it('rejects generating hotspot vouchers for a PPPOE package', async () => {
    const prisma = {
      package: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'pkg-pppoe',
          connectionType: ConnectionType.PPPOE,
          priceKes: new Prisma.Decimal(1500),
        }),
      },
    };
    const service = new HotspotService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(
      service.generateBatch(actor, { packageId: 'pkg-pppoe', quantity: 5 }),
    ).rejects.toThrow(BadRequestException);
  });
});
