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
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import {
  ElectionsService,
  Election,
  ElectionPosition,
} from './elections.service';
import { CreateElectionDto } from './dto/create-election.dto';
import { UpdateElectionDto } from './dto/update-election.dto';
import { CreatePositionDto } from './dto/create-position.dto';
import { UpdatePositionDto } from './dto/update-position.dto';

interface AuthenticatedAdminRequest {
  user: {
    id: string;
    email: string;
    role: 'admin';
  };
}

@ApiTags('Elections')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('elections')
export class ElectionsController {
  constructor(private readonly electionsService: ElectionsService) {}

  // ELECTION ENDPOINTS

  @Post()
  @ApiOperation({ summary: 'Create a new election (Admin only)' })
  createElection(
    @Body() dto: CreateElectionDto,
    @Req() req: AuthenticatedAdminRequest,
  ): Promise<Election> {
    return this.electionsService.createElection(dto, req.user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Get all elections (Admin only)' })
  getAllElections(): Promise<Election[]> {
    return this.electionsService.getAllElections();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an election by ID (Admin only)' })
  getElectionById(@Param('id', ParseUUIDPipe) id: string): Promise<Election> {
    return this.electionsService.getElectionById(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an election (Admin only)' })
  updateElection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateElectionDto,
    @Req() req: AuthenticatedAdminRequest,
  ): Promise<Election> {
    return this.electionsService.updateElection(id, dto, req.user.id);
  }

  // POSITION ENDPOINTS

  @Post(':electionId/positions')
  @ApiOperation({ summary: 'Create a position within an election' })
  createPosition(
    @Param('electionId', ParseUUIDPipe) electionId: string,
    @Body() dto: CreatePositionDto,
    @Req() req: AuthenticatedAdminRequest,
  ): Promise<ElectionPosition> {
    return this.electionsService.createPosition(electionId, dto, req.user.id);
  }

  @Get(':electionId/positions')
  @ApiOperation({ summary: 'Get all positions in an election' })
  getElectionPositions(
    @Param('electionId', ParseUUIDPipe) electionId: string,
  ): Promise<ElectionPosition[]> {
    return this.electionsService.getElectionPositions(electionId);
  }

  @Patch('positions/:positionId')
  @ApiOperation({ summary: 'Update an election position' })
  updatePosition(
    @Param('positionId', ParseUUIDPipe) positionId: string,
    @Body() dto: UpdatePositionDto,
    @Req() req: AuthenticatedAdminRequest,
  ): Promise<ElectionPosition> {
    return this.electionsService.updatePosition(positionId, dto, req.user.id);
  }
}
