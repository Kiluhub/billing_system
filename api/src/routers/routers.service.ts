import { createHash, randomBytes } from 'crypto';
import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RouterProtocol, RouterStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { RouterConnectionService } from '../router-integration/services/router-connection.service';
import { RouterOperationsService } from '../router-integration/services/router-operations.service';
import { CreateRouterDto } from './dto/create-router.dto';
import { UpdateRouterDto } from './dto/update-router.dto';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Explicit projection ensuring encrypted credentials are NEVER returned. */
const ROUTER_PUBLIC_SELECT = {
  id: true,
  tenantId: true,
  name: true,
  host: true,
  apiPort: true,
  restPort: true,
  protocol: true,
  useTls: true,
  vpnPeerName: true,
  routerOsVersion: true,
  routerOsMajor: true,
  boardName: true,
  serialNumber: true,
  identity: true,
  capabilities: true,
  status: true,
  lastSeenAt: true,
  lastError: true,
  isActive: true,
  portalToken: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      customers: true,
      sessions: { where: { status: 'ACTIVE' } },
      routerOperations: { where: { status: { in: ['PENDING', 'RETRYING', 'FAILED'] } } },
    },
  },
} satisfies Prisma.RouterSelect;

@Injectable()
export class RoutersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly connectionService: RouterConnectionService,
    private readonly operationsService: RouterOperationsService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('Tenant context is required for router management');
    }
    return user.tenantId;
  }

  async findAll(actor: AuthUser) {
    const tenantId = this.requireTenantId(actor);
    const items = await this.prisma.router.findMany({
      where: { tenantId },
      select: ROUTER_PUBLIC_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return { items };
  }

  async findOne(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({
      where: { id, tenantId },
      select: ROUTER_PUBLIC_SELECT,
    });
    if (!router) throw new NotFoundException('Router not found');
    return router;
  }

  async create(actor: AuthUser, dto: CreateRouterDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const name = dto.name.trim();

    const [dup, activeSub, routerCount] = await Promise.all([
      this.prisma.router.findUnique({ where: { tenantId_name: { tenantId, name } } }),
      this.prisma.tenantSubscription.findFirst({
        where: { tenantId, status: { in: ['TRIALING', 'ACTIVE'] } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.router.count({ where: { tenantId, isActive: true } }),
    ]);

    if (dup) {
      throw new ConflictException(`A router named "${name}" already exists`);
    }
    if (activeSub && routerCount >= activeSub.maxRoutersSnap) {
      throw new ForbiddenException(
        `Router limit (${activeSub.maxRoutersSnap}) reached for your current SaaS plan`,
      );
    }

    const encryptedUsername = this.cryptoService.encrypt(dto.username);
    const encryptedPassword = this.cryptoService.encrypt(dto.password);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.router.create({
        data: {
          tenantId,
          name,
          host: dto.host.trim(),
          apiPort: dto.apiPort ?? 8728,
          restPort: dto.restPort ?? 443,
          protocol: dto.protocol ?? RouterProtocol.ROUTEROS_REST,
          useTls: dto.useTls ?? true,
          vpnPeerName: dto.vpnPeerName?.trim() || null,
          encryptedUsername,
          encryptedPassword,
          status: RouterStatus.UNKNOWN,
          isActive: dto.isActive ?? true,
          portalToken: randomBytes(32).toString('hex'),
        },
        select: ROUTER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'ROUTER_CREATED',
          entityType: 'Router',
          entityId: created.id,
          metadata: {
            name: created.name,
            host: created.host,
            protocol: created.protocol,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return created;
    });
  }

  async issueAgentToken(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({
      where: { id, tenantId },
      select: { id: true, name: true },
    });
    if (!router) throw new NotFoundException('Router not found');

    const token = randomBytes(32).toString('hex');
    const agentTokenHash = createHash('sha256').update(token).digest('hex');

    await this.prisma.router.update({
      where: { id },
      data: { agentTokenHash, agentEnabled: true },
    });

    return {
      routerId: id,
      routerName: router.name,
      agentToken: token,
      apiBaseUrl: process.env.PUBLIC_API_URL || 'https://netflow-api.onrender.com/api/v1',
      warning: 'Copy this token now. It will not be displayed again.',
    };
  }

  async regeneratePortalToken(actor: AuthUser, id: string, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({
      where: { id, tenantId },
      select: { id: true, name: true },
    });
    if (!router) throw new NotFoundException('Router not found');

    const portalToken = randomBytes(32).toString('hex');

    await this.prisma.$transaction(async (tx) => {
      await tx.router.update({
        where: { id: router.id },
        data: { portalToken },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'ROUTER_PORTAL_TOKEN_ROTATED',
          entityType: 'Router',
          entityId: router.id,
          metadata: { name: router.name },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return {
      routerId: router.id,
      portalToken,
      portalPath: `/connect/${portalToken}`,
    };
  }

  async update(actor: AuthUser, id: string, dto: UpdateRouterDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.router.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Router not found');

    if (dto.name !== undefined && dto.name.trim() !== existing.name) {
      const dup = await this.prisma.router.findUnique({
        where: { tenantId_name: { tenantId, name: dto.name.trim() } },
      });
      if (dup) {
        throw new ConflictException(`A router named "${dto.name.trim()}" already exists`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.router.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.host !== undefined ? { host: dto.host.trim() } : {}),
          ...(dto.apiPort !== undefined ? { apiPort: dto.apiPort } : {}),
          ...(dto.restPort !== undefined ? { restPort: dto.restPort } : {}),
          ...(dto.protocol !== undefined ? { protocol: dto.protocol } : {}),
          ...(dto.useTls !== undefined ? { useTls: dto.useTls } : {}),
          ...(dto.vpnPeerName !== undefined ? { vpnPeerName: dto.vpnPeerName?.trim() || null } : {}),
          ...(dto.username !== undefined
            ? { encryptedUsername: this.cryptoService.encrypt(dto.username) }
            : {}),
          ...(dto.password !== undefined
            ? { encryptedPassword: this.cryptoService.encrypt(dto.password) }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        select: ROUTER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'ROUTER_UPDATED',
          entityType: 'Router',
          entityId: updated.id,
          metadata: {
            updatedFields: Object.keys(dto).filter((k) => k !== 'password' && k !== 'username'),
            credentialsRotated: Boolean(dto.username || dto.password),
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return updated;
    });
  }

  async testConnection(actor: AuthUser, id: string, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({ where: { id, tenantId } });
    if (!router) throw new NotFoundException('Router not found');

    const adapter = this.connectionService.getAdapter(router.protocol);
    const target = this.connectionService.buildTarget(router);

    try {
      const info = await adapter.testConnection(target);
      const updated = await this.prisma.router.update({
        where: { id: router.id },
        data: {
          status: RouterStatus.ONLINE,
          routerOsVersion: info.version,
          routerOsMajor: info.majorVersion,
          boardName: info.boardName ?? router.boardName,
          identity: info.identity ?? router.identity,
          capabilities: info.capabilities as unknown as Prisma.InputJsonValue,
          lastSeenAt: new Date(),
          lastError: null,
        },
        select: ROUTER_PUBLIC_SELECT,
      });

      await this.auditService.log({
        tenantId,
        actorUserId: actor.id,
        action: 'ROUTER_TEST_SUCCEEDED',
        entityType: 'Router',
        entityId: router.id,
        metadata: { version: info.version, boardName: info.boardName },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return { reachable: true, info, router: updated };
    } catch (error) {
      const errMsg = (error as Error).message || 'Router unreachable';
      const updated = await this.prisma.router.update({
        where: { id: router.id },
        data: {
          status: RouterStatus.UNREACHABLE,
          lastError: errMsg,
        },
        select: ROUTER_PUBLIC_SELECT,
      });

      await this.auditService.log({
        tenantId,
        actorUserId: actor.id,
        action: 'ROUTER_TEST_FAILED',
        entityType: 'Router',
        entityId: router.id,
        metadata: { error: errMsg },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });

      return { reachable: false, error: errMsg, router: updated };
    }
  }

  async getLiveInfo(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({ where: { id, tenantId } });
    if (!router) throw new NotFoundException('Router not found');

    const adapter = this.connectionService.getAdapter(router.protocol);
    const target = this.connectionService.buildTarget(router);
    try {
      return await adapter.getRouterInfo(target);
    } catch (error) {
      throw new BadGatewayException(
        `Unable to retrieve live router info: ${(error as Error).message}`,
      );
    }
  }

  async listOperations(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({
      where: { id, tenantId },
      select: { id: true },
    });
    if (!router) throw new NotFoundException('Router not found');

    const items = await this.prisma.routerOperation.findMany({
      where: { tenantId, routerId: id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items };
  }

  async retryOperation(actor: AuthUser, opId: string) {
    const tenantId = this.requireTenantId(actor);
    return this.operationsService.retryManual(tenantId, opId);
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.router.findFirst({
      where: { id, tenantId },
      include: { _count: { select: { customers: true } } },
    });
    if (!existing) throw new NotFoundException('Router not found');

    return this.prisma.$transaction(async (tx) => {
      if (existing._count.customers > 0) {
        await tx.router.update({
          where: { id: existing.id },
          data: { isActive: false, status: RouterStatus.DISABLED },
        });
        await this.auditService.log(
          {
            tenantId,
            actorUserId: actor.id,
            action: 'ROUTER_DISABLED',
            entityType: 'Router',
            entityId: existing.id,
            metadata: { reason: 'HAS_ASSIGNED_CUSTOMERS', customers: existing._count.customers },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          tx,
        );
        return { message: 'Router has assigned customers and has been disabled instead of deleted.' };
      }

      await tx.router.delete({ where: { id: existing.id } });
      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'ROUTER_DELETED',
          entityType: 'Router',
          entityId: existing.id,
          metadata: { name: existing.name },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return { message: 'Router deleted successfully.' };
    });
  }
}
