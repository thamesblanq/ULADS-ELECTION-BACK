import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../database/database.service';
import { SubmitBallotDto } from './dto/submit-ballot.dto';

export interface ElectionRecord {
  id: string;
  status: string;
}

export interface StudentRecord {
  id: string;
  academic_class: string;
}

export interface VoterRecord {
  id: string;
  has_voted: boolean;
}

export interface BallotRow {
  position_id: string;
  position_title: string;
  position_description: string | null;
  candidate_id: string | null;
  candidate_name: string | null;
  academic_level: string | null;
  photo_url: string | null;
  manifesto: string | null;
}

export interface BallotPosition {
  id: string;
  title: string;
  description: string | null;
  candidates: BallotCandidate[];
}

export interface BallotCandidate {
  id: string;
  fullName: string;
  academicLevel: string | null;
  photoUrl: string | null;
  manifesto: string | null;
}

@Injectable()
export class VotingService {
  constructor(private readonly databaseService: DatabaseService) {}

  // GET BALLOT

  async getBallot(electionId: string, studentId: string) {
    return this.databaseService.transaction(async (client) => {
      const electionResult = await client.query<ElectionRecord>(
        `SELECT id, status
         FROM elections
         WHERE id = $1
         FOR SHARE`,
        [electionId],
      );

      const election = electionResult.rows[0];

      if (!election) {
        throw new NotFoundException('Election not found');
      }

      if (election.status !== 'active') {
        throw new BadRequestException(
          'Voting is not currently open for this election',
        );
      }

      // Only approved students are eligible to vote.

      const studentResult = await client.query<StudentRecord>(
        `SELECT id, academic_class
         FROM students
         WHERE id = $1
           AND registration_status = 'approved'
         FOR SHARE`,
        [studentId],
      );

      const student = studentResult.rows[0];

      if (!student) {
        throw new ForbiddenException(
          'Only approved students can vote in this election',
        );
      }

      // Automatically create the voter's record.
      // No administrator enrolment is required.

      await client.query(
        `INSERT INTO election_voters (
          election_id,
          student_id,
          academic_class_snapshot
        )
        VALUES ($1, $2, $3)
        ON CONFLICT (election_id, student_id)
        DO NOTHING`,
        [electionId, studentId, student.academic_class],
      );

      const voterResult = await client.query<VoterRecord>(
        `SELECT id, has_voted
         FROM election_voters
         WHERE election_id = $1
           AND student_id = $2`,
        [electionId, studentId],
      );

      const voter = voterResult.rows[0];

      if (!voter) {
        throw new ConflictException(
          'Unable to establish your voting eligibility. Please try again.',
        );
      }

      // Retrieve positions and approved candidates.

      const result = await client.query<BallotRow>(
        `SELECT
          ep.id AS position_id,
          ep.title AS position_title,
          ep.description AS position_description,
          c.id AS candidate_id,
          c.full_name AS candidate_name,
          c.academic_level,
          c.photo_url,
          c.manifesto
        FROM election_positions ep
        LEFT JOIN candidates c
          ON c.position_id = ep.id
          AND c.status = 'approved'
        WHERE ep.election_id = $1
        ORDER BY
          ep.display_order ASC,
          ep.created_at ASC,
          c.created_at ASC`,
        [electionId],
      );

      const positions = new Map<string, BallotPosition>();

      for (const row of result.rows) {
        if (!positions.has(row.position_id)) {
          positions.set(row.position_id, {
            id: row.position_id,
            title: row.position_title,
            description: row.position_description,
            candidates: [],
          });
        }

        if (row.candidate_id) {
          positions.get(row.position_id)?.candidates.push({
            id: row.candidate_id,
            fullName: row.candidate_name ?? '',
            academicLevel: row.academic_level,
            photoUrl: row.photo_url,
            manifesto: row.manifesto,
          });
        }
      }

      return {
        electionId,
        hasVoted: voter.has_voted,
        positions: Array.from(positions.values()),
      };
    });
  }

  // SUBMIT BALLOT

  async submitBallot(
    electionId: string,
    studentId: string,
    dto: SubmitBallotDto,
  ) {
    const selections = dto.selections ?? [];

    const positionIds = selections.map((selection) => selection.positionId);

    if (new Set(positionIds).size !== positionIds.length) {
      throw new BadRequestException(
        'You cannot select more than one candidate for the same position',
      );
    }

    return this.databaseService.transaction(async (client) => {
      // Confirm that the election exists and is active.

      const electionResult = await client.query<ElectionRecord>(
        `SELECT id, status
         FROM elections
         WHERE id = $1
         FOR SHARE`,
        [electionId],
      );

      const election = electionResult.rows[0];

      if (!election) {
        throw new NotFoundException('Election not found');
      }

      if (election.status !== 'active') {
        throw new BadRequestException(
          'This election is not currently accepting votes',
        );
      }

      // Recheck approval inside the transaction.

      const studentResult = await client.query<StudentRecord>(
        `SELECT id, academic_class
         FROM students
         WHERE id = $1
           AND registration_status = 'approved'
         FOR SHARE`,
        [studentId],
      );

      const student = studentResult.rows[0];

      if (!student) {
        throw new ForbiddenException(
          'Only approved students can vote in this election',
        );
      }

      // Automatically establish the student's voter record.

      await client.query(
        `INSERT INTO election_voters (
          election_id,
          student_id,
          academic_class_snapshot
        )
        VALUES ($1, $2, $3)
        ON CONFLICT (election_id, student_id)
        DO NOTHING`,
        [electionId, studentId, student.academic_class],
      );

      // Lock the voter record to prevent concurrent duplicate submissions.

      const voterResult = await client.query<VoterRecord>(
        `SELECT id, has_voted
         FROM election_voters
         WHERE election_id = $1
           AND student_id = $2
         FOR UPDATE`,
        [electionId, studentId],
      );

      const voter = voterResult.rows[0];

      if (!voter) {
        throw new ConflictException(
          'Unable to establish your voting eligibility. Please try again.',
        );
      }

      if (voter.has_voted) {
        throw new ConflictException('You have already submitted your ballot');
      }

      // Validate every candidate selection.

      for (const selection of selections) {
        const candidateResult = await client.query(
          `SELECT c.id
           FROM candidates c
           INNER JOIN election_positions ep
             ON ep.id = c.position_id
           WHERE c.id = $1
             AND ep.id = $2
             AND ep.election_id = $3
             AND c.status = 'approved'`,
          [selection.candidateId, selection.positionId, electionId],
        );

        if (candidateResult.rows.length === 0) {
          throw new BadRequestException(
            'One or more selected candidates are invalid or not approved for this election',
          );
        }
      }

      // Create an anonymous ballot.
      // The student's identity is not stored in this table.

      const ballotResult = await client.query<{
        id: string;
        submitted_at: Date;
      }>(
        `INSERT INTO election_ballots (election_id)
         VALUES ($1)
         RETURNING id, submitted_at`,
        [electionId],
      );

      const ballot = ballotResult.rows[0];

      // Store candidate selections.
      // An empty selections array represents abstention on every position.

      for (const selection of selections) {
        await client.query(
          `INSERT INTO ballot_selections (
            ballot_id,
            election_id,
            position_id,
            candidate_id
          )
          VALUES ($1, $2, $3, $4)`,
          [ballot.id, electionId, selection.positionId, selection.candidateId],
        );
      }

      // Update the separate voter participation record.

      await client.query(
        `UPDATE election_voters
         SET has_voted = TRUE
         WHERE id = $1`,
        [voter.id],
      );

      return {
        message: 'Your ballot has been submitted successfully',
        submittedAt: ballot.submitted_at,
      };
    });
  }
}
