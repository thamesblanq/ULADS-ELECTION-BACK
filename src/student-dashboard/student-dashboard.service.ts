import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface StudentProfile {
  id: string;
  full_name: string | null;
  matric_number: string;
  email: string;
  academic_class: string;
}

export interface StudentElection {
  id: string;
  title: string;
  description: string | null;
  status: string;
  starts_at: Date | null;
  ends_at: Date | null;
  has_voted: boolean;
  enrolled_at: Date;
}

export interface ElectionCandidate {
  id: string;
  full_name: string;
  academic_level: string | null;
  manifesto: string | null;
  photo_url: string | null;
}

export interface ElectionPosition {
  id: string;
  title: string;
  description: string | null;
  display_order: number;
  candidates: ElectionCandidate[];
}

@Injectable()
export class StudentDashboardService {
  constructor(private readonly database: DatabaseService) {}

  private getElectionOrdering(): string {
    return `
      CASE
        WHEN e.status = 'active' THEN 1
        WHEN e.status = 'scheduled' THEN 2
        WHEN e.status = 'draft' THEN 3
        ELSE 4
      END,
      e.starts_at ASC NULLS LAST,
      e.created_at DESC
    `;
  }

  async getOverview(studentId: string) {
    return this.database.transaction(async (client) => {
      const studentResult = await client.query<StudentProfile>(
        `SELECT
          id,
          full_name,
          matric_number,
          email,
          academic_class
        FROM students
        WHERE id = $1
          AND registration_status = 'approved'`,
        [studentId],
      );

      const student = studentResult.rows[0];

      if (!student) {
        throw new NotFoundException('Student account not found.');
      }

      const electionsResult = await client.query<StudentElection>(
        `SELECT
          e.id,
          e.title,
          e.description,
          e.status,
          e.starts_at,
          e.ends_at,
          ev.has_voted,
          ev.enrolled_at
        FROM election_voters ev
        INNER JOIN elections e
          ON e.id = ev.election_id
        WHERE ev.student_id = $1
        ORDER BY ${this.getElectionOrdering()}`,
        [studentId],
      );

      const elections = electionsResult.rows;

      return {
        student,
        statistics: {
          totalElections: elections.length,
          activeElections: elections.filter(
            (election) => election.status === 'active',
          ).length,
          upcomingElections: elections.filter(
            (election) => election.status === 'scheduled',
          ).length,
          electionsVotedIn: elections.filter((election) => election.has_voted)
            .length,
        },
        elections,
      };
    });
  }

  async getElections(studentId: string): Promise<StudentElection[]> {
    const result = await this.database.query<StudentElection>(
      `SELECT
        e.id,
        e.title,
        e.description,
        e.status,
        e.starts_at,
        e.ends_at,
        ev.has_voted,
        ev.enrolled_at
      FROM election_voters ev
      INNER JOIN elections e
        ON e.id = ev.election_id
      WHERE ev.student_id = $1
      ORDER BY
        CASE
          WHEN e.status = 'active' THEN 1
          WHEN e.status = 'scheduled' THEN 2
          WHEN e.status = 'draft' THEN 3
          ELSE 4
        END,
        e.starts_at ASC NULLS LAST,
        e.created_at DESC`,
      [studentId],
    );

    return result.rows;
  }

  async getElectionDetails(studentId: string, electionId: string) {
    return this.database.transaction(async (client) => {
      const electionResult = await client.query<StudentElection>(
        `SELECT
          e.id,
          e.title,
          e.description,
          e.status,
          e.starts_at,
          e.ends_at,
          ev.has_voted,
          ev.enrolled_at
        FROM election_voters ev
        INNER JOIN elections e
          ON e.id = ev.election_id
        WHERE ev.student_id = $1
          AND e.id = $2`,
        [studentId, electionId],
      );

      const election = electionResult.rows[0];

      if (!election) {
        throw new NotFoundException(
          'Election not found or you are not enrolled.',
        );
      }

      const positionsResult = await client.query<ElectionPosition>(
        `SELECT
          ep.id,
          ep.title,
          ep.description,
          ep.display_order,
          COALESCE(
            (
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', c.id,
                  'full_name', c.full_name,
                  'academic_level', c.academic_level,
                  'manifesto', c.manifesto,
                  'photo_url', c.photo_url
                )
                ORDER BY c.created_at ASC
              )
              FROM candidates c
              WHERE c.position_id = ep.id
                AND c.status = 'approved'
            ),
            '[]'::JSONB
          ) AS candidates
        FROM election_positions ep
        WHERE ep.election_id = $1
        ORDER BY ep.display_order ASC, ep.created_at ASC`,
        [electionId],
      );

      return {
        election,
        positions: positionsResult.rows,
      };
    });
  }
}
