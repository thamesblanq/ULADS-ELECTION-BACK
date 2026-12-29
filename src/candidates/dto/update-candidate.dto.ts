import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

export class UpdateCandidateDto {
  @ApiPropertyOptional({ example: 'Obiwulu Eric' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fullName?: string;

  @ApiPropertyOptional({ example: '500L' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  academicLevel?: string;

  @ApiPropertyOptional({
    example: 'https://example.com/updated-photo.jpg',
  })
  @IsOptional()
  @IsUrl({ require_protocol: true })
  photoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  manifesto?: string;
}
