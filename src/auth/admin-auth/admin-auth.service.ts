import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { DatabaseService } from '../../database/database.service';

interface AdminRecord {
  id: string;
  email: string;
  password_hash: string;
  is_active: boolean;
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly jwtService: JwtService,
  ) {}

  async login(email: string, password: string) {
    const result = await this.databaseService.query<AdminRecord>(
      `SELECT id, email, password_hash, is_active
       FROM admins
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email.trim()],
    );

    const admin = result.rows[0];

    if (!admin || !admin.is_active) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordIsValid = await argon2.verify(admin.password_hash, password);

    if (!passwordIsValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const accessToken = await this.jwtService.signAsync({
      sub: admin.id,
      email: admin.email,
      role: 'admin',
    });

    return {
      message: 'Login successful',
      admin: {
        id: admin.id,
        email: admin.email,
      },
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 900,
    };
  }
}
