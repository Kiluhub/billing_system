import { ConnectionType, DurationUnit } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpdatePackageDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceKes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationValue?: number;

  @IsOptional()
  @IsEnum(DurationUnit)
  durationUnit?: DurationUnit;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(64)
  downloadSpeedKbps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(64)
  uploadSpeedKbps?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  dataAllowanceMb?: number | null;

  @IsOptional()
  @IsEnum(ConnectionType)
  connectionType?: ConnectionType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  routerProfileName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
