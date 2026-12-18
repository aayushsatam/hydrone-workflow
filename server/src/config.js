const path = require('node:path');
const { z } = require('zod');

// Tests never read server/.env: it can hold real keys, and tests must not be able
// to send real messages or create real meetings.
if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4100),
  // Supabase pooler address, or pglite:memory for a throwaway in-process database.
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is not set (see .env.example)'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5174'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters (see .env.example)'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  LLM_API_KEY: z.string().default(''),
  LLM_MODEL: z.string().default('claude-sonnet-5'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  MAIL_FROM: z.string().default(''),
  // Open sign-up. Closed on Vercel unless set to "true".
  ALLOW_SIGNUP: z
    .enum(['true', 'false'])
    .default(process.env.VERCEL ? 'false' : 'true')
    .transform((v) => v === 'true'),
  // Protects /api/cron, which runs the scheduled jobs when there is no server.
  CRON_SECRET: z.string().default(''),
  WHATSAPP_MODE: z.enum(['direct', 'relay']).default('direct'),
  WHATSAPP_API_URL: z.string().default(''),
  WHATSAPP_API_TOKEN: z.string().default(''),
  WHATSAPP_SESSION_ID: z.string().default(''),
  ZOOM_ACCOUNT_ID: z.string().default(''),
  ZOOM_CLIENT_ID: z.string().default(''),
  ZOOM_CLIENT_SECRET: z.string().default(''),
  // The Zoom user who hosts: "me" or their Zoom email.
  ZOOM_USER: z.string().default('me'),
});

const env = { ...process.env };
// Tests need no .env file.
if (env.NODE_ENV === 'test') {
  env.JWT_SECRET ||= 'test-only-secret-'.repeat(3);
  env.DATABASE_URL ||= 'pglite:memory';
}

// On Vercel the site's own address is known without setting it by hand.
if (!env.CLIENT_ORIGIN && env.VERCEL_PROJECT_PRODUCTION_URL) {
  env.CLIENT_ORIGIN = `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
}

module.exports = schema.parse(env);
