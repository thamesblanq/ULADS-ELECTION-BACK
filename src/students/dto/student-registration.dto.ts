import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class StudentRegistrationDto {
  @ApiProperty({ example: 'Obiwulu Eric' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName!: string;

  @ApiProperty({ example: '210101010' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  matricNumber!: string;

  @ApiProperty({ example: 'student@example.com' })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: '400L' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  academicClass!: string;
}
