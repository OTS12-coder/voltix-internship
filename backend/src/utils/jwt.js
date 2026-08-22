// backend/src/utils/jwt.js
// ---------------------------------------------------------------------------
// Minimal HS256 JWT implementation built on Node's crypto (HMAC-SHA256).
// We avoid adding a jwt library dependency; the implementation is small,
// auditable, and covers exactly what the platform needs.
// ---------------------------------------------------------------------------

import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config/env.js';

const base64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromBase64url = (str) =>
  Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export function signToken(payload, ttlSeconds = config.tokenTtlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: now, exp: now + ttlSeconds };
  const header = { alg: 'HS256', typ: 'JWT' };
  const headerPart = base64url(JSON.stringify(header));
  const payloadPart = base64url(JSON.stringify(body));
  const signature = base64url(
    createHmac('sha256', config.authSecret).update(`${headerPart}.${payloadPart}`).digest()
  );
  return `${headerPart}.${payloadPart}.${signature}`;
}

export function verifyToken(token) {
  if (typeof token !== 'string') throw new Error('Invalid token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');

  const [headerPart, payloadPart, signature] = parts;
  const expectedSig = base64url(
    createHmac('sha256', config.authSecret).update(`${headerPart}.${payloadPart}`).digest()
  );

  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error('Invalid token signature');
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64url(payloadPart).toString('utf8'));
  } catch {
    throw new Error('Invalid token payload');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === 'number' && payload.exp < now) {
    throw new Error('Token expired');
  }
  return payload;
}

// Extracts a bearer token from the Authorization header or the auth cookie.
export function extractToken(req) {
  const authHeader = req.headers['authorization'];
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const cookie = req.headers['cookie'];
  if (cookie) {
    for (const part of cookie.split(';')) {
      const [name, ...rest] = part.trim().split('=');
      if (name === 'voltix_token') return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}
