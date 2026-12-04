import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().min(1, 'DIRECT_URL is required'),
  DATABASE_CONNECTION_LIMIT: z.coerce.number().int().min(1).max(100).default(5),
  DATABASE_POOL_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(300).default(30),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: z.stringbool().default(false),
  REFRESH_COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  SUPABASE_STORAGE_BUCKET: z.string().min(1, 'SUPABASE_STORAGE_BUCKET is required'),
  APP_BASE_URL: z.url().default('http://localhost:5173'),
  INVITATION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(168),
  EMAIL_PROVIDER: z.enum(['console', 'smtp']).default('console'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  AUDIO_MAX_SIZE_MB: z.coerce.number().int().min(1).max(500).default(50),
  AUDIO_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  AI_MODE: z.enum(['mock', 'live']).default('mock'),
  AI_MEETING_API_URL: z.url().optional(),
  AI_MEETING_API_KEY: z.string().optional(),
  AI_WORKFLOW_API_URL: z.url().optional(),
  AI_WORKFLOW_API_KEY: z.string().optional(),
  AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  AI_REQUEST_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  NOTIFICATION_JOB_ENABLED: z.stringbool().default(true),
  NOTIFICATION_JOB_INTERVAL_MS: z.coerce.number().int().min(10000).max(86400000).default(300000),
  DEADLINE_REMINDER_HOURS: z.coerce.number().int().min(1).max(336).default(24)
}).superRefine((config, context) => {
  if (config.EMAIL_PROVIDER === 'smtp') {
    for (const key of ['SMTP_HOST', 'SMTP_FROM']) {
      if (!config[key]) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when EMAIL_PROVIDER=smtp`
        });
      }
    }

    if (Boolean(config.SMTP_USER) !== Boolean(config.SMTP_PASSWORD)) {
      context.addIssue({
        code: 'custom',
        path: ['SMTP_USER'],
        message: 'SMTP_USER and SMTP_PASSWORD must be configured together'
      });
    }
  }

  if (config.AI_MODE === 'live') {
    for (const key of [
      'AI_MEETING_API_URL',
      'AI_MEETING_API_KEY',
      'AI_WORKFLOW_API_URL',
      'AI_WORKFLOW_API_KEY'
    ]) {
      if (!config[key]) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} is required when AI_MODE=live`
        });
      }
    }
  }
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  const missing = parsedEnv.error.issues
    .map(({ path, message }) => `${path.join('.')}: ${message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${missing}`);
}

export const env = Object.freeze(parsedEnv.data);
