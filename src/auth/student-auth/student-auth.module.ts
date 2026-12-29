import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { DatabaseModule } from '../../database/database.module';

import { StudentAuthController } from './student-auth.controller';
import { StudentAuthService } from './student-auth.service';
import { StudentJwtStrategy } from '../strategies/student-jwt.strategy/student-jwt.strategy';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    PassportModule.register({
      defaultStrategy: 'student-jwt',
    }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_STUDENT_SECRET');

        if (!secret) {
          throw new Error('JWT_STUDENT_SECRET is not configured');
        }

        return {
          secret,
          signOptions: {
            expiresIn: '30m',
          },
        };
      },
    }),
  ],
  controllers: [StudentAuthController],
  providers: [StudentAuthService, StudentJwtStrategy],
})
export class StudentAuthModule {}
