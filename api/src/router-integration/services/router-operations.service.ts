import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import {
  ConnectionType,
  Prisma,
  RouterOperation,
  RouterOperationStatus,
  RouterOperationType,
  RouterStatus,
} from '@prisma/client';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../database/prisma.service';
import { RouterConnectionService } from './router-connection.service';

const BACKOFF_MINUTES = [1, 2, 5, 15, 30];

@Injectable()
export class RouterOperationsService {
  private readonly logger = new Logger(RouterOperationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly connectionService: RouterConnectionService,
  ) {}

  async enqueue(params: {
    tenantId: string;
    routerId: string;
    type: RouterOperationType;
    payload: Record<string, unknown>;
    correlationId?: string;
    maxAttempts?: number;
  }) {
    return this.prisma.routerOperation.create({
      data: {
        tenantId: params.tenantId,
        routerId: params.routerId,
        type: params.type,
        status: RouterOperationStatus.PENDING,
        payload: params.payload as Prisma.InputJsonValue,
        correlationId: params.correlationId ?? null,
        maxAttempts: params.maxAttempts ?? 5,
        nextRetryAt: new Date(),
      },
    });
  }

  async executeOperation(op: RouterOperation): Promise<RouterOperation> {
    const router = await this.prisma.router.findUnique({ where: { id: op.routerId } });
    if (!router || !router.isActive) {
      return this.prisma.routerOperation.update({
        where: { id: op.id },
        data: {
          status: RouterOperationStatus.FAILED,
          attempts: { increment: 1 },
          lastError: 'Router is missing or disabled',
          nextRetryAt: null,
        },
      });
    }

    if (router.agentEnabled) {
      throw new BadRequestException(
        'This router uses agent transport; operations must be executed by its connected agent.',
      );
    }

    await this.prisma.routerOperation.update({
      where: { id: op.id },
      data: { status: RouterOperationStatus.PROCESSING, attempts: { increment: 1 } },
    });

    const adapter = this.connectionService.getAdapter(router.protocol);
    const target = this.connectionService.buildTarget(router);
    const payload = (op.payload || {}) as Record<string, unknown>;

    try {
      const username = String(payload.username || '');
      const connectionType =
        (payload.connectionType as ConnectionType) || ConnectionType.HOTSPOT;

      switch (op.type) {
        case RouterOperationType.CREATE_HOTSPOT_USER: {
          const password = await this.resolvePassword(payload, op.tenantId);
          await adapter.createHotspotUser(target, {
            username,
            password,
            profile: payload.profileName ? String(payload.profileName) : undefined,
            limitUptime: payload.limitUptime ? String(payload.limitUptime) : undefined,
            limitBytesTotal: payload.limitBytesTotal ? String(payload.limitBytesTotal) : undefined,
            disabled: Boolean(payload.disabled),
            comment: payload.comment ? String(payload.comment) : undefined,
          });
          break;
        }
        case RouterOperationType.UPDATE_HOTSPOT_USER: {
          await adapter.updateHotspotUser(target, username, {
            profile: payload.profileName ? String(payload.profileName) : undefined,
            disabled: payload.disabled !== undefined ? Boolean(payload.disabled) : undefined,
          });
          break;
        }
        case RouterOperationType.DELETE_HOTSPOT_USER: {
          await adapter.deleteHotspotUser(target, username);
          break;
        }
        case RouterOperationType.CREATE_PPPOE_SECRET: {
          const password = await this.resolvePassword(payload, op.tenantId);
          await adapter.createPppoeSecret(target, {
            username,
            password,
            profile: payload.profileName ? String(payload.profileName) : undefined,
            disabled: Boolean(payload.disabled),
            comment: payload.comment ? String(payload.comment) : undefined,
          });
          break;
        }
        case RouterOperationType.UPDATE_PPPOE_SECRET: {
          await adapter.updatePppoeSecret(target, username, {
            profile: payload.profileName ? String(payload.profileName) : undefined,
            disabled: payload.disabled !== undefined ? Boolean(payload.disabled) : undefined,
          });
          break;
        }
        case RouterOperationType.DELETE_PPPOE_SECRET: {
          await adapter.deletePppoeSecret(target, username);
          break;
        }
        case RouterOperationType.ENABLE_SUBSCRIBER: {
          await adapter.setSubscriberEnabled(target, connectionType, username, true);
          break;
        }
        case RouterOperationType.DISABLE_SUBSCRIBER: {
          await adapter.setSubscriberEnabled(target, connectionType, username, false);
          break;
        }
        case RouterOperationType.DISCONNECT_SESSION: {
          await adapter.disconnectSession(target, connectionType, username);
          break;
        }
        case RouterOperationType.APPLY_PROFILE: {
          const profileName = payload.profileName ? String(payload.profileName) : undefined;
          if (connectionType === ConnectionType.PPPOE) {
            await adapter.updatePppoeSecret(target, username, { profile: profileName });
          } else {
            await adapter.updateHotspotUser(target, username, { profile: profileName });
          }
          break;
        }
        case RouterOperationType.SYNC_STATE: {
          await adapter.getRouterInfo(target);
          break;
        }
      }

      await this.prisma.router.update({
        where: { id: router.id },
        data: { status: RouterStatus.ONLINE, lastSeenAt: new Date(), lastError: null },
      });

      return this.prisma.routerOperation.update({
        where: { id: op.id },
        data: {
          status: RouterOperationStatus.COMPLETED,
          lastError: null,
          nextRetryAt: null,
          completedAt: new Date(),
        },
      });
    } catch (error) {
      const errMsg = (error as Error).message || 'Unknown router operation error';
      const nextAttempts = op.attempts + 1;
      const exhausted = nextAttempts >= op.maxAttempts;
      const delayMins =
        BACKOFF_MINUTES[Math.min(nextAttempts - 1, BACKOFF_MINUTES.length - 1)] || 30;
      const nextRetryAt = exhausted ? null : new Date(Date.now() + delayMins * 60 * 1000);

      await this.prisma.router.update({
        where: { id: router.id },
        data: { status: RouterStatus.UNREACHABLE, lastError: errMsg },
      });

      this.logger.warn(
        `RouterOperation ${op.id} (${op.type}) failed (attempt ${nextAttempts}/${op.maxAttempts}): ${errMsg}`,
      );

      return this.prisma.routerOperation.update({
        where: { id: op.id },
        data: {
          status: exhausted ? RouterOperationStatus.FAILED : RouterOperationStatus.RETRYING,
          lastError: errMsg,
          nextRetryAt,
        },
      });
    }
  }

  private async resolvePassword(
    payload: Record<string, unknown>,
    tenantId: string,
  ): Promise<string> {
    if (typeof payload.voucherId === 'string') {
      const voucher = await this.prisma.voucher.findFirst({
        where: { id: payload.voucherId, tenantId },
        select: { password: true },
      });
      if (voucher?.password) return voucher.password;
    }

    if (typeof payload.customerId === 'string') {
      const customer = await this.prisma.customer.findFirst({
        where: { id: payload.customerId, tenantId },
        select: { encryptedPassword: true },
      });
      if (customer?.encryptedPassword) {
        return this.cryptoService.decrypt(customer.encryptedPassword);
      }
    }

    throw new Error('Missing encrypted subscriber or voucher credential for provisioning');
  }

  async processPendingOperations(limit = 20): Promise<{ processed: number }> {
    const due = await this.prisma.routerOperation.findMany({
      where: {
        router: { is: { agentEnabled: false } },
        status: { in: [RouterOperationStatus.PENDING, RouterOperationStatus.RETRYING] },
        OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: new Date() } }],
      },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });

    for (const op of due) {
      await this.executeOperation(op);
    }

    return { processed: due.length };
  }

  async retryManual(tenantId: string, opId: string) {
    const op = await this.prisma.routerOperation.findFirst({
      where: { id: opId, tenantId },
    });
    if (!op) throw new NotFoundException('Router operation not found');

    const reset = await this.prisma.routerOperation.update({
      where: { id: op.id },
      data: {
        status: RouterOperationStatus.PENDING,
        nextRetryAt: new Date(),
      },
    });
    return this.executeOperation(reset);
  }
}
