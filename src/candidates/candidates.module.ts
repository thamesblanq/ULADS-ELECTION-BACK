import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';

import { CandidatesController } from './candidates.controller';
import { StudentCandidatesController } from './student-candidates.controller';
import { CandidatesService } from './candidates.service';

@Module({
  imports: [DatabaseModule, AuditLogsModule],
  controllers: [CandidatesController, StudentCandidatesController],
  providers: [CandidatesService],
  exports: [CandidatesService],
})
export class CandidatesModule {}
