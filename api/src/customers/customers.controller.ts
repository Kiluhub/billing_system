import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { CustomerStatus } from '@prisma/client';
import { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { AuthUser } from '../common/types/auth-user.type';
import { CustomersService } from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { QueryCustomersDto } from './dto/query-customers.dto';
import { ChangeCustomerPackageDto, UpdateCustomerDto } from './dto/update-customer.dto';

function extractMeta(req: Request) {
  return {
    ipAddress: req.ip || null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @Permissions('CUSTOMERS_READ')
  findAll(@CurrentUser() user: AuthUser, @Query() query: QueryCustomersDto) {
    return this.customersService.findAll(user, query);
  }

  @Get(':id')
  @Permissions('CUSTOMERS_READ')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.customersService.findOne(user, id);
  }

  @Post()
  @Permissions('CUSTOMERS_WRITE')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomerDto, @Req() req: Request) {
    return this.customersService.create(user, dto, extractMeta(req));
  }

  @Patch(':id')
  @Permissions('CUSTOMERS_WRITE')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: Request,
  ) {
    return this.customersService.update(user, id, dto, extractMeta(req));
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/activate')
  @Permissions('CUSTOMERS_WRITE')
  activate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.customersService.setStatus(
      user,
      id,
      CustomerStatus.ACTIVE,
      'CUSTOMER_ACTIVATED',
      extractMeta(req),
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/suspend')
  @Permissions('CUSTOMERS_WRITE')
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.customersService.setStatus(
      user,
      id,
      CustomerStatus.SUSPENDED,
      'CUSTOMER_SUSPENDED',
      extractMeta(req),
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/disconnect')
  @Permissions('CUSTOMERS_WRITE')
  disconnect(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.customersService.setStatus(
      user,
      id,
      CustomerStatus.DISCONNECTED,
      'CUSTOMER_DISCONNECTED',
      extractMeta(req),
    );
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/change-package')
  @Permissions('CUSTOMERS_WRITE')
  changePackage(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ChangeCustomerPackageDto,
    @Req() req: Request,
  ) {
    return this.customersService.changePackage(user, id, dto, extractMeta(req));
  }

  @Delete(':id')
  @Permissions('CUSTOMERS_WRITE')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.customersService.remove(user, id, extractMeta(req));
  }
}
