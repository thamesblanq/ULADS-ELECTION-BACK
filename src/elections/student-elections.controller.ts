import {
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { StudentJwtGuard } from '../auth/guards/student-jwt/student-jwt.guard';
import {
  ElectionsService,
  Election,
  ElectionPosition,
} from './elections.service';

@ApiTags('Student Elections')
@ApiBearerAuth()
@UseGuards(StudentJwtGuard)
@Controller('student/elections')
export class StudentElectionsController {
  constructor(private readonly electionsService: ElectionsService) {}

  @Get()
  @ApiOperation({ summary: 'Get elections visible to students' })
  async getStudentElections(): Promise<Election[]> {
    const elections = await this.electionsService.getAllElections();

    return elections.filter((election) => election.status !== 'draft');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an individual election as a student' })
  async getStudentElection(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Election> {
    const election = await this.electionsService.getElectionById(id);

    if (election.status === 'draft') {
      throw new NotFoundException('Election not found.');
    }

    return election;
  }

  @Get(':id/positions')
  @ApiOperation({ summary: 'Get positions in a student-visible election' })
  async getStudentElectionPositions(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ElectionPosition[]> {
    const election = await this.electionsService.getElectionById(id);

    if (election.status === 'draft') {
      throw new NotFoundException('Election not found.');
    }

    return this.electionsService.getElectionPositions(id);
  }
}
