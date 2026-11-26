import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

export class UpdatePasswordDto {
  @ApiProperty({ example: 'Str0ng!Passw0rd' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  currentPassword!: string;

  @ApiProperty({
    example: 'N3w!Passw0rd',
    minLength: 8,
    maxLength: 72,
    description:
      'At least 8 characters with an uppercase letter, a lowercase letter, a number and a special character.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Matches(PASSWORD_PATTERN, {
    message:
      'newPassword must contain an uppercase letter, a lowercase letter, a number and a special character',
  })
  newPassword!: string;
}
