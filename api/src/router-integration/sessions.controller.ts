import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ConnectionType, SessionStatus } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { SessionsService } from './sessions.service';

@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessionsService: SessionsService) {}

  @Get()
  @Permissions('ROUTERS_READ')
  list(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('routerId') routerId?: string,
    @Query('connectionType') connectionType?: ConnectionType,
    @Query('status') status?: SessionStatus,
    @Query('search') search?: string,
  ) {
    return this.sessionsService.list(user, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 30,
      routerId,
      connectionType,
      status,
      search,
    });
  }

  @HttpCode(HttpStatus.OK)
  @Post('sync/:routerId')
  @Permissions('ROUTERS_WRITE')
  syncFromRouter(@CurrentUser() user: AuthUser, @Param('routerId') routerId: string) {
    return this.sessionsService.syncFromRouter(user, routerId);
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/disconnect')
  @Permissions('ROUTERS_WRITE')
  disconnect(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.sessionsService.disconnect(user, id);
  }
}
