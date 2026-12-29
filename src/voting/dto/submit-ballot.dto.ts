import { ArrayMinSize, IsArray, IsUUID, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class BallotSelectionDto {
  @ApiProperty({
    example: 'position-uuid',
    description: 'ID of the election position',
  })
  @IsUUID()
  positionId: string;

  @ApiProperty({
    example: 'candidate-uuid',
    description: 'ID of the selected candidate',
  })
  @IsUUID()
  candidateId: string;
}

export class SubmitBallotDto {
  @ApiProperty({
    type: [BallotSelectionDto],
    description: 'Candidate selections for the election positions',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BallotSelectionDto)
  selections: BallotSelectionDto[];
}
