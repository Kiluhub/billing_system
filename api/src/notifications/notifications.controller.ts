import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { CreateNotificationDto, NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @Permissions('TENANT_READ')
  list(@CurrentUser() user: AuthUser) {
    return this.notificationsService.list(user);
  }

  @Post()
  @Permissions('CUSTOMERS_WRITE')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateNotificationDto) {
    return this.notificationsService.create(user, dto);
  }

  @Patch(':id/read')
  @Permissions('TENANT_READ')
  markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notificationsService.markRead(user, id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('mark-all-read')
  @Permissions('TENANT_READ')
  markAllRead(@CurrentUser() user: AuthUser) {
    return this.notificationsService.markAllRead(user);
  }
}
