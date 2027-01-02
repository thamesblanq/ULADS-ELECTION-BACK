import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import { VotingService } from './voting.service';

@ApiTags('Admin Voting')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('admin/voting')
export class AdminVotingController {
  constructor(private readonly votingService: VotingService) {}

  @Get('elections/:electionId/participation')
  @ApiOperation({
    summary: 'Get eligible students and their voting participation status',
  })
  getElectionParticipation(
    @Param('electionId', ParseUUIDPipe) electionId: string,
  ) {
    return this.votingService.getElectionParticipation(electionId);
  }

  @Get('elections/:electionId/participation/trend')
  @ApiOperation({
    summary: 'Get daily ballot submissions for an election',
  })
  getElectionParticipationTrend(
    @Param('electionId', ParseUUIDPipe) electionId: string,
    @Query('days', new ParseIntPipe({ optional: true })) days?: number,
  ) {
    return this.votingService.getElectionParticipationTrend(
      electionId,
      days ?? 7,
    );
  }
}
