import { IsNumberString, IsOptional, IsString, IsUrl, MinLength } from 'class-validator';

export class ConfigurePayHeroDto {
  @IsNumberString()
  channelId: string;

  @IsString()
  @MinLength(1)
  apiUsername: string;

  @IsString()
  @MinLength(1)
  apiPassword: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  callbackUrl?: string;
}
