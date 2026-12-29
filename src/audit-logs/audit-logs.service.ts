import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';

export interface CreateAuditLogInput {
  adminId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, unknown> | null;
}

export interface AuditLog {
  id: string;
  admin_id: string | null;
  admin_email?: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  description: string;
  metadata: Record<string, unknown> | null;
  created_at: Date;
}

@Injectable()
export class AuditLogsService {
  constructor(private readonly database: DatabaseService) {}

  async recordAction(input: CreateAuditLogInput): Promise<AuditLog> {
    return this.database.transaction(async (client) => {
      return this.recordActionWithClient(client, input);
    });
  }

  async recordActionWithClient(
    client: PoolClient,
    input: CreateAuditLogInput,
  ): Promise<AuditLog> {
    const result = await client.query<AuditLog>(
      `
      INSERT INTO audit_logs (
        admin_id,
        action,
        entity_type,
        entity_id,
        description,
        metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING *
      `,
      [
        input.adminId,
        input.action,
        input.entityType,
        input.entityId ?? null,
        input.description,
        input.metadata ? JSON.stringify(input.metadata) : null,
      ],
    );

    return result.rows[0];
  }

  async getRecentLogs(limit = 100): Promise<AuditLog[]> {
    const safeLimit = Math.min(Math.max(limit, 1), 200);

    const result = await this.database.query<AuditLog>(
      `
      SELECT
        al.id,
        al.admin_id,
        a.email AS admin_email,
        al.action,
        al.entity_type,
        al.entity_id,
        al.description,
        al.metadata,
        al.created_at
      FROM audit_logs al
      LEFT JOIN admins a ON a.id = al.admin_id
      ORDER BY al.created_at DESC
      LIMIT $1
      `,
      [safeLimit],
    );

    return result.rows;
  }
}
