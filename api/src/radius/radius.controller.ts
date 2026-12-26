import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { RadiusAccountingDto, RadiusAuthCheckDto } from './dto/radius.dto';
import { RadiusService } from './radius.service';

@Controller('radius')
export class RadiusController {
  constructor(private readonly radiusService: RadiusService) {}

  @Get('nas')
  @Permissions('ROUTERS_READ')
  listNas(@CurrentUser() user: AuthUser) {
    return this.radiusService.listNasEntries(user);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('auth-check')
  authCheck(
    @Headers('x-radius-api-key') apiKey: string | undefined,
    @Body() dto: RadiusAuthCheckDto,
  ) {
    this.radiusService.verifyRadiusApiKey(apiKey);
    return this.radiusService.checkAuth(dto);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('accounting')
  accounting(
    @Headers('x-radius-api-key') apiKey: string | undefined,
    @Body() dto: RadiusAccountingDto,
  ) {
    this.radiusService.verifyRadiusApiKey(apiKey);
    return this.radiusService.recordAccounting(dto);
  }
}
