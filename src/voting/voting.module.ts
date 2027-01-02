import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module';
import { StudentAuthModule } from '../auth/student-auth/student-auth.module';

import { VotingController } from './voting.controller';
import { AdminVotingController } from './admin-voting.controller';
import { VotingService } from './voting.service';

@Module({
  imports: [DatabaseModule, StudentAuthModule],
  controllers: [VotingController, AdminVotingController],
  providers: [VotingService],
  exports: [VotingService],
})
export class VotingModule {}
