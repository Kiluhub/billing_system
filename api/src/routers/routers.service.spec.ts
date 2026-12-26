import { RouterProtocol, RouterStatus, TenantStatus, UserStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { RouterConnectionService } from '../router-integration/services/router-connection.service';
import { RouterOperationsService } from '../router-integration/services/router-operations.service';
import { RoutersService } from './routers.service';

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
  permissions: ['ROUTERS_READ', 'ROUTERS_WRITE'],
  status: UserStatus.ACTIVE,
  tokenVersion: 0,
};

describe('RoutersService security', () => {
  it('encrypts router credentials before persisting and uses safe projection', async () => {
    const createMock = jest.fn().mockImplementation(async ({ data, select }) => {
      expect(data.encryptedUsername).toBe('enc:admin-user');
      expect(data.encryptedPassword).toBe('enc:secret-pass');
      expect(select.encryptedUsername).toBeUndefined();
      expect(select.encryptedPassword).toBeUndefined();
      return {
        id: 'r1',
        name: data.name,
        host: data.host,
        protocol: data.protocol,
        status: RouterStatus.UNKNOWN,
      };
    });

    const prisma = {
      router: {
        findUnique: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(0),
        create: createMock,
      },
      tenantSubscription: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb) => cb(prisma)),
    };

    const crypto = { encrypt: jest.fn((v: string) => `enc:${v}`) } as unknown as CryptoService;
    const service = new RoutersService(
      prisma as unknown as PrismaService,
      crypto,
      {} as RouterConnectionService,
      {} as RouterOperationsService,
      { log: jest.fn() } as unknown as AuditService,
    );

    const created = await service.create(
      actor,
      {
        name: 'Core-1',
        host: '10.8.0.2',
        protocol: RouterProtocol.ROUTEROS_REST,
        username: 'admin-user',
        password: 'secret-pass',
      },
      {},
    );

    expect(created.name).toBe('Core-1');
    expect(crypto.encrypt).toHaveBeenCalledTimes(2);
    expect((created as Record<string, unknown>).encryptedPassword).toBeUndefined();
  });
});
