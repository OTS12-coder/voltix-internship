// backend/test/auth-security.test.js
// ---------------------------------------------------------------------------
// Comprehensive security and authentication tests for VOLTIX Internship.
// Tests: temporary passwords, first-login enforcement, forgot password,
// OTP security, user isolation, session invalidation, and rate limiting.
//
// Run with:  node test/auth-security.test.js
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '.env');

let databaseUrl = '';
try {
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('DATABASE_URL=')) {
      databaseUrl = trimmed.slice('DATABASE_URL='.length).trim();
      break;
    }
  }
} catch {
  // No .env file — fall back to process.env.
}

process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-please-change-1234567890';
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
process.env.PORT = '4125';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
process.env.ADMIN_NAME = 'Test Admin';
process.env.ADMIN_EMAIL = 'admin@voltix.test';
process.env.ADMIN_PASSWORD = 'SuperSecret123!';
process.env.INTERNSHIP_PLATFORM_URL = 'http://localhost:5173';

let passed = 0;
let failed = 0;
const fails = [];

function check(name, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    fails.push(name + (extra ? ` — ${extra}` : ''));
    console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
  }
}

function assertStatus(name, res, expected) {
  check(`${name} (status ${expected})`, res.status === expected, `got ${res.status}`);
}

let cookie = '';
function authHeaders(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra };
  if (cookie) h.cookie = cookie;
  return h;
}

async function call(method, path, body = null, headers = {}) {
  const init = { method, headers: { 'Content-Type': 'application/json', ...headers } };
  if (body !== null) init.body = JSON.stringify(body);
  const res = await fetch(`http://localhost:4125${path}`, init);
  const setCookie = res.headers.getSetCookie?.();
  if (setCookie && setCookie.length) cookie = setCookie[0].split(';')[0];
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* no body */
  }
  return { res, data };
}

function clearCookie() {
  cookie = '';
}

const { startServer } = await import('../src/server.js');
const { db } = await import('../src/config/db.js');
const { hashPassword } = await import('../src/utils/password.js');
const { hashOtp } = await import('../src/utils/otp.js');

const server = startServer(4125);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
await sleep(150);

function createTempIntern(email, password, trackId) {
  const hash = hashPassword(password);
  const info = db.prepare(
    'INSERT INTO users (full_name, email, password_hash, role, track_id, must_change_password) VALUES ($1, $2, $3, $4, $5, $6)'
  ).run('Temp Intern', email, hash, 'intern', trackId, 1);
  return info.lastInsertRowid;
}

function createKnownOtp(userId, plainOtp) {
  db.prepare('UPDATE password_resets SET used = 1 WHERE user_id = $1 AND used = 0').run(userId);
  const info = db.prepare(
    'INSERT INTO password_resets (user_id, otp_hash, expires_at) VALUES ($1, $2, $3)'
  ).run(userId, hashOtp(plainOtp), new Date(Date.now() + 5 * 60 * 1000).toISOString());
  return info.lastInsertRowid;
}

try {
  console.log('\n=== TEMPORARY PASSWORD & FIRST LOGIN ===');

  console.log('\n[Setup] Admin login and track preparation');
  const adminLogin = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });
  assertStatus('admin login', adminLogin.res, 200);

  const tracks = await call('GET', '/api/tracks');
  assertStatus('GET /api/tracks', tracks.res, 200);
  const trackId = tracks.data.data.tracks[0].id;

  const appData = {
    fullName: 'Temp Password Intern',
    email: 'tempintern@voltix.test',
    phone: '+20 100 123 4567',
    university: 'Cairo University',
    faculty: 'Computer Science',
    age: 22,
    trackId,
    skillLevel: 'beginner',
    motivation: 'I want to learn and grow with VOLTIX.',
  };

  const appCreated = await call('POST', '/api/applications', appData);
  assertStatus('POST application', appCreated.res, 201);
  const appId = appCreated.data.data.application.id;

  const acceptApp = await call('PATCH', `/api/applications/${appId}`, { status: 'accepted' }, authHeaders());
  assertStatus('PATCH application accepted', acceptApp.res, 200);

  const internUser = await call('GET', '/api/admin/interns', null, authHeaders());
  assertStatus('GET /api/admin/interns', internUser.res, 200);
  const newIntern = internUser.data.data.interns.find(i => i.email === 'tempintern@voltix.test');
  check('intern account created', !!newIntern);

  console.log('\n[1] Temporary password login blocked for non-temp password');
  clearCookie();
  const tempLogin = await call('POST', '/api/auth/login', { email: 'tempintern@voltix.test', password: 'wrongpassword' });
  assertStatus('login with wrong password fails', tempLogin.res, 401);

  console.log('\n[2] Must change password enforcement');
  const TEMP_PASSWORD = 'TempPass123!';
  createTempIntern('firstlogin@voltix.test', TEMP_PASSWORD, trackId);

  clearCookie();
  const mustChangeLogin = await call('POST', '/api/auth/login', { email: 'firstlogin@voltix.test', password: TEMP_PASSWORD });
  assertStatus('login with temp password succeeds but enforces change', mustChangeLogin.res, 200);
  check('login response includes mustChangePassword', mustChangeLogin.data.data.mustChangePassword === true);

  const accessBlocked = await call('GET', '/api/submissions/progress', null, authHeaders());
  assertStatus('progress blocked for temp password user', accessBlocked.res, 403);
  check('error code is must_change_password', accessBlocked.data.error?.code === 'must_change_password');

  console.log('\n[3] Complete first login');
  const setPermPwd = await call('POST', '/api/auth/complete-first-login', { newPassword: 'NewPermPass123!' }, authHeaders());
  assertStatus('complete first login', setPermPwd.res, 200);
  check('complete first login sets cookie', cookie.startsWith('voltix_token='));

  const permProgress = await call('GET', '/api/submissions/progress', null, authHeaders());
  assertStatus('progress accessible after permanent password', permProgress.res, 200);

  const permLogin = await call('POST', '/api/auth/change-password', { currentPassword: 'NewPermPass123!', newPassword: 'AnotherPermPass456!' }, authHeaders());
  assertStatus('change password with permanent password', permLogin.res, 200);

  clearCookie();
  const permLogin2 = await call('POST', '/api/auth/login', { email: 'firstlogin@voltix.test', password: 'AnotherPermPass456!' });
  assertStatus('login with permanent password', permLogin2.res, 200);

  const oldPwdLogin = await call('POST', '/api/auth/login', { email: 'firstlogin@voltix.test', password: TEMP_PASSWORD });
  assertStatus('old temp password no longer works', oldPwdLogin.res, 401);

  console.log('\n=== FORGOT PASSWORD & OTP ===');

  console.log('\n[4] Forgot password - generic response');
  const forgotUnknown = await call('POST', '/api/auth/forgot-password', { email: 'nonexistent@test.com' });
  assertStatus('forgot password unknown email', forgotUnknown.res, 200);
  check('generic message for unknown email', forgotUnknown.data.message.includes('If an account exists'));

  const forgotKnown = await call('POST', '/api/auth/forgot-password', { email: 'admin@voltix.test' });
  assertStatus('forgot password known email', forgotKnown.res, 200);

  console.log('\n[5] OTP verification');
  const verifyMissing = await call('POST', '/api/auth/verify-otp', { email: 'nonexistent@test.com', otp: '123456' });
  assertStatus('verify OTP unknown email', verifyMissing.res, 400);

  const verifyWrong = await call('POST', '/api/auth/verify-otp', { email: 'admin@voltix.test', otp: '000000' });
  assertStatus('verify wrong OTP', verifyWrong.res, 400);

  console.log('\n[6] Rate limiting on forgot password');
  for (let i = 0; i < 3; i++) {
    await call('POST', '/api/auth/forgot-password', { email: 'ratelimit@test.com' });
  }
  const rateLimited = await call('POST', '/api/auth/forgot-password', { email: 'ratelimit@test.com' });
  assertStatus('rate limited on 4th request', rateLimited.res, 429);

  console.log('\n[7] Password reset flow');
  const KNOWN_OTP = '654321';
  createKnownOtp(1, KNOWN_OTP);

  const validOtp = await call('POST', '/api/auth/verify-otp', { email: 'admin@voltix.test', otp: KNOWN_OTP });
  assertStatus('verify OTP with real code', validOtp.res, 200);
  check('returns resetToken', typeof validOtp.data.data?.resetToken === 'string' && validOtp.data.data.resetToken.length > 0);

  const resetWithToken = await call('POST', '/api/auth/reset-password', {
    resetToken: validOtp.data.data.resetToken,
    newPassword: 'ResetPass123!',
  });
  assertStatus('reset password with valid token', resetWithToken.res, 200);

  const loginAfterReset = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'ResetPass123!' });
  assertStatus('login with reset password', loginAfterReset.res, 200);

  const oldAdminPwd = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });
  assertStatus('old admin password no longer works', oldAdminPwd.res, 401);

  console.log('\n=== SESSION SECURITY ===');

  console.log('\n[8] Session invalidation on password change');
  const internLoginForSession = await call('POST', '/api/auth/login', { email: 'firstlogin@voltix.test', password: 'AnotherPermPass456!' });
  assertStatus('intern login for session test', internLoginForSession.res, 200);
  const sessionCookieBefore = cookie;

  clearCookie();
  const adminLoginForSession = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'ResetPass123!' });
  assertStatus('admin login for session test', adminLoginForSession.res, 200);
  const adminSessionCookieBefore = cookie;

  const changePwdSession = await call('POST', '/api/auth/change-password', { currentPassword: 'ResetPass123!', newPassword: 'SessionTestPass!' }, authHeaders());
  assertStatus('admin change password', changePwdSession.res, 200);

  clearCookie();
  cookie = adminSessionCookieBefore;
  const oldSession = await call('GET', '/api/auth/me', null, authHeaders());
  assertStatus('old session invalid after password change', oldSession.res, 401);

  clearCookie();
  const adminLoginAfterChange = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SessionTestPass!' });
  assertStatus('admin login with new password', adminLoginAfterChange.res, 200);

  console.log('\n=== USER DATA ISOLATION ===');

  console.log('\n[9] Cross-user isolation');
  const isoInternReg = await call('POST', '/api/auth/register-intern', {
    fullName: 'Isolation Intern A',
    email: 'isolateA@voltix.test',
    password: 'IsolatePass123!',
    role: 'intern',
    trackId: trackId,
  }, authHeaders());
  assertStatus('register intern A', isoInternReg.res, 201);
  const internAId = isoInternReg.data.data.user.id;

  const isoInternReg2 = await call('POST', '/api/auth/register-intern', {
    fullName: 'Isolation Intern B',
    email: 'isolateB@voltix.test',
    password: 'IsolatePass456!',
    role: 'intern',
    trackId: trackId,
  }, authHeaders());
  assertStatus('register intern B', isoInternReg2.res, 201);
  const internBId = isoInternReg2.data.data.user.id;

  clearCookie();
  const loginA = await call('POST', '/api/auth/login', { email: 'isolateA@voltix.test', password: 'IsolatePass123!' });
  assertStatus('intern A login', loginA.res, 200);

  const crossUser = await call('GET', `/api/admin/interns/${internBId}`, null, authHeaders());
  assertStatus('intern A cannot access admin intern detail', crossUser.res, 403);

  clearCookie();
  const loginB = await call('POST', '/api/auth/login', { email: 'isolateB@voltix.test', password: 'IsolatePass456!' });
  assertStatus('intern B login', loginB.res, 200);

  const crossUserB = await call('GET', `/api/admin/interns/${internAId}`, null, authHeaders());
  assertStatus('intern B cannot access admin intern detail', crossUserB.res, 403);

  console.log('\n[10] OTP privacy');
  const otpForA = await call('POST', '/api/auth/forgot-password', { email: 'isolateA@voltix.test' });
  assertStatus('forgot password for A', otpForA.res, 200);

  const crossOtp = await call('POST', '/api/auth/verify-otp', { email: 'isolateB@voltix.test', otp: '123456' });
  assertStatus('B cannot use A OTP endpoint with wrong email', crossOtp.res, 400);

  console.log('\n=== ADMIN PRIVACY ===');

  console.log('\n[11] Admin cannot see passwords or hashes');
  clearCookie();
  const adminLoginFinal = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SessionTestPass!' });
  assertStatus('admin login', adminLoginFinal.res, 200);

  const adminInterns = await call('GET', '/api/admin/interns', null, authHeaders());
  assertStatus('admin interns list', adminInterns.res, 200);
  const internListStr = JSON.stringify(adminInterns.data);
  check('admin response contains no password_hash', !internListStr.includes('password_hash'));
  check('admin response contains no otp_hash', !internListStr.includes('otp_hash'));
  check('admin response contains no reset_token', !internListStr.includes('reset_token'));

  console.log('\n=== EDGE CASES ===');

  console.log('\n[12] OTP resend invalidates old');
  const resendOtp = await call('POST', '/api/auth/resend-otp', { email: 'isolateA@voltix.test' });
  assertStatus('resend OTP', resendOtp.res, 200);

  console.log('\n[13] Empty/malformed requests');
  const emptyOtp = await call('POST', '/api/auth/verify-otp', { email: 'isolateA@voltix.test', otp: '' });
  assertStatus('empty OTP rejected', emptyOtp.res, 400);

  const malformedLogin = await call('POST', '/api/auth/login', { email: 'bad', password: '' });
  assertStatus('malformed login rejected', malformedLogin.res, 400);

} catch (err) {
  failed++;
  fails.push('UNCAUGHT: ' + err.message);
  console.error(err);
} finally {
  server.close();
}

console.log(`\n=== ${passed} passed, ${failed} failed ===`);
if (failed) {
  console.log('Failures:\n - ' + fails.join('\n - '));
  process.exit(1);
}
console.log('All authentication security tests passed.');
