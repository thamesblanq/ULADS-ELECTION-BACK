import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';

import { AdminJwtGuard } from '../guards/admin-jwt/admin-jwt.guard';
import { AuthenticatedAdmin } from '../strategies/admin-jwt.strategy/admin-jwt.strategy';
import { AdminLoginDto } from './dto/admin-login.dto';
import { AdminAuthService } from './admin-auth.service';

type AdminRequest = Request & {
  user: AuthenticatedAdmin;
};

@ApiTags('Admin Authentication')
@Controller('auth/admin')
export class AdminAuthController {
  constructor(private readonly adminAuthService: AdminAuthService) {}

  @Post('login')
  async login(@Body() loginDto: AdminLoginDto) {
    return this.adminAuthService.login(loginDto.email, loginDto.password);
  }

  @Get('me')
  @UseGuards(AdminJwtGuard)
  @ApiBearerAuth()
  getProfile(@Req() request: AdminRequest) {
    return {
      message: 'Authenticated admin',
      admin: request.user,
    };
  }
}
