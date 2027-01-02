import {verifiedPostgresTransport} from './postgres-transport.ts';
import {isProductionRuntime} from './runtime.ts';
import {safeErrorDiagnostic} from './safe-error.ts';
import { Pool, type PoolClient, type PoolConfig } from 'pg';

let pool: Pool | null = null;

function requirePostgresUrl(): string {
  const url = process.env.KAPITECH_POSTGRES_URL?.trim();
  if (!url) {
    throw new Error(
      'KAPITECH_POSTGRES_URL is not configured. PostgreSQL access is opt-in and never falls back to the JSON database.'
    );
  }
  return url;
}

function readPositiveIntegerEnv(name: string, fallback: number, upper=Number.MAX_SAFE_INTEGER): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value>upper) {
    throw new Error(`${name} must be a positive integer within its operational bound.`);
  }
  return value;
}

export class BoundedPostgresPool extends Pool{
  constructor(config:PoolConfig,readonly maxWaiters:number){super(config);}
  connect():Promise<PoolClient>;
  connect(callback:(error:Error|undefined,client:PoolClient|undefined,done:(release?:any)=>void)=>void):void;
  connect(callback?: (error:Error|undefined,client:PoolClient|undefined,done:(release?:any)=>void)=>void):Promise<PoolClient>|void{
    if(this.waitingCount>=this.maxWaiters && this.idleCount===0){
      const error=Object.assign(new Error('Database queue is temporarily full.'),{code:'AMS_DB_BUSY',status:503});
      if(callback){queueMicrotask(()=>callback(error,undefined,()=>{}));return;}
      return Promise.reject(error);
    }
    if(callback){super.connect(callback);return;}
    return super.connect();
  }
}
export function getPostgresPool(): Pool {
  if (pool) return pool;

  pool = new BoundedPostgresPool({
    ...verifiedPostgresTransport(requirePostgresUrl(),process.env,isProductionRuntime()),
    max: readPositiveIntegerEnv('KAPITECH_POSTGRES_POOL_MAX', 10, 32),
    idleTimeoutMillis: readPositiveIntegerEnv('KAPITECH_POSTGRES_IDLE_TIMEOUT_MS', 10_000, 60_000),
    connectionTimeoutMillis: readPositiveIntegerEnv('KAPITECH_POSTGRES_CONNECTION_TIMEOUT_MS', 5_000, 15_000),
    statement_timeout: readPositiveIntegerEnv('KAPITECH_POSTGRES_STATEMENT_TIMEOUT_MS', 15_000, 60_000),
    query_timeout: readPositiveIntegerEnv('KAPITECH_POSTGRES_STATEMENT_TIMEOUT_MS', 15_000, 60_000)+5_000,
    idle_in_transaction_session_timeout:60_000,
    application_name: 'kapitech-ams'
  },readPositiveIntegerEnv('KAPITECH_POSTGRES_MAX_WAITERS',32,128));

  pool.on('error', (error) => {
    console.error('[PostgreSQL] Idle client error:', safeErrorDiagnostic(error));
  });

  return pool;
}

export async function query(text: string, values: unknown[] = []): Promise<unknown> {
  return getPostgresPool().query(text, values);
}

function isRetryableTransactionError(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code || '')
    : '';
  return code === '40001' || code === '40P01';
}

export async function withPostgresTransaction<T>(
  operation: (client: PoolClient) => Promise<T>
): Promise<T> {
  const maxRetries = 2;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const client = await getPostgresPool().connect();
    let releaseError:Error|undefined;
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError=rollbackError instanceof Error?rollbackError:Error('Transaction state uncertain');
        console.error('[PostgreSQL] Transaction rollback failed:', safeErrorDiagnostic(rollbackError));
      }
      if (releaseError || !isRetryableTransactionError(error) || attempt === maxRetries) throw error;
      console.warn(`[PostgreSQL] Retrying transient transaction failure (attempt ${attempt + 2}/${maxRetries + 1}).`);
    } finally {
      client.release(releaseError);
    }
  }

  throw new Error('PostgreSQL transaction retry loop exited unexpectedly.');
}

export async function checkPostgresConnection(): Promise<{ ok: boolean; latencyMs: number }> {
  const startedAt = Date.now();
  await query('SELECT 1');
  return { ok: true, latencyMs: Date.now() - startedAt };
}

export async function closePostgresPool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}
