import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';
import { AdminDashboardService } from './admin-dashboard.service';

@ApiTags('Admin Dashboard')
@ApiBearerAuth()
@UseGuards(AdminJwtGuard)
@Controller('admin-dashboard')
export class AdminDashboardController {
  constructor(private readonly adminDashboardService: AdminDashboardService) {}

  @Get('overview')
  @ApiOperation({
    summary: 'Get overall election system statistics',
  })
  getOverview() {
    return this.adminDashboardService.getOverview();
  }

  @Get('elections')
  @ApiOperation({
    summary: 'Get election summaries',
  })
  getElectionSummaries() {
    return this.adminDashboardService.getElectionSummaries();
  }

  @Get('activity')
  @ApiOperation({
    summary: 'Get recent system activity',
  })
  getRecentActivity() {
    return this.adminDashboardService.getRecentActivity();
  }
}
