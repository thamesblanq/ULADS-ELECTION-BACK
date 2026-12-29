import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StudentAuthModule } from '../auth/student-auth/student-auth.module';
import { StudentDashboardController } from './student-dashboard.controller';
import { StudentDashboardService } from './student-dashboard.service';

@Module({
  imports: [DatabaseModule, StudentAuthModule],
  controllers: [StudentDashboardController],
  providers: [StudentDashboardService],
  exports: [StudentDashboardService],
})
export class StudentDashboardModule {}
