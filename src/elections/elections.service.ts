import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PoolClient } from 'pg';

import { DatabaseService } from '../database/database.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { CreateElectionDto } from './dto/create-election.dto';
import { UpdateElectionDto } from './dto/update-election.dto';
import { CreatePositionDto } from './dto/create-position.dto';
import { UpdatePositionDto } from './dto/update-position.dto';

export interface Election {
  id: string;
  title: string;
  description: string | null;
  status: 'draft' | 'scheduled' | 'active' | 'closed';
  starts_at: Date | null;
  ends_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ElectionPosition {
  id: string;
  election_id: string;
  title: string;
  description: string | null;
  display_order: number;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ElectionsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private validateDates(
    startsAt?: string | null,
    endsAt?: string | null,
  ): void {
    if (startsAt && endsAt) {
      if (new Date(startsAt).getTime() >= new Date(endsAt).getTime()) {
        throw new BadRequestException(
          'The election end date must be after its start date.',
        );
      }
    }
  }

  private validateStatusTransition(
    currentStatus: Election['status'],
    nextStatus: Election['status'],
  ): void {
    if (currentStatus === nextStatus) {
      return;
    }

    const allowedTransitions: Record<Election['status'], Election['status'][]> =
      {
        draft: ['scheduled'],
        scheduled: ['active'],
        active: ['closed'],
        closed: [],
      };

    if (!allowedTransitions[currentStatus].includes(nextStatus)) {
      throw new BadRequestException(
        `An election cannot move from ${currentStatus} to ${nextStatus}.`,
      );
    }
  }

  private async getEditableElectionWithClient(
    client: PoolClient,
    electionId: string,
  ): Promise<Election> {
    const result = await client.query<Election>(
      `SELECT *
       FROM elections
       WHERE id = $1
       FOR UPDATE`,
      [electionId],
    );

    const election = result.rows[0];

    if (!election) {
      throw new NotFoundException('Election not found.');
    }

    if (election.status === 'active' || election.status === 'closed') {
      throw new BadRequestException(
        'Positions cannot be modified after an election becomes active or closed.',
      );
    }

    return election;
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    );
  }

  // ELECTION MANAGEMENT

  async createElection(
    dto: CreateElectionDto,
    adminId: string,
  ): Promise<Election> {
    this.validateDates(dto.startsAt, dto.endsAt);

    const initialStatus = dto.status ?? 'draft';

    if (initialStatus !== 'draft' && initialStatus !== 'scheduled') {
      throw new BadRequestException(
        'A new election must start as a draft or scheduled election.',
      );
    }

    return this.databaseService.transaction(async (client) => {
      const result = await client.query<Election>(
        `INSERT INTO elections
          (title, description, status, starts_at, ends_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          dto.title.trim(),
          dto.description?.trim() || null,
          initialStatus,
          dto.startsAt ?? null,
          dto.endsAt ?? null,
        ],
      );

      const election = result.rows[0];

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action: 'ELECTION_CREATED',
        entityType: 'election',
        entityId: election.id,
        description: `Created election: ${election.title}`,
        metadata: {
          status: election.status,
          startsAt: election.starts_at,
          endsAt: election.ends_at,
        },
      });

      return election;
    });
  }

  async getAllElections(): Promise<Election[]> {
    const result = await this.databaseService.query<Election>(
      `SELECT * FROM elections ORDER BY created_at DESC`,
    );

    return result.rows;
  }

  async getElectionById(id: string): Promise<Election> {
    const result = await this.databaseService.query<Election>(
      `SELECT * FROM elections WHERE id = $1`,
      [id],
    );

    const election = result.rows[0];

    if (!election) {
      throw new NotFoundException('Election not found.');
    }

    return election;
  }

  async updateElection(
    id: string,
    dto: UpdateElectionDto,
    adminId: string,
  ): Promise<Election> {
    return this.databaseService.transaction(async (client) => {
      const electionResult = await client.query<Election>(
        `SELECT *
         FROM elections
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );

      const existingElection = electionResult.rows[0];

      if (!existingElection) {
        throw new NotFoundException('Election not found.');
      }

      if (existingElection.status === 'closed') {
        throw new BadRequestException('A closed election cannot be modified.');
      }

      const nextStatus = dto.status ?? existingElection.status;

      this.validateStatusTransition(existingElection.status, nextStatus);

      const isActiveElection = existingElection.status === 'active';

      // Active elections cannot have their start date changed.
      if (isActiveElection && dto.startsAt !== undefined) {
        throw new BadRequestException(
          'The start date of an active election cannot be changed.',
        );
      }

      // Only title, description, end date and closing an election
      // are permitted while an election is active.
      if (
        isActiveElection &&
        nextStatus !== 'active' &&
        nextStatus !== 'closed'
      ) {
        throw new BadRequestException(
          'An active election can only remain active or be closed.',
        );
      }

      const startsAt =
        existingElection.status !== 'active' && nextStatus === 'active'
          ? new Date().toISOString()
          : (existingElection.starts_at?.toISOString() ?? null);

      const endsAt =
        dto.endsAt ?? existingElection.ends_at?.toISOString() ?? null;

      this.validateDates(startsAt, endsAt);

      // An active election's end date cannot be moved into the past.
      if (
        isActiveElection &&
        dto.endsAt !== undefined &&
        new Date(dto.endsAt).getTime() <= Date.now()
      ) {
        throw new BadRequestException(
          'The end date of an active election must be in the future.',
        );
      }

      const updatedTitle = dto.title?.trim() ?? existingElection.title;
      const updatedDescription =
        dto.description?.trim() ?? existingElection.description;

      const result = await client.query<Election>(
        `UPDATE elections
         SET
           title = $1,
           description = $2,
           status = $3,
           starts_at = $4,
           ends_at = $5,
           updated_at = NOW()
         WHERE id = $6
         RETURNING *`,
        [updatedTitle, updatedDescription, nextStatus, startsAt, endsAt, id],
      );

      const updatedElection = result.rows[0];

      if (!updatedElection) {
        throw new NotFoundException('Election not found.');
      }

      let action = 'ELECTION_UPDATED';
      let description = `Updated election: ${updatedElection.title}`;

      if (existingElection.status !== updatedElection.status) {
        const lifecycleActions: Record<string, string> = {
          scheduled: 'ELECTION_SCHEDULED',
          active: 'ELECTION_ACTIVATED',
          closed: 'ELECTION_CLOSED',
        };

        const lifecycleDescriptions: Record<string, string> = {
          scheduled: `Scheduled election: ${updatedElection.title}`,
          active: `Activated election: ${updatedElection.title}`,
          closed: `Closed election: ${updatedElection.title}`,
        };

        action = lifecycleActions[updatedElection.status] ?? action;
        description =
          lifecycleDescriptions[updatedElection.status] ?? description;
      }

      await this.auditLogsService.recordActionWithClient(client, {
        adminId,
        action,
        entityType: 'election',
        entityId: updatedElection.id,
        description,
        metadata: {
          previousValues: {
            title: existingElection.title,
            description: existingElection.description,
            status: existingElection.status,
            startsAt: existingElection.starts_at,
            endsAt: existingElection.ends_at,
          },
          newValues: {
            title: updatedElection.title,
            description: updatedElection.description,
            status: updatedElection.status,
            startsAt: updatedElection.starts_at,
            endsAt: updatedElection.ends_at,
          },
        },
      });

      return updatedElection;
    });
  }

  // POSITION MANAGEMENT

  async createPosition(
    electionId: string,
    dto: CreatePositionDto,
    adminId: string,
  ): Promise<ElectionPosition> {
    try {
      return await this.databaseService.transaction(async (client) => {
        await this.getEditableElectionWithClient(client, electionId);

        const result = await client.query<ElectionPosition>(
          `INSERT INTO election_positions
            (election_id, title, description, display_order)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [
            electionId,
            dto.title.trim(),
            dto.description?.trim() || null,
            dto.displayOrder ?? 0,
          ],
        );

        const position = result.rows[0];

        await this.auditLogsService.recordActionWithClient(client, {
          adminId,
          action: 'POSITION_CREATED',
          entityType: 'election_position',
          entityId: position.id,
          description: `Created position: ${position.title}`,
          metadata: {
            electionId,
            displayOrder: position.display_order,
          },
        });

        return position;
      });
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(
          'A position with this title already exists in this election.',
        );
      }

      throw error;
    }
  }

  async getElectionPositions(electionId: string): Promise<ElectionPosition[]> {
    await this.getElectionById(electionId);

    const result = await this.databaseService.query<ElectionPosition>(
      `SELECT *
       FROM election_positions
       WHERE election_id = $1
       ORDER BY display_order ASC, created_at ASC`,
      [electionId],
    );

    return result.rows;
  }

  async updatePosition(
    positionId: string,
    dto: UpdatePositionDto,
    adminId: string,
  ): Promise<ElectionPosition> {
    try {
      return await this.databaseService.transaction(async (client) => {
        const positionResult = await client.query<ElectionPosition>(
          `SELECT *
           FROM election_positions
           WHERE id = $1`,
          [positionId],
        );

        const existingPosition = positionResult.rows[0];

        if (!existingPosition) {
          throw new NotFoundException('Election position not found.');
        }

        await this.getEditableElectionWithClient(
          client,
          existingPosition.election_id,
        );

        const result = await client.query<ElectionPosition>(
          `UPDATE election_positions
           SET
             title = $1,
             description = $2,
             display_order = $3,
             updated_at = NOW()
           WHERE id = $4
           RETURNING *`,
          [
            dto.title?.trim() ?? existingPosition.title,
            dto.description?.trim() ?? existingPosition.description,
            dto.displayOrder ?? existingPosition.display_order,
            positionId,
          ],
        );

        const updatedPosition = result.rows[0];

        if (!updatedPosition) {
          throw new NotFoundException('Election position not found.');
        }

        await this.auditLogsService.recordActionWithClient(client, {
          adminId,
          action: 'POSITION_UPDATED',
          entityType: 'election_position',
          entityId: updatedPosition.id,
          description: `Updated position: ${updatedPosition.title}`,
          metadata: {
            electionId: updatedPosition.election_id,
            previousTitle: existingPosition.title,
            newTitle: updatedPosition.title,
          },
        });

        return updatedPosition;
      });
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException(
          'A position with this title already exists in this election.',
        );
      }

      throw error;
    }
  }
}
