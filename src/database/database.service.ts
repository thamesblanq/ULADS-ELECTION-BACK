import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, QueryResult, QueryResultRow, PoolClient } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

  constructor(private readonly configService: ConfigService) {
    const connectionString = this.configService.get<string>('DATABASE_URL');

    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured');
    }

    this.pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    this.pool.on('error', (error: Error) => {
      this.logger.error(`Unexpected PostgreSQL pool error: ${error.message}`);
    });
  }

  async onModuleInit(): Promise<void> {
    const maxAttempts = 5;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.pool.query('SELECT 1');

        this.logger.log('Connected to Neon PostgreSQL');
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        this.logger.error(
          `Database connection attempt ${attempt}/${maxAttempts} failed: ${message}`,
        );

        if (attempt === maxAttempts) {
          throw new Error(
            `Unable to connect to Neon PostgreSQL after ${maxAttempts} attempts`,
          );
        }

        const delay = Math.min(2000 * 2 ** (attempt - 1), 16000);

        this.logger.warn(
          `Retrying database connection in ${delay / 1000} seconds...`,
        );

        await new Promise<void>((resolve) => {
          setTimeout(resolve, delay);
        });
      }
    }
  }

  async transaction<T>(
    callback: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const result = await callback(client);

      await client.query('COMMIT');

      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
    this.logger.log('PostgreSQL connection pool closed');
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: (string | number | boolean | Date | null)[] = [],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(sql, params);
  }
}
