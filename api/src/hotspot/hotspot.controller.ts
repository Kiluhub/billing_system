import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { VoucherStatus } from '@prisma/client';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { GenerateVouchersDto, UpdateVoucherStatusDto } from './dto/hotspot.dto';
import { HotspotService } from './hotspot.service';

@Controller('hotspot')
export class HotspotController {
  constructor(private readonly hotspotService: HotspotService) {}

  @Get('vouchers')
  @Permissions('CUSTOMERS_READ')
  listVouchers(
    @CurrentUser() user: AuthUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: VoucherStatus,
    @Query('batchRef') batchRef?: string,
    @Query('packageId') packageId?: string,
    @Query('search') search?: string,
  ) {
    return this.hotspotService.listVouchers(user, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 30,
      status,
      batchRef,
      packageId,
      search,
    });
  }

  @Get('batches')
  @Permissions('CUSTOMERS_READ')
  listBatches(@CurrentUser() user: AuthUser) {
    return this.hotspotService.listBatches(user);
  }

  @Post('vouchers/generate')
  @Permissions('CUSTOMERS_WRITE')
  generateBatch(@CurrentUser() user: AuthUser, @Body() dto: GenerateVouchersDto) {
    return this.hotspotService.generateBatch(user, dto);
  }

  @Patch('vouchers/:id/status')
  @Permissions('CUSTOMERS_WRITE')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateVoucherStatusDto,
  ) {
    return this.hotspotService.updateStatus(user, id, dto);
  }
}
