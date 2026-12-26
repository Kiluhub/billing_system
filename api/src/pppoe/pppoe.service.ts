import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ConnectionType,
  CustomerStatus,
  RouterOperationStatus,
  RouterOperationType,
  SessionStatus,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { RouterOperationsService } from '../router-integration/services/router-operations.service';

@Injectable()
export class PppoeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly operationsService: RouterOperationsService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) throw new ForbiddenException('Tenant context is required');
    return user.tenantId;
  }

  async listSubscribers(
    actor: AuthUser,
    query: { routerId?: string; status?: CustomerStatus; search?: string },
  ) {
    const tenantId = this.requireTenantId(actor);
    const items = await this.prisma.customer.findMany({
      where: {
        tenantId,
        connectionType: ConnectionType.PPPOE,
        ...(query.routerId ? { routerId: query.routerId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.search?.trim()
          ? {
              OR: [
                { fullName: { contains: query.search.trim(), mode: 'insensitive' } },
                { username: { contains: query.search.trim(), mode: 'insensitive' } },
                { phone: { contains: query.search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        username: true,
        phone: true,
        location: true,
        status: true,
        routerId: true,
        packageId: true,
        router: { select: { id: true, name: true, status: true } },
        package: {
          select: {
            id: true,
            name: true,
            downloadSpeedKbps: true,
            uploadSpeedKbps: true,
            routerProfileName: true,
          },
        },
        sessions: {
          where: { status: SessionStatus.ACTIVE },
          take: 1,
          select: { id: true, ipAddress: true, macAddress: true, startedAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return { items };
  }

  async provision(actor: AuthUser, customerId: string) {
    const tenantId = this.requireTenantId(actor);
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId, connectionType: ConnectionType.PPPOE },
      include: { package: true },
    });
    if (!customer) throw new NotFoundException('PPPoE subscriber not found');
    if (!customer.routerId) {
      throw new BadRequestException('Assign a MikroTik router before provisioning this subscriber');
    }
    if (!customer.encryptedPassword) {
      throw new BadRequestException('Set a connection password before provisioning this subscriber');
    }

    const op = await this.operationsService.enqueue({
      tenantId,
      routerId: customer.routerId,
      type: RouterOperationType.CREATE_PPPOE_SECRET,
      payload: {
        customerId: customer.id,
        username: customer.username,
        connectionType: ConnectionType.PPPOE,
        profileName: customer.package?.routerProfileName || undefined,
        disabled: customer.status !== CustomerStatus.ACTIVE,
      },
    });

    const result = await this.operationsService.executeOperation(op);
    await this.auditService.log({
      tenantId,
      actorUserId: actor.id,
      action: 'PPPOE_PROVISION_TRIGGERED',
      entityType: 'Customer',
      entityId: customer.id,
      metadata: { operationId: result.id, operationStatus: result.status },
    });

    return {
      operationId: result.id,
      status: result.status,
      lastError: result.lastError,
      queued: result.status === RouterOperationStatus.RETRYING,
    };
  }

  async toggle(actor: AuthUser, customerId: string, enabled: boolean) {
    const tenantId = this.requireTenantId(actor);
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId, connectionType: ConnectionType.PPPOE },
    });
    if (!customer) throw new NotFoundException('PPPoE subscriber not found');
    if (!customer.routerId) {
      throw new BadRequestException('Assign a MikroTik router first');
    }

    await this.prisma.customer.update({
      where: { id: customer.id },
      data: { status: enabled ? CustomerStatus.ACTIVE : CustomerStatus.SUSPENDED },
    });

    const op = await this.operationsService.enqueue({
      tenantId,
      routerId: customer.routerId,
      type: enabled
        ? RouterOperationType.ENABLE_SUBSCRIBER
        : RouterOperationType.DISABLE_SUBSCRIBER,
      payload: {
        customerId: customer.id,
        username: customer.username,
        connectionType: ConnectionType.PPPOE,
      },
    });

    const result = await this.operationsService.executeOperation(op);

    await this.auditService.log({
      tenantId,
      actorUserId: actor.id,
      action: enabled ? 'PPPOE_SUBSCRIBER_ENABLED' : 'PPPOE_SUBSCRIBER_DISABLED',
      entityType: 'Customer',
      entityId: customer.id,
      metadata: { operationId: result.id, operationStatus: result.status },
    });

    return {
      enabled,
      operationId: result.id,
      operationStatus: result.status,
      lastError: result.lastError,
    };
  }
}
