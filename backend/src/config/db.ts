import { Pool, PoolClient, QueryResultRow } from 'pg';
import { env } from './env';
import { logger } from '../utils/logger';

export const pool = new Pool({
  connectionString: env.databaseUrl,
  max: 20,
  idleTimeoutMillis: 30000,
});

pool.on('error', (err) => {
  // A background connection died (e.g. network blip). Don't crash the
  // whole process for that — pg will hand out a fresh connection on
  // the next query.
  logger.error('Unexpected error on idle Postgres connection', { err: err.message });
});

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
) {
  const start = Date.now();
  const result = await pool.query<T>(text, params);
  const ms = Date.now() - start;
  if (ms > 200) {
    logger.warn('Slow query', { ms, text: text.slice(0, 120) });
  }
  return result;
}

/**
 * Runs `fn` inside a single transaction. Rolls back automatically if `fn`
 * throws, and always releases the client back to the pool.
 */
export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
