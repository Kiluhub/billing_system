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
}
