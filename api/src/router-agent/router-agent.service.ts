import { createHash } from 'crypto';
import { Injectable, UnauthorizedException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class RouterAgentService {
  constructor(private readonly prisma: PrismaService) {}

  private async authenticate(routerId: string, authorization?: string) {
    const token = authorization?.replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new UnauthorizedException('Router agent token required');

    const hash = createHash('sha256').update(token).digest('hex');
    const router = await this.prisma.router.findFirst({
      where: { id: routerId, agentTokenHash: hash, agentEnabled: true, isActive: true },
      select: { id: true, tenantId: true },
    });
    if (!router) throw new UnauthorizedException('Invalid router agent credentials');
    return router;
  }

  async heartbeat(routerId: string, authorization?: string, version?: string) {
    const router = await this.authenticate(routerId, authorization);
    await this.prisma.router.update({
      where: { id: router.id },
      data: {
        status: 'ONLINE',
        lastSeenAt: new Date(),
        agentLastSeenAt: new Date(),
        ...(version ? { agentVersion: version.slice(0, 40) } : {}),
        lastError: null,
      },
    });
    return { accepted: true, serverTime: new Date().toISOString() };
  }

  async claimOperations(routerId: string, authorization?: string) {
    const router = await this.authenticate(routerId, authorization);
    const now = new Date();

    const candidates = await this.prisma.routerOperation.findMany({
      where: {
        routerId: router.id,
        tenantId: router.tenantId,
        status: { in: ['PENDING', 'RETRYING'] },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
      },
      orderBy: { createdAt: 'asc' },
      take: 5,
    });

    const operations = [];
    for (const op of candidates) {
      const claimed = await this.prisma.routerOperation.updateMany({
        where: {
          id: op.id,
          routerId: router.id,
          status: { in: ['PENDING', 'RETRYING'] },
        },
        data: { status: 'PROCESSING', attempts: { increment: 1 } },
      });
      if (claimed.count === 1) {
        operations.push({ id: op.id, type: op.type, payload: op.payload });
      }
    }
    return { operations };
  }

  async acknowledge(
    routerId: string,
    opId: string,
    authorization?: string,
    body?: { success?: boolean; error?: string },
  ) {
    const router = await this.authenticate(routerId, authorization);
    const operation = await this.prisma.routerOperation.findFirst({
      where: { id: opId, routerId: router.id, tenantId: router.tenantId, status: 'PROCESSING' },
      select: { id: true, attempts: true, maxAttempts: true },
    });
    if (!operation) throw new NotFoundException('Active router operation not found');

    const success = body?.success === true;
    const retry = !success && operation.attempts < operation.maxAttempts;

    await this.prisma.routerOperation.update({
      where: { id: operation.id },
      data: {
        status: success ? 'COMPLETED' : retry ? 'RETRYING' : 'FAILED',
        completedAt: success ? new Date() : null,
        nextRetryAt: retry ? new Date(Date.now() + 60_000) : null,
        lastError: success ? null : String(body?.error || 'Router operation failed').slice(0, 500),
      },
    });
    return { accepted: true, status: success ? 'COMPLETED' : retry ? 'RETRYING' : 'FAILED' };
  }
}
