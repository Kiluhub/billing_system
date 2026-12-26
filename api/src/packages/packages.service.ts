import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Package, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { CreatePackageDto } from './dto/create-package.dto';
import { QueryPackagesDto } from './dto/query-packages.dto';
import { UpdatePackageDto } from './dto/update-package.dto';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

export function serializePackage(pkg: Package & { _count?: { customers?: number; subscriptions?: number; vouchers?: number } }) {
  return {
    id: pkg.id,
    tenantId: pkg.tenantId,
    name: pkg.name,
    description: pkg.description,
    priceKes: Number(pkg.priceKes),
    durationValue: pkg.durationValue,
    durationUnit: pkg.durationUnit,
    downloadSpeedKbps: pkg.downloadSpeedKbps,
    uploadSpeedKbps: pkg.uploadSpeedKbps,
    dataAllowanceMb: pkg.dataAllowanceMb !== null ? pkg.dataAllowanceMb.toString() : null,
    isUnlimitedData: pkg.dataAllowanceMb === null,
    connectionType: pkg.connectionType,
    routerProfileName: pkg.routerProfileName,
    isActive: pkg.isActive,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
    ...(pkg._count ? { counts: pkg._count } : {}),
  };
}

@Injectable()
export class PackagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('Tenant context is required for package management');
    }
    return user.tenantId;
  }

  async findAll(actor: AuthUser, query: QueryPackagesDto) {
    const tenantId = this.requireTenantId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.PackageWhereInput = { tenantId };
    if (query.connectionType) where.connectionType = query.connectionType;
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { description: { contains: s, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.package.findMany({
        where,
        orderBy: [{ connectionType: 'asc' }, { priceKes: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
        include: {
          _count: {
            select: { customers: true, subscriptions: true, vouchers: true },
          },
        },
      }),
      this.prisma.package.count({ where }),
    ]);

    return {
      items: items.map(serializePackage),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findAvailableForPortal(actor: AuthUser) {
    const tenantId = this.requireTenantId(actor);
    const items = await this.prisma.package.findMany({
      where: { tenantId, isActive: true },
      orderBy: [{ connectionType: 'asc' }, { priceKes: 'asc' }],
    });
    return { items: items.map(serializePackage) };
  }

  async findOne(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const pkg = await this.prisma.package.findFirst({
      where: { id, tenantId },
      include: {
        _count: {
          select: { customers: true, subscriptions: true, vouchers: true },
        },
      },
    });
    if (!pkg) throw new NotFoundException('Package not found');
    return serializePackage(pkg);
  }

  async create(actor: AuthUser, dto: CreatePackageDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const name = dto.name.trim();

    const existing = await this.prisma.package.findUnique({
      where: { tenantId_name: { tenantId, name } },
    });
    if (existing) {
      throw new ConflictException(`A package named "${name}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.package.create({
        data: {
          tenantId,
          name,
          description: dto.description?.trim() || null,
          priceKes: new Prisma.Decimal(dto.priceKes),
          durationValue: dto.durationValue,
          durationUnit: dto.durationUnit,
          downloadSpeedKbps: dto.downloadSpeedKbps,
          uploadSpeedKbps: dto.uploadSpeedKbps,
          dataAllowanceMb:
            dto.dataAllowanceMb !== undefined && dto.dataAllowanceMb !== null
              ? BigInt(dto.dataAllowanceMb)
              : null,
          connectionType: dto.connectionType,
          routerProfileName: dto.routerProfileName?.trim() || null,
          isActive: dto.isActive ?? true,
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'PACKAGE_CREATED',
          entityType: 'Package',
          entityId: created.id,
          metadata: {
            name: created.name,
            priceKes: Number(created.priceKes),
            connectionType: created.connectionType,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializePackage(created);
    });
  }

  async update(actor: AuthUser, id: string, dto: UpdatePackageDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.package.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Package not found');

    if (dto.name !== undefined && dto.name.trim() !== existing.name) {
      const dup = await this.prisma.package.findUnique({
        where: { tenantId_name: { tenantId, name: dto.name.trim() } },
      });
      if (dup) {
        throw new ConflictException(`A package named "${dto.name.trim()}" already exists`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.package.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.priceKes !== undefined ? { priceKes: new Prisma.Decimal(dto.priceKes) } : {}),
          ...(dto.durationValue !== undefined ? { durationValue: dto.durationValue } : {}),
          ...(dto.durationUnit !== undefined ? { durationUnit: dto.durationUnit } : {}),
          ...(dto.downloadSpeedKbps !== undefined
            ? { downloadSpeedKbps: dto.downloadSpeedKbps }
            : {}),
          ...(dto.uploadSpeedKbps !== undefined ? { uploadSpeedKbps: dto.uploadSpeedKbps } : {}),
          ...(dto.dataAllowanceMb !== undefined
            ? {
                dataAllowanceMb:
                  dto.dataAllowanceMb === null ? null : BigInt(dto.dataAllowanceMb),
              }
            : {}),
          ...(dto.connectionType !== undefined ? { connectionType: dto.connectionType } : {}),
          ...(dto.routerProfileName !== undefined
            ? { routerProfileName: dto.routerProfileName?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'PACKAGE_UPDATED',
          entityType: 'Package',
          entityId: updated.id,
          metadata: { updatedFields: Object.keys(dto) },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializePackage(updated);
    });
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.package.findFirst({
      where: { id, tenantId },
      include: {
        _count: {
          select: { customers: true, subscriptions: true, vouchers: true },
        },
      },
    });
    if (!existing) throw new NotFoundException('Package not found');

    const hasReferences =
      existing._count.customers > 0 ||
      existing._count.subscriptions > 0 ||
      existing._count.vouchers > 0;

    return this.prisma.$transaction(async (tx) => {
      if (hasReferences) {
        // Preserve historical pricing/references by deactivating instead of hard-deleting
        await tx.package.update({
          where: { id: existing.id },
          data: { isActive: false },
        });
        await this.auditService.log(
          {
            tenantId,
            actorUserId: actor.id,
            action: 'PACKAGE_DEACTIVATED',
            entityType: 'Package',
            entityId: existing.id,
            metadata: { reason: 'HAS_REFERENCES', counts: existing._count },
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
          },
          tx,
        );
        return { message: 'Package is in use and has been deactivated to preserve history.' };
      }

      await tx.package.delete({ where: { id: existing.id } });
      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'PACKAGE_DELETED',
          entityType: 'Package',
          entityId: existing.id,
          metadata: { name: existing.name },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
      return { message: 'Package deleted successfully.' };
    });
  }
}
