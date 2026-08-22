// backend/src/models/password-reset.js
// ---------------------------------------------------------------------------
// Password reset and OTP records. Uses a dedicated table so OTPs and reset
// tokens are never mixed with user credentials.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { hashOtp, verifyOtp, hashResetToken, verifyResetToken, OTP_TTL_MS, RESET_TOKEN_TTL_MS, MAX_ATTEMPTS } from '../utils/otp.js';

export async function createOtp(userId, plainOtp) {
  const existing = await db.prepare('SELECT id FROM password_resets WHERE user_id = $1 AND used = 0').get(userId);
  if (existing) {
    await db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = $1 AND used = 0').run(userId);
  }

  const otpHash = hashOtp(plainOtp);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();
  const info = await db
    .prepare('INSERT INTO password_resets (user_id, otp_hash, expires_at) VALUES ($1, $2, $3)')
    .run(userId, otpHash, expiresAt);
  return info.lastInsertRowid;
}

export async function findValidOtp(userId) {
  return db
    .prepare(
      `SELECT * FROM password_resets
       WHERE user_id = $1 AND used = 0 AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId);
}

export async function verifyOtpRecord(userId, plainOtp) {
  const record = await findValidOtp(userId);
  if (!record) return { valid: false, reason: 'no_active_otp' };

  if (record.attempts >= MAX_ATTEMPTS) {
    await db.prepare('UPDATE password_resets SET used = 1 WHERE id = $1').run(record.id);
    return { valid: false, reason: 'too_many_attempts' };
  }

  await db.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1').run(record.id);

  if (!verifyOtp(plainOtp, record.otp_hash)) {
    if (record.attempts + 1 >= MAX_ATTEMPTS) {
      await db.prepare('UPDATE password_resets SET used = 1 WHERE id = $1').run(record.id);
    }
    return { valid: false, reason: 'invalid_otp', attemptsLeft: MAX_ATTEMPTS - (record.attempts + 1) };
  }

  return { valid: true, record };
}

export async function storeResetToken(otpRecordId, plainToken) {
  const tokenHash = hashResetToken(plainToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  await db.prepare('UPDATE password_resets SET reset_token_hash = $1, expires_at = $2 WHERE id = $3').run(tokenHash, expiresAt, otpRecordId);
}

export async function findValidResetToken(tokenHash) {
  return db
    .prepare(
      `SELECT * FROM password_resets
       WHERE reset_token_hash = $1 AND used = 0 AND expires_at > now()
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(tokenHash);
}

export async function markResetUsed(id) {
  await db.prepare('UPDATE password_resets SET used = 1 WHERE id = $1').run(id);
}

export async function invalidateUserResets(userId) {
  await db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = $1 AND used = 0').run(userId);
}

export async function countRecentResets(userId, withinMs) {
  const row = await db
    .prepare('SELECT COUNT(*) AS c FROM password_resets WHERE user_id = $1 AND created_at > now() - ($2 * interval \'1 millisecond\')')
    .get(userId, withinMs);
  return row.c;
}
