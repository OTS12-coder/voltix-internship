// backend/src/utils/password.js
// ---------------------------------------------------------------------------
// Password hashing using Node's built-in crypto.scrypt (OWASP-recommended).
// We deliberately avoid a native bcrypt dependency: scrypt is algorithmically
// strong and pure-JS needs no compilation. Implemented synchronously so it can
// be used both in request handlers and at module-load time (admin seeding).
// Format stored in the DB:  scrypt$<saltHex>$<hashHex>
// ---------------------------------------------------------------------------

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEYLEN = 64;

export function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, KEYLEN);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltHex, hashHex] = stored.split('$');
  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');
  const derived = scryptSync(password, salt, KEYLEN);
  if (derived.length !== expected.length) return false;
  return timingSafeEqual(derived, expected);
}

export function generateTempPassword() {
  const bytes = randomBytes(16);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$';
  let password = '';
  for (let i = 0; i < 16; i++) {
    password += alphabet[bytes[i] % alphabet.length];
  }
  return password;
}
