// backend/src/utils/otp.js
// ---------------------------------------------------------------------------
// OTP (One-Time Password) utilities for password recovery.
// OTPs are 6-digit numeric codes generated with crypto.randomBytes.
// They are stored as SHA-256 hashes, never as plaintext.
// ---------------------------------------------------------------------------

import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';

const OTP_LENGTH = 6;
const MAX_ATTEMPTS = 5;
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function generateOtp() {
  const bytes = randomBytes(OTP_LENGTH);
  let otp = '';
  for (let i = 0; i < OTP_LENGTH; i++) {
    otp += (bytes[i] % 10).toString();
  }
  return otp;
}

export function hashOtp(otp) {
  return createHash('sha256').update(otp).digest('hex');
}

export function verifyOtp(plainOtp, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const inputHash = createHash('sha256').update(plainOtp).digest('hex');
  if (inputHash.length !== storedHash.length) return false;
  return timingSafeEqual(Buffer.from(inputHash), Buffer.from(storedHash));
}

export function generateResetToken() {
  return randomBytes(32).toString('hex');
}

export function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function verifyResetToken(plainToken, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const inputHash = createHash('sha256').update(plainToken).digest('hex');
  if (inputHash.length !== storedHash.length) return false;
  return timingSafeEqual(Buffer.from(inputHash), Buffer.from(storedHash));
}

export { OTP_TTL_MS, RESET_TOKEN_TTL_MS, MAX_ATTEMPTS };
