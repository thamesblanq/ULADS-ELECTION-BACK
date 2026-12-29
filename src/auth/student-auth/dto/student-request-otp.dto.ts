import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class StudentRequestOtpDto {
  @ApiProperty({ example: '210101010' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  matricNumber!: string;

  @ApiProperty({ example: 'eric@example.com' })
  @IsEmail()
  @MaxLength(255)
  email!: string;
}
