import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionType,
  DurationUnit,
  Prisma,
  RouterOperationStatus,
  RouterOperationType,
  VoucherStatus,
} from '@prisma/client';
import { randomInt } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { GenerateVouchersDto, UpdateVoucherStatusDto } from './dto/hotspot.dto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateCode(length: number, prefix = ''): string {
  let body = '';
  for (let i = 0; i < length; i++) {
    body += CODE_ALPHABET[randomInt(0, CODE_ALPHABET.length)];
  }
  return prefix ? `${prefix.toUpperCase()}-${body}` : body;
}

function durationToMikrotikUptime(value: number, unit: DurationUnit): string {
  switch (unit) {
    case DurationUnit.MINUTES:
      return `${value}m`;
    case DurationUnit.HOURS:
      return `${value}h`;
    case DurationUnit.DAYS:
      return `${value}d`;
    case DurationUnit.WEEKS:
      return `${value * 7}d`;
    case DurationUnit.MONTHS:
      return `${value * 30}d`;
  }
}

@Injectable()
export class HotspotService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) throw new ForbiddenException('Tenant context is required');
    return user.tenantId;
  }

  async listVouchers(
    actor: AuthUser,
    query: {
      page?: number;
      limit?: number;
      status?: VoucherStatus;
      batchRef?: string;
      packageId?: string;
      search?: string;
    },
  ) {
    const tenantId = this.requireTenantId(actor);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 30, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.VoucherWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.batchRef) where.batchRef = query.batchRef;
    if (query.packageId) where.packageId = query.packageId;
    if (query.search?.trim()) {
      where.code = { contains: query.search.trim(), mode: 'insensitive' };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.voucher.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          package: { select: { id: true, name: true, durationValue: true, durationUnit: true } },
          router: { select: { id: true, name: true } },
        },
      }),
      this.prisma.voucher.count({ where }),
    ]);

    return {
      items: items.map((v) => ({ ...v, priceSnapshotKes: Number(v.priceSnapshotKes) })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async listBatches(actor: AuthUser) {
    const tenantId = this.requireTenantId(actor);
    const groups = await this.prisma.voucher.groupBy({
      by: ['batchRef', 'packageId', 'status'],
      where: { tenantId, batchRef: { not: null } },
      _count: { id: true },
    });

    const batchMap = new Map<
      string,
      { batchRef: string; packageId: string; total: number; counts: Record<string, number> }
    >();

    for (const g of groups) {
      if (!g.batchRef) continue;
      const entry = batchMap.get(g.batchRef) ?? {
        batchRef: g.batchRef,
        packageId: g.packageId,
        total: 0,
        counts: {},
      };
      entry.total += g._count.id;
      entry.counts[g.status] = g._count.id;
      batchMap.set(g.batchRef, entry);
    }

    return { items: Array.from(batchMap.values()) };
  }

  async generateBatch(actor: AuthUser, dto: GenerateVouchersDto) {
    const tenantId = this.requireTenantId(actor);

    const pkg = await this.prisma.package.findFirst({
      where: { id: dto.packageId, tenantId },
    });
    if (!pkg) throw new BadRequestException('Selected package does not exist in this workspace');
    if (pkg.connectionType !== ConnectionType.HOTSPOT) {
      throw new BadRequestException('Vouchers can only be generated for HOTSPOT packages');
    }

    if (dto.routerId) {
      const router = await this.prisma.router.findFirst({
        where: { id: dto.routerId, tenantId },
      });
      if (!router) throw new BadRequestException('Selected router does not exist in this workspace');
    }

    const prefix = (dto.prefix || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
    const codeLength = dto.codeLength ?? 8;
    const batchRef = `B-${Date.now().toString(36).toUpperCase()}-${randomInt(100, 999)}`;

    const generatedCodes = new Set<string>();
    while (generatedCodes.size < dto.quantity) {
      generatedCodes.add(generateCode(codeLength, prefix));
    }

    const limitUptime = durationToMikrotikUptime(pkg.durationValue, pkg.durationUnit);
    const limitBytesTotal =
      pkg.dataAllowanceMb !== null ? (pkg.dataAllowanceMb * BigInt(1024 * 1024)).toString() : undefined;

    const createdVouchers = await this.prisma.$transaction(async (tx) => {
      const created = [];
      for (const code of generatedCodes) {
        const voucher = await tx.voucher.create({
          data: {
            tenantId,
            packageId: pkg.id,
            routerId: dto.routerId || null,
            code,
            password: code,
            batchRef,
            status: VoucherStatus.UNUSED,
            priceSnapshotKes: pkg.priceKes,
          },
        });
        created.push(voucher);

        if (dto.syncToRouter && dto.routerId) {
          await tx.routerOperation.create({
            data: {
              tenantId,
              routerId: dto.routerId,
              type: RouterOperationType.CREATE_HOTSPOT_USER,
              status: RouterOperationStatus.PENDING,
              correlationId: batchRef,
              payload: {
                voucherId: voucher.id,
                username: voucher.code,
                connectionType: ConnectionType.HOTSPOT,
                profileName: pkg.routerProfileName || undefined,
                limitUptime,
                limitBytesTotal,
                comment: `batch:${batchRef}`,
              },
              nextRetryAt: new Date(),
            },
          });
        }
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'HOTSPOT_VOUCHERS_GENERATED',
          entityType: 'VoucherBatch',
          entityId: batchRef,
          metadata: {
            quantity: created.length,
            packageId: pkg.id,
            routerId: dto.routerId || null,
            syncToRouter: Boolean(dto.syncToRouter && dto.routerId),
          },
        },
        tx,
      );

      return created;
    });

    return {
      batchRef,
      quantity: createdVouchers.length,
      queuedRouterSync: Boolean(dto.syncToRouter && dto.routerId),
      items: createdVouchers.map((v) => ({
        ...v,
        priceSnapshotKes: Number(v.priceSnapshotKes),
      })),
    };
  }

  async updateStatus(actor: AuthUser, id: string, dto: UpdateVoucherStatusDto) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.voucher.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Voucher not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.voucher.update({
        where: { id: existing.id },
        data: { status: dto.status },
      });

      if (existing.routerId && (dto.status === VoucherStatus.DISABLED || dto.status === VoucherStatus.UNUSED)) {
        await tx.routerOperation.create({
          data: {
            tenantId,
            routerId: existing.routerId,
            type:
              dto.status === VoucherStatus.DISABLED
                ? RouterOperationType.DISABLE_SUBSCRIBER
                : RouterOperationType.ENABLE_SUBSCRIBER,
            status: RouterOperationStatus.PENDING,
            payload: {
              voucherId: existing.id,
              username: existing.code,
              connectionType: ConnectionType.HOTSPOT,
            },
            nextRetryAt: new Date(),
          },
        });
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'VOUCHER_STATUS_UPDATED',
          entityType: 'Voucher',
          entityId: existing.id,
          metadata: { previousStatus: existing.status, newStatus: dto.status },
        },
        tx,
      );

      return { ...updated, priceSnapshotKes: Number(updated.priceSnapshotKes) };
    });
  }
}
