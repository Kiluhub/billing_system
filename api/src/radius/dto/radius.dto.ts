import { IsEnum, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class RadiusAuthCheckDto {
  @IsString()
  tenantSlug: string;

  @IsString()
  username: string;

  @IsString()
  password: string;
}

export enum RadiusAccountingStatus {
  START = 'Start',
  INTERIM_UPDATE = 'Interim-Update',
  STOP = 'Stop',
}

export class RadiusAccountingDto {
  @IsString()
  tenantSlug: string;

  @IsString()
  nasIpAddress: string;

  @IsString()
  username: string;

  @IsEnum(RadiusAccountingStatus)
  statusType: RadiusAccountingStatus;

  @IsOptional()
  @IsString()
  framedIpAddress?: string;

  @IsOptional()
  @IsString()
  callingStationId?: string;

  @IsOptional()
  @IsString()
  nasPortId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  inputOctets?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  outputOctets?: number;
}
