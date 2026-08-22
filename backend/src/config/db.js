// backend/src/config/db.js
// ---------------------------------------------------------------------------
// Opens the relational database and runs the schema migrations idempotently.
// Uses node:sqlite (SQLite) for the foundation so it runs anywhere with zero
// external services. The data-access layer (src/models/*) only talks to this
// single `db` instance, so swapping to Postgres/MySQL later means replacing
// this file and the SQL in the models — nothing else changes.
// ---------------------------------------------------------------------------

import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { dirname, isAbsolute, join } from 'node:path';
import { config } from './env.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = isAbsolute(config.dbPath)
  ? config.dbPath
  : join(__dirname, '..', '..', config.dbPath);

export const db = new DatabaseSync(dbPath);

// Foreign keys are off by default in SQLite — enable them for data integrity.
db.exec('PRAGMA foreign_keys = ON;');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name              TEXT NOT NULL,
  email                  TEXT NOT NULL UNIQUE,
  password_hash          TEXT,
  role                   TEXT NOT NULL CHECK (role IN ('admin', 'intern')),
  track_id               INTEGER REFERENCES tracks(id),
  must_change_password   INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  session_version        INTEGER NOT NULL DEFAULT 0,
  last_password_change_at TEXT,
  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS password_resets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash    TEXT NOT NULL,
  reset_token_hash TEXT,
  expires_at  TEXT NOT NULL,
  used        INTEGER NOT NULL DEFAULT 0 CHECK (used IN (0, 1)),
  attempts    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_expires ON password_resets(expires_at);

CREATE TABLE IF NOT EXISTS tracks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS weeks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id    INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT,
  week_number INTEGER NOT NULL CHECK (week_number >= 1),
  start_date  TEXT,
  end_date    TEXT,
  is_published INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(track_id, week_number)
);

CREATE TABLE IF NOT EXISTS tasks (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  track_id        INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  week_id         INTEGER NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
  instructions    TEXT NOT NULL DEFAULT '',
  requirements    TEXT NOT NULL DEFAULT '',
  deliverable     TEXT NOT NULL DEFAULT '',
  deadline        TEXT NOT NULL,
  is_published    INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
  is_required     INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1)),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS submissions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  intern_id       INTEGER NOT NULL REFERENCES users(id),
  task_id         INTEGER NOT NULL REFERENCES tasks(id),
  status          TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'approved', 'rejected')),
  github_url      TEXT,
  live_demo_url   TEXT,
  figma_url       TEXT,
  notes           TEXT NOT NULL DEFAULT '',
  file_reference  TEXT NOT NULL DEFAULT '{}',
  submitted_at    TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at     TEXT,
  reviewed_by     INTEGER REFERENCES users(id),
  review_notes    TEXT NOT NULL DEFAULT '',
  is_current      INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS certificates (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  certificate_id TEXT NOT NULL UNIQUE,
  intern_id      INTEGER NOT NULL REFERENCES users(id),
  track_id       INTEGER NOT NULL REFERENCES tracks(id),
  issued_at      TEXT NOT NULL DEFAULT (datetime('now')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_certificates_certificate_id ON certificates(certificate_id);
CREATE INDEX IF NOT EXISTS idx_certificates_intern ON certificates(intern_id);
CREATE INDEX IF NOT EXISTS idx_certificates_track ON certificates(track_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_certificates_intern_track ON certificates(intern_id, track_id);

CREATE TABLE IF NOT EXISTS applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name     TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  phone         TEXT NOT NULL,
  university    TEXT NOT NULL,
  faculty       TEXT NOT NULL,
  age           INTEGER NOT NULL CHECK (age >= 13),
  track_id      INTEGER NOT NULL REFERENCES tracks(id),
  skill_level   TEXT CHECK (skill_level IN ('beginner', 'intermediate', 'advanced')),
  portfolio_url TEXT,
  motivation    TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  submitted_at  TEXT NOT NULL DEFAULT (datetime('now')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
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

db.exec(SCHEMA);

// --- Migration: add is_required to tasks if missing --------------------------
try {
  db.exec('ALTER TABLE tasks ADD COLUMN is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0, 1))');
} catch {
  // Column already exists — ignore.
}

// --- Migration: add file_reference to tasks if missing -----------------------
try {
  db.exec("ALTER TABLE tasks ADD COLUMN file_reference TEXT NOT NULL DEFAULT '{}'");
} catch {
  // Column already exists — ignore.
}

// --- Migration: add must_change_password to users if missing ----------------
try {
  db.exec('ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1))');
} catch {
  // Column already exists — ignore.
}

// --- Migration: add session_version to users if missing ---------------------
try {
  db.exec('ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0');
} catch {
  // Column already exists — ignore.
}

// --- Migration: add last_password_change_at to users if missing -------------
try {
  db.exec('ALTER TABLE users ADD COLUMN last_password_change_at TEXT');
} catch {
  // Column already exists — ignore.
}

// --- Seed the initial tracks (idempotent) ----------------------------------
const seedTracks = [
  { name: 'Frontend Development', slug: 'frontend-development', description: 'HTML, CSS, JavaScript and responsive interfaces.' },
  { name: 'Data Analysis', slug: 'data-analysis', description: 'Data cleaning, exploration and visualization.' },
  { name: 'UI/UX Design', slug: 'ui-ux-design', description: 'Research, wireframing, prototyping and UX.' },
];

const trackCount = db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c;
if (trackCount === 0) {
  const stmt = db.prepare(
    'INSERT INTO tracks (name, slug, description) VALUES (?, ?, ?)'
  );
  for (const t of seedTracks) stmt.run(t.name, t.slug, t.description);
  console.log('[db] Seeded initial tracks.');
}

// --- Seed the first admin if none exists -----------------------------------
import { hashPassword } from '../utils/password.js';
const adminCount = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c;
if (adminCount === 0) {
  const hash = hashPassword(config.admin.password);
  db.prepare(
    'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)'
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

const tracks = db.prepare('SELECT id FROM tracks').all();
for (const track of tracks) {
  for (const w of seedWeeks) {
    const exists = db.prepare('SELECT id FROM weeks WHERE track_id = ? AND week_number = ?').get(track.id, w.week_number);
    if (!exists) {
      db.prepare(
        'INSERT INTO weeks (track_id, title, description, week_number, is_published) VALUES (?, ?, ?, ?, 1)'
      ).run(track.id, w.title, w.description, w.week_number);
    }
  }
}
console.log('[db] Ensured weeks are seeded for all tracks.');

export { dbPath };
