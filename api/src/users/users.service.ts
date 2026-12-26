import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { ASSIGNABLE_TENANT_ROLE_CODES, CreateUserDto } from './dto/create-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';

const BCRYPT_ROUNDS = 12;

const USER_PUBLIC_SELECT = {
  id: true,
  tenantId: true,
  fullName: true,
  email: true,
  phone: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) {
      throw new ForbiddenException('Tenant context is required for this operation');
    }
    return user.tenantId;
  }

  async listAssignableRoles() {
    return this.prisma.role.findMany({
      where: {
        tenantId: null,
        isPlatformRole: false,
        code: { in: [...ASSIGNABLE_TENANT_ROLE_CODES] },
      },
      include: {
        rolePermissions: {
          include: {
            permission: {
              select: { code: true, module: true, description: true },
            },
          },
        },
      },
      orderBy: { code: 'asc' },
    });
  }

  async findAll(actor: AuthUser, query: QueryUsersDto) {
    const tenantId = this.requireTenantId(actor);
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = { tenantId };
    if (query.status) {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async findOne(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const found = await this.prisma.user.findFirst({
      where: { id, tenantId },
      select: USER_PUBLIC_SELECT,
    });
    if (!found) {
      throw new NotFoundException('User not found');
    }
    return found;
  }

  async create(
    actor: AuthUser,
    dto: CreateUserDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const tenantId = this.requireTenantId(actor);
    const email = dto.email.trim().toLowerCase();

    const [existing, role, activeSub, currentStaffCount] = await Promise.all([
      this.prisma.user.findUnique({ where: { email } }),
      this.prisma.role.findFirst({
        where: { tenantId: null, isPlatformRole: false, code: dto.roleCode },
      }),
      this.prisma.tenantSubscription.findFirst({
        where: { tenantId, status: { in: ['TRIALING', 'ACTIVE'] } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.user.count({
        where: {
          tenantId,
          status: UserStatus.ACTIVE,
          role: { code: { in: [...ASSIGNABLE_TENANT_ROLE_CODES] } },
        },
      }),
    ]);

    if (existing) {
      throw new ConflictException('A user with this email address already exists');
    }
    if (!role) {
      throw new BadRequestException(`Role ${dto.roleCode} is not available`);
    }
    if (activeSub && currentStaffCount >= activeSub.maxStaffSnap) {
      throw new ForbiddenException(
        `Staff account limit (${activeSub.maxStaffSnap}) reached for your current SaaS plan`,
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          tenantId,
          roleId: role.id,
          fullName: dto.fullName.trim(),
          email,
          phone: dto.phone?.trim() || null,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
        select: USER_PUBLIC_SELECT,
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'USER_CREATED',
          entityType: 'User',
          entityId: created.id,
          metadata: { email: created.email, roleCode: role.code },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return created;
    });
  }

  async update(
    actor: AuthUser,
    id: string,
    dto: UpdateUserDto,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const tenantId = this.requireTenantId(actor);

    const existing = await this.prisma.user.findFirst({
      where: { id, tenantId },
      include: { role: true },
    });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    if (id === actor.id && dto.status && dto.status !== UserStatus.ACTIVE) {
      throw new BadRequestException('You cannot deactivate or suspend your own account');
    }

    let roleId: string | undefined;
    if (dto.roleCode) {
      const role = await this.prisma.role.findFirst({
        where: { tenantId: null, isPlatformRole: false, code: dto.roleCode },
      });
      if (!role) {
        throw new BadRequestException(`Role ${dto.roleCode} is not available`);
      }
      roleId = role.id;
    }

    const invalidateSessions =
      (dto.status && dto.status !== UserStatus.ACTIVE) ||
      (roleId && roleId !== existing.roleId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: existing.id },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
          ...(roleId !== undefined ? { roleId } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(invalidateSessions ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: USER_PUBLIC_SELECT,
      });

      if (invalidateSessions) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'USER_UPDATED',
          entityType: 'User',
          entityId: updated.id,
          metadata: { updatedFields: Object.keys(dto) },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return updated;
    });
  }

  async deactivate(
    actor: AuthUser,
    id: string,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ) {
    const tenantId = this.requireTenantId(actor);
    if (id === actor.id) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const existing = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.id },
        data: {
          status: UserStatus.INACTIVE,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.log(
        {
          tenantId,
          actorUserId: actor.id,
          action: 'USER_DEACTIVATED',
          entityType: 'User',
          entityId: existing.id,
          metadata: { email: existing.email },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );
    });

    return { message: 'User deactivated successfully' };
  }
}
