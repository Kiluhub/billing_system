import { Module } from '@nestjs/common';
import { CommonModule } from '../common/common.module';
import { PaymentsController } from './payments.controller';
import { PortalCheckoutController } from './portal-checkout.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [CommonModule],
  controllers: [PaymentsController, PortalCheckoutController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
