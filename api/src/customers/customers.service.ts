import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionType,
  CustomerStatus,
  Prisma,
  RouterOperationStatus,
  RouterOperationType,
  SessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { QueryCustomersDto } from './dto/query-customers.dto';
import { ChangeCustomerPackageDto, UpdateCustomerDto } from './dto/update-customer.dto';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

const CUSTOMER_PUBLIC_SELECT = {
  id: true,
  tenantId: true,
  userId: true,
  routerId: true,
  packageId: true,
  fullName: true,
  phone: true,
  email: true,
  location: true,
  username: true,
  connectionType: true,
  billingMode: true,
  status: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  router: {
    select: {
      id: true,
      name: true,
      status: true,
      routerOsVersion: true,
    },
  },
  package: {
    select: {
      id: true,
      name: true,
      priceKes: true,
      durationValue: true,
      durationUnit: true,
      downloadSpeedKbps: true,
      uploadSpeedKbps: true,
      connectionType: true,
      routerProfileName: true,
    },
  },
} satisfies Prisma.CustomerSelect;

function serializeCustomer<T extends { package?: { priceKes: Prisma.Decimal } | null }>(row: T) {
  return {
    ...row,
    package: row.package
      ? {
          ...row.package,
          priceKes: Number(row.package.priceKes),
        }
      : null,
  };
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('Tenant context is required for customer management');
    }
    return user.tenantId;
  }

  private async validateReferences(
    tenantId: string,
    routerId?: string | null,
    packageId?: string | null,
  ) {
    if (routerId) {
      const router = await this.prisma.router.findFirst({ where: { id: routerId, tenantId } });
      if (!router) {
        throw new BadRequestException('Assigned router does not exist in this workspace');
      }
    }
    if (packageId) {
      const pkg = await this.prisma.package.findFirst({ where: { id: packageId, tenantId } });
      if (!pkg) {
        throw new BadRequestException('Assigned package does not exist in this workspace');
      }
    }
  }

  async findAll(actor: AuthUser, query: QueryCustomersDto) {
    const tenantId = this.requireTenantId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.connectionType) where.connectionType = query.connectionType;
    if (query.routerId) where.routerId = query.routerId;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { fullName: { contains: s, mode: 'insensitive' } },
        { phone: { contains: s, mode: 'insensitive' } },
        { username: { contains: s, mode: 'insensitive' } },
        { email: { contains: s, mode: 'insensitive' } },
        { location: { contains: s, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        select: CUSTOMER_PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      items: items.map(serializeCustomer),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async findOne(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      select: {
        ...CUSTOMER_PUBLIC_SELECT,
        sessions: {
          orderBy: { startedAt: 'desc' },
          take: 10,
          select: {
            id: true,
            username: true,
            connectionType: true,
            ipAddress: true,
            macAddress: true,
            status: true,
            startedAt: true,
            endedAt: true,
            bytesIn: true,
            bytesOut: true,
          },
        },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');

    return {
      ...serializeCustomer(customer),
      sessions: customer.sessions.map((s) => ({
        ...s,
        bytesIn: s.bytesIn.toString(),
        bytesOut: s.bytesOut.toString(),
      })),
    };
  }

  async create(actor: AuthUser, dto: CreateCustomerDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const username = dto.username.trim();

    const [existing, activeSub, currentCount] = await Promise.all([
      this.prisma.customer.findUnique({
        where: { tenantId_username: { tenantId, username } },
      }),
      this.prisma.tenantSubscription.findFirst({
        where: { tenantId, status: { in: ['TRIALING', 'ACTIVE'] } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.customer.count({ where: { tenantId } }),
    ]);

    if (existing) {
      throw new ConflictException(`A customer with username "${username}" already exists`);
    }
    if (activeSub && currentCount >= activeSub.maxCustomersSnap) {
      throw new ForbiddenException(
        `Customer limit (${activeSub.maxCustomersSnap}) reached for your current SaaS plan`,
      );
    }

    await this.validateReferences(tenantId, dto.routerId, dto.packageId);

    const encryptedPassword = dto.connectionPassword
      ? this.cryptoService.encrypt(dto.connectionPassword)
      : null;

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          tenantId,
          fullName: dto.fullName.trim(),
          phone: dto.phone.trim(),
          email: dto.email || null,
          location: dto.location?.trim() || null,
          username,
          encryptedPassword,
          connectionType: dto.connectionType,
          billingMode: dto.billingMode ?? 'PREPAID',
          status: dto.status ?? CustomerStatus.PENDING,
          routerId: dto.routerId || null,
          packageId: dto.packageId || null,
          notes: dto.notes?.trim() || null,
        },
        select: CUSTOMER_PUBLIC_SELECT,
      });

      if (created.routerId) {
        await tx.routerOperation.create({
          data: {
            tenantId,
            routerId: created.routerId,
            type:
              created.connectionType === ConnectionType.PPPOE
                ? RouterOperationType.CREATE_PPPOE_SECRET
                : RouterOperationType.CREATE_HOTSPOT_USER,
            status: RouterOperationStatus.PENDING,
            payload: {
              customerId: created.id,
              username: created.username,
              connectionType: created.connectionType,
              profileName: created.package?.routerProfileName || undefined,
              disabled: created.status !== CustomerStatus.ACTIVE,
            },
            nextRetryAt: new Date(),
          },
        });
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'CUSTOMER_CREATED',
          entityType: 'Customer',
          entityId: created.id,
          metadata: {
            username: created.username,
            connectionType: created.connectionType,
            routerId: created.routerId,
            packageId: created.packageId,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializeCustomer(created);
    });
  }

  async update(actor: AuthUser, id: string, dto: UpdateCustomerDto, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Customer not found');

    if (dto.username !== undefined && dto.username.trim() !== existing.username) {
      const dup = await this.prisma.customer.findUnique({
        where: { tenantId_username: { tenantId, username: dto.username.trim() } },
      });
      if (dup) {
        throw new ConflictException(`A customer with username "${dto.username.trim()}" already exists`);
      }
    }

    await this.validateReferences(
      tenantId,
      dto.routerId === null ? undefined : dto.routerId,
      dto.packageId === null ? undefined : dto.packageId,
    );

    const encryptedPassword =
      dto.connectionPassword !== undefined
        ? this.cryptoService.encrypt(dto.connectionPassword)
        : undefined;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
          ...(dto.email !== undefined ? { email: dto.email } : {}),
          ...(dto.location !== undefined ? { location: dto.location?.trim() || null } : {}),
          ...(dto.username !== undefined ? { username: dto.username.trim() } : {}),
          ...(encryptedPassword !== undefined ? { encryptedPassword } : {}),
          ...(dto.connectionType !== undefined ? { connectionType: dto.connectionType } : {}),
          ...(dto.billingMode !== undefined ? { billingMode: dto.billingMode } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.routerId !== undefined ? { routerId: dto.routerId } : {}),
          ...(dto.packageId !== undefined ? { packageId: dto.packageId } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
        },
        select: CUSTOMER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'CUSTOMER_UPDATED',
          entityType: 'Customer',
          entityId: updated.id,
          metadata: {
            updatedFields: Object.keys(dto).filter((k) => k !== 'connectionPassword'),
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializeCustomer(updated);
    });
  }

  async setStatus(
    actor: AuthUser,
    id: string,
    targetStatus: CustomerStatus,
    action: string,
    meta: RequestMeta,
  ) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Customer not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: { status: targetStatus },
        select: CUSTOMER_PUBLIC_SELECT,
      });

      if (existing.routerId) {
        if (targetStatus === CustomerStatus.ACTIVE) {
          await tx.routerOperation.create({
            data: {
              tenantId,
              routerId: existing.routerId,
              type: RouterOperationType.ENABLE_SUBSCRIBER,
              status: RouterOperationStatus.PENDING,
              payload: {
                customerId: existing.id,
                username: existing.username,
                connectionType: existing.connectionType,
              },
              nextRetryAt: new Date(),
            },
          });
        } else if (
          targetStatus === CustomerStatus.SUSPENDED ||
          targetStatus === CustomerStatus.CANCELLED
        ) {
          await tx.routerOperation.create({
            data: {
              tenantId,
              routerId: existing.routerId,
              type: RouterOperationType.DISABLE_SUBSCRIBER,
              status: RouterOperationStatus.PENDING,
              payload: {
                customerId: existing.id,
                username: existing.username,
                connectionType: existing.connectionType,
              },
              nextRetryAt: new Date(),
            },
          });
        } else if (targetStatus === CustomerStatus.DISCONNECTED) {
          await tx.routerOperation.create({
            data: {
              tenantId,
              routerId: existing.routerId,
              type: RouterOperationType.DISCONNECT_SESSION,
              status: RouterOperationStatus.PENDING,
              payload: {
                customerId: existing.id,
                username: existing.username,
                connectionType: existing.connectionType,
              },
              nextRetryAt: new Date(),
            },
          });
          await tx.session.updateMany({
            where: { tenantId, customerId: existing.id, status: SessionStatus.ACTIVE },
            data: { status: SessionStatus.DISCONNECTED, endedAt: new Date() },
          });
        }
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action,
          entityType: 'Customer',
          entityId: existing.id,
          metadata: { previousStatus: existing.status, newStatus: targetStatus },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializeCustomer(updated);
    });
  }

  async changePackage(
    actor: AuthUser,
    id: string,
    dto: ChangeCustomerPackageDto,
    meta: RequestMeta,
  ) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Customer not found');

    const pkg = await this.prisma.package.findFirst({
      where: { id: dto.packageId, tenantId },
    });
    if (!pkg) {
      throw new BadRequestException('Selected package does not exist in this workspace');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.customer.update({
        where: { id: existing.id },
        data: { packageId: pkg.id },
        select: CUSTOMER_PUBLIC_SELECT,
      });

      if (existing.routerId) {
        await tx.routerOperation.create({
          data: {
            tenantId,
            routerId: existing.routerId,
            type: RouterOperationType.APPLY_PROFILE,
            status: RouterOperationStatus.PENDING,
            payload: {
              customerId: existing.id,
              username: existing.username,
              connectionType: existing.connectionType,
              packageId: pkg.id,
              profileName: pkg.routerProfileName || pkg.name,
              downloadSpeedKbps: pkg.downloadSpeedKbps,
              uploadSpeedKbps: pkg.uploadSpeedKbps,
            },
            nextRetryAt: new Date(),
          },
        });
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'CUSTOMER_PACKAGE_CHANGED',
          entityType: 'Customer',
          entityId: existing.id,
          metadata: { previousPackageId: existing.packageId, newPackageId: pkg.id },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return serializeCustomer(updated);
    });
  }

  async remove(actor: AuthUser, id: string, meta: RequestMeta) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Customer not found');

    return this.prisma.$transaction(async (tx) => {
      if (existing.routerId) {
        await tx.routerOperation.create({
          data: {
            tenantId,
            routerId: existing.routerId,
            type:
              existing.connectionType === ConnectionType.PPPOE
                ? RouterOperationType.DELETE_PPPOE_SECRET
                : RouterOperationType.DELETE_HOTSPOT_USER,
            status: RouterOperationStatus.PENDING,
            payload: { username: existing.username, connectionType: existing.connectionType },
            nextRetryAt: new Date(),
          },
        });
      }

      await tx.customer.update({
        where: { id: existing.id },
        data: { status: CustomerStatus.CANCELLED },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'CUSTOMER_CANCELLED',
          entityType: 'Customer',
          entityId: existing.id,
          metadata: { username: existing.username },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return { message: 'Customer cancelled successfully' };
    });
  }
}
