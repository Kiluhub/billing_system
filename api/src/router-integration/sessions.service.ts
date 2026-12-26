import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionType,
  Prisma,
  RouterOperationType,
  RouterStatus,
  SessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { RouterConnectionService } from './services/router-connection.service';
import { RouterOperationsService } from './services/router-operations.service';

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly connectionService: RouterConnectionService,
    private readonly operationsService: RouterOperationsService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('Tenant context is required');
    }
    return user.tenantId;
  }

  async list(
    actor: AuthUser,
    query: {
      page?: number;
      limit?: number;
      routerId?: string;
      connectionType?: ConnectionType;
      status?: SessionStatus;
      search?: string;
    },
  ) {
    const tenantId = this.requireTenantId(actor);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 30, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.SessionWhereInput = { tenantId };
    if (query.routerId) where.routerId = query.routerId;
    if (query.connectionType) where.connectionType = query.connectionType;
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { username: { contains: s, mode: 'insensitive' } },
        { ipAddress: { contains: s, mode: 'insensitive' } },
        { macAddress: { contains: s, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.session.findMany({
        where,
        orderBy: [{ status: 'asc' }, { startedAt: 'desc' }],
        skip,
        take: limit,
        include: {
          router: { select: { id: true, name: true, status: true } },
          customer: { select: { id: true, fullName: true, phone: true } },
        },
      }),
      this.prisma.session.count({ where }),
    ]);

    return {
      items: items.map((s) => ({
        ...s,
        bytesIn: s.bytesIn.toString(),
        bytesOut: s.bytesOut.toString(),
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async syncFromRouter(actor: AuthUser, routerId: string) {
    const tenantId = this.requireTenantId(actor);
    const router = await this.prisma.router.findFirst({ where: { id: routerId, tenantId } });
    if (!router) throw new NotFoundException('Router not found');

    const adapter = this.connectionService.getAdapter(router.protocol);
    const target = this.connectionService.buildTarget(router);

    let liveSessions;
    try {
      liveSessions = await adapter.getActiveSessions(target);
    } catch (error) {
      await this.prisma.router.update({
        where: { id: router.id },
        data: { status: RouterStatus.UNREACHABLE, lastError: (error as Error).message },
      });
      throw new BadGatewayException(
        `Failed to fetch live sessions from router: ${(error as Error).message}`,
      );
    }

    const activeUsernames = new Set(liveSessions.map((s) => `${s.connectionType}:${s.username}`));

    await this.prisma.$transaction(async (tx) => {
      await tx.router.update({
        where: { id: router.id },
        data: { status: RouterStatus.ONLINE, lastSeenAt: new Date(), lastError: null },
      });

      const dbActive = await tx.session.findMany({
        where: { tenantId, routerId: router.id, status: SessionStatus.ACTIVE },
      });

      // Mark sessions no longer present on the router as CLOSED
      const toClose = dbActive
        .filter((s) => !activeUsernames.has(`${s.connectionType}:${s.username}`))
        .map((s) => s.id);
      if (toClose.length > 0) {
        await tx.session.updateMany({
          where: { id: { in: toClose } },
          data: { status: SessionStatus.CLOSED, endedAt: new Date() },
        });
      }

      // Upsert active live sessions
      for (const live of liveSessions) {
        const customer = await tx.customer.findUnique({
          where: { tenantId_username: { tenantId, username: live.username } },
          select: { id: true },
        });

        const existing = dbActive.find(
          (s) => s.connectionType === live.connectionType && s.username === live.username,
        );

        if (existing) {
          await tx.session.update({
            where: { id: existing.id },
            data: {
              ipAddress: live.ipAddress ?? existing.ipAddress,
              macAddress: live.macAddress ?? existing.macAddress,
              bytesIn: live.bytesIn,
              bytesOut: live.bytesOut,
              customerId: customer?.id ?? existing.customerId,
            },
          });
        } else {
          await tx.session.create({
            data: {
              tenantId,
              routerId: router.id,
              customerId: customer?.id ?? null,
              username: live.username,
              connectionType: live.connectionType,
              ipAddress: live.ipAddress ?? null,
              macAddress: live.macAddress ?? null,
              nasPort: live.routerSessionId ?? null,
              bytesIn: live.bytesIn,
              bytesOut: live.bytesOut,
              status: SessionStatus.ACTIVE,
            },
          });
        }
      }
    });

    await this.auditService.log({
      tenantId,
      actorUserId: actor.id,
      action: 'ROUTER_SESSIONS_SYNCED',
      entityType: 'Router',
      entityId: router.id,
      metadata: { activeCount: liveSessions.length },
    });

    return { syncedActiveSessions: liveSessions.length };
  }

  async disconnect(actor: AuthUser, sessionId: string) {
    const tenantId = this.requireTenantId(actor);
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, tenantId },
      include: { router: true },
    });
    if (!session) throw new NotFoundException('Session not found');

    let disconnectedLive = false;
    let queued = false;

    try {
      const adapter = this.connectionService.getAdapter(session.router.protocol);
      const target = this.connectionService.buildTarget(session.router);
      const count = await adapter.disconnectSession(
        target,
        session.connectionType,
        session.username,
      );
      disconnectedLive = count >= 0;
    } catch {
      await this.operationsService.enqueue({
        tenantId,
        routerId: session.routerId,
        type: RouterOperationType.DISCONNECT_SESSION,
        payload: {
          username: session.username,
          connectionType: session.connectionType,
          sessionId: session.id,
        },
      });
      queued = true;
    }

    await this.prisma.session.update({
      where: { id: session.id },
      data: { status: SessionStatus.DISCONNECTED, endedAt: new Date() },
    });

    await this.auditService.log({
      tenantId,
      actorUserId: actor.id,
      action: 'SESSION_DISCONNECTED',
      entityType: 'Session',
      entityId: session.id,
      metadata: { username: session.username, disconnectedLive, queued },
    });

    return {
      message: queued
        ? 'Router unreachable — disconnect queued for retry and session marked disconnected.'
        : 'Session disconnected successfully.',
      disconnectedLive,
      queued,
    };
  }
}
