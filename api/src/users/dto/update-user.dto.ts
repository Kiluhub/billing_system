import { UserStatus } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ASSIGNABLE_TENANT_ROLE_CODES } from './create-user.dto';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @IsIn(ASSIGNABLE_TENANT_ROLE_CODES)
  roleCode?: (typeof ASSIGNABLE_TENANT_ROLE_CODES)[number];

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}
