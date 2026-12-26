import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersService } from './users.service';

function extractMeta(req: Request) {
  return {
    ipAddress: req.ip || null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('roles')
  @Permissions('USERS_READ')
  listRoles() {
    return this.usersService.listAssignableRoles();
  }

  @Get()
  @Permissions('USERS_READ')
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryUsersDto) {
    return this.usersService.findAll(user, query);
  }

  @Get(':id')
  @Permissions('USERS_READ')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.usersService.findOne(user, id);
  }

  @Post()
  @Permissions('USERS_CREATE')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUserDto, @Req() req: Request) {
    return this.usersService.create(user, dto, extractMeta(req));
  }

  @Patch(':id')
  @Permissions('USERS_UPDATE')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @Req() req: Request,
  ) {
    return this.usersService.update(user, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @Permissions('USERS_DELETE')
  deactivate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.usersService.deactivate(user, id, extractMeta(req));
  }
}
