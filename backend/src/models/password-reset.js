// backend/src/models/password-reset.js
// ---------------------------------------------------------------------------
// Password reset and OTP records. Uses a dedicated table so OTPs and reset
// tokens are never mixed with user credentials.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { hashOtp, verifyOtp, hashResetToken, verifyResetToken, OTP_TTL_MS, RESET_TOKEN_TTL_MS, MAX_ATTEMPTS } from '../utils/otp.js';

export function createOtp(userId, plainOtp) {
  const existing = db.prepare('SELECT id FROM password_resets WHERE user_id = ? AND used = 0').get(userId);
  if (existing) {
    db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userId);
  }

  const otpHash = hashOtp(plainOtp);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const info = db
    .prepare('INSERT INTO password_resets (user_id, otp_hash, expires_at) VALUES (?, ?, ?)')
    .run(userId, otpHash, expiresAt);
  return info.lastInsertRowid;
}

export function findValidOtp(userId) {
  const now = new Date().toISOString();
  return db
    .prepare(
      `SELECT * FROM password_resets
       WHERE user_id = ? AND used = 0 AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId, now);
}

export function verifyOtpRecord(userId, plainOtp) {
  const record = findValidOtp(userId);
  if (!record) return { valid: false, reason: 'no_active_otp' };

  if (record.attempts >= MAX_ATTEMPTS) {
    db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
    return { valid: false, reason: 'too_many_attempts' };
  }

  db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(record.id);

  if (!verifyOtp(plainOtp, record.otp_hash)) {
    if (record.attempts + 1 >= MAX_ATTEMPTS) {
      db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
    }
    return { valid: false, reason: 'invalid_otp', attemptsLeft: MAX_ATTEMPTS - (record.attempts + 1) };
  }

  return { valid: true, record };
}

export function storeResetToken(otpRecordId, plainToken) {
  const tokenHash = hashResetToken(plainToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  db.prepare('UPDATE password_resets SET reset_token_hash = ?, expires_at = ? WHERE id = ?').run(tokenHash, expiresAt, otpRecordId);
}

export function findValidResetToken(tokenHash) {
  const now = new Date().toISOString();
  return db
    .prepare(
      `SELECT * FROM password_resets
       WHERE reset_token_hash = ? AND used = 0 AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(tokenHash, now);
}

export function markResetUsed(id) {
  db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(id);
}

export function invalidateUserResets(userId) {
  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0').run(userId);
}

export function countRecentResets(userId, withinMs) {
  const threshold = new Date(Date.now() - withinMs).toISOString();
  const row = db
    .prepare('SELECT COUNT(*) AS c FROM password_resets WHERE user_id = ? AND created_at > ?')
    .get(userId, threshold);
  return row.c;
}
