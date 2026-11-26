import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'amara.nkosi@example.com' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  @MaxLength(255)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  email!: string;

  @ApiProperty({ example: 'Str0ng!Passw0rd' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password!: string;
}


  // email!: string;  
  //In TypeScript, the ! after a property name is called the definite assignment assertion.
  //It tells TypeScript:
  //"I know this property will be assigned a value later, even though I haven't initialized it here. Don't give me an error."


