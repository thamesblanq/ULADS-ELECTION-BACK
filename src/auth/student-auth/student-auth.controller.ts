import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';

import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { Request } from 'express';

import { StudentAuthService } from './student-auth.service';
import { StudentRequestOtpDto } from './dto/student-request-otp.dto';
import { StudentVerifyOtpDto } from './dto/student-verify-otp.dto';
import { StudentJwtGuard } from '../guards/student-jwt/student-jwt.guard';

type StudentRequest = Request & {
  user: {
    id: string;
    email: string;
    role: 'student';
  };
};

@ApiTags('Student Authentication')
@Controller('auth/student')
export class StudentAuthController {
  constructor(private readonly studentAuthService: StudentAuthService) {}

  @Post('request-otp')
  @ApiOperation({ summary: 'Request student login OTP' })
  requestOtp(@Body() dto: StudentRequestOtpDto) {
    return this.studentAuthService.requestOtp(dto.matricNumber, dto.email);
  }

  @Post('verify-otp')
  @ApiOperation({ summary: 'Verify student login OTP' })
  verifyOtp(@Body() dto: StudentVerifyOtpDto) {
    return this.studentAuthService.verifyOtp(
      dto.matricNumber,
      dto.email,
      dto.otp,
    );
  }

  @Get('me')
  @UseGuards(StudentJwtGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated student profile' })
  getProfile(@Req() request: StudentRequest) {
    return this.studentAuthService.getProfile(request.user.id);
  }
}
