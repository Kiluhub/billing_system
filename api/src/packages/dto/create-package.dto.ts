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

export class CreatePackageDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  priceKes: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationValue: number;

  @IsEnum(DurationUnit)
  durationUnit: DurationUnit;

  @Type(() => Number)
  @IsInt()
  @Min(64)
  downloadSpeedKbps: number;

  @Type(() => Number)
  @IsInt()
  @Min(64)
  uploadSpeedKbps: number;

  /** null or omitted means unlimited data */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  dataAllowanceMb?: number | null;

  @IsEnum(ConnectionType)
  connectionType: ConnectionType;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  routerProfileName?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
