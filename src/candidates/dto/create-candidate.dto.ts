import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

export class CreateCandidateDto {
  @ApiProperty({ example: 'Obiwulu Eric' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName: string;

  @ApiProperty({ example: '400L' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  academicLevel: string;

  @ApiProperty({
    example: 'https://example.com/candidate-photo.jpg',
    description: 'Publicly accessible URL of the candidate photograph.',
  })
  @IsUrl({ require_protocol: true })
  @IsNotEmpty()
  photoUrl: string;

  @ApiPropertyOptional({
    example: 'My vision is to improve student representation...',
  })
  @IsOptional()
  @IsString()
  manifesto?: string;
}
