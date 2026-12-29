import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { AuditLogsService } from './audit-logs.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(AuthGuard('admin-jwt'))
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogsService: AuditLogsService) {}

  @Get()
  @ApiOperation({ summary: 'Get recent Electoral Committee audit logs' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: 'Number of logs to return (maximum 200)',
  })
  getRecentLogs(@Query('limit') limit?: string) {
    const parsedLimit = Number(limit);

    return this.auditLogsService.getRecentLogs(
      Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : 100,
    );
  }
}
