import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class GetElectionVotersDto {
  @ApiPropertyOptional({
    description: 'Search by student name, matric number or email',
    example: '210101010',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
