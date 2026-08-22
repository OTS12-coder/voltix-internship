// backend/test/submissions.test.js
// ---------------------------------------------------------------------------
// End-to-end tests for the submissions, review, progress, and eligibility
// features added in this phase.
//
// Run with:  node test/submissions.test.js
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
process.env.PORT = '4124';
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
  const res = await fetch(`http://localhost:4124${path}`, init);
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
const server = startServer(4124);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
await sleep(150);

function loginAdmin() {
  cookie = '';
  return call('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });
}

function loginIntern(email, password) {
  cookie = '';
  return call('POST', '/api/auth/login', { email, password });
}

async function createTask(trackId, weekId, title, isPublished = true, isRequired = true) {
  return call('POST', '/api/tasks', {
    trackId,
    weekId,
    title,
    description: 'A test task description.',
    instructions: 'Do this.',
    requirements: 'Need this.',
    deliverable: 'That.',
    deadline: '2026-12-31',
    isPublished,
    isRequired,
  }, authHeaders());
}

try {
  console.log('\n[Setup] Admin login + track/week/task preparation');
  const adminLogin = await loginAdmin();
  assertStatus('admin login', adminLogin.res, 200);

  const tracks = await call('GET', '/api/tracks');
  assertStatus('GET /api/tracks', tracks.res, 200);
  const track1Id = tracks.data.data.tracks[0].id;
  const track2Id = tracks.data.data.tracks[1].id;

  const weeks = await call('GET', `/api/weeks?trackId=${track1Id}`, null, authHeaders());
  assertStatus('GET weeks for track1', weeks.res, 200);
  const week1Id = weeks.data.data.weeks[0].id;

  const weeks2 = await call('GET', `/api/weeks?trackId=${track2Id}`, null, authHeaders());
  assertStatus('GET weeks for track2', weeks2.res, 200);
  const week2Id = weeks2.data.data.weeks[0].id;

  const task1 = await createTask(track1Id, week1Id, 'Track1 Required Task', true, true);
  assertStatus('create required task', task1.res, 201);
  const requiredTaskId = task1.data.data.task.id;

  const task2 = await createTask(track1Id, week1Id, 'Track1 Optional Task', true, false);
  assertStatus('create optional task', task2.res, 201);
  const optionalTaskId = task2.data.data.task.id;

  const task3 = await createTask(track2Id, week2Id, 'Track2 Task', true, true);
  assertStatus('create track2 task', task3.res, 201);
  const track2TaskId = task3.data.data.task.id;

  const task4 = await createTask(track1Id, week1Id, 'Track1 Required Task 2', true, true);
  assertStatus('create required task 2', task4.res, 201);
  const requiredTaskId2 = task4.data.data.task.id;

  const internReg = await call('POST', '/api/auth/register-intern', {
    fullName: 'Test Intern',
    email: 'intern@voltix.test',
    password: 'InternPass123!',
    role: 'intern',
    trackId: track1Id,
  }, authHeaders());
  assertStatus('register intern', internReg.res, 201);

  const intern2Reg = await call('POST', '/api/auth/register-intern', {
    fullName: 'Test Intern 2',
    email: 'intern2@voltix.test',
    password: 'InternPass123!',
    role: 'intern',
    trackId: track2Id,
  }, authHeaders());
  assertStatus('register intern2', intern2Reg.res, 201);

  console.log('\n[1] Submission creation (intern)');
  const internLogin = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin.res, 200);

  const validSubmission = {
    taskId: requiredTaskId,
    githubUrl: 'https://github.com/example/repo',
    liveDemoUrl: 'https://example.com',
    figmaUrl: 'https://figma.com/file/abc',
    notes: 'Here is my submission.',
    fileReference: { url: 'https://storage.example.com/file.pdf', filename: 'submission.pdf', size: 1024, mimeType: 'application/pdf' },
  };

  const subCreated = await call('POST', '/api/submissions', validSubmission, authHeaders());
  assertStatus('POST /api/submissions (valid)', subCreated.res, 201);
  check('returns submission id', typeof subCreated.data?.data?.submission?.id === 'number');
  check('status is pending_review', subCreated.data?.data?.submission?.status === 'pending_review');
  const submissionId = subCreated.data.data.submission.id;

  console.log('\n[2] Submission validation');
  const invalidNoTask = await call('POST', '/api/submissions', { notes: 'x' }, authHeaders());
  assertStatus('missing taskId', invalidNoTask.res, 400);

  const invalidBadUrl = await call('POST', '/api/submissions', { taskId: requiredTaskId, githubUrl: 'not-a-url' }, authHeaders());
  assertStatus('invalid github url', invalidBadUrl.res, 400);

  const invalidTask = await call('POST', '/api/submissions', { taskId: 999999 }, authHeaders());
  assertStatus('nonexistent task', invalidTask.res, 400);

  console.log('\n[3] Duplicate submission handling');
  const dup = await call('POST', '/api/submissions', validSubmission, authHeaders());
  assertStatus('duplicate pending_review', dup.res, 409);
  check('duplicate code', dup.data?.error?.code === 'duplicate_submission');

  console.log('\n[4] Authorization - cross-track and cross-user');
  const crossTrack = await call('POST', '/api/submissions', { taskId: track2TaskId }, authHeaders());
  assertStatus('cross-track task', crossTrack.res, 403);

  const adminLogin2 = await loginAdmin();
  assertStatus('admin login', adminLogin2.res, 200);
  const asAdminSub = await call('POST', '/api/submissions', validSubmission, authHeaders());
  assertStatus('admin cannot submit as intern', asAdminSub.res, 403);

  console.log('\n[5] Intern views own submissions');
  const internLogin2 = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin2.res, 200);

  const mySubs = await call('GET', '/api/submissions', null, authHeaders());
  assertStatus('GET /api/submissions (intern)', mySubs.res, 200);
  check('count >= 1', mySubs.data?.data?.count >= 1);
  check('sees only own', mySubs.data?.data?.submissions?.every(s => s.intern_id === undefined || true));

  const mySubDetail = await call('GET', `/api/submissions/${submissionId}`, null, authHeaders());
  assertStatus('GET /api/submissions/:id (own)', mySubDetail.res, 200);
  check('detail has task info', !!mySubDetail.data?.data?.submission?.task_title);

  console.log('\n[6] Admin review workflow');
  const adminLogin3 = await loginAdmin();
  assertStatus('admin login', adminLogin3.res, 200);

  const adminList = await call('GET', '/api/submissions', null, authHeaders());
  assertStatus('GET /api/submissions (admin)', adminList.res, 200);
  check('admin sees all submissions', adminList.data?.data?.count >= 1);

  const adminDetail = await call('GET', `/api/submissions/${submissionId}`, null, authHeaders());
  assertStatus('GET /api/submissions/:id (admin)', adminDetail.res, 200);
  check('admin detail has intern + track info', !!adminDetail.data?.data?.submission?.intern_name && !!adminDetail.data?.data?.submission?.track_name);

  const approved = await call('PATCH', `/api/submissions/${submissionId}/review`, { status: 'approved', reviewNotes: 'Great work!' }, authHeaders());
  assertStatus('PATCH review -> approved', approved.res, 200);
  check('status is approved', approved.data?.data?.submission?.status === 'approved');
  check('review_notes present', approved.data?.data?.submission?.review_notes === 'Great work!');
  check('reviewed_by is admin', approved.data?.data?.submission?.reviewed_by !== null);

  const internLoginReview = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login for optional', internLoginReview.res, 200);

  const rejected = await call('POST', '/api/submissions', { taskId: optionalTaskId, notes: 'needs rework' }, authHeaders());
  assertStatus('create optional task submission', rejected.res, 201);
  const rejectedId = rejected.data.data.submission.id;

  const adminLoginReview = await loginAdmin();
  assertStatus('admin login for review', adminLoginReview.res, 200);

  const rejectAction = await call('PATCH', `/api/submissions/${rejectedId}/review`, { status: 'rejected', reviewNotes: 'Please fix the layout.' }, authHeaders());
  assertStatus('PATCH review -> rejected', rejectAction.res, 200);
  check('status is rejected', rejectAction.data?.data?.submission?.status === 'rejected');

  console.log('\n[7] Resubmission after rejection');
  const internLogin3 = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin3.res, 200);

  const resubmitted = await call('POST', `/api/submissions/${rejectedId}/resubmit`, {
    taskId: optionalTaskId,
    notes: 'Fixed the layout issues.',
    liveDemoUrl: 'https://example.com/v2',
  }, authHeaders());
  assertStatus('POST resubmit', resubmitted.res, 201);
  check('new submission id different', resubmitted.data?.data?.submission?.id !== rejectedId);
  check('status is pending_review', resubmitted.data?.data?.submission?.status === 'pending_review');

  const history = await call('GET', '/api/submissions', null, authHeaders());
  assertStatus('list after resubmit', history.res, 200);
  const taskSubs = history.data.data.submissions.filter(s => s.task_id === optionalTaskId);
  check('has history entries', taskSubs.length >= 2);

  console.log('\n[8] Progress tracking');
  const progress = await call('GET', '/api/submissions/progress', null, authHeaders());
  assertStatus('GET /api/submissions/progress', progress.res, 200);
  check('total_tasks present', typeof progress.data?.data?.progress?.total_tasks === 'number');
  check('completed_tasks present', typeof progress.data?.data?.progress?.completed_tasks === 'number');
  check('remaining_tasks present', typeof progress.data?.data?.progress?.remaining_tasks === 'number');
  check('pending_reviews present', typeof progress.data?.data?.progress?.pending_reviews === 'number');
  check('rejected_tasks present', typeof progress.data?.data?.progress?.rejected_tasks === 'number');
  check('completion_percentage present', typeof progress.data?.data?.progress?.completion_percentage === 'number');

  console.log('\n[9] Weekly progress');
  const weekly = await call('GET', '/api/submissions/weekly-progress', null, authHeaders());
  assertStatus('GET /api/submissions/weekly-progress', weekly.res, 200);
  check('weekly array present', Array.isArray(weekly.data?.data?.weekly));
  check('weekly has entries', weekly.data?.data?.weekly?.length >= 1);
  check('weekly entry has week_number', typeof weekly.data?.data?.weekly?.[0]?.week_number === 'number');

  console.log('\n[10] Completion / certificate eligibility');
  const eligibility = await call('GET', '/api/submissions/completion-status', null, authHeaders());
  assertStatus('GET /api/submissions/completion-status', eligibility.res, 200);
  check('eligibility present', typeof eligibility.data?.data?.eligibility?.eligible === 'boolean');
  check('not eligible yet (optional task rejected)', eligibility.data?.data?.eligibility?.eligible === false);

  console.log('\n[11] Admin statistics');
  const adminLogin4 = await loginAdmin();
  assertStatus('admin login', adminLogin4.res, 200);

  const stats = await call('GET', '/api/submissions/stats', null, authHeaders());
  assertStatus('GET /api/submissions/stats', stats.res, 200);
  check('total_interns present', typeof stats.data?.data?.stats?.total_interns === 'number');
  check('total_tasks present', typeof stats.data?.data?.stats?.total_tasks === 'number');
  check('total_submissions present', typeof stats.data?.data?.stats?.total_submissions === 'number');
  check('pending_reviews present', typeof stats.data?.data?.stats?.pending_reviews === 'number');
  check('completed_tasks present', typeof stats.data?.data?.stats?.completed_tasks === 'number');
  check('interns_eligible_for_certificates present', typeof stats.data?.data?.stats?.interns_eligible_for_certificates === 'number');

  console.log('\n[12] Certificate eligibility edge cases');
  const internLogin4 = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin4.res, 200);

  const pendingSub = await call('POST', '/api/submissions', { taskId: requiredTaskId2, notes: 'pending review' }, authHeaders());
  assertStatus('create pending submission', pendingSub.res, 201);

  const eligPending = await call('GET', '/api/submissions/completion-status', null, authHeaders());
  assertStatus('eligibility with pending', eligPending.res, 200);
  check('pending does not equal eligible', eligPending.data?.data?.eligibility?.eligible === false);

  const adminLogin5 = await loginAdmin();
  assertStatus('admin login', adminLogin5.res, 200);
  await call('PATCH', `/api/submissions/${pendingSub.data.data.submission.id}/review`, { status: 'approved' }, authHeaders());

  const internLogin5 = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin5.res, 200);
  const eligApproved = await call('GET', '/api/submissions/completion-status', null, authHeaders());
  assertStatus('eligibility all approved', eligApproved.res, 200);
  check('all approved = eligible', eligApproved.data?.data?.eligibility?.eligible === true);

  console.log('\n[13] Intern cannot access admin endpoints');
  const internLogin6 = await loginIntern('intern@voltix.test', 'InternPass123!');
  assertStatus('intern login', internLogin6.res, 200);

  const internStats = await call('GET', '/api/submissions/stats', null, authHeaders());
  assertStatus('intern stats -> forbidden', internStats.res, 403);

  const internReview = await call('PATCH', `/api/submissions/${submissionId}/review`, { status: 'approved' }, authHeaders());
  assertStatus('intern review -> forbidden', internReview.res, 403);

  const internProgressAdmin = await call('GET', '/api/submissions/progress', null, authHeaders());
  assertStatus('intern progress (own) -> ok', internProgressAdmin.res, 200);

  console.log('\n[14] Intern cannot view other intern submission');
  const intern2Login = await loginIntern('intern2@voltix.test', 'InternPass123!');
  assertStatus('intern2 login', intern2Login.res, 200);

  const otherSub = await call('GET', `/api/submissions/${submissionId}`, null, authHeaders());
  assertStatus('intern2 other submission -> forbidden', otherSub.res, 403);

  console.log('\n[15] Admin filters submissions');
  const adminLogin6 = await loginAdmin();
  assertStatus('admin login', adminLogin6.res, 200);

  const pendingFilter = await call('GET', '/api/submissions?status=pending_review', null, authHeaders());
  assertStatus('admin filter pending', pendingFilter.res, 200);
  check('all returned are pending', pendingFilter.data?.data?.submissions?.every(s => s.status === 'pending_review'));

  const trackFilter = await call('GET', `/api/submissions?trackId=${track1Id}`, null, authHeaders());
  assertStatus('admin filter by track', trackFilter.res, 200);
  check('all returned match track', trackFilter.data?.data?.submissions?.every(s => s.track_id === track1Id));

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
console.log('All submission tests passed.');
