import dotenv from 'dotenv';

dotenv.config();
const configuredDatabaseUrl = process.env.DATABASE_URL;
dotenv.config({ path: '.env.test', override: true });

process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = 'console';
process.env.AI_MODE = 'mock';
process.env.PORT ??= '3000';
if (process.env.TEST_DATABASE_URL && process.env.TEST_DATABASE_URL === configuredDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL must be separate from DATABASE_URL.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://test:test@localhost:5432/aios_test';
process.env.DIRECT_URL = process.env.TEST_DIRECT_URL ?? process.env.DATABASE_URL;
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-that-is-at-least-32-characters';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-that-is-at-least-32-characters';
process.env.ACCESS_TOKEN_TTL ??= '15m';
process.env.REFRESH_TOKEN_TTL_DAYS ??= '30';
process.env.COOKIE_SECURE ??= 'false';
process.env.CORS_ORIGIN ??= 'http://localhost:5173';
process.env.SUPABASE_URL ??= 'https://test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ??= 'test-service-role-key';
process.env.SUPABASE_STORAGE_BUCKET ??= 'meeting-audio';
