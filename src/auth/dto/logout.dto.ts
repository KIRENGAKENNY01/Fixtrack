import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class LogoutDto {
  @ApiPropertyOptional({
    description:
      'The refresh token to revoke. When omitted, every active session of the user is revoked.',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
