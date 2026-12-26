import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationChannel, NotificationStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { AuthUser } from '../common/types/auth-user.type';
import { PrismaService } from '../database/prisma.service';

export class CreateNotificationDto {
  @IsEnum(NotificationChannel)
  channel: NotificationChannel;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  recipient: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  subject?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  body: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  private requireTenantId(user: AuthUser): string {
    if (!user.tenantId) throw new ForbiddenException('Tenant context is required');
    return user.tenantId;
  }

  async list(actor: AuthUser) {
    const tenantId = this.requireTenantId(actor);
    const [items, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({
        where: { tenantId, readAt: null },
      }),
    ]);
    return { items, unreadCount };
  }

  async create(actor: AuthUser, dto: CreateNotificationDto) {
    const tenantId = this.requireTenantId(actor);
    return this.prisma.notification.create({
      data: {
        tenantId,
        userId: dto.userId || null,
        customerId: dto.customerId || null,
        channel: dto.channel,
        recipient: dto.recipient.trim(),
        subject: dto.subject?.trim() || null,
        body: dto.body.trim(),
        status:
          dto.channel === NotificationChannel.IN_APP
            ? NotificationStatus.SENT
            : NotificationStatus.PENDING,
        sentAt: dto.channel === NotificationChannel.IN_APP ? new Date() : null,
      },
    });
  }

  async markRead(actor: AuthUser, id: string) {
    const tenantId = this.requireTenantId(actor);
    const existing = await this.prisma.notification.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Notification not found');
    return this.prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
  }

  async markAllRead(actor: AuthUser) {
    const tenantId = this.requireTenantId(actor);
    const res = await this.prisma.notification.updateMany({
      where: { tenantId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }
}
