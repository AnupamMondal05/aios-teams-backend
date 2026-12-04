import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis;

function getDatasourceUrl() {
  const url = new URL(env.DATABASE_URL);
  const isSupabasePooler = url.hostname.endsWith('.pooler.supabase.com');
  const isTransactionPooler =
    url.searchParams.get('pgbouncer') === 'true' || url.port === '6543';
  const shouldLimitPool = isTransactionPooler || isSupabasePooler;

  if (shouldLimitPool) {
    if (!url.searchParams.has('connection_limit')) {
      url.searchParams.set('connection_limit', String(env.DATABASE_CONNECTION_LIMIT));
    }
    if (!url.searchParams.has('pool_timeout')) {
      url.searchParams.set('pool_timeout', String(env.DATABASE_POOL_TIMEOUT_SECONDS));
    }
  }
  if (isSupabasePooler) {
    url.searchParams.delete('pgbouncer');
    if (!url.searchParams.has('sslmode')) {
      url.searchParams.set('sslmode', 'require');
    }
  }
  return url.toString();
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: getDatasourceUrl() } },
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
    transactionOptions: {
      maxWait: 10_000,
      timeout: 15_000
    }
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
