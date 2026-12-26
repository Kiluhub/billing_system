import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantsService } from './tenants.service';

@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('me')
  @Permissions('TENANT_READ')
  getMyTenant(@CurrentUser() user: AuthUser) {
    return this.tenantsService.getMyTenant(user);
  }

  @Patch('me')
  @Permissions('TENANT_UPDATE')
  updateMyTenant(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateTenantDto,
    @Req() req: Request,
  ) {
    return this.tenantsService.updateMyTenant(user, dto, {
      ipAddress: req.ip || null,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    });
  }

  @Get('me/summary')
  @Permissions('TENANT_READ')
  getMyTenantSummary(@CurrentUser() user: AuthUser) {
    return this.tenantsService.getMyTenantSummary(user);
  }
}
