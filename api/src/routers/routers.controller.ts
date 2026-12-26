import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { CreateRouterDto } from './dto/create-router.dto';
import { UpdateRouterDto } from './dto/update-router.dto';
import { RoutersService } from './routers.service';

function extractMeta(req: Request) {
  return {
    ipAddress: req.ip || null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@Controller('routers')
export class RoutersController {
  constructor(private readonly routersService: RoutersService) {}

  @Get()
  @Permissions('ROUTERS_READ')
  findAll(@CurrentUser() user: AuthUser) {
    return this.routersService.findAll(user);
  }

  @Post('operations/:opId/retry')
  @HttpCode(HttpStatus.OK)
  @Permissions('ROUTERS_WRITE')
  retryOperation(@CurrentUser() user: AuthUser, @Param('opId') opId: string) {
    return this.routersService.retryOperation(user, opId);
  }

  @Post(':id/agent-token')
  @HttpCode(HttpStatus.OK)
  @Permissions('ROUTERS_WRITE')
  issueAgentToken(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.routersService.issueAgentToken(user, id);
  }

  @Post(':id/portal-token')
  @HttpCode(HttpStatus.OK)
  @Permissions('ROUTERS_WRITE')
  regeneratePortalToken(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.routersService.regeneratePortalToken(user, id, extractMeta(req));
  }

  @Get(':id')
  @Permissions('ROUTERS_READ')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.routersService.findOne(user, id);
  }

  @Post()
  @Permissions('ROUTERS_WRITE')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRouterDto, @Req() req: Request) {
    return this.routersService.create(user, dto, extractMeta(req));
  }

  @Patch(':id')
  @Permissions('ROUTERS_WRITE')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateRouterDto,
    @Req() req: Request,
  ) {
    return this.routersService.update(user, id, dto, extractMeta(req));
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/test')
  @Permissions('ROUTERS_WRITE')
  testConnection(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.routersService.testConnection(user, id, extractMeta(req));
  }

  @Get(':id/info')
  @Permissions('ROUTERS_READ')
  getLiveInfo(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.routersService.getLiveInfo(user, id);
  }

  @Get(':id/operations')
  @Permissions('ROUTERS_READ')
  listOperations(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.routersService.listOperations(user, id);
  }

  @Delete(':id')
  @Permissions('ROUTERS_WRITE')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.routersService.remove(user, id, extractMeta(req));
  }
}
