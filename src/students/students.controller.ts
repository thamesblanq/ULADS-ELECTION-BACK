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

import { StudentsService } from './students.service';
import { StudentRegistrationDto } from './dto/student-registration.dto';
import { RejectRegistrationDto } from './dto/reject-registration.dto';
import { AdminJwtGuard } from '../auth/guards/admin-jwt/admin-jwt.guard';

type AdminRequest = Request & {
  user: {
    id: string;
    email: string;
    role: 'admin';
  };
};

@ApiTags('Student Management')
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  // Public student registration
  @Post('register')
  @ApiOperation({ summary: 'Submit student registration' })
  register(@Body() dto: StudentRegistrationDto) {
    return this.studentsService.register(dto);
  }

  // Admin: pending registrations
  @Get('admin/registrations/pending')
  @UseGuards(AdminJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'View pending student registrations' })
  getPendingRegistrations() {
    return this.studentsService.getPendingRegistrations();
  }

  // Admin: registration statistics
  @Get('admin/registrations/statistics')
  @UseGuards(AdminJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'View student registration statistics' })
  getRegistrationStatistics() {
    return this.studentsService.getRegistrationStatistics();
  }

  // Admin: approve student
  @Patch('admin/:studentId/approve')
  @UseGuards(AdminJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve student registration' })
  approveRegistration(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Req() request: AdminRequest,
  ) {
    return this.studentsService.approveRegistration(studentId, request.user.id);
  }

  // Admin: reject student
  @Patch('admin/:studentId/reject')
  @UseGuards(AdminJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reject student registration' })
  rejectRegistration(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: RejectRegistrationDto,
    @Req() request: AdminRequest,
  ) {
    return this.studentsService.rejectRegistration(
      studentId,
      request.user.id,
      dto.reason,
    );
  }
}
