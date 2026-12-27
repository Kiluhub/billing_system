import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { PaymentsService } from './payments.service';
import { ConfigurePayHeroDto } from './dto/configure-payhero.dto';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('transactions')
  @Permissions('PAYMENTS_READ')
  listTransactions(
    @CurrentUser() user: { tenantId: string },
    @Query() query: { status?: string; search?: string; page?: string },
  ) {
    return this.paymentsService.listTransactions(user.tenantId, query);
  }

  @Get('configuration')
  @Permissions('PAYMENTS_READ')
  getConfiguration(@CurrentUser() user: { tenantId: string }) {
    return this.paymentsService.getConfiguration(user.tenantId);
  }

  @Put('configuration')
  @Permissions('PAYMENTS_WRITE')
  configurePayHero(
    @CurrentUser() user: { tenantId: string },
    @Body() dto: ConfigurePayHeroDto,
  ) {
    return this.paymentsService.configurePayHero(user.tenantId, dto);
  }
}
