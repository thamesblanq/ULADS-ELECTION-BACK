import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ElectionResultsController } from './election-results.controller';
import { ElectionResultsService } from './election-results.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ElectionResultsController],
  providers: [ElectionResultsService],
  exports: [ElectionResultsService],
})
export class ElectionResultsModule {}
