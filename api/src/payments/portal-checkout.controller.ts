import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { PaymentsService } from './payments.service';
import { CreateCheckoutDto } from './dto/create-checkout.dto';

@Controller('portal')
export class PortalCheckoutController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Public()
  @Post(':token/checkout')
  createCheckout(
    @Param('token') token: string,
    @Body() dto: CreateCheckoutDto,
  ) {
    return this.paymentsService.createCheckout(token, dto);
  }

  @Public()
  @Get('checkout/:reference/status')
  getCheckoutStatus(@Param('reference') reference: string) {
    return this.paymentsService.getCheckoutStatus(reference);
  }

}
