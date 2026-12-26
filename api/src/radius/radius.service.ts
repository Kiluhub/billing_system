import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectionType,
  CustomerStatus,
  SessionStatus,
  VoucherStatus,
} from '@prisma/client';
import { timingSafeEqual } from 'crypto';
import { CryptoService } from '../common/crypto/crypto.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import {
  RadiusAccountingDto,
  RadiusAccountingStatus,
  RadiusAuthCheckDto,
} from './dto/radius.dto';

@Injectable()
export class RadiusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly configService: ConfigService,
  ) {}

  verifyRadiusApiKey(providedKey?: string) {
    const expected = this.configService.get<string>('RADIUS_API_KEY');
    if (!expected || expected.length < 16) {
      throw new ServiceUnavailableException(
        'RADIUS integration key (RADIUS_API_KEY) is not configured on the server.',
      );
    }
    if (!providedKey) {
      throw new UnauthorizedException('Missing x-radius-api-key header');
    }
    const a = Buffer.from(providedKey, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid RADIUS API key');
    }
  }

  async listNasEntries(actor: AuthUser) {
    if (!actor.tenantId) throw new ForbiddenException('Tenant context required');
    const routers = await this.prisma.router.findMany({
      where: { tenantId: actor.tenantId, isActive: true },
      select: {
        id: true,
        name: true,
        host: true,
        vpnPeerName: true,
        status: true,
        routerOsVersion: true,
      },
      orderBy: { name: 'asc' },
    });

    return {
      items: routers.map((r) => ({
        id: r.id,
        nasName: r.host,
        shortName: r.name,
        type: 'mikrotik',
        vpnPeerName: r.vpnPeerName,
        status: r.status,
        routerOsVersion: r.routerOsVersion,
      })),
    };
  }

  async checkAuth(dto: RadiusAuthCheckDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug.trim().toLowerCase() },
      select: { id: true, status: true },
    });
    if (!tenant || tenant.status !== 'ACTIVE') {
      return { accept: false, reason: 'TENANT_INACTIVE' };
    }

    // 1. Check customer subscriber
    const customer = await this.prisma.customer.findUnique({
      where: { tenantId_username: { tenantId: tenant.id, username: dto.username } },
      include: { package: true },
    });

    if (customer) {
      if (customer.status !== CustomerStatus.ACTIVE) {
        return { accept: false, reason: `CUSTOMER_${customer.status}` };
      }
      if (!customer.encryptedPassword) {
        return { accept: false, reason: 'NO_PASSWORD_SET' };
      }
      const storedPassword = this.cryptoService.decrypt(customer.encryptedPassword);
      const match =
        storedPassword.length === dto.password.length &&
        timingSafeEqual(Buffer.from(storedPassword), Buffer.from(dto.password));

      if (!match) {
        return { accept: false, reason: 'INVALID_CREDENTIALS' };
      }

      const rateLimit = customer.package
        ? `${customer.package.uploadSpeedKbps}k/${customer.package.downloadSpeedKbps}k`
        : undefined;

      return {
        accept: true,
        subscriberType: 'CUSTOMER',
        connectionType: customer.connectionType,
        attributes: {
          ...(rateLimit ? { 'Mikrotik-Rate-Limit': rateLimit } : {}),
        },
      };
    }

    // 2. Fallback: check hotspot voucher
    const voucher = await this.prisma.voucher.findUnique({
      where: { tenantId_code: { tenantId: tenant.id, code: dto.username } },
      include: { package: true },
    });

    if (voucher) {
      if (voucher.status !== VoucherStatus.UNUSED && voucher.status !== VoucherStatus.ACTIVE) {
        return { accept: false, reason: `VOUCHER_${voucher.status}` };
      }
      if (voucher.expiresAt && voucher.expiresAt < new Date()) {
        return { accept: false, reason: 'VOUCHER_EXPIRED' };
      }
      const match =
        voucher.password.length === dto.password.length &&
        timingSafeEqual(Buffer.from(voucher.password), Buffer.from(dto.password));
      if (!match) {
        return { accept: false, reason: 'INVALID_CREDENTIALS' };
      }

      const rateLimit = `${voucher.package.uploadSpeedKbps}k/${voucher.package.downloadSpeedKbps}k`;
      return {
        accept: true,
        subscriberType: 'VOUCHER',
        connectionType: ConnectionType.HOTSPOT,
        attributes: {
          'Mikrotik-Rate-Limit': rateLimit,
        },
      };
    }

    return { accept: false, reason: 'USER_NOT_FOUND' };
  }

  async recordAccounting(dto: RadiusAccountingDto) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { slug: dto.tenantSlug.trim().toLowerCase() },
      select: { id: true },
    });
    if (!tenant) {
      return { recorded: false, reason: 'TENANT_NOT_FOUND' };
    }

    const router = await this.prisma.router.findFirst({
      where: { tenantId: tenant.id, host: dto.nasIpAddress },
      select: { id: true },
    });
    if (!router) {
      return { recorded: false, reason: 'NAS_NOT_REGISTERED' };
    }

    const customer = await this.prisma.customer.findUnique({
      where: { tenantId_username: { tenantId: tenant.id, username: dto.username } },
      select: { id: true, connectionType: true },
    });

    const bytesIn = BigInt(Math.max(0, Math.floor(dto.inputOctets || 0)));
    const bytesOut = BigInt(Math.max(0, Math.floor(dto.outputOctets || 0)));

    if (dto.statusType === RadiusAccountingStatus.START) {
      await this.prisma.session.create({
        data: {
          tenantId: tenant.id,
          routerId: router.id,
          customerId: customer?.id ?? null,
          username: dto.username,
          connectionType: customer?.connectionType ?? ConnectionType.HOTSPOT,
          ipAddress: dto.framedIpAddress ?? null,
          macAddress: dto.callingStationId ?? null,
          nasPort: dto.nasPortId ?? null,
          bytesIn,
          bytesOut,
          status: SessionStatus.ACTIVE,
        },
      });
      return { recorded: true, action: 'SESSION_STARTED' };
    }

    const active = await this.prisma.session.findFirst({
      where: {
        tenantId: tenant.id,
        routerId: router.id,
        username: dto.username,
        status: SessionStatus.ACTIVE,
      },
      orderBy: { startedAt: 'desc' },
    });

    if (dto.statusType === RadiusAccountingStatus.STOP) {
      if (active) {
        await this.prisma.session.update({
          where: { id: active.id },
          data: {
            bytesIn,
            bytesOut,
            status: SessionStatus.CLOSED,
            endedAt: new Date(),
          },
        });
      }
      return { recorded: true, action: 'SESSION_STOPPED' };
    }

    if (active) {
      await this.prisma.session.update({
        where: { id: active.id },
        data: {
          bytesIn,
          bytesOut,
          ipAddress: dto.framedIpAddress ?? active.ipAddress,
        },
      });
    }
    return { recorded: true, action: 'SESSION_UPDATED' };
  }
}
