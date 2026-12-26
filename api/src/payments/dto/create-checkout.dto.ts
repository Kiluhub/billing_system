import { IsString, MinLength, MaxLength } from 'class-validator';

export class CreateCheckoutDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  packageId: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName: string;

  @IsString()
  @MinLength(10)
  @MaxLength(15)
  phone: string;
}
