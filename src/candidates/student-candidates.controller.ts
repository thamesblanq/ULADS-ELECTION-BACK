import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { StudentJwtGuard } from '../auth/guards/student-jwt/student-jwt.guard';
import { CandidatesService, Candidate } from './candidates.service';

@ApiTags('Student Candidates')
@ApiBearerAuth()
@UseGuards(StudentJwtGuard)
@Controller('student/candidates')
export class StudentCandidatesController {
  constructor(private readonly candidatesService: CandidatesService) {}

  @Get('positions/:positionId')
  @ApiOperation({
    summary: 'Get approved candidates for a student-visible election position',
  })
  async getApprovedCandidatesByPosition(
    @Param('positionId', ParseUUIDPipe) positionId: string,
  ): Promise<Candidate[]> {
    return this.candidatesService.getApprovedCandidatesByPosition(positionId);
  }
}
