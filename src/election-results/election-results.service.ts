import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { DatabaseService } from '../database/database.service';

export interface ElectionRecord {
  id: string;
  title: string;
  status: string;
}

export interface PositionResult {
  position_id: string;
  position_title: string;
  candidate_id: string | null;
  candidate_name: string | null;
  academic_level: string | null;
  photo_url: string | null;
  votes: number;
  percentage: number;
}

export interface TurnoutStatistics {
  total_voters: string;
  total_voted: string;
  turnout_percentage: string;
  total_ballots: string;
}

export interface CandidateResult {
  candidateId: string;
  candidateName: string;
  academicLevel: string | null;
  photoUrl: string | null;
  votes: number;
  percentage: number;
}

export interface PositionSummary {
  positionId: string;
  positionTitle: string;
  totalVotes: number;
  candidates: CandidateResult[];
  winners: {
    candidateId: string;
    candidateName: string;
    votes: number;
  }[];
  isTie: boolean;
}

@Injectable()
export class ElectionResultsService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getElectionResults(electionId: string) {
    return this.databaseService.transaction(async (client) => {
      // All result queries use the same database transaction.

      const electionResult = await client.query<ElectionRecord>(
        `SELECT id, title, status
         FROM elections
         WHERE id = $1`,
        [electionId],
      );

      const election = electionResult.rows[0];

      if (!election) {
        throw new NotFoundException('Election not found');
      }

      if (election.status !== 'closed') {
        throw new BadRequestException(
          'Election results are only available after the election has closed',
        );
      }

      const turnoutResult = await client.query<TurnoutStatistics>(
        `SELECT
          COUNT(ev.id)::TEXT AS total_voters,

          COUNT(ev.id)
            FILTER (WHERE ev.has_voted = TRUE)::TEXT AS total_voted,

          COALESCE(
            ROUND(
              COUNT(ev.id) FILTER (WHERE ev.has_voted = TRUE) * 100.0
              / NULLIF(COUNT(ev.id), 0),
              2
            ),
            0
          )::TEXT AS turnout_percentage,

          (
            SELECT COUNT(*)::TEXT
            FROM election_ballots
            WHERE election_id = $1
          ) AS total_ballots

        FROM election_voters ev
        WHERE ev.election_id = $1`,
        [electionId],
      );

      const turnout = turnoutResult.rows[0];

      const results = await client.query<PositionResult>(
        `WITH candidate_votes AS (
          SELECT
            ep.id AS position_id,
            ep.title AS position_title,
            c.id AS candidate_id,
            c.full_name AS candidate_name,
            c.academic_level,
            c.photo_url,
            COUNT(bs.id)::INTEGER AS votes

          FROM election_positions ep

          LEFT JOIN candidates c
            ON c.position_id = ep.id
            AND c.status = 'approved'

          LEFT JOIN ballot_selections bs
            ON bs.candidate_id = c.id
            AND bs.election_id = $1

          WHERE ep.election_id = $1

          GROUP BY
            ep.id,
            ep.title,
            ep.display_order,
            ep.created_at,
            c.id,
            c.full_name,
            c.academic_level,
            c.photo_url,
            c.created_at
        ),

        position_totals AS (
          SELECT
            *,
            SUM(votes) OVER (
              PARTITION BY position_id
            ) AS total_position_votes

          FROM candidate_votes
        )

        SELECT
          position_id,
          position_title,
          candidate_id,
          candidate_name,
          academic_level,
          photo_url,
          votes,

          COALESCE(
            ROUND(
              votes * 100.0 / NULLIF(total_position_votes, 0),
              2
            ),
            0
          )::FLOAT AS percentage

        FROM position_totals

        ORDER BY
          position_title ASC,
          votes DESC NULLS LAST,
          candidate_name ASC NULLS LAST`,
        [electionId],
      );

      const positions = new Map<string, PositionSummary>();

      for (const result of results.rows) {
        if (!positions.has(result.position_id)) {
          positions.set(result.position_id, {
            positionId: result.position_id,
            positionTitle: result.position_title,
            totalVotes: 0,
            candidates: [],
            winners: [],
            isTie: false,
          });
        }

        const position = positions.get(result.position_id)!;

        // A LEFT JOIN can return a position with no approved candidates.
        if (result.candidate_id === null) {
          continue;
        }

        position.totalVotes += result.votes;

        position.candidates.push({
          candidateId: result.candidate_id,
          candidateName: result.candidate_name ?? '',
          academicLevel: result.academic_level,
          photoUrl: result.photo_url,
          votes: result.votes,
          percentage: result.percentage,
        });
      }

      for (const position of positions.values()) {
        if (position.candidates.length === 0) {
          continue;
        }

        const highestVotes = Math.max(
          ...position.candidates.map((candidate) => candidate.votes),
        );

        // Do not declare a winner when no votes were cast for this position.
        if (highestVotes === 0) {
          continue;
        }

        position.winners = position.candidates
          .filter((candidate) => candidate.votes === highestVotes)
          .map((candidate) => ({
            candidateId: candidate.candidateId,
            candidateName: candidate.candidateName,
            votes: candidate.votes,
          }));

        position.isTie = position.winners.length > 1;
      }

      const totalVoters = Number(turnout.total_voters);
      const totalVoted = Number(turnout.total_voted);

      return {
        election: {
          id: election.id,
          title: election.title,
          status: election.status,
        },
        statistics: {
          totalVoters,
          totalVoted,
          totalNotVoted: totalVoters - totalVoted,
          totalBallots: Number(turnout.total_ballots),
          turnoutPercentage: Number(turnout.turnout_percentage),
        },
        positions: Array.from(positions.values()),
      };
    });
  }
}
