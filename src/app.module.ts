import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { AdminAuthModule } from './auth/admin-auth/admin-auth.module';
import { StrategiesModule } from './auth/strategies/strategies.module';
import { StudentsModule } from './students/students.module';
import { StudentAuthModule } from './auth/student-auth/student-auth.module';
import { ElectionsModule } from './elections/elections.module';
import { CandidatesModule } from './candidates/candidates.module';
import { ElectionVotersModule } from './election-voters/election-voters.module';
import { VotingModule } from './voting/voting.module';
import { ElectionResultsModule } from './election-results/election-results.module';
import { AdminDashboardModule } from './admin-dashboard/admin-dashboard.module';
import { StudentDashboardModule } from './student-dashboard/student-dashboard.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    AdminAuthModule,
    StrategiesModule,
    StudentsModule,
    StudentAuthModule,
    ElectionsModule,
    CandidatesModule,
    ElectionVotersModule,
    VotingModule,
    ElectionResultsModule,
    AdminDashboardModule,
    StudentDashboardModule,
    AuditLogsModule,
  ],
})
export class AppModule {}
