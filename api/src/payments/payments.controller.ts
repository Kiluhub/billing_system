import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import { PaymentsService } from './payments.service';
import { ConfigurePayHeroDto } from './dto/configure-payhero.dto';

interface PayHeroCallbackPayload {
  status?: boolean;
  response?: {
    User_Reference?: string;
    Transaction_Reference?: string;
    MPESA_Reference?: string;
    Amount?: number;
    Source?: string;
  };
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Post('payhero/callback')
  @HttpCode(HttpStatus.OK)
  payHeroCallback(@Body() payload: PayHeroCallbackPayload) {
    const reference = String(
      payload?.response?.User_Reference || '',
    ).trim();

    if (!reference) {
      throw new BadRequestException(
        'PayHero callback is missing User_Reference.',
      );
    }

    // Do not trust the callback as proof of payment.
    // The existing service verifies the transaction directly with PayHero
    // before completing payment and starting router provisioning.
    return this.paymentsService.getCheckoutStatus(reference);
  }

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
