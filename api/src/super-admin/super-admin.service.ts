import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  BillingCycle,
  Prisma,
  TenantStatus,
  TenantSubscriptionStatus,
  UserStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import {
  AssignTenantPlanDto,
  CreateTenantByAdminDto,
  UpdatePlanDto,
  UpdateTenantStatusDto,
  UpsertPlanDto,
} from './dto/super-admin.dto';

function slugify(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

@Injectable()
export class SuperAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getMetrics() {
    const [
      totalTenants,
      activeTenants,
      suspendedTenants,
      pendingTenants,
      totalUsers,
      totalCustomers,
      totalRouters,
      onlineRouters,
      activeSessions,
      pendingOperations,
      recentAudit,
    ] = await this.prisma.$transaction([
      this.prisma.tenant.count(),
      this.prisma.tenant.count({ where: { status: TenantStatus.ACTIVE } }),
      this.prisma.tenant.count({ where: { status: TenantStatus.SUSPENDED } }),
      this.prisma.tenant.count({ where: { status: TenantStatus.PENDING } }),
      this.prisma.user.count(),
      this.prisma.customer.count(),
      this.prisma.router.count(),
      this.prisma.router.count({ where: { status: 'ONLINE' } }),
      this.prisma.session.count({ where: { status: 'ACTIVE' } }),
      this.prisma.routerOperation.count({
        where: { status: { in: ['PENDING', 'RETRYING', 'FAILED'] } },
      }),
      this.prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          actor: { select: { id: true, fullName: true, email: true } },
          tenant: { select: { id: true, name: true, slug: true } },
        },
      }),
    ]);

    return {
      tenants: {
        total: totalTenants,
        active: activeTenants,
        suspended: suspendedTenants,
        pending: pendingTenants,
      },
      platform: {
        totalUsers,
        totalCustomers,
        totalRouters,
        onlineRouters,
        activeSessions,
        pendingRouterOperations: pendingOperations,
      },
      recentActivity: recentAudit,
    };
  }

  async listTenants(query: { search?: string; status?: TenantStatus; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 25, 100);
    const skip = (page - 1) * limit;

    const where: Prisma.TenantWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { slug: { contains: s, mode: 'insensitive' } },
        { contactEmail: { contains: s, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          _count: {
            select: { users: true, customers: true, routers: true, packages: true },
          },
          tenantSubscriptions: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              planNameSnapshot: true,
              maxRoutersSnap: true,
              maxCustomersSnap: true,
              maxStaffSnap: true,
              expiresAt: true,
            },
          },
        },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      items: items.map(({ tenantSubscriptions, ...rest }) => ({
        ...rest,
        currentPlan: tenantSubscriptions[0] ?? null,
      })),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async getTenant(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: {
          select: { users: true, customers: true, routers: true, packages: true, vouchers: true },
        },
        tenantSubscriptions: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        users: {
          take: 20,
          select: {
            id: true,
            fullName: true,
            email: true,
            status: true,
            lastLoginAt: true,
            role: { select: { code: true, name: true } },
          },
        },
      },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return {
      ...tenant,
      tenantSubscriptions: tenant.tenantSubscriptions.map((s) => ({
        ...s,
        priceSnapshotKes: Number(s.priceSnapshotKes),
      })),
    };
  }

  async createTenant(actor: AuthUser, dto: CreateTenantByAdminDto) {
    const slug = dto.slug || slugify(dto.businessName);
    const email = dto.contactEmail.trim().toLowerCase();

    const [dupTenant, dupUser, ispAdminRole] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { slug } }),
      this.prisma.user.findUnique({ where: { email } }),
      this.prisma.role.findFirst({ where: { tenantId: null, code: 'ISP_ADMIN' } }),
    ]);

    if (dupTenant) throw new ConflictException(`Tenant slug "${slug}" already exists`);
    if (dupUser) throw new ConflictException('A user with this email already exists');
    if (!ispAdminRole) throw new InternalServerErrorException('ISP_ADMIN role not seeded');

    const plan = dto.planId
      ? await this.prisma.saaSPlan.findUnique({ where: { id: dto.planId } })
      : await this.prisma.saaSPlan.findFirst({ where: { code: 'STARTER', isActive: true } });

    const passwordHash = await bcrypt.hash(dto.password, 12);

    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: dto.businessName.trim(),
          slug,
          contactEmail: email,
          contactPhone: dto.contactPhone?.trim() || null,
          status: TenantStatus.ACTIVE,
        },
      });

      if (plan) {
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
        await tx.tenantSubscription.create({
          data: {
            tenantId: tenant.id,
            planId: plan.id,
            billingCycle: BillingCycle.MONTHLY,
            status: TenantSubscriptionStatus.ACTIVE,
            planNameSnapshot: plan.name,
            priceSnapshotKes: plan.priceMonthlyKes,
            maxRoutersSnap: plan.maxRouters,
            maxCustomersSnap: plan.maxCustomers,
            maxStaffSnap: plan.maxStaff,
            startsAt: now,
            expiresAt,
          },
        });
      }

      const adminUser = await tx.user.create({
        data: {
          tenantId: tenant.id,
          roleId: ispAdminRole.id,
          fullName: dto.adminName.trim(),
          email,
          phone: dto.contactPhone?.trim() || null,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
        select: { id: true, fullName: true, email: true, status: true },
      });

      await this.auditService.log(
        {
          tenantId: tenant.id,
          actorUserId: actor.id,
          action: 'PLATFORM_TENANT_CREATED',
          entityType: 'Tenant',
          entityId: tenant.id,
          metadata: { slug: tenant.slug, adminEmail: email },
        },
        tx,
      );

      return { tenant, adminUser };
    });
  }

  async updateTenantStatus(actor: AuthUser, tenantId: string, dto: UpdateTenantStatusDto) {
    const existing = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!existing) throw new NotFoundException('Tenant not found');

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.tenant.update({
        where: { id: tenantId },
        data: {
          status: dto.status,
          suspendedAt: dto.status === TenantStatus.SUSPENDED ? new Date() : null,
        },
      });

      if (dto.status === TenantStatus.SUSPENDED || dto.status === TenantStatus.CANCELLED) {
        // Revoke active refresh tokens for all users in the suspended/cancelled tenant
        const tenantUsers = await tx.user.findMany({
          where: { tenantId },
          select: { id: true },
        });
        const userIds = tenantUsers.map((u) => u.id);
        if (userIds.length > 0) {
          await tx.refreshToken.updateMany({
            where: { userId: { in: userIds }, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'PLATFORM_TENANT_STATUS_CHANGED',
          entityType: 'Tenant',
          entityId: tenantId,
          metadata: {
            previousStatus: existing.status,
            newStatus: dto.status,
            reason: dto.reason || null,
          },
        },
        tx,
      );

      return updated;
    });
  }

  async listPlans() {
    const items = await this.prisma.saaSPlan.findMany({
      orderBy: [{ sortOrder: 'asc' }, { priceMonthlyKes: 'asc' }],
      include: { _count: { select: { tenantSubscriptions: true } } },
    });
    return {
      items: items.map((p) => ({
        ...p,
        priceMonthlyKes: Number(p.priceMonthlyKes),
        priceAnnualKes: Number(p.priceAnnualKes),
      })),
    };
  }

  async createPlan(actor: AuthUser, dto: UpsertPlanDto) {
    const existing = await this.prisma.saaSPlan.findUnique({ where: { code: dto.code } });
    if (existing) throw new ConflictException(`Plan code "${dto.code}" already exists`);

    const plan = await this.prisma.saaSPlan.create({
      data: {
        code: dto.code,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        priceMonthlyKes: new Prisma.Decimal(dto.priceMonthlyKes),
        priceAnnualKes: new Prisma.Decimal(dto.priceAnnualKes),
        maxRouters: dto.maxRouters,
        maxCustomers: dto.maxCustomers,
        maxStaff: dto.maxStaff,
        modules: (dto.modules || []) as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
        sortOrder: dto.sortOrder ?? 0,
      },
    });

    await this.auditService.log({
      actorUserId: actor.id,
      action: 'SAAS_PLAN_CREATED',
      entityType: 'SaaSPlan',
      entityId: plan.id,
      metadata: { code: plan.code, name: plan.name },
    });

    return {
      ...plan,
      priceMonthlyKes: Number(plan.priceMonthlyKes),
      priceAnnualKes: Number(plan.priceAnnualKes),
    };
  }

  async updatePlan(actor: AuthUser, id: string, dto: UpdatePlanDto) {
    const existing = await this.prisma.saaSPlan.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Plan not found');

    const updated = await this.prisma.saaSPlan.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(dto.priceMonthlyKes !== undefined
          ? { priceMonthlyKes: new Prisma.Decimal(dto.priceMonthlyKes) }
          : {}),
        ...(dto.priceAnnualKes !== undefined
          ? { priceAnnualKes: new Prisma.Decimal(dto.priceAnnualKes) }
          : {}),
        ...(dto.maxRouters !== undefined ? { maxRouters: dto.maxRouters } : {}),
        ...(dto.maxCustomers !== undefined ? { maxCustomers: dto.maxCustomers } : {}),
        ...(dto.maxStaff !== undefined ? { maxStaff: dto.maxStaff } : {}),
        ...(dto.modules !== undefined ? { modules: dto.modules as Prisma.InputJsonValue } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
      },
    });

    await this.auditService.log({
      actorUserId: actor.id,
      action: 'SAAS_PLAN_UPDATED',
      entityType: 'SaaSPlan',
      entityId: id,
      metadata: { updatedFields: Object.keys(dto) },
    });

    return {
      ...updated,
      priceMonthlyKes: Number(updated.priceMonthlyKes),
      priceAnnualKes: Number(updated.priceAnnualKes),
    };
  }

  async assignPlanToTenant(actor: AuthUser, tenantId: string, dto: AssignTenantPlanDto) {
    const [tenant, plan] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId } }),
      this.prisma.saaSPlan.findUnique({ where: { id: dto.planId } }),
    ]);
    if (!tenant) throw new NotFoundException('Tenant not found');
    if (!plan) throw new NotFoundException('SaaS plan not found');

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

    const assigned = await this.prisma.$transaction(async (tx) => {
      await tx.tenantSubscription.updateMany({
        where: { tenantId, status: { in: ['TRIALING', 'ACTIVE'] } },
        data: { status: TenantSubscriptionStatus.CANCELLED, cancelledAt: now },
      });

      const sub = await tx.tenantSubscription.create({
        data: {
          tenantId,
          planId: plan.id,
          billingCycle: BillingCycle.MONTHLY,
          status: TenantSubscriptionStatus.ACTIVE,
          planNameSnapshot: plan.name,
          priceSnapshotKes: plan.priceMonthlyKes,
          maxRoutersSnap: plan.maxRouters,
          maxCustomersSnap: plan.maxCustomers,
          maxStaffSnap: plan.maxStaff,
          startsAt: now,
          expiresAt,
        },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'PLATFORM_TENANT_PLAN_ASSIGNED',
          entityType: 'TenantSubscription',
          entityId: sub.id,
          metadata: { planCode: plan.code, planName: plan.name },
        },
        tx,
      );

      return sub;
    });

    return { ...assigned, priceSnapshotKes: Number(assigned.priceSnapshotKes) };
  }
}
