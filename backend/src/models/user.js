// backend/src/models/user.js
// ---------------------------------------------------------------------------
// User accounts: admins and (future) interns. Applicants who have only
// submitted an application are NOT users — they live in `applications`.
// A user row is created when an admin is bootstrapped/seeded or when an
// application is accepted and an intern account is provisioned (later phase).
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { conflict, notFound } from '../utils/errors.js';

function toPublic(row) {
  if (!row) return null;
  const { password_hash, ...rest } = row;
  return rest;
}

export async function createUser({ fullName, email, password, role, trackId = null, mustChangePassword = 0 }) {
  const existing = await db.prepare('SELECT id FROM users WHERE email = $1').get(email);
  if (existing) throw conflict('A user with this email already exists.', 'email_taken');

  const passwordHash = hashPassword(password);
  const info = await db
    .prepare('INSERT INTO users (full_name, email, password_hash, role, track_id, must_change_password) VALUES ($1, $2, $3, $4, $5, $6)')
    .run(fullName, email, passwordHash, role, trackId, mustChangePassword ? 1 : 0);
  return toPublic(await db.prepare('SELECT * FROM users WHERE id = $1').get(info.lastInsertRowid));
}

export async function findByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = $1').get(email);
}

export async function findById(id) {
  return db.prepare('SELECT * FROM users WHERE id = $1').get(id);
}

export async function listUsers() {
  return db.prepare('SELECT * FROM users ORDER BY created_at DESC').all().then((rows) => rows.map(toPublic));
}

export async function verifyCredentials(email, password) {
  const user = await findByEmail(email);
  if (!user || !user.password_hash) return null;
  const ok = verifyPassword(password, user.password_hash);
  return ok ? toPublic(user) : null;
}

export async function verifyCredentialsWithCheck(email, password) {
  const user = await findByEmail(email);
  if (!user || !user.password_hash) return null;
  const ok = verifyPassword(password, user.password_hash);
  if (!ok) return null;
  return user;
}

export async function setMustChangePassword(userId, value) {
  await db.prepare('UPDATE users SET must_change_password = $1, updated_at = datetime(\'now\') WHERE id = $2').run(value ? 1 : 0, userId);
}

export async function updatePassword(userId, newHash) {
  await db.prepare(
    "UPDATE users SET password_hash = $1, must_change_password = 0, session_version = session_version + 1, last_password_change_at = datetime('now'), updated_at = datetime('now') WHERE id = $2"
  ).run(newHash, userId);
}

export async function getSessionVersion(userId) {
  const user = await findById(userId);
  return user ? user.session_version : null;
}

export { toPublic };
