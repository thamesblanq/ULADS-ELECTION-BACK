import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import { ElectionVotersService } from './election-voters.service';
import { GetElectionVotersDto } from './dto/get-election-voters.dto';

interface AdminRequest extends Request {
  user: {
    id: string;
    email: string;
    role: 'admin';
  };
}

@ApiTags('Election Voters')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('elections/:electionId/voters')
export class ElectionVotersController {
  constructor(private readonly electionVotersService: ElectionVotersService) {}

  @Post('enroll')
  @ApiOperation({
    summary: 'Enroll all approved students into an election',
  })
  enrollEligibleStudents(
    @Param('electionId') electionId: string,
    @Req() request: AdminRequest,
  ) {
    return this.electionVotersService.enrollEligibleStudents(
      electionId,
      request.user.id,
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Get voters enrolled in an election',
  })
  getElectionVoters(
    @Param('electionId') electionId: string,
    @Query() query: GetElectionVotersDto,
  ) {
    return this.electionVotersService.getElectionVoters(
      electionId,
      query.search,
    );
  }

  @Get('statistics')
  @ApiOperation({
    summary: 'Get voter participation statistics',
  })
  getVoterStatistics(@Param('electionId') electionId: string) {
    return this.electionVotersService.getVoterStatistics(electionId);
  }

  @Delete(':studentId')
  @ApiOperation({
    summary: 'Remove a student from an election voter list',
  })
  removeVoter(
    @Param('electionId') electionId: string,
    @Param('studentId') studentId: string,
    @Req() request: AdminRequest,
  ) {
    return this.electionVotersService.removeVoter(
      electionId,
      studentId,
      request.user.id,
    );
  }
}
