import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { DatabaseService } from '../../../database/database.service';

interface AdminJwtPayload {
  sub: string;
  email: string;
  role: 'admin';
}

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  role: 'admin';
}

interface AdminRecord {
  id: string;
  email: string;
  is_active: boolean;
}

@Injectable()
export class AdminJwtStrategy extends PassportStrategy(Strategy, 'admin-jwt') {
  constructor(
    configService: ConfigService,
    private readonly databaseService: DatabaseService,
  ) {
    const secret = configService.get<string>('JWT_ADMIN_SECRET');

    if (!secret) {
      throw new Error('JWT_ADMIN_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: AdminJwtPayload): Promise<AuthenticatedAdmin> {
    if (!payload.sub || payload.role !== 'admin') {
      throw new UnauthorizedException('Invalid admin token');
    }

    const result = await this.databaseService.query<AdminRecord>(
      `SELECT id, email, is_active
       FROM admins
       WHERE id = $1`,
      [payload.sub],
    );

    const admin = result.rows[0];

    if (!admin || !admin.is_active) {
      throw new UnauthorizedException('Admin account is inactive');
    }

    return {
      id: admin.id,
      email: admin.email,
      role: 'admin',
    };
  }
}
