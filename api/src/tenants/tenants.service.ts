import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { UpdateTenantDto } from './dto/update-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('This endpoint requires a tenant-scoped account');
    }
    return user.tenantId;
  }

  async getMyTenant(user: AuthUser) {
    const tenantId = this.requireTenantId(user);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: {
        tenantSubscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            plan: {
              select: {
                id: true,
                code: true,
                name: true,
                modules: true,
              },
            },
          },
        },
      },
    });

    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }

    const { tenantSubscriptions, ...rest } = tenant;
    return {
      ...rest,
      activePlanSubscription: tenantSubscriptions[0] ?? null,
    };
  }

  async updateMyTenant(
    user: AuthUser,
    dto: UpdateTenantDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const tenantId = this.requireTenantId(user);

    const updated = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.update({
        where: { id: tenantId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.contactEmail !== undefined
            ? { contactEmail: dto.contactEmail.trim().toLowerCase() }
            : {}),
          ...(dto.contactPhone !== undefined
            ? { contactPhone: dto.contactPhone.trim() || null }
            : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone.trim() } : {}),
          ...(dto.settings !== undefined
            ? { settings: dto.settings as Prisma.InputJsonValue }
            : {}),
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: user.id,
          action: 'TENANT_UPDATED',
          entityType: 'Tenant',
          entityId: tenantId,
          metadata: { updatedFields: Object.keys(dto) },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return tenant;
    });

    return updated;
  }

  async getMyTenantSummary(user: AuthUser) {
    const tenantId = this.requireTenantId(user);

    const [
      staffCount,
      customerCount,
      routerCount,
      packageCount,
      activeSubscriptionCount,
      pendingPaymentCount,
    ] = await this.prisma.$transaction([
      this.prisma.user.count({ where: { tenantId, status: 'ACTIVE' } }),
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.router.count({ where: { tenantId, isActive: true } }),
      this.prisma.package.count({ where: { tenantId, isActive: true } }),
      this.prisma.subscription.count({ where: { tenantId, status: 'ACTIVE' } }),
      this.prisma.payment.count({ where: { tenantId, status: 'PENDING' } }),
    ]);

    return {
      tenantId,
      counts: {
        activeUsers: staffCount,
        customers: customerCount,
        routers: routerCount,
        activePackages: packageCount,
        activeSubscriptions: activeSubscriptionCount,
        pendingPayments: pendingPaymentCount,
      },
    };
  }
}
