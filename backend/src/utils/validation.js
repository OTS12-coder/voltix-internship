// backend/src/utils/validation.js
// ---------------------------------------------------------------------------
// Server-side validation. Frontend validation is never trusted — every
// request is validated here. Returns a normalized object on success or throws
// a 400 AppError carrying field-level `details`.
// ---------------------------------------------------------------------------

import { badRequest } from './errors.js';
import { db } from '../config/db.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/.+/i;

function asString(v) {
  return typeof v === 'string' ? v.trim() : '';
}

export async function validateApplication(input = {}) {
  const errors = {};

  const fullName = asString(input.fullName);
  const email = asString(input.email).toLowerCase();
  const phone = asString(input.phone);
  const university = asString(input.university);
  const faculty = asString(input.faculty);
  const ageRaw = input.age;
  const trackId = input.trackId ?? input.track;
  const skillLevel = input.skillLevel ? asString(input.skillLevel).toLowerCase() : null;
  const portfolioUrl = asString(input.portfolioUrl || input.portfolio);
  const motivation = asString(input.motivation);

  if (fullName.length < 2 || fullName.length > 60) errors.fullName = 'Full name must be 2–60 characters.';
  if (!EMAIL_RE.test(email)) errors.email = 'A valid email address is required.';
  if (phone.replace(/\D/g, '').length < 7) errors.phone = 'A valid phone number is required (at least 7 digits).';
  if (university.length < 2 || university.length > 80) errors.university = 'University must be 2–80 characters.';
  if (faculty.length < 2 || faculty.length > 80) errors.faculty = 'Faculty / major must be 2–80 characters.';
  if (!Number.isInteger(Number(ageRaw)) || Number(ageRaw) < 18 || Number(ageRaw) > 99) {
    errors.age = 'Age must be a number between 18 and 99.';
  }
  if (portfolioUrl && !URL_RE.test(portfolioUrl)) errors.portfolioUrl = 'Portfolio link must be a valid http(s) URL.';
  if (motivation.length < 20 || motivation.length > 1000) errors.motivation = 'Motivation must be 20–1000 characters.';

  let trackIdNum = null;
  if (trackId === undefined || trackId === null || trackId === '') {
    errors.trackId = 'Please select a track.';
  } else {
    trackIdNum = Number(trackId);
    const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackIdNum);
    if (!track) errors.trackId = 'Selected track is not valid.';
  }

  if (skillLevel && !['beginner', 'intermediate', 'advanced'].includes(skillLevel)) {
    errors.skillLevel = 'Skill level must be beginner, intermediate or advanced.';
  }

  if (Object.keys(errors).length) {
    throw badRequest('Application validation failed.', 'validation_error', errors);
  }

  return {
    fullName,
    email,
    phone,
    university,
    faculty,
    age: Number(ageRaw),
    trackId: trackIdNum,
    skillLevel,
    portfolioUrl: portfolioUrl || null,
    motivation,
  };
}

export function validateLogin(input = {}) {
  const errors = {};
  const email = asString(input.email).toLowerCase();
  const password = asString(input.password);
  if (!EMAIL_RE.test(email)) errors.email = 'A valid email address is required.';
  if (password.length < 1) errors.password = 'Password is required.';
  if (Object.keys(errors).length) throw badRequest('Login validation failed.', 'validation_error', errors);
  return { email, password };
}

export function validateRegister(input = {}) {
  const errors = {};
  const fullName = asString(input.fullName);
  const email = asString(input.email).toLowerCase();
  const password = asString(input.password);
  const role = asString(input.role).toLowerCase();

  if (fullName.length < 2 || fullName.length > 60) errors.fullName = 'Full name must be 2–60 characters.';
  if (!EMAIL_RE.test(email)) errors.email = 'A valid email address is required.';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  if (!['admin', 'intern'].includes(role)) errors.role = 'Role must be admin or intern.';

  if (Object.keys(errors).length) throw badRequest('Registration validation failed.', 'validation_error', errors);
  return { fullName, email, password, role };
}

export function validateInternRegister(input = {}) {
  const base = validateRegister(input);
  const trackId = input.trackId;
  if (!trackId || isNaN(Number(trackId))) {
    throw badRequest('trackId is required for intern registration.', 'validation_error', { trackId: 'Track ID is required.' });
  }
  const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(Number(trackId));
  if (!track) {
    throw badRequest('Selected track does not exist.', 'validation_error', { trackId: 'Invalid track.' });
  }
  return { ...base, trackId: Number(trackId) };
}

export function validateChangePassword(input = {}) {
  const errors = {};
  const currentPassword = asString(input.currentPassword);
  const newPassword = asString(input.newPassword);

  if (currentPassword.length < 1) errors.currentPassword = 'Current password is required.';
  if (newPassword.length < 8) errors.newPassword = 'New password must be at least 8 characters.';
  if (newPassword === currentPassword) errors.newPassword = 'New password must be different from current password.';

  if (Object.keys(errors).length) {
    throw badRequest('Change password validation failed.', 'validation_error', errors);
  }

  return { currentPassword, newPassword };
}

export function validateForgotPassword(input = {}) {
  const errors = {};
  const email = asString(input.email).toLowerCase();

  if (!EMAIL_RE.test(email)) errors.email = 'A valid email address is required.';
  if (Object.keys(errors).length) {
    throw badRequest('Forgot password validation failed.', 'validation_error', errors);
  }

  return { email };
}

export function validateVerifyOtp(input = {}) {
  const errors = {};
  const email = asString(input.email).toLowerCase();
  const otp = asString(input.otp);

  if (!EMAIL_RE.test(email)) errors.email = 'A valid email address is required.';
  if (!/^\d{6}$/.test(otp)) errors.otp = 'OTP must be a 6-digit number.';
  if (Object.keys(errors).length) {
    throw badRequest('OTP verification failed.', 'validation_error', errors);
  }

  return { email, otp };
}

export function validateResetPassword(input = {}) {
  const errors = {};
  const resetToken = asString(input.resetToken);
  const newPassword = asString(input.newPassword);

  if (resetToken.length < 32) errors.resetToken = 'Invalid reset token.';
  if (newPassword.length < 8) errors.newPassword = 'New password must be at least 8 characters.';

  if (Object.keys(errors).length) {
    throw badRequest('Reset password validation failed.', 'validation_error', errors);
  }

  return { resetToken, newPassword };
}

export function validateCompleteFirstLogin(input = {}) {
  const errors = {};
  const newPassword = asString(input.newPassword);

  if (newPassword.length < 8) errors.newPassword = 'New password must be at least 8 characters.';

  if (Object.keys(errors).length) {
    throw badRequest('Password setup failed.', 'validation_error', errors);
  }

  return { newPassword };
}

function validateUrl(value, field, errors) {
  if (value && !URL_RE.test(value)) {
    errors[field] = 'Must be a valid http(s) URL.';
  }
}

export function validateSubmission(input = {}) {
  const errors = {};
  const taskId = input.taskId;
  const githubUrl = asString(input.githubUrl || input.github_url);
  const liveDemoUrl = asString(input.liveDemoUrl || input.live_demo_url);
  const figmaUrl = asString(input.figmaUrl || input.figma_url);
  const notes = asString(input.notes);

  if (!taskId || isNaN(Number(taskId))) {
    errors.taskId = 'Task ID is required.';
  } else {
    const task = db.prepare('SELECT id FROM tasks WHERE id = ?').get(Number(taskId));
    if (!task) errors.taskId = 'Task not found.';
  }

  validateUrl(githubUrl, 'githubUrl', errors);
  validateUrl(liveDemoUrl, 'liveDemoUrl', errors);
  validateUrl(figmaUrl, 'figmaUrl', errors);

  if (notes.length > 2000) errors.notes = 'Notes must be 2000 characters or fewer.';

  if (Object.keys(errors).length) {
    throw badRequest('Submission validation failed.', 'validation_error', errors);
  }

  return {
    taskId: Number(taskId),
    githubUrl: githubUrl || null,
    liveDemoUrl: liveDemoUrl || null,
    figmaUrl: figmaUrl || null,
    notes,
  };
}
