import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { TenantStatus } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import {
  AssignTenantPlanDto,
  CreateTenantByAdminDto,
  UpdatePlanDto,
  UpdateTenantStatusDto,
  UpsertPlanDto,
} from './dto/super-admin.dto';
import { SuperAdminService } from './super-admin.service';

@Controller('super-admin')
@Roles('SUPER_ADMIN')
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  @Get('metrics')
  getMetrics() {
    return this.superAdminService.getMetrics();
  }

  @Get('tenants')
  listTenants(
    @Query('search') search?: string,
    @Query('status') status?: TenantStatus,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.superAdminService.listTenants({
      search,
      status,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @Get('tenants/:id')
  getTenant(@Param('id') id: string) {
    return this.superAdminService.getTenant(id);
  }

  @Post('tenants')
  createTenant(@CurrentUser() user: AuthUser, @Body() dto: CreateTenantByAdminDto) {
    return this.superAdminService.createTenant(user, dto);
  }

  @Patch('tenants/:id/status')
  updateTenantStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTenantStatusDto,
  ) {
    return this.superAdminService.updateTenantStatus(user, id, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('tenants/:id/assign-plan')
  assignPlan(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AssignTenantPlanDto,
  ) {
    return this.superAdminService.assignPlanToTenant(user, id, dto);
  }

  @Get('plans')
  listPlans() {
    return this.superAdminService.listPlans();
  }

  @Post('plans')
  createPlan(@CurrentUser() user: AuthUser, @Body() dto: UpsertPlanDto) {
    return this.superAdminService.createPlan(user, dto);
  }

  @Patch('plans/:id')
  updatePlan(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdatePlanDto,
  ) {
    return this.superAdminService.updatePlan(user, id, dto);
  }
}
