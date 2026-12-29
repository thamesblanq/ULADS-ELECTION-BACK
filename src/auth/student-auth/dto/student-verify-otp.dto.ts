import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class StudentVerifyOtpDto {
  @ApiProperty({ example: '210101010' })
  @IsString()
  @IsNotEmpty()
  matricNumber!: string;

  @ApiProperty({ example: 'eric@example.com' })
  @IsString()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'OTP must contain exactly 6 digits',
  })
  otp!: string;
}
