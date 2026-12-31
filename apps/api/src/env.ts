import { z } from 'zod';

const bool = z.enum(['0', '1', 'true', 'false']).transform((v) => v === '1' || v === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().default(8710),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL jest wymagane'),
  /** Public base URL of the platform, e.g. https://garaze.example.pl (links in e-mails). */
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  /** Panel URL used in e-mails; defaults to PUBLIC_URL + /panel. */
  PANEL_URL: z.string().url().optional(),
  UPLOAD_DIR: z.string().default('./uploads'),
  /** Built front-ends: configurator/, panel/, embed.js (production image). */
  STATIC_DIR: z.string().optional(),
  /** Max inquiries per IP per hour. */
  INQUIRY_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
  /** Max login attempts per IP per 15 minutes. */
  LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
  /** Max temporary AR models per IP per hour (mobile networks share IPs). */
  AR_MODEL_RATE_LIMIT: z.coerce.number().int().min(1).default(60),
  TRUST_PROXY: bool.default(false),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_SECURE: bool.default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().optional(),
  COOKIE_SECURE: bool.default(true),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = envSchema.safeParse(source);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Nieprawidłowa konfiguracja środowiska:\n${msg}`);
  }
  return r.data;
}
