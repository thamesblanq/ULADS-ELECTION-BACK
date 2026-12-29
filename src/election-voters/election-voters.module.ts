import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';
import { ElectionVotersController } from './election-voters.controller';
import { ElectionVotersService } from './election-voters.service';

@Module({
  imports: [DatabaseModule, AuditLogsModule],
  controllers: [ElectionVotersController],
  providers: [ElectionVotersService],
  exports: [ElectionVotersService],
})
export class ElectionVotersModule {}
