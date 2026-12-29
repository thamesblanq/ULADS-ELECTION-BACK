import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';

import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';

import { VotingService } from './voting.service';
import { SubmitBallotDto } from './dto/submit-ballot.dto';

interface StudentRequest extends Request {
  user: {
    id: string;
    email: string;
    role: 'student';
  };
}

@ApiTags('Voting')
@ApiBearerAuth()
@UseGuards(AuthGuard('student-jwt'))
@Controller('voting')
export class VotingController {
  constructor(private readonly votingService: VotingService) {}

  @Get('elections/:electionId/ballot')
  @ApiOperation({
    summary: 'Get approved candidates for an active election',
  })
  getBallot(
    @Param('electionId', ParseUUIDPipe) electionId: string,
    @Req() request: StudentRequest,
  ) {
    return this.votingService.getBallot(electionId, request.user.id);
  }

  @Post('elections/:electionId/ballot')
  @ApiOperation({
    summary: 'Submit a student election ballot',
  })
  submitBallot(
    @Param('electionId', ParseUUIDPipe) electionId: string,
    @Body() dto: SubmitBallotDto,
    @Req() request: StudentRequest,
  ) {
    return this.votingService.submitBallot(electionId, request.user.id, dto);
  }
}
