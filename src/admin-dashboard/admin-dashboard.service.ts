import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface OverviewStatistics {
  total_students: string;
  approved_students: string;
  pending_registrations: string;
  rejected_registrations: string;
  total_elections: string;
  active_elections: string;
  upcoming_elections: string;
  closed_elections: string;
  total_candidates: string;
  pending_candidates: string;
  approved_candidates: string;
  total_voters: string;
  voters_who_voted: string;
}

export interface ElectionSummary {
  id: string;
  title: string;
  status: string;
  starts_at: Date | null;
  ends_at: Date | null;
  total_positions: string;
  total_candidates: string;
  approved_candidates: string;
  pending_candidates: string;
  total_voters: string;
  voters_who_voted: string;
  turnout_percentage: string;
}

export interface ActivityRecord {
  id: string;
  activity_type: string;
  description: string;
  created_at: Date;
}

@Injectable()
export class AdminDashboardService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getOverview() {
    const result = await this.databaseService.query<OverviewStatistics>(
      `SELECT
        (SELECT COUNT(*)::TEXT FROM students)
          AS total_students,

        (SELECT COUNT(*)::TEXT
         FROM students
         WHERE registration_status = 'approved')
          AS approved_students,

        (SELECT COUNT(*)::TEXT
         FROM students
         WHERE registration_status = 'pending')
          AS pending_registrations,

        (SELECT COUNT(*)::TEXT
         FROM students
         WHERE registration_status = 'rejected')
          AS rejected_registrations,

        (SELECT COUNT(*)::TEXT FROM elections)
          AS total_elections,

        (SELECT COUNT(*)::TEXT
         FROM elections
         WHERE status = 'active')
          AS active_elections,

        (SELECT COUNT(*)::TEXT
         FROM elections
         WHERE status = 'scheduled')
          AS upcoming_elections,

        (SELECT COUNT(*)::TEXT
         FROM elections
         WHERE status = 'closed')
          AS closed_elections,

        (SELECT COUNT(*)::TEXT FROM candidates)
          AS total_candidates,

        (SELECT COUNT(*)::TEXT
         FROM candidates
         WHERE status = 'pending')
          AS pending_candidates,

        (SELECT COUNT(*)::TEXT
         FROM candidates
         WHERE status = 'approved')
          AS approved_candidates,

        (SELECT COUNT(*)::TEXT FROM election_voters)
          AS total_voters,

        (SELECT COUNT(*)::TEXT
         FROM election_voters
         WHERE has_voted = TRUE)
          AS voters_who_voted`,
    );

    const stats = result.rows[0];

    const totalVoters = Number(stats.total_voters);
    const votersWhoVoted = Number(stats.voters_who_voted);

    return {
      students: {
        total: Number(stats.total_students),
        approved: Number(stats.approved_students),
        pending: Number(stats.pending_registrations),
        rejected: Number(stats.rejected_registrations),
      },
      elections: {
        total: Number(stats.total_elections),
        active: Number(stats.active_elections),
        upcoming: Number(stats.upcoming_elections),
        closed: Number(stats.closed_elections),
      },
      candidates: {
        total: Number(stats.total_candidates),
        pending: Number(stats.pending_candidates),
        approved: Number(stats.approved_candidates),
      },
      voters: {
        total: totalVoters,
        voted: votersWhoVoted,
        notVoted: totalVoters - votersWhoVoted,
        turnoutPercentage:
          totalVoters === 0
            ? 0
            : Number(((votersWhoVoted / totalVoters) * 100).toFixed(2)),
      },
    };
  }

  async getElectionSummaries(): Promise<ElectionSummary[]> {
    const result = await this.databaseService.query<ElectionSummary>(
      `SELECT
        e.id,
        e.title,
        e.status,
        e.starts_at,
        e.ends_at,

        (
          SELECT COUNT(*)::TEXT
          FROM election_positions ep
          WHERE ep.election_id = e.id
        ) AS total_positions,

        (
          SELECT COUNT(*)::TEXT
          FROM candidates c
          INNER JOIN election_positions ep
            ON ep.id = c.position_id
          WHERE ep.election_id = e.id
        ) AS total_candidates,

        (
          SELECT COUNT(*)::TEXT
          FROM candidates c
          INNER JOIN election_positions ep
            ON ep.id = c.position_id
          WHERE ep.election_id = e.id
            AND c.status = 'approved'
        ) AS approved_candidates,

        (
          SELECT COUNT(*)::TEXT
          FROM candidates c
          INNER JOIN election_positions ep
            ON ep.id = c.position_id
          WHERE ep.election_id = e.id
            AND c.status = 'pending'
        ) AS pending_candidates,

        (
          SELECT COUNT(*)::TEXT
          FROM election_voters ev
          WHERE ev.election_id = e.id
        ) AS total_voters,

        (
          SELECT COUNT(*)::TEXT
          FROM election_voters ev
          WHERE ev.election_id = e.id
            AND ev.has_voted = TRUE
        ) AS voters_who_voted,

        COALESCE(
          (
            SELECT ROUND(
              COUNT(*) FILTER (WHERE ev.has_voted = TRUE) * 100.0
              / NULLIF(COUNT(*), 0),
              2
            )::TEXT
            FROM election_voters ev
            WHERE ev.election_id = e.id
          ),
          '0'
        ) AS turnout_percentage

      FROM elections e
      ORDER BY e.created_at DESC`,
    );

    return result.rows;
  }

  async getRecentActivity(): Promise<ActivityRecord[]> {
    const result = await this.databaseService.query<ActivityRecord>(
      `SELECT *
       FROM (
         SELECT
           s.id,
           'student_registration'::TEXT AS activity_type,
           'Student ' || s.matric_number ||
             ' submitted a registration' AS description,
           s.registration_submitted_at AS created_at
         FROM students s
         WHERE s.registration_submitted_at IS NOT NULL

         UNION ALL

         SELECT
           al.id,
           al.action AS activity_type,
           al.description,
           al.created_at
         FROM audit_logs al
       ) AS activities
       ORDER BY created_at DESC
       LIMIT 20`,
    );

    return result.rows;
  }
}
