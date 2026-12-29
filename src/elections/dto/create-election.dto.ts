import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateElectionDto {
  @ApiProperty({ example: 'ULADS General Election 2027' })
  @IsString()
  @MaxLength(255)
  title: string;

  @ApiPropertyOptional({
    example: 'Election of new ULADS executive members.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: '2027-01-15T08:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2027-01-15T16:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  endsAt?: string;

  @ApiPropertyOptional({
    enum: ['draft', 'scheduled', 'active', 'closed'],
    default: 'draft',
  })
  @IsOptional()
  @IsIn(['draft', 'scheduled', 'active', 'closed'])
  status?: 'draft' | 'scheduled' | 'active' | 'closed';
}
