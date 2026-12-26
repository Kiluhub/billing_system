import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { TenantStatus, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { PrismaService } from '../database/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const accessSecret = 'test-access-secret-1234567890-abcdef';
  const refreshSecret = 'test-refresh-secret-0987654321-fedcba';

  let service: AuthService;
  let prisma: {
    tenant: { findUnique: jest.Mock; create: jest.Mock };
    user: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    role: { findFirst: jest.Mock };
    saaSPlan: { findFirst: jest.Mock };
    tenantSubscription: { create: jest.Mock };
    refreshToken: { create: jest.Mock; findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
    $transaction: jest.Mock;
  };
  let jwtService: JwtService;
  let cryptoService: CryptoService;
  let auditService: { log: jest.Mock };

  beforeEach(() => {
    prisma = {
      tenant: { findUnique: jest.fn(), create: jest.fn() },
      user: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
      role: { findFirst: jest.fn() },
      saaSPlan: { findFirst: jest.fn() },
      tenantSubscription: { create: jest.fn() },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };

    const configValues: Record<string, string> = {
      JWT_ACCESS_SECRET: accessSecret,
      JWT_REFRESH_SECRET: refreshSecret,
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
      ENCRYPTION_KEY: 'b'.repeat(64),
    };
    const configService = {
      get: jest.fn((key: string) => configValues[key]),
    } as unknown as ConfigService;

    jwtService = new JwtService();
    cryptoService = new CryptoService(configService);
    auditService = { log: jest.fn() };

    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService,
      configService,
      cryptoService,
      auditService as unknown as AuditService,
    );
  });

  it('registers an ISP tenant, admin user, trial subscription, and issues tokens', async () => {
    prisma.tenant.findUnique.mockResolvedValue(null);
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.role.findFirst.mockResolvedValue({
      id: 'role-isp-admin',
      code: 'ISP_ADMIN',
      name: 'ISP Administrator',
      isPlatformRole: false,
      rolePermissions: [{ permission: { code: 'TENANT_READ' } }],
    });
    prisma.saaSPlan.findFirst.mockResolvedValue({
      id: 'plan-starter',
      name: 'Starter',
      priceMonthlyKes: 2500,
      maxRouters: 3,
      maxCustomers: 300,
      maxStaff: 3,
    });
    prisma.tenant.create.mockResolvedValue({
      id: 'tenant-1',
      name: 'Safari Fiber',
      slug: 'safari-fiber',
      status: TenantStatus.ACTIVE,
    });
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Jane Doe',
      email: 'admin@safari.test',
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
    });

    const result = await service.registerIsp(
      {
        businessName: 'Safari Fiber',
        contactEmail: 'admin@safari.test',
        adminName: 'Jane Doe',
        password: 'StrongPassword1',
      },
      { ipAddress: '127.0.0.1' },
    );

    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(result.user.tenant?.slug).toBe('safari-fiber');
    expect(prisma.tenantSubscription.create).toHaveBeenCalledTimes(1);
    expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TENANT_REGISTERED', tenantId: 'tenant-1' }),
      expect.anything(),
    );
  });

  it('rejects duplicate ISP slug on registration', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ id: 'existing' });
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.role.findFirst.mockResolvedValue({ id: 'r1', rolePermissions: [] });
    prisma.saaSPlan.findFirst.mockResolvedValue(null);

    await expect(
      service.registerIsp(
        {
          businessName: 'Existing ISP',
          slug: 'existing-isp',
          contactEmail: 'new@isp.test',
          adminName: 'Admin',
          password: 'StrongPassword1',
        },
        {},
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks login for suspended tenant', async () => {
    const passwordHash = await bcrypt.hash('CorrectPass1', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-1',
      fullName: 'Admin',
      email: 'admin@suspended.test',
      passwordHash,
      status: UserStatus.ACTIVE,
      tokenVersion: 0,
      tenant: { id: 'tenant-1', name: 'Suspended ISP', slug: 'susp', status: TenantStatus.SUSPENDED },
      role: { code: 'ISP_ADMIN', name: 'ISP Admin', isPlatformRole: false, rolePermissions: [] },
    });

    await expect(
      service.login({ email: 'admin@suspended.test', password: 'CorrectPass1' }, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('detects refresh token reuse and revokes all active tokens', async () => {
    const refreshToken = await jwtService.signAsync(
      { sub: 'user-1', jti: 'jti-123', tokenVersion: 0, type: 'refresh' },
      { secret: refreshSecret, expiresIn: '7d' },
    );

    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      jti: 'jti-123',
      revokedAt: new Date(), // already revoked -> replay attack!
      expiresAt: new Date(Date.now() + 100000),
      user: {
        id: 'user-1',
        tenantId: 'tenant-1',
        status: UserStatus.ACTIVE,
        tokenVersion: 0,
        tenant: { id: 'tenant-1', status: TenantStatus.ACTIVE },
        role: { code: 'ISP_ADMIN' },
      },
    });

    await expect(service.refresh(refreshToken, {})).rejects.toThrow(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(auditService.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_REFRESH_REUSE_DETECTED' }),
    );
  });
});
