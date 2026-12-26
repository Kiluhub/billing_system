import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { VoucherStatus } from '@prisma/client';

export class GenerateVouchersDto {
  @IsString()
  packageId: string;

  @IsOptional()
  @IsString()
  routerId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(10)
  prefix?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(12)
  codeLength?: number = 8;

  @IsOptional()
  @IsBoolean()
  syncToRouter?: boolean = false;
}

export class UpdateVoucherStatusDto {
  @IsEnum(VoucherStatus)
  status: VoucherStatus;
}
