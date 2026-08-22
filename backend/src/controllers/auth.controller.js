// backend/src/controllers/auth.controller.js
// ---------------------------------------------------------------------------
// Auth endpoints: login, current user, logout, registration, change password,
// temporary password completion, forgot password, OTP verification, and
// password reset. Tokens are delivered in an HttpOnly, SameSite cookie;
// the response body never contains the token or any password hash.
// ---------------------------------------------------------------------------

import { config } from '../config/env.js';
import { signToken } from '../utils/jwt.js';
import {
  validateLogin,
  validateRegister,
  validateInternRegister,
  validateChangePassword,
  validateForgotPassword,
  validateVerifyOtp,
  validateResetPassword,
  validateCompleteFirstLogin,
} from '../utils/validation.js';
import { sendJson, sendCreated, sendMessage } from '../utils/http.js';
import { unauthorized, notFound, badRequest, conflict } from '../utils/errors.js';
import { verifyCredentials, createUser, findById, toPublic, verifyCredentialsWithCheck, setMustChangePassword, updatePassword, getSessionVersion } from '../models/user.js';
import { verifyPassword, hashPassword, generateTempPassword } from '../utils/password.js';
import { db } from '../config/db.js';
import * as PasswordReset from '../models/password-reset.js';
import { checkRateLimit } from '../utils/rate-limit.js';
import {
  generateOtp,
  hashOtp,
  verifyOtp,
  generateResetToken,
  hashResetToken,
  verifyResetToken,
} from '../utils/otp.js';
import { sendEmail } from '../services/email.js';
import { otpEmail } from '../services/templates.js';

function setAuthCookie(res, token, sessionVersion) {
  const parts = [
    'voltix_token=' + token,
    'HttpOnly',
    'Path=/',
    `Max-Age=${config.tokenTtlSeconds}`,
    'SameSite=Lax',
  ];
  if (config.cookieSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(res) {
  const parts = ['voltix_token=', 'HttpOnly', 'Path=/', 'Max-Age=0', 'SameSite=Lax'];
  if (config.cookieSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function login(req, res) {
  const { email, password } = validateLogin(req.body);
  const user = await verifyCredentialsWithCheck(email, password);
  if (!user) {
    throw unauthorized('Invalid email or password.');
  }

  const token = signToken({
    sub: user.id,
    role: user.role,
    email: user.email,
    name: user.full_name,
    sessionVersion: user.session_version,
  });

  setAuthCookie(res, token, user.session_version);

  sendJson(res, 200, {
    user: toPublic(user),
    mustChangePassword: !!user.must_change_password,
  });
}

export async function me(req, res) {
  const user = await findById(req.user.id);
  if (!user) throw notFound('User not found.');
  sendJson(res, 200, { user: toPublic(user) });
}

export function logout(_req, res) {
  clearAuthCookie(res);
  sendMessage(res, 200, 'Logged out.');
}

export async function register(req, res) {
  const data = validateRegister(req.body);
  const user = await createUser(data);
  sendCreated(res, { user }, 'Account created.');
}

export async function registerIntern(req, res) {
  const data = validateInternRegister(req.body);
  const user = await createUser({
    fullName: data.fullName,
    email: data.email,
    password: data.password,
    role: data.role,
    trackId: data.trackId,
  });
  sendCreated(res, { user }, 'Intern account created.');
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = validateChangePassword(req.body);
  const user = await findById(req.user.id);
  if (!user) throw notFound('User not found.');

  const ok = verifyPassword(currentPassword, user.password_hash);
  if (!ok) throw badRequest('Current password is incorrect.', 'invalid_current_password');

  const { hashPassword } = await import('../utils/password.js');
  const newHash = hashPassword(newPassword);
  await updatePassword(user.id, newHash);

  clearAuthCookie(res);
  sendMessage(res, 200, 'Password changed successfully. Please log in again.');
}

export async function completeFirstLogin(req, res) {
  const user = await findById(req.user.id);
  if (!user) throw notFound('User not found.');
  if (!user.must_change_password) {
    throw badRequest('Password has already been set.', 'password_already_set');
  }

  const { newPassword } = validateCompleteFirstLogin(req.body);
  const { hashPassword } = await import('../utils/password.js');
  const newHash = hashPassword(newPassword);
  await updatePassword(user.id, newHash);

  const sessionVersion = await getSessionVersion(user.id);
  const token = signToken({
    sub: user.id,
    role: user.role,
    email: user.email,
    name: user.full_name,
    sessionVersion,
  });
  setAuthCookie(res, token, sessionVersion);

  sendMessage(res, 200, 'Permanent password set successfully.');
}

export async function forgotPassword(req, res) {
  const { email } = validateForgotPassword(req.body);

  const rateKey = 'forgot-password:' + email.toLowerCase();
  if (!checkRateLimit(rateKey, 3, 60 * 60 * 1000)) {
    return sendMessage(res, 429, 'Too many password reset requests. Please try again later.');
  }

  const targetEmail = email.toLowerCase();
  const targetUser = await db.prepare('SELECT id, full_name FROM users WHERE email = $1').get(targetEmail);

  if (targetUser) {
    const recentCount = await PasswordReset.countRecentResets(targetUser.id, 60 * 1000);
    if (recentCount >= 2) {
      return sendMessage(res, 429, 'Too many password reset requests. Please try again later.');
    }

    const otp = generateOtp();
    await PasswordReset.createOtp(targetUser.id, otp);

    try {
      const html = otpEmail({
        fullName: targetUser.full_name || 'User',
        otp,
      });
      await sendEmail({
        to: targetEmail,
        subject: 'VOLTIX Internship — Password Reset Verification Code',
        html,
      });
    } catch (err) {
      console.error('[email] OTP email failed:', err.message || err);
    }
  }

  sendMessage(res, 200, 'If an account exists for this email, a verification code has been sent.');
}

export async function verifyOtpRequest(req, res) {
  const { email, otp } = validateVerifyOtp(req.body);
  const targetEmail = email.toLowerCase();
  const user = await db.prepare('SELECT id FROM users WHERE email = $1').get(targetEmail);

  if (!user) {
    return sendMessage(res, 400, 'Invalid or expired verification code.', 'invalid_otp');
  }

  const result = await PasswordReset.verifyOtpRecord(user.id, otp);
  if (!result.valid) {
    const status = result.reason === 'too_many_attempts' ? 400 : 400;
    return sendMessage(res, status, 'Invalid or expired verification code.', result.reason);
  }

  const resetToken = generateResetToken();
  await PasswordReset.storeResetToken(result.record.id, resetToken);

  sendJson(res, 200, { resetToken, message: 'Verification successful. You can now reset your password.' });
}

export async function resetPassword(req, res) {
  const { resetToken, newPassword } = validateResetPassword(req.body);
  const tokenHash = hashResetToken(resetToken);
  const record = await PasswordReset.findValidResetToken(tokenHash);

  if (!record) {
    return sendMessage(res, 400, 'Invalid or expired reset token.', 'invalid_token');
  }

  const user = await findById(record.user_id);
  if (!user) {
    return sendMessage(res, 400, 'Invalid or expired reset token.', 'invalid_token');
  }

  const { hashPassword } = await import('../utils/password.js');
  const newHash = hashPassword(newPassword);
  await updatePassword(user.id, newHash);
  await PasswordReset.markResetUsed(record.id);
  await PasswordReset.invalidateUserResets(user.id);

  clearAuthCookie(res);
  sendMessage(res, 200, 'Password has been reset successfully. You can now log in with your new password.');
}

export async function resendOtp(req, res) {
  const { email } = validateForgotPassword(req.body);
  const targetEmail = email.toLowerCase();
  const user = await db.prepare('SELECT id, full_name FROM users WHERE email = $1').get(targetEmail);

  if (!user) {
    return sendMessage(res, 200, 'If an account exists for this email, a verification code has been sent.');
  }

  const recentCount = await PasswordReset.countRecentResets(user.id, 60 * 1000);
  if (recentCount >= 2) {
    return sendMessage(res, 429, 'Too many requests. Please try again later.');
  }

  await PasswordReset.invalidateUserResets(user.id);

  const otp = generateOtp();
  await PasswordReset.createOtp(user.id, otp);

  try {
    const html = otpEmail({ fullName: user.full_name || 'User', otp });
    await sendEmail({
      to: targetEmail,
      subject: 'VOLTIX Internship — Password Reset Verification Code',
      html,
    });
  } catch (err) {
    console.error('[email] OTP resend failed:', err.message || err);
  }

  sendMessage(res, 200, 'If an account exists for this email, a verification code has been sent.');
}
