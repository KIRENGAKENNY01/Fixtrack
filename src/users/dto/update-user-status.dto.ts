import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { UserStatus } from '../../common/enums/user-status.enum.js';

export class UpdateUserStatusDto {
  @ApiProperty({ enum: Object.values(UserStatus), example: UserStatus.SUSPENDED })
  @IsEnum(UserStatus)
  status!: UserStatus;
}
