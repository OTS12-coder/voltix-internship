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

export function createUser({ fullName, email, password, role, trackId = null, mustChangePassword = 0 }) {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) throw conflict('A user with this email already exists.', 'email_taken');

  const passwordHash = hashPassword(password);
  const info = db
    .prepare('INSERT INTO users (full_name, email, password_hash, role, track_id, must_change_password) VALUES (?, ?, ?, ?, ?, ?)')
    .run(fullName, email, passwordHash, role, trackId, mustChangePassword ? 1 : 0);
  return toPublic(db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid));
}

export function findByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
}

export function findById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function listUsers() {
  return db.prepare('SELECT * FROM users ORDER BY created_at DESC').all().map(toPublic);
}

export function verifyCredentials(email, password) {
  const user = findByEmail(email);
  if (!user || !user.password_hash) return null;
  const ok = verifyPassword(password, user.password_hash);
  return ok ? toPublic(user) : null;
}

export function verifyCredentialsWithCheck(email, password) {
  const user = findByEmail(email);
  if (!user || !user.password_hash) return null;
  const ok = verifyPassword(password, user.password_hash);
  if (!ok) return null;
  return user;
}

export function setMustChangePassword(userId, value) {
  db.prepare('UPDATE users SET must_change_password = ?, updated_at = datetime(\'now\') WHERE id = ?').run(value ? 1 : 0, userId);
}

export function updatePassword(userId, newHash) {
  db.prepare(
    "UPDATE users SET password_hash = ?, must_change_password = 0, session_version = session_version + 1, last_password_change_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
  ).run(newHash, userId);
}

export function getSessionVersion(userId) {
  const user = findById(userId);
  return user ? user.session_version : null;
}

export { toPublic };
