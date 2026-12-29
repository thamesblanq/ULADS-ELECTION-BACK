import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { StudentDashboardService } from './student-dashboard.service';

interface AuthenticatedStudentRequest {
  user: {
    id: string;
    email: string;
    role: 'student';
  };
}

@ApiTags('Student Dashboard')
@ApiBearerAuth()
@UseGuards(AuthGuard('student-jwt'))
@Controller('student-dashboard')
export class StudentDashboardController {
  constructor(
    private readonly studentDashboardService: StudentDashboardService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get the authenticated student dashboard overview' })
  getOverview(@Req() req: AuthenticatedStudentRequest) {
    return this.studentDashboardService.getOverview(req.user.id);
  }

  @Get('elections')
  @ApiOperation({
    summary: 'Get elections available to the authenticated student',
  })
  getElections(@Req() req: AuthenticatedStudentRequest) {
    return this.studentDashboardService.getElections(req.user.id);
  }

  @Get('elections/:electionId')
  @ApiOperation({ summary: 'Get details of an enrolled election' })
  getElectionDetails(
    @Req() req: AuthenticatedStudentRequest,
    @Param('electionId', ParseUUIDPipe) electionId: string,
  ) {
    return this.studentDashboardService.getElectionDetails(
      req.user.id,
      electionId,
    );
  }
}
