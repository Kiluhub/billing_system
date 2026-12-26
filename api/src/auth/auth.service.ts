import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  BillingCycle,
  TenantStatus,
  TenantSubscriptionStatus,
  UserStatus,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { CryptoService } from '../common/crypto/crypto.service';
import {
  AuthUser,
  JwtAccessPayload,
  JwtRefreshPayload,
} from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterIspDto } from './dto/register-isp.dto';

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
}

const BCRYPT_ROUNDS = 12;

function parseDurationMs(value: string, fallbackMs: number): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  switch (match[2]) {
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      return fallbackMs;
  }
}

function slugifyBusinessName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessExpiresIn: string;
  private readonly refreshExpiresIn: string;
  private readonly refreshExpiresMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly cryptoService: CryptoService,
    private readonly auditService: AuditService,
  ) {
    const accessSecret = this.configService.get<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    if (!accessSecret || !refreshSecret || accessSecret === refreshSecret) {
      throw new Error(
        'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must both be set and must be distinct values.',
      );
    }

    this.accessSecret = accessSecret;
    this.refreshSecret = refreshSecret;
    this.accessExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m';
    this.refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') || '7d';
    this.refreshExpiresMs = parseDurationMs(this.refreshExpiresIn, 7 * 24 * 60 * 60 * 1000);
  }

  async registerIsp(dto: RegisterIspDto, meta: RequestMeta) {
    const slug = dto.slug || slugifyBusinessName(dto.businessName);
    if (slug.length < 3) {
      throw new BadRequestException('Unable to derive a valid slug; please provide one explicitly.');
    }

    const email = dto.contactEmail.trim().toLowerCase();

    const [existingTenant, existingUser, ispAdminRole, starterPlan] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { slug } }),
      this.prisma.user.findUnique({ where: { email } }),
      this.prisma.role.findFirst({
        where: { tenantId: null, code: 'ISP_ADMIN' },
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true } } },
          },
        },
      }),
      this.prisma.saaSPlan.findFirst({
        where: { code: 'STARTER', isActive: true },
      }),
    ]);

    if (existingTenant) {
      throw new ConflictException(`An ISP with slug "${slug}" already exists`);
    }
    if (existingUser) {
      throw new ConflictException('An account with this email address already exists');
    }
    if (!ispAdminRole) {
      throw new InternalServerErrorException(
        'System role ISP_ADMIN is not seeded. Run database seed before registering tenants.',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    const created = await this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          name: dto.businessName.trim(),
          slug,
          contactEmail: email,
          contactPhone: dto.contactPhone?.trim() || null,
          status: TenantStatus.ACTIVE,
        },
      });

      if (starterPlan) {
        const now = new Date();
        const trialExpiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
        await tx.tenantSubscription.create({
          data: {
            tenantId: tenant.id,
            planId: starterPlan.id,
            billingCycle: BillingCycle.MONTHLY,
            status: TenantSubscriptionStatus.TRIALING,
            planNameSnapshot: starterPlan.name,
            priceSnapshotKes: starterPlan.priceMonthlyKes,
            maxRoutersSnap: starterPlan.maxRouters,
            maxCustomersSnap: starterPlan.maxCustomers,
            maxStaffSnap: starterPlan.maxStaff,
            startsAt: now,
            expiresAt: trialExpiresAt,
          },
        });
      }

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          roleId: ispAdminRole.id,
          fullName: dto.adminName.trim(),
          email,
          phone: dto.contactPhone?.trim() || null,
          passwordHash,
          status: UserStatus.ACTIVE,
        },
      });

      await this.auditService.log(
        {
          tenantId: tenant.id,
          actorUserId: user.id,
          action: 'TENANT_REGISTERED',
          entityType: 'Tenant',
          entityId: tenant.id,
          metadata: { slug: tenant.slug, businessName: tenant.name },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return { tenant, user };
    });

    const tokens = await this.issueTokenPair(
      {
        userId: created.user.id,
        tenantId: created.tenant.id,
        roleCode: ispAdminRole.code,
        tokenVersion: created.user.tokenVersion,
      },
      meta,
    );

    return {
      ...tokens,
      user: {
        id: created.user.id,
        fullName: created.user.fullName,
        email: created.user.email,
        status: created.user.status,
        role: {
          code: ispAdminRole.code,
          name: ispAdminRole.name,
          isPlatformRole: ispAdminRole.isPlatformRole,
        },
        permissions: ispAdminRole.rolePermissions.map((rp) => rp.permission.code),
        tenant: {
          id: created.tenant.id,
          name: created.tenant.name,
          slug: created.tenant.slug,
          status: created.tenant.status,
        },
      },
    };
  }

  async login(dto: LoginDto, meta: RequestMeta) {
    const email = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        tenant: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
          },
        },
        role: {
          include: {
            rolePermissions: {
              include: {
                permission: { select: { code: true } },
              },
            },
          },
        },
      },
    });

    if (!user) {
      await this.auditService.log({
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        metadata: { email, reason: 'USER_NOT_FOUND' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (dto.tenantSlug && (!user.tenant || user.tenant.slug !== dto.tenantSlug)) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      await this.auditService.log({
        tenantId: user.tenantId,
        actorUserId: user.id,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        metadata: { reason: 'INVALID_PASSWORD' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Your user account is inactive or suspended');
    }

    if (user.tenant && user.tenant.status === TenantStatus.SUSPENDED) {
      throw new ForbiddenException(
        'This ISP account is currently suspended. Please contact platform support.',
      );
    }

    if (user.tenant && user.tenant.status === TenantStatus.CANCELLED) {
      throw new ForbiddenException('This ISP account has been cancelled.');
    }

    const [tokens] = await Promise.all([
      this.issueTokenPair(
        {
          userId: user.id,
          tenantId: user.tenantId,
          roleCode: user.role.code,
          tokenVersion: user.tokenVersion,
        },
        meta,
      ),
      this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
      this.auditService.log({
        tenantId: user.tenantId,
        actorUserId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'User',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      }),
    ]);

    return {
      ...tokens,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        status: user.status,
        role: {
          code: user.role.code,
          name: user.role.name,
          isPlatformRole: user.role.isPlatformRole,
        },
        permissions: user.role.rolePermissions.map((rp) => rp.permission.code),
        tenant: user.tenant
          ? {
              id: user.tenant.id,
              name: user.tenant.name,
              slug: user.tenant.slug,
              status: user.tenant.status,
            }
          : null,
      },
    };
  }

  async refresh(refreshToken: string, meta: RequestMeta) {
    let payload: JwtRefreshPayload;
    try {
      payload = this.jwtService.verify<JwtRefreshPayload>(refreshToken, {
        secret: this.refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.jti || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token payload');
    }

    const tokenHash = this.cryptoService.sha256(refreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            tenant: { select: { id: true, status: true } },
            role: { select: { code: true } },
          },
        },
      },
    });

    if (!storedToken || storedToken.jti !== payload.jti) {
      throw new UnauthorizedException('Refresh token not recognized');
    }

    // Reuse detection: if an already-revoked token is replayed, revoke all tokens for the user
    if (storedToken.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: storedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log({
        tenantId: storedToken.user.tenantId,
        actorUserId: storedToken.userId,
        action: 'AUTH_REFRESH_REUSE_DETECTED',
        entityType: 'User',
        entityId: storedToken.userId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Refresh token has been revoked. Please sign in again.');
    }

    if (storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    if (
      storedToken.user.status !== UserStatus.ACTIVE ||
      storedToken.user.tokenVersion !== payload.tokenVersion
    ) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    if (
      storedToken.user.tenant &&
      (storedToken.user.tenant.status === TenantStatus.SUSPENDED ||
        storedToken.user.tenant.status === TenantStatus.CANCELLED)
    ) {
      throw new ForbiddenException('Tenant account is not active');
    }

    // Rotate refresh token atomically
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokenPair(
      {
        userId: storedToken.user.id,
        tenantId: storedToken.user.tenantId,
        roleCode: storedToken.user.role.code,
        tokenVersion: storedToken.user.tokenVersion,
      },
      meta,
    );
  }

  async logout(user: AuthUser, refreshToken: string | undefined, meta: RequestMeta) {
    if (refreshToken) {
      const tokenHash = this.cryptoService.sha256(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { userId: user.id, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await this.auditService.log({
      tenantId: user.tenantId,
      actorUserId: user.id,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Logged out successfully' };
  }

  getMe(user: AuthUser) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      status: user.status,
      role: {
        code: user.roleCode,
        name: user.roleName,
        isPlatformRole: user.isPlatformRole,
      },
      permissions: user.permissions,
      tenant: user.tenantId
        ? {
            id: user.tenantId,
            name: user.tenantName,
            slug: user.tenantSlug,
            status: user.tenantStatus,
          }
        : null,
    };
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto, meta: RequestMeta) {
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser) {
      throw new UnauthorizedException('User not found');
    }

    const matches = await bcrypt.compare(dto.currentPassword, dbUser.passwordHash);
    if (!matches) {
      throw new BadRequestException('Current password is incorrect');
    }

    const newHash = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.log(
        {
          tenantId: user.tenantId,
          actorUserId: user.id,
          action: 'AUTH_PASSWORD_CHANGED',
          entityType: 'User',
          entityId: user.id,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return u;
    });

    const tokens = await this.issueTokenPair(
      {
        userId: updated.id,
        tenantId: user.tenantId,
        roleCode: user.roleCode,
        tokenVersion: updated.tokenVersion,
      },
      meta,
    );

    return {
      message: 'Password updated successfully',
      ...tokens,
    };
  }

  private async issueTokenPair(
    params: {
      userId: string;
      tenantId: string | null;
      roleCode: string;
      tokenVersion: number;
    },
    meta: RequestMeta,
  ) {
    const jti = randomUUID();

    const accessPayload: JwtAccessPayload = {
      sub: params.userId,
      tenantId: params.tenantId,
      role: params.roleCode,
      tokenVersion: params.tokenVersion,
      type: 'access',
    };

    const refreshPayload: JwtRefreshPayload = {
      sub: params.userId,
      jti,
      tokenVersion: params.tokenVersion,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.accessSecret,
        expiresIn: this.accessExpiresIn as unknown as number,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.refreshSecret,
        expiresIn: this.refreshExpiresIn as unknown as number,
      }),
    ]);

    const tokenHash = this.cryptoService.sha256(refreshToken);
    const expiresAt = new Date(Date.now() + this.refreshExpiresMs);

    await this.prisma.refreshToken.create({
      data: {
        userId: params.userId,
        jti,
        tokenHash,
        expiresAt,
        ipAddress: meta.ipAddress ?? null,
        userAgent: meta.userAgent ?? null,
      },
    });

    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.accessExpiresIn,
    };
  }
}
