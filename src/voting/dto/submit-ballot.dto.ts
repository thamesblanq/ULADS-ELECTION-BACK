import { IsArray, IsUUID, ValidateNested } from 'class-validator';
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
    description:
      'Candidate selections. An empty array means the student abstained from every position.',
    example: [],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BallotSelectionDto)
  selections: BallotSelectionDto[];
}
