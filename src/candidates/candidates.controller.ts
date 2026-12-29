import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import { AuthenticatedAdmin } from '../auth/strategies/admin-jwt.strategy/admin-jwt.strategy';
import { CandidatesService } from './candidates.service';
import { CreateCandidateDto } from './dto/create-candidate.dto';
import { UpdateCandidateDto } from './dto/update-candidate.dto';
import { RejectCandidateDto } from './dto/reject-candidate.dto';

interface AdminRequest extends Request {
  user: AuthenticatedAdmin;
}

@ApiTags('Candidates')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('candidates')
export class CandidatesController {
  constructor(private readonly candidatesService: CandidatesService) {}

  @Post('positions/:positionId')
  @ApiOperation({ summary: 'Create a candidate under an election position' })
  createCandidate(
    @Param('positionId', ParseUUIDPipe) positionId: string,
    @Body() dto: CreateCandidateDto,
    @Req() request: AdminRequest,
  ) {
    return this.candidatesService.createCandidate(
      positionId,
      dto,
      request.user.id,
    );
  }

  @Get('positions/:positionId')
  @ApiOperation({ summary: 'Get all candidates for an election position' })
  getCandidatesByPosition(
    @Param('positionId', ParseUUIDPipe) positionId: string,
  ) {
    return this.candidatesService.getCandidatesByPosition(positionId);
  }

  @Get(':candidateId')
  @ApiOperation({ summary: 'Get a candidate by ID' })
  getCandidate(@Param('candidateId', ParseUUIDPipe) candidateId: string) {
    return this.candidatesService.getCandidate(candidateId);
  }

  @Patch(':candidateId')
  @ApiOperation({ summary: 'Update a pending candidate' })
  updateCandidate(
    @Param('candidateId', ParseUUIDPipe) candidateId: string,
    @Body() dto: UpdateCandidateDto,
    @Req() request: AdminRequest,
  ) {
    return this.candidatesService.updateCandidate(
      candidateId,
      dto,
      request.user.id,
    );
  }

  @Patch(':candidateId/approve')
  @ApiOperation({ summary: 'Approve a candidate' })
  approveCandidate(
    @Param('candidateId', ParseUUIDPipe) candidateId: string,
    @Req() request: AdminRequest,
  ) {
    return this.candidatesService.approveCandidate(
      candidateId,
      request.user.id,
    );
  }

  @Patch(':candidateId/reject')
  @ApiOperation({ summary: 'Reject a candidate' })
  rejectCandidate(
    @Param('candidateId', ParseUUIDPipe) candidateId: string,
    @Body() dto: RejectCandidateDto,
    @Req() request: AdminRequest,
  ) {
    return this.candidatesService.rejectCandidate(
      candidateId,
      request.user.id,
      dto.reason,
    );
  }
}
