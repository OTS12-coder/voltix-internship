// backend/src/config/env.js
// ---------------------------------------------------------------------------
// Loads environment configuration. Reads a local ".env" file (if present) and
// merges it with process.env. process.env always wins so the host/secret
// manager can override values without editing files.
// No third-party dotenv dependency is used on purpose: the loader is tiny,
// dependency-free, and easy to audit.
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '..', '.env');

function loadDotEnv() {
  const parsed = {};
  try {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      parsed[key] = value;
    }
  } catch {
    // No .env file — fall back entirely to process.env.
  }
  return parsed;
}

const dotenv = loadDotEnv();

function get(key, fallback) {
  return process.env[key] ?? dotenv[key] ?? fallback;
}

function getBool(key, fallback) {
  const v = get(key, fallback ? 'true' : 'false');
  return v === 'true' || v === '1' || v === 'yes';
}

const nodeEnv = get('NODE_ENV', 'development');
const isProduction = nodeEnv === 'production';

const authSecret = get('AUTH_SECRET', '');
if (isProduction && (!authSecret || authSecret.length < 16)) {
  throw new Error('AUTH_SECRET must be set to a long random value in production.');
}
if (!authSecret) {
  // Development convenience only. Never used in production (guarded above).
  console.warn('[env] AUTH_SECRET not set — using an insecure development secret. Set AUTH_SECRET for any non-local use.');
}

const allowedOrigins = get('FRONTEND_ORIGIN', '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const databaseUrl = get('DATABASE_URL', '');
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for PostgreSQL connectivity.');
}

export const config = {
  nodeEnv,
  isProduction,
  host: get('HOST', '0.0.0.0'),
  port: parseInt(get('PORT', '4000'), 10),
  databaseUrl,
  authSecret: authSecret || 'insecure-dev-secret-do-not-use-in-production',
  tokenTtlSeconds: parseInt(get('TOKEN_TTL_SECONDS', '28800'), 10),
  allowedOrigins,
  cookieSecure: getBool('COOKIE_SECURE', isProduction),
  admin: {
    name: get('ADMIN_NAME', 'VOLTIX Admin'),
    email: get('ADMIN_EMAIL', 'admin@voltix-eg.com'),
    password: get('ADMIN_PASSWORD', 'ChangeMe123!'),
  },
  email: {
    from: get('SMTP_FROM', 'voltixeg6@gmail.com'),
    host: get('SMTP_HOST', ''),
    port: parseInt(get('SMTP_PORT', '587'), 10),
    secure: getBool('SMTP_SECURE', false),
    user: get('SMTP_USER', ''),
    pass: get('SMTP_PASS', ''),
  },
  internshipPlatformUrl: get('INTERNSHIP_PLATFORM_URL', ''),
};
