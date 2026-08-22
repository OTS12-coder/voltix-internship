// backend/src/config/db.js
// ---------------------------------------------------------------------------
// PostgreSQL database layer for the VOLTIX Internship platform.
// Uses the `pg` library with a connection pool. Exposes a `db` object whose
// API intentionally mirrors the old SQLite DatabaseSync surface so the rest
// of the codebase requires only minimal changes.
// ---------------------------------------------------------------------------

import { Pool } from 'pg';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { config } from './env.js';
import { hashPassword } from '../utils/password.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const pool = new Pool({ connectionString: config.databaseUrl });

pool.on('error', (err) => {
  console.error('[db] Unexpected pool error:', err);
});

async function getClient() {
  return pool.connect();
}

function replacePlaceholders(sql) {
  let i = 1;
  return sql.replace(/\?/g, () => '$' + (i++));
}

function normalizeDatetime(sql) {
  return sql.replace(/datetime\('now'\)/g, 'now()');
}

function normalizeSql(sql) {
  return normalizeDatetime(replacePlaceholders(sql));
}

class PgStatement {
  constructor(sql) {
    this.sql = sql;
  }

  async run(...args) {
    const sql = normalizeSql(this.sql);
    const trimmed = sql.trim().toUpperCase();
    const client = await getClient();
    try {
      if (trimmed.startsWith('INSERT') && !trimmed.includes('RETURNING')) {
        const result = await client.query(sql + ' RETURNING id', args);
        if (result.rows.length > 0) {
          return { lastInsertRowid: result.rows[0].id };
        }
        return {};
      }
      await client.query(sql, args);
      return {};
    } finally {
      client.release();
    }
  }

  async get(...args) {
    const sql = normalizeSql(this.sql);
    const client = await getClient();
    try {
      const result = await client.query(sql, args);
      return result.rows[0] || undefined;
    } finally {
      client.release();
    }
  }

  async all(...args) {
    const sql = normalizeSql(this.sql);
    const client = await getClient();
    try {
      const result = await client.query(sql, args);
      return result.rows;
    } finally {
      client.release();
    }
  }
}

export const db = {
  prepare(sql) {
    return new PgStatement(sql);
  },
  async exec(sql) {
    const statements = sql.split(';').map((s) => s.trim()).filter(Boolean);
    const client = await getClient();
    try {
      for (const stmt of statements) {
        const normalized = normalizeDatetime(stmt);
        await client.query(normalized, []);
      }
    } finally {
      client.release();
    }
  },
};

// --- Connection health check -----------------------------------------------
const health = await pool.query('SELECT NOW() AS now', []);
console.log(`[db] PostgreSQL connection test succeeded: ${health.rows[0].now}`);

// --- Schema -----------------------------------------------------------------
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                     SERIAL PRIMARY KEY,
  full_name              TEXT NOT NULL,
  email                  TEXT NOT NULL UNIQUE,
  password_hash          TEXT,
  role                   TEXT NOT NULL CHECK (role IN ('admin', 'intern')),
  track_id               INTEGER REFERENCES tracks(id),
  must_change_password   INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  session_version        INTEGER NOT NULL DEFAULT 0,
  last_password_change_at TIMESTAMP WITH TIME ZONE,
  created_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at             TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id                SERIAL PRIMARY KEY,
  user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash          TEXT NOT NULL,
  reset_token_hash  TEXT,
  expires_at        TIMESTAMP WITH TIME ZONE NOT NULL,
  used              INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1)),
  attempts          INTEGER NOT NULL DEFAULT 0,
  created_at        TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);

CREATE TABLE IF NOT EXISTS tracks (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS weeks (
  id            SERIAL PRIMARY KEY,
  track_id      INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  description   TEXT,
  week_number   INTEGER NOT NULL CHECK (week_number >= 1),
  start_date    TIMESTAMP WITH TIME ZONE,
  end_date      TIMESTAMP WITH TIME ZONE,
  is_published  INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  created_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(track_id, week_number)
);

CREATE TABLE IF NOT EXISTS tasks (
  id              SERIAL PRIMARY KEY,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  track_id        INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  week_id         INTEGER NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
  instructions    TEXT NOT NULL DEFAULT '',
  requirements    TEXT NOT NULL DEFAULT '',
  deliverable     TEXT NOT NULL DEFAULT '',
  deadline        TIMESTAMP WITH TIME ZONE NOT NULL,
  is_published    INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  is_required     INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1)),
  created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS submissions (
  id              SERIAL PRIMARY KEY,
  intern_id       INTEGER NOT NULL REFERENCES users(id),
  task_id         INTEGER NOT NULL REFERENCES tasks(id),
  status          TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'rejected')),
  github_url      TEXT,
  live_demo_url   TEXT,
  figma_url       TEXT,
  notes           TEXT NOT NULL DEFAULT '',
  file_reference  TEXT NOT NULL DEFAULT '{}',
  submitted_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  reviewed_at     TIMESTAMP WITH TIME ZONE,
  reviewed_by     INTEGER REFERENCES users(id),
  review_notes    TEXT NOT NULL DEFAULT '',
  is_current      INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS certificates (
  id              SERIAL PRIMARY KEY,
  certificate_id  TEXT NOT NULL UNIQUE,
  intern_id       INTEGER NOT NULL REFERENCES users(id),
  track_id        INTEGER NOT NULL REFERENCES tracks(id),
  issued_at       TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at      TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_certificates_certificate_id ON certificates(certificate_id);
CREATE INDEX IF NOT EXISTS idx_certificates_intern ON certificates(intern_id);
CREATE INDEX IF NOT EXISTS idx_certificates_track ON certificates(track_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_intern_track ON certificates(intern_id, track_id);

CREATE TABLE IF NOT EXISTS applications (
  id            SERIAL PRIMARY KEY,
  full_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT,
  university    TEXT NOT NULL,
  faculty       TEXT NOT NULL,
  age           INTEGER NOT NULL CHECK (age >= 13),
  track_id      INTEGER NOT NULL REFERENCES tracks(id),
  skill_level   TEXT CHECK (skill_level IN ('beginner', 'intermediate', 'advanced')),
  portfolio_url TEXT,
  motivation    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  submitted_at  TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at    TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_track  ON applications(track_id);
CREATE INDEX IF NOT EXISTS idx_weeks_track         ON weeks(track_id);
CREATE INDEX IF NOT EXISTS idx_tasks_track_week    ON tasks(track_id, week_id);
CREATE INDEX IF NOT EXISTS idx_tasks_published     ON tasks(is_published);
CREATE INDEX IF NOT EXISTS idx_submissions_intern  ON submissions(intern_id);
CREATE INDEX IF NOT EXISTS idx_submissions_task    ON submissions(task_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status  ON submissions(status);
`;

await db.exec(SCHEMA);

// --- Migrations -------------------------------------------------------------
try {
  await db.exec('ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1))');
} catch {
  // Column already exists — ignore.
}

try {
  await db.exec("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS file_reference TEXT NOT NULL DEFAULT '{}'");
} catch {
  // Column already exists — ignore.
}

try {
  await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1))');
} catch {
  // Column already exists — ignore.
}

try {
  await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0');
} catch {
  // Column already exists — ignore.
}

try {
  await db.exec('ALTER TABLE users ADD COLUMN IF NOT EXISTS last_password_change_at TIMESTAMP WITH TIME ZONE');
} catch {
  // Column already exists — ignore.
}

// --- Seed the initial tracks (idempotent) -----------------------------------
const seedTracks = [
  { name: 'Frontend Development', slug: 'frontend-development', description: 'HTML, CSS, JavaScript and responsive interfaces.' },
  { name: 'Data Analysis', slug: 'data-analysis', description: 'Data cleaning, exploration and visualization.' },
  { name: 'UI/UX Design', slug: 'ui-ux-design', description: 'Research, wireframing, prototyping and UX.' },
];

const trackCountRow = await db.prepare('SELECT COUNT(*) AS c FROM tracks').get();
const trackCount = trackCountRow ? Number(trackCountRow.c) : 0;
if (trackCount === 0) {
  const stmt = db.prepare(
    'INSERT INTO tracks (name, slug, description) VALUES ($1, $2, $3)'
  );
  for (const t of seedTracks) await stmt.run(t.name, t.slug, t.description);
  console.log('[db] Seeded initial tracks.');
}

// --- Seed the first admin if none exists ------------------------------------
const adminCountRow = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get();
const adminCount = adminCountRow ? Number(adminCountRow.c) : 0;
if (adminCount === 0) {
  const hash = hashPassword(config.admin.password);
  await db.prepare(
    'INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, $4)'
  ).run(config.admin.name, config.admin.email, hash, 'admin');
  console.log(`[db] Created bootstrap admin: ${config.admin.email}`);
}

// --- Seed weeks for existing tracks (idempotent) ----------------------------
const seedWeeks = [
  { title: 'Week 1', description: 'Foundations and orientation.', week_number: 1 },
  { title: 'Week 2', description: 'Core skills and practice.', week_number: 2 },
  { title: 'Week 3', description: 'Advanced topics and integration.', week_number: 3 },
  { title: 'Week 4', description: 'Capstone and presentation.', week_number: 4 },
];

const tracks = await db.prepare('SELECT id FROM tracks').all();
for (const track of tracks) {
  for (const w of seedWeeks) {
    const exists = await db.prepare('SELECT id FROM weeks WHERE track_id = $1 AND week_number = $2').get(track.id, w.week_number);
    if (!exists) {
      await db.prepare(
        'INSERT INTO weeks (track_id, title, description, week_number, is_published) VALUES ($1, $2, $3, $4, 1)'
      ).run(track.id, w.title, w.description, w.week_number);
    }
  }
}
console.log('[db] Ensured weeks are seeded for all tracks.');
