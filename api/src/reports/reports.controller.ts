import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('financial')
  @Permissions('REPORTS_READ')
  getFinancialOverview(@CurrentUser() user: AuthUser) {
    return this.reportsService.getFinancialOverview(user);
  }

  @Get('overview')
  @Permissions('REPORTS_READ')
  getOverview(@CurrentUser() user: AuthUser) {
    return this.reportsService.getOperationalOverview(user);
  }
}
