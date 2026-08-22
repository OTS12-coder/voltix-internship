// backend/test/smoke.js
// ---------------------------------------------------------------------------
// End-to-end smoke test for the backend foundation. Boots the server on a
// throwaway database, then exercises: tracks, public application submission,
// validation, duplicate handling, admin/intern login, route protection,
// role-based authorization, status updates, and error responses.
//
// Run with:  node test/smoke.js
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

// Configure environment BEFORE importing the server (config is read at import).
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-please-change-1234567890';
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
process.env.PORT = '4123';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
process.env.ADMIN_NAME = 'Test Admin';
process.env.ADMIN_EMAIL = 'admin@voltix.test';
process.env.ADMIN_PASSWORD = 'SuperSecret123!';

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
  const res = await fetch(`http://localhost:4123${path}`, init);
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

const { startServer } = await import('../src/server.js');
const server = startServer(4123);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
await sleep(150);

try {
  console.log('\n[1] Health & tracks');
  const root = await call('GET', '/');
  assertStatus('GET /', root.res, 200);
  check('root returns api name', root.data?.data?.name === 'VOLTIX Internship API');

  const tracks = await call('GET', '/api/tracks');
  assertStatus('GET /api/tracks', tracks.res, 200);
  check('three tracks seeded', tracks.data?.data?.tracks?.length === 3, JSON.stringify(tracks.data));
  const trackId = tracks.data.data.tracks[0].id;

  console.log('\n[2] Public application submission');
  const validApp = {
    fullName: 'Ahmed Hassan',
    email: 'ahmed@university.test',
    phone: '+20 100 123 4567',
    university: 'Cairo University',
    faculty: 'Computer Science',
    age: 21,
    trackId,
    skillLevel: 'beginner',
    portfolioUrl: 'https://github.com/ahmed',
    motivation: 'I want to learn real frontend engineering from professionals.',
  };
  const appCreated = await call('POST', '/api/applications', validApp);
  assertStatus('POST /api/applications (valid)', appCreated.res, 201);
  check('returns application id', typeof appCreated.data?.data?.application?.id === 'number');

  console.log('\n[3] Validation');
  const bad = await call('POST', '/api/applications', { fullName: 'A', email: 'nope', age: 10 });
  assertStatus('POST /api/applications (invalid)', bad.res, 400);
  check('validation details present', bad.data?.error?.details && typeof bad.data.error.details === 'object');

  const dup = await call('POST', '/api/applications', validApp);
  assertStatus('POST /api/applications (duplicate email)', dup.res, 409);
  check('duplicate code', dup.data?.error?.code === 'duplicate_application');

  console.log('\n[4] Authentication');
  const loginWrong = await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'wrong' });
  assertStatus('login wrong password', loginWrong.res, 401);

  const loginOk = await call('POST', '/api/auth/login', {
    email: 'admin@voltix.test',
    password: 'SuperSecret123!',
  });
  assertStatus('admin login', loginOk.res, 200);
  check('login sets auth cookie', cookie.startsWith('voltix_token='));
  check('login does not leak password', !JSON.stringify(loginOk.data).includes('password_hash'));

  const meNoAuth = await call('GET', '/api/auth/me');
  assertStatus('GET /api/auth/me (no auth)', meNoAuth.res, 401);

  const me = await call('GET', '/api/auth/me', null, authHeaders());
  assertStatus('GET /api/auth/me (auth)', me.res, 200);
  check('me returns admin role', me.data?.data?.user?.role === 'admin');

  console.log('\n[5] Authorization (admin)');
  const appsNoAuth = await call('GET', '/api/applications');
  assertStatus('GET /api/applications (no auth)', appsNoAuth.res, 401);

  const apps = await call('GET', '/api/applications', null, authHeaders());
  assertStatus('GET /api/applications (admin)', apps.res, 200);
  check('applications list count >= 1', apps.data?.data?.count >= 1);

  const firstId = apps.data.data.applications[0].id;
  const one = await call('GET', `/api/applications/${firstId}`, null, authHeaders());
  assertStatus('GET /api/applications/:id (admin)', one.res, 200);
  check('status field present', ['pending', 'accepted', 'rejected'].includes(one.data.data.application.status));

  const statusUpdate = await call('PATCH', `/api/applications/${firstId}`, { status: 'accepted' }, authHeaders());
  assertStatus('PATCH status -> accepted', statusUpdate.res, 200);
  check('status updated', statusUpdate.data.data.application.status === 'accepted');

  const dupAccept = await call('PATCH', `/api/applications/${firstId}`, { status: 'accepted' }, authHeaders());
  assertStatus('PATCH duplicate accepted -> accepted', dupAccept.res, 200);
  check('status still accepted', dupAccept.data.data.application.status === 'accepted');

  const usersAfterAccept = await call('GET', '/api/admin/interns', null, authHeaders());
  assertStatus('GET /api/admin/interns after accept', usersAfterAccept.res, 200);
  check('exactly 1 intern created from acceptance', usersAfterAccept.data.data.interns.filter(i => i.email === 'ahmed@university.test').length === 1);

  console.log('\n[6] Authorization (intern)');
  const reg = await call('POST', '/api/auth/register-intern', {
    fullName: 'Intern One',
    email: 'intern@voltix.test',
    password: 'InternPass123!',
    role: 'intern',
    trackId: 1,
  }, authHeaders());
  assertStatus('admin registers intern', reg.res, 201);
  check('intern has track_id', reg.data?.data?.user?.track_id === 1);

  cookie = '';
  const internLogin = await call('POST', '/api/auth/login', { email: 'intern@voltix.test', password: 'InternPass123!' });
  assertStatus('intern login', internLogin.res, 200);

  const internApps = await call('GET', '/api/applications', null, authHeaders());
  assertStatus('GET /api/applications (intern -> forbidden)', internApps.res, 403);

  const internTrackCreate = await call('POST', '/api/tracks', { name: 'New', slug: 'new', description: 'x' }, authHeaders());
  assertStatus('POST /api/tracks (intern -> forbidden)', internTrackCreate.res, 403);

  console.log('\n[7] Resend acceptance email');
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

  const resend = await call('POST', `/api/applications/${firstId}/resend-email`, {}, authHeaders());
  assertStatus('POST /api/applications/:id/resend-email (admin)', resend.res, 200);
  check('resend returns emailSent', typeof resend.data.data.emailSent === 'boolean');

  console.log('\n[8] Password change (intern)');
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

  const pwdIntern = await call('POST', '/api/auth/register-intern', {
    fullName: 'Password Test Intern',
    email: 'pwdtest@voltix.test',
    password: 'PwdTest123!',
    role: 'intern',
    trackId: 1,
  }, authHeaders());
  assertStatus('register intern for password test', pwdIntern.res, 201);

  cookie = '';
  const pwdLogin = await call('POST', '/api/auth/login', { email: 'pwdtest@voltix.test', password: 'PwdTest123!' });
  assertStatus('intern login for password test', pwdLogin.res, 200);

  const changeOk = await call('POST', '/api/auth/change-password', {
    currentPassword: 'PwdTest123!',
    newPassword: 'NewPwdTest456!',
  }, authHeaders());
  assertStatus('POST /api/auth/change-password (valid)', changeOk.res, 200);

  const loginNew = await call('POST', '/api/auth/login', { email: 'pwdtest@voltix.test', password: 'NewPwdTest456!' });
  assertStatus('intern login with new password', loginNew.res, 200);

  const changeWrong = await call('POST', '/api/auth/change-password', {
    currentPassword: 'WrongPass',
    newPassword: 'AnotherPass789!',
  }, authHeaders());
  assertStatus('POST /api/auth/change-password (wrong current)', changeWrong.res, 400);

  const changeShort = await call('POST', '/api/auth/change-password', {
    currentPassword: 'NewPwdTest456!',
    newPassword: 'short',
  }, authHeaders());
  assertStatus('POST /api/auth/change-password (short new)', changeShort.res, 400);

  console.log('\n[9] Weeks (admin)');
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

  const weeksNoAuth = await call('GET', '/api/weeks?trackId=1');
  assertStatus('GET /api/weeks (no auth)', weeksNoAuth.res, 401);

  const weeksAdmin = await call('GET', '/api/weeks?trackId=1', null, authHeaders());
  assertStatus('GET /api/weeks (admin)', weeksAdmin.res, 200);
  check('weeks seeded count >= 4', weeksAdmin.data?.data?.weeks?.length >= 4, JSON.stringify(weeksAdmin.data));
  const weekId = weeksAdmin.data?.data?.weeks?.[0]?.id;
  if (!weekId) throw new Error('No week ID found for tests');

  const createWeek = await call('POST', '/api/weeks', { trackId: 1, title: 'Week 5', description: 'Bonus', weekNumber: 5 }, authHeaders());
  assertStatus('POST /api/weeks', createWeek.res, 201);

  const badWeek = await call('POST', '/api/weeks', { trackId: 99, title: 'X', weekNumber: 1 }, authHeaders());
  assertStatus('POST /api/weeks (invalid track)', badWeek.res, 400);

  const dupWeek = await call('POST', '/api/weeks', { trackId: 1, title: 'Week 5', weekNumber: 5 }, authHeaders());
  assertStatus('POST /api/weeks (duplicate)', dupWeek.res, 400);

  const getWeek = await call('GET', `/api/weeks/${weekId}`, null, authHeaders());
  assertStatus('GET /api/weeks/:id', getWeek.res, 200);

  const updateWeek = await call('PATCH', `/api/weeks/${weekId}`, { title: 'Week 1 Updated' }, authHeaders());
  assertStatus('PATCH /api/weeks/:id', updateWeek.res, 200);
  check('week title updated', updateWeek.data?.data?.week?.title === 'Week 1 Updated');

  console.log('\n[10] Tasks (admin)');
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

  const tasksNoAuth = await call('GET', '/api/tasks');
  assertStatus('GET /api/tasks (no auth)', tasksNoAuth.res, 401);

  const createTask = await call('POST', '/api/tasks', {
    trackId: 1,
    weekId: weekId,
    title: 'Test Task',
    description: 'A test task description.',
    instructions: 'Do this.',
    requirements: 'Need this.',
    deliverable: 'That.',
    deadline: '2026-12-31',
    isPublished: true,
  }, authHeaders());
  assertStatus('POST /api/tasks', createTask.res, 201);
  check('task track matches', createTask.data?.data?.task?.track_id === 1);
  check('task week matches', createTask.data?.data?.task?.week_id === weekId);

  const taskId = createTask.data?.data?.task?.id;
  if (!taskId) throw new Error('No task ID found for tests');
  const getTask = await call('GET', `/api/tasks/${taskId}`, null, authHeaders());
  assertStatus('GET /api/tasks/:id (admin)', getTask.res, 200);

  const updateTask = await call('PATCH', `/api/tasks/${taskId}`, { title: 'Updated Task', isPublished: false }, authHeaders());
  assertStatus('PATCH /api/tasks/:id', updateTask.res, 200);
  check('task title updated', updateTask.data?.data?.task?.title === 'Updated Task');
  check('task unpublished', updateTask.data?.data?.task?.is_published === 0);

  const deleteTask = await call('DELETE', `/api/tasks/${taskId}`, null, authHeaders());
  assertStatus('DELETE /api/tasks/:id', deleteTask.res, 200);

  const badTaskTrack = await call('POST', '/api/tasks', {
    trackId: 2,
    weekId: weekId,
    title: 'Mismatch',
    description: 'desc',
    deadline: '2026-12-31',
  }, authHeaders());
  assertStatus('POST /api/tasks (track/week mismatch)', badTaskTrack.res, 400);

  console.log('\n[11] Tasks (intern)');
  cookie = '';
  const internLogin2 = await call('POST', '/api/auth/login', { email: 'intern@voltix.test', password: 'InternPass123!' });
  assertStatus('intern login for task tests', internLogin2.res, 200);

  const internPublished = await call('GET', '/api/tasks', null, authHeaders());
  assertStatus('GET /api/tasks (intern)', internPublished.res, 200);
  check('intern sees only published', internPublished.data?.data?.tasks?.every(t => t.is_published === 1));

  const internAny = await call('GET', '/api/tasks?trackId=2', null, authHeaders());
  assertStatus('GET /api/tasks (intern wrong track)', internAny.res, 200);
  check('intern auto-filtered to own track', internAny.data?.data?.tasks?.every(t => t.track_id === 1));

  const internCreate = await call('POST', '/api/tasks', { title: 'Nope', description: 'd', trackId: 1, weekId: 1, deadline: '2026-12-31' }, authHeaders());
  assertStatus('POST /api/tasks (intern -> forbidden)', internCreate.res, 403);

  // admin task detail is visible to admin even if unpublished
  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

  console.log('\n[12] Error handling & logout');
  cookie = '';
  const missing = await call('GET', '/api/nope');
  assertStatus('unknown route -> 404', missing.res, 404);

  cookie = '';
  await call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });
  const logout = await call('POST', '/api/auth/logout', null, authHeaders());
  assertStatus('logout', logout.res, 200);
  const afterLogout = await call('GET', '/api/auth/me', null, authHeaders());
  assertStatus('me after logout (cookie cleared)', afterLogout.res, 401);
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
console.log('All backend foundation tests passed.');
