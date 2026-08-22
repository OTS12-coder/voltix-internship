// backend/src/middleware/auth.js
// ---------------------------------------------------------------------------
// Authentication + role-based authorization.
// `authenticate` verifies the JWT (cookie or Bearer) and attaches `req.user`.
// `requireRole` guards administrative routes on the server — never relying on
// the frontend to hide buttons.
// ---------------------------------------------------------------------------

import { verifyToken, extractToken } from '../utils/jwt.js';
import { unauthorized, forbidden } from '../utils/errors.js';
import { findById, toPublic } from '../models/user.js';

export async function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) return next(unauthorized('Authentication required.'));

  try {
    const payload = verifyToken(token);
    const user = await findById(payload.sub);
    if (!user) return next(unauthorized('Your session is invalid or has expired. Please log in again.'));

    if (payload.sessionVersion !== undefined && user.session_version !== undefined && payload.sessionVersion !== user.session_version) {
      return next(unauthorized('Your session is invalid or has expired. Please log in again.'));
    }

    req.user = {
      id: user.id,
      role: user.role,
      email: user.email,
      name: user.full_name,
      track_id: user.track_id,
      mustChangePassword: !!user.must_change_password,
      sessionVersion: user.session_version,
    };
    next();
  } catch {
    next(unauthorized('Your session is invalid or has expired. Please log in again.'));
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized('Authentication required.'));
    if (!roles.includes(req.user.role)) {
      return next(forbidden('You do not have permission to perform this action.'));
    }
    next();
  };
}

export function skipPasswordChange(req, res, next) {
  req.skipPasswordChange = true;
  next();
}

export function enforcePasswordChange(req, res, next) {
  if (!req.user) return next(unauthorized('Authentication required.'));
  if (req.user.mustChangePassword) {
    return next(forbidden('You must set a permanent password before accessing this resource.', 'must_change_password'));
  }
  next();
}
