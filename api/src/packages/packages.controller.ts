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
import { CreatePackageDto } from './dto/create-package.dto';
import { QueryPackagesDto } from './dto/query-packages.dto';
import { UpdatePackageDto } from './dto/update-package.dto';
import { PackagesService } from './packages.service';

function extractMeta(req: Request) {
  return {
    ipAddress: req.ip || null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@Controller('packages')
export class PackagesController {
  constructor(private readonly packagesService: PackagesService) {}

  @Get('available')
  @Permissions('PACKAGES_READ')
  findAvailable(@CurrentUser() user: AuthUser) {
    return this.packagesService.findAvailableForPortal(user);
  }

  @Get()
  @Permissions('PACKAGES_READ')
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryPackagesDto) {
    return this.packagesService.findAll(user, query);
  }

  @Get(':id')
  @Permissions('PACKAGES_READ')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.packagesService.findOne(user, id);
  }

  @Post()
  @Permissions('PACKAGES_WRITE')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreatePackageDto, @Req() req: Request) {
    return this.packagesService.create(user, dto, extractMeta(req));
  }

  @Patch(':id')
  @Permissions('PACKAGES_WRITE')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdatePackageDto,
    @Req() req: Request,
  ) {
    return this.packagesService.update(user, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @Permissions('PACKAGES_WRITE')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.packagesService.remove(user, id, extractMeta(req));
  }
}
