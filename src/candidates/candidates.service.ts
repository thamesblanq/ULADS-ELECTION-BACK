import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';

import { DatabaseService } from '../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateCandidateDto } from './dto/create-candidate.dto';
import { UpdateCandidateDto } from './dto/update-candidate.dto';

export interface Candidate {
  id: string;
  position_id: string;
  full_name: string;
  academic_level: string;
  manifesto: string | null;
  photo_url: string;
  status: 'pending' | 'approved' | 'rejected';
  created_by: string;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  rejection_reason: string | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class CandidatesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private async ensurePositionEditable(
    client: PoolClient,
    positionId: string,
  ): Promise<void> {
    const result = await client.query<{
      id: string;
      status: string;
    }>(
      `SELECT ep.id, e.status
       FROM election_positions ep
       JOIN elections e ON e.id = ep.election_id
       WHERE ep.id = $1
       FOR UPDATE OF e`,
      [positionId],
    );

    const position = result.rows[0];

    if (!position) {
      throw new NotFoundException('Election position not found');
    }

    if (position.status === 'active' || position.status === 'closed') {
      throw new BadRequestException(
        'Candidates cannot be modified after an election becomes active or closed',
      );
    }
  }

  private async findCandidate(candidateId: string): Promise<Candidate> {
    const result = await this.databaseService.query<Candidate>(
      `SELECT *
       FROM candidates
       WHERE id = $1`,
      [candidateId],
    );

    const candidate = result.rows[0];

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    return candidate;
  }

  private async findCandidateWithClient(
    client: PoolClient,
    candidateId: string,
  ): Promise<Candidate> {
    const result = await client.query<Candidate>(
      `SELECT *
       FROM candidates
       WHERE id = $1
       FOR UPDATE`,
      [candidateId],
    );

    const candidate = result.rows[0];

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }

    return candidate;
  }

  // CREATE CANDIDATE

  async createCandidate(
    positionId: string,
    dto: CreateCandidateDto,
    adminId: string,
  ): Promise<Candidate> {
    return this.databaseService.transaction(async (client) => {
      await this.ensurePositionEditable(client, positionId);

      const result = await client.query<Candidate>(
        `INSERT INTO candidates (
          position_id,
          full_name,
          academic_level,
          manifesto,
          photo_url,
          status,
          created_by
        )
        VALUES ($1, $2, $3, $4, $5, 'pending', $6)
        RETURNING *`,
        [
          positionId,
          dto.fullName.trim(),
          dto.academicLevel.trim(),
          dto.manifesto?.trim() ?? null,
          dto.photoUrl,
          adminId,
        ],
      );

      const candidate = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'CANDIDATE_CREATED',
        entityType: 'candidate',
        entityId: candidate.id,
        description: `Uploaded candidate: ${candidate.full_name}`,
        metadata: {
          positionId,
          academicLevel: candidate.academic_level,
          initialStatus: candidate.status,
        },
      });

      return candidate;
    });
  }

  // GET CANDIDATES

  async getCandidatesByPosition(positionId: string): Promise<Candidate[]> {
    const position = await this.databaseService.query<{ id: string }>(
      `SELECT id
       FROM election_positions
       WHERE id = $1`,
      [positionId],
    );

    if (!position.rows[0]) {
      throw new NotFoundException('Election position not found');
    }

    const result = await this.databaseService.query<Candidate>(
      `SELECT *
       FROM candidates
       WHERE position_id = $1
       ORDER BY created_at ASC`,
      [positionId],
    );

    return result.rows;
  }

  async getCandidate(candidateId: string): Promise<Candidate> {
    return this.findCandidate(candidateId);
  }

  // UPDATE CANDIDATE

  async updateCandidate(
    candidateId: string,
    dto: UpdateCandidateDto,
    adminId: string,
  ): Promise<Candidate> {
    return this.databaseService.transaction(async (client) => {
      const initialCandidate = await this.findCandidate(candidateId);

      await this.ensurePositionEditable(client, initialCandidate.position_id);

      const candidate = await this.findCandidateWithClient(client, candidateId);

      if (candidate.status !== 'pending') {
        throw new BadRequestException('Only pending candidates can be edited');
      }

      const updates: string[] = [];
      const values: (string | null)[] = [];

      if (dto.fullName !== undefined) {
        values.push(dto.fullName.trim());
        updates.push(`full_name = $${values.length}`);
      }

      if (dto.academicLevel !== undefined) {
        values.push(dto.academicLevel.trim());
        updates.push(`academic_level = $${values.length}`);
      }

      if (dto.photoUrl !== undefined) {
        values.push(dto.photoUrl);
        updates.push(`photo_url = $${values.length}`);
      }

      if (dto.manifesto !== undefined) {
        values.push(dto.manifesto.trim());
        updates.push(`manifesto = $${values.length}`);
      }

      if (updates.length === 0) {
        throw new BadRequestException('No candidate details were provided');
      }

      values.push(candidateId);

      const result = await client.query<Candidate>(
        `UPDATE candidates
         SET ${updates.join(', ')},
             updated_at = NOW()
         WHERE id = $${values.length}
         RETURNING *`,
        values,
      );

      const updatedCandidate = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'CANDIDATE_UPDATED',
        entityType: 'candidate',
        entityId: updatedCandidate.id,
        description: `Updated candidate: ${updatedCandidate.full_name}`,
        metadata: {
          changedFields: Object.keys(dto).filter(
            (key) => dto[key as keyof UpdateCandidateDto] !== undefined,
          ),
        },
      });

      return updatedCandidate;
    });
  }

  // APPROVE CANDIDATE

  async approveCandidate(
    candidateId: string,
    adminId: string,
  ): Promise<Candidate> {
    return this.databaseService.transaction(async (client) => {
      const initialCandidate = await this.findCandidate(candidateId);

      await this.ensurePositionEditable(client, initialCandidate.position_id);

      const candidate = await this.findCandidateWithClient(client, candidateId);

      if (candidate.status !== 'pending') {
        throw new ConflictException('Only pending candidates can be approved');
      }

      const result = await client.query<Candidate>(
        `UPDATE candidates
         SET status = 'approved',
             reviewed_by = $1,
             reviewed_at = NOW(),
             rejection_reason = NULL,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [adminId, candidateId],
      );

      const approvedCandidate = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'CANDIDATE_APPROVED',
        entityType: 'candidate',
        entityId: approvedCandidate.id,
        description: `Approved candidate: ${approvedCandidate.full_name}`,
        metadata: {
          previousStatus: candidate.status,
          newStatus: approvedCandidate.status,
          positionId: candidate.position_id,
        },
      });

      return approvedCandidate;
    });
  }

  async getApprovedCandidatesByPosition(
    positionId: string,
  ): Promise<Candidate[]> {
    const result = await this.databaseService.query<Candidate>(
      `SELECT c.*
     FROM candidates c
     JOIN election_positions ep ON ep.id = c.position_id
     JOIN elections e ON e.id = ep.election_id
     WHERE c.position_id = $1
       AND c.status = 'approved'
       AND e.status IN ('scheduled', 'active', 'closed')
     ORDER BY c.created_at ASC`,
      [positionId],
    );

    return result.rows;
  }

  // REJECT CANDIDATE

  async rejectCandidate(
    candidateId: string,
    adminId: string,
    reason: string,
  ): Promise<Candidate> {
    return this.databaseService.transaction(async (client) => {
      const initialCandidate = await this.findCandidate(candidateId);

      await this.ensurePositionEditable(client, initialCandidate.position_id);

      const candidate = await this.findCandidateWithClient(client, candidateId);

      if (candidate.status !== 'pending') {
        throw new ConflictException('Only pending candidates can be rejected');
      }

      const result = await client.query<Candidate>(
        `UPDATE candidates
         SET status = 'rejected',
             reviewed_by = $1,
             reviewed_at = NOW(),
             rejection_reason = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [adminId, reason.trim(), candidateId],
      );

      const rejectedCandidate = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'CANDIDATE_REJECTED',
        entityType: 'candidate',
        entityId: rejectedCandidate.id,
        description: `Rejected candidate: ${rejectedCandidate.full_name}`,
        metadata: {
          reason: rejectedCandidate.rejection_reason,
          positionId: candidate.position_id,
        },
      });

      return rejectedCandidate;
    });
  }
}
