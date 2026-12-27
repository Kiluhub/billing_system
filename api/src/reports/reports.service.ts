import { ForbiddenException, Injectable } from '@nestjs/common';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOperationalOverview(actor: AuthUser) {
    const tenantId = actor.tenantId;
    if (!tenantId) throw new ForbiddenException('Tenant context is required');

    const [
      customersByStatus,
      customersByType,
      routersByStatus,
      vouchersByStatus,
      opsByStatus,
      activeSessionsByType,
      packagesCount,
      recentCustomers,
    ] = await this.prisma.$transaction([
      this.prisma.customer.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.customer.groupBy({
        by: ['connectionType'],
        where: { tenantId },
        _count: { id: true },
        orderBy: { connectionType: 'asc' },
      }),
      this.prisma.router.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.voucher.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.routerOperation.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { id: true },
        orderBy: { status: 'asc' },
      }),
      this.prisma.session.groupBy({
        by: ['connectionType'],
        where: { tenantId, status: 'ACTIVE' },
        _count: { id: true },
        orderBy: { connectionType: 'asc' },
      }),
      this.prisma.package.count({ where: { tenantId, isActive: true } }),
      this.prisma.customer.findMany({
        where: {
          tenantId,
          createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const toCountRecord = (
      rows: Array<Record<string, unknown>>,
      key: string,
    ): Record<string, number> => {
      const out: Record<string, number> = {};
      for (const row of rows) {
        const countObj = row._count as { id?: number } | undefined;
        out[String(row[key])] = countObj?.id ?? 0;
      }
      return out;
    };

    // Group 30-day signups by YYYY-MM-DD
    const signupMap = new Map<string, number>();
    for (const c of recentCustomers) {
      const day = c.createdAt.toISOString().slice(0, 10);
      signupMap.set(day, (signupMap.get(day) || 0) + 1);
    }

    return {
      customersByStatus: toCountRecord(customersByStatus as unknown as Array<Record<string, unknown>>, 'status'),
      customersByType: toCountRecord(customersByType as unknown as Array<Record<string, unknown>>, 'connectionType'),
      routersByStatus: toCountRecord(routersByStatus as unknown as Array<Record<string, unknown>>, 'status'),
      vouchersByStatus: toCountRecord(vouchersByStatus as unknown as Array<Record<string, unknown>>, 'status'),
      routerOperationsByStatus: toCountRecord(opsByStatus as unknown as Array<Record<string, unknown>>, 'status'),
      activeSessionsByType: toCountRecord(activeSessionsByType as unknown as Array<Record<string, unknown>>, 'connectionType'),
      activePackages: packagesCount,
      customerSignupsLast30Days: Array.from(signupMap.entries()).map(([date, count]) => ({
        date,
        count,
      })),
    };
  }

  async getFinancialOverview(actor: AuthUser) {
    const tenantId = actor.tenantId;
    if (!tenantId) throw new ForbiddenException('Tenant context is required');

    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - 29);

    const [payments, customers, statusRows, allCompleted] =
      await this.prisma.$transaction([
        this.prisma.payment.findMany({
          where: { tenantId, status: 'COMPLETED', createdAt: { gte: start } },
          select: { amountKes: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.customer.findMany({
          where: { tenantId, createdAt: { gte: start } },
          select: { createdAt: true },
          orderBy: { createdAt: 'asc' },
        }),
        this.prisma.payment.groupBy({
          by: ['status'],
          where: { tenantId },
          orderBy: { status: 'asc' },
          _count: { id: true },
        }),
        this.prisma.payment.aggregate({
          where: { tenantId, status: 'COMPLETED' },
          _sum: { amountKes: true },
          _count: { id: true },
        }),
      ]);

    const revenueByDay = new Map<string, number>();
    const signupsByDay = new Map<string, number>();

    for (let i = 0; i < 30; i++) {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + i);
      const key = day.toISOString().slice(0, 10);
      revenueByDay.set(key, 0);
      signupsByDay.set(key, 0);
    }

    for (const payment of payments) {
      const key = payment.createdAt.toISOString().slice(0, 10);
      revenueByDay.set(
        key,
        (revenueByDay.get(key) || 0) + Number(payment.amountKes),
      );
    }

    for (const customer of customers) {
      const key = customer.createdAt.toISOString().slice(0, 10);
      signupsByDay.set(key, (signupsByDay.get(key) || 0) + 1);
    }

    const paymentStatuses: Record<string, number> = {};
    for (const row of statusRows) {
      paymentStatuses[row.status] = typeof row._count === 'object' ? (row._count.id ?? 0) : 0;
    }

    const dailyRevenue = Array.from(revenueByDay.entries()).map(
      ([date, amountKes]) => ({ date, amountKes }),
    );
    const dailySignups = Array.from(signupsByDay.entries()).map(
      ([date, count]) => ({ date, count }),
    );

    return {
      revenueLast30Days: dailyRevenue.reduce((sum, day) => sum + day.amountKes, 0),
      lifetimeRevenue: Number(allCompleted._sum.amountKes || 0),
      completedPayments: allCompleted._count.id,
      paymentStatuses,
      dailyRevenue,
      dailySignups,
    };
  }

}