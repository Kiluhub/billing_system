import { NotFoundException } from '@nestjs/common';
import { ConnectionType, DurationUnit, Prisma, TenantStatus, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { PackagesService, serializePackage } from './packages.service';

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
  permissions: ['PACKAGES_READ', 'PACKAGES_WRITE'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('PackagesService', () => {
  it('serializes BigInt data allowance safely and marks unlimited data', () => {
    const unlimited = serializePackage({
      id: 'p1',
      tenantId: 'tenant-1',
      name: 'Home 5M',
      description: null,
      priceKes: new Prisma.Decimal(2000),
      durationValue: 1,
      durationUnit: DurationUnit.MONTHS,
      downloadSpeedKbps: 5120,
      uploadSpeedKbps: 2048,
      dataAllowanceMb: null,
      connectionType: ConnectionType.PPPOE,
      routerProfileName: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(unlimited.isUnlimitedData).toBe(true);
    expect(unlimited.dataAllowanceMb).toBeNull();
    expect(unlimited.priceKes).toBe(2000);

    const capped = serializePackage({
      id: 'p2',
      tenantId: 'tenant-1',
      name: 'Daily 5GB',
      description: null,
      priceKes: new Prisma.Decimal(100),
      durationValue: 24,
      durationUnit: DurationUnit.HOURS,
      downloadSpeedKbps: 10240,
      uploadSpeedKbps: 5120,
      dataAllowanceMb: BigInt(5120),
      connectionType: ConnectionType.HOTSPOT,
      routerProfileName: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect(capped.isUnlimitedData).toBe(false);
    expect(capped.dataAllowanceMb).toBe('5120');
  });

  it('deactivates instead of deleting a package that has references', async () => {
    const update = jest.fn();
    const del = jest.fn();
    const prisma = {
      package: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p1',
          tenantId: 'tenant-1',
          name: 'In Use',
          _count: { customers: 2, subscriptions: 0, vouchers: 0 },
        }),
        update,
        delete: del,
      },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };
    const service = new PackagesService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
    );

    const res = await service.remove(actor, 'p1', {});
    expect(update).toHaveBeenCalledWith({ where: { id: 'p1' }, data: { isActive: false } });
    expect(del).not.toHaveBeenCalled();
    expect(res.message).toMatch(/deactivated/i);
  });

  it('rejects cross-tenant package lookup', async () => {
    const prisma = { package: { findFirst: jest.fn().mockResolvedValue(null) } };
    const service = new PackagesService(
      prisma as unknown as PrismaService,
      { log: jest.fn() } as unknown as AuditService,
    );

    await expect(service.findOne(actor, 'other-tenant-pkg')).rejects.toThrow(NotFoundException);
    expect(prisma.package.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'other-tenant-pkg', tenantId: 'tenant-1' } }),
    );
  });
});
