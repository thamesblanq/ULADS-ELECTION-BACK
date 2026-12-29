import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import { ElectionResultsService } from './election-results.service';

@ApiTags('Election Results')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('election-results')
export class ElectionResultsController {
  constructor(
    private readonly electionResultsService: ElectionResultsService,
  ) {}

  @Get(':electionId')
  @ApiOperation({
    summary: 'Get election results and statistics',
  })
  getElectionResults(@Param('electionId', ParseUUIDPipe) electionId: string) {
    return this.electionResultsService.getElectionResults(electionId);
  }
}
