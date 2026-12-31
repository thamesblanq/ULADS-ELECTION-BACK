import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module';
import { AuditLogsModule } from '../audit-logs/audit-logs.module';

import { ElectionsController } from './elections.controller';
import { StudentElectionsController } from './student-elections.controller';
import { ElectionsService } from './elections.service';

@Module({
  imports: [DatabaseModule, AuditLogsModule],
  controllers: [ElectionsController, StudentElectionsController],
  providers: [ElectionsService],
  exports: [ElectionsService],
})
export class ElectionsModule {}
