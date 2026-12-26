import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CustomerStatus } from '@prisma/client';
import { IsBoolean } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { PppoeService } from './pppoe.service';

class TogglePppoeDto {
  @IsBoolean()
  enabled: boolean;
}

@Controller('pppoe')
export class PppoeController {
  constructor(private readonly pppoeService: PppoeService) {}

  @Get('subscribers')
  @Permissions('CUSTOMERS_READ')
  listSubscribers(
    @CurrentUser() user: AuthUser,
    @Query('routerId') routerId?: string,
    @Query('status') status?: CustomerStatus,
    @Query('search') search?: string,
  ) {
    return this.pppoeService.listSubscribers(user, { routerId, status, search });
  }

  @HttpCode(HttpStatus.OK)
  @Post('subscribers/:customerId/provision')
  @Permissions('CUSTOMERS_WRITE')
  provision(@CurrentUser() user: AuthUser, @Param('customerId') customerId: string) {
    return this.pppoeService.provision(user, customerId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('subscribers/:customerId/toggle')
  @Permissions('CUSTOMERS_WRITE')
  toggle(
    @CurrentUser() user: AuthUser,
    @Param('customerId') customerId: string,
    @Body() dto: TogglePppoeDto,
  ) {
    return this.pppoeService.toggle(user, customerId, dto.enabled);
  }
}
