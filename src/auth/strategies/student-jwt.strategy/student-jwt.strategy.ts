import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { DatabaseService } from '../../../database/database.service';

interface StudentJwtPayload {
  sub: string;
  email: string;
  role: 'student';
}

@Injectable()
export class StudentJwtStrategy extends PassportStrategy(
  Strategy,
  'student-jwt',
) {
  constructor(
    configService: ConfigService,
    private readonly databaseService: DatabaseService,
  ) {
    const secret = configService.get<string>('JWT_STUDENT_SECRET');

    if (!secret) {
      throw new Error('JWT_STUDENT_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: StudentJwtPayload) {
    if (!payload.sub || payload.role !== 'student') {
      throw new UnauthorizedException('Invalid student token');
    }

    const result = await this.databaseService.query<{
      id: string;
      email: string;
    }>(
      `SELECT id, email
       FROM students
       WHERE id = $1
       AND registration_status = 'approved'
       LIMIT 1`,
      [payload.sub],
    );

    const student = result.rows[0];

    if (!student) {
      throw new UnauthorizedException('Student account unavailable');
    }

    return {
      id: student.id,
      email: student.email,
      role: 'student' as const,
    };
  }
}
