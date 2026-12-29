import { IsString, MinLength, MaxLength, IsOptional } from 'class-validator';

export class CreateCheckoutDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  packageId: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(15)
  phone: string;
}
