import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';

import { DatabaseService } from '../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

export interface ElectionVoter {
  id: string;
  election_id: string;
  student_id: string;
  matric_number: string;
  full_name: string | null;
  email: string;
  academic_class_snapshot: string;
  has_voted: boolean;
  enrolled_at: Date;
  enrolled_by: string | null;
}

export interface VoterStatistics {
  total_voters: number;
  voted: number;
  not_voted: number;
}

@Injectable()
export class ElectionVotersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private async ensureElectionEditable(
    client: PoolClient,
    electionId: string,
  ): Promise<void> {
    const result = await client.query<{
      id: string;
      status: string;
    }>(
      `SELECT id, status
       FROM elections
       WHERE id = $1
       FOR UPDATE`,
      [electionId],
    );

    const election = result.rows[0];

    if (!election) {
      throw new NotFoundException('Election not found');
    }

    if (election.status === 'active' || election.status === 'closed') {
      throw new BadRequestException(
        'Voters cannot be modified after an election becomes active',
      );
    }
  }

  // ADMIN: ENROLL ALL ELIGIBLE STUDENTS

  async enrollEligibleStudents(
    electionId: string,
    adminId: string,
  ): Promise<{ message: string; enrolledCount: number }> {
    return this.databaseService.transaction(async (client) => {
      await this.ensureElectionEditable(client, electionId);

      const result = await client.query(
        `INSERT INTO election_voters (
          election_id,
          student_id,
          academic_class_snapshot,
          enrolled_by
        )
        SELECT
          $1,
          s.id,
          s.academic_class,
          $2
        FROM students s
        WHERE s.registration_status = 'approved'
        ON CONFLICT (election_id, student_id) DO NOTHING`,
        [electionId, adminId],
      );

      const enrolledCount = result.rowCount ?? 0;

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'ELECTION_VOTERS_ENROLLED',
        entityType: 'election',
        entityId: electionId,
        description: `Enrolled ${enrolledCount} eligible student(s) into an election`,
        metadata: {
          enrolledCount,
        },
      });

      return {
        message: 'Eligible students enrolled successfully',
        enrolledCount,
      };
    });
  }

  // ADMIN: VIEW ELECTION VOTERS

  async getElectionVoters(
    electionId: string,
    search?: string,
  ): Promise<ElectionVoter[]> {
    const election = await this.databaseService.query(
      `SELECT id FROM elections WHERE id = $1`,
      [electionId],
    );

    if (election.rows.length === 0) {
      throw new NotFoundException('Election not found');
    }

    const result = await this.databaseService.query<ElectionVoter>(
      `SELECT
        ev.id,
        ev.election_id,
        ev.student_id,
        s.matric_number,
        s.full_name,
        s.email,
        ev.academic_class_snapshot,
        ev.has_voted,
        ev.enrolled_at,
        ev.enrolled_by
      FROM election_voters ev
      INNER JOIN students s ON s.id = ev.student_id
      WHERE ev.election_id = $1
      AND (
        $2::TEXT IS NULL
        OR s.matric_number ILIKE '%' || $2 || '%'
        OR s.full_name ILIKE '%' || $2 || '%'
        OR s.email ILIKE '%' || $2 || '%'
      )
      ORDER BY s.full_name ASC NULLS LAST, s.matric_number ASC`,
      [electionId, search?.trim() || null],
    );

    return result.rows;
  }

  // ADMIN: VIEW VOTER STATISTICS

  async getVoterStatistics(electionId: string): Promise<VoterStatistics> {
    const election = await this.databaseService.query(
      `SELECT id FROM elections WHERE id = $1`,
      [electionId],
    );

    if (election.rows.length === 0) {
      throw new NotFoundException('Election not found');
    }

    const result = await this.databaseService.query<{
      total_voters: string;
      voted: string;
      not_voted: string;
    }>(
      `SELECT
        COUNT(*)::TEXT AS total_voters,
        COUNT(*) FILTER (WHERE has_voted = TRUE)::TEXT AS voted,
        COUNT(*) FILTER (WHERE has_voted = FALSE)::TEXT AS not_voted
      FROM election_voters
      WHERE election_id = $1`,
      [electionId],
    );

    const statistics = result.rows[0];

    return {
      total_voters: Number(statistics.total_voters),
      voted: Number(statistics.voted),
      not_voted: Number(statistics.not_voted),
    };
  }

  // ADMIN: REMOVE A VOTER

  async removeVoter(
    electionId: string,
    studentId: string,
    adminId: string,
  ): Promise<{ message: string }> {
    return this.databaseService.transaction(async (client) => {
      await this.ensureElectionEditable(client, electionId);

      const voterResult = await client.query<{
        id: string;
        matric_number: string;
        full_name: string | null;
      }>(
        `SELECT
          ev.id,
          s.matric_number,
          s.full_name
        FROM election_voters ev
        INNER JOIN students s ON s.id = ev.student_id
        WHERE ev.election_id = $1
          AND ev.student_id = $2
        FOR UPDATE OF ev`,
        [electionId, studentId],
      );

      const voter = voterResult.rows[0];

      if (!voter) {
        throw new NotFoundException('Voter was not found in this election');
      }

      await client.query(
        `DELETE FROM election_voters
         WHERE election_id = $1
           AND student_id = $2`,
        [electionId, studentId],
      );

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'ELECTION_VOTER_REMOVED',
        entityType: 'election',
        entityId: electionId,
        description: `Removed ${voter.full_name ?? voter.matric_number} (${voter.matric_number}) from an election`,
        metadata: {
          studentId,
          matricNumber: voter.matric_number,
          fullName: voter.full_name,
        },
      });

      return { message: 'Voter removed successfully' };
    });
  }
}
