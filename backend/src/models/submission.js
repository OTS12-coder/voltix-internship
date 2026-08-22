// backend/src/models/submission.js
// ---------------------------------------------------------------------------
// Submissions link interns to tasks with status tracking.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { badRequest, notFound, forbidden, conflict } from '../utils/errors.js';

const STATUSES = ['pending_review', 'approved', 'rejected'];

function toPublic(row) {
  if (!row) return null;
  const { file_reference: fr, ...rest } = row;
  let parsed = {};
  try { parsed = JSON.parse(fr || '{}'); } catch { /* ignore */ }
  return { ...rest, file_reference: parsed };
}

export async function createSubmission({ internId, taskId, githubUrl, liveDemoUrl, figmaUrl, notes, fileReference }) {
  const intern = await db.prepare('SELECT id, track_id FROM users WHERE id = $1 AND role = $2').get(internId, 'intern');
  if (!intern) throw badRequest('Intern not found.', 'validation_error', { intern: 'Invalid intern.' });
  if (!intern.track_id) throw forbidden('Intern account has no assigned track.');

  const task = await db.prepare('SELECT id, track_id, is_published, week_id FROM tasks WHERE id = $1').get(taskId);
  if (!task) throw notFound('Task not found.');
  if (task.track_id !== intern.track_id) throw forbidden('Task does not belong to your track.');
  if (!task.is_published) throw forbidden('Task is not published.');

  const current = await db.prepare('SELECT id, status FROM submissions WHERE intern_id = $1 AND task_id = $2 AND is_current = 1').get(internId, taskId);
  if (current) {
    if (current.status === 'pending_review') {
      throw conflict('You already have a submission pending review for this task.', 'duplicate_submission');
    }
    if (current.status === 'approved') {
      throw conflict('This task has already been approved.', 'duplicate_submission');
    }
    await db.prepare('UPDATE submissions SET is_current = 0 WHERE intern_id = $1 AND task_id = $2 AND is_current = 1').run(internId, taskId);
  }

  const info = await db
    .prepare(
      `INSERT INTO submissions (intern_id, task_id, status, github_url, live_demo_url, figma_url, notes, file_reference)
       VALUES ($1, $2, 'pending_review', $3, $4, $5, $6, $7)`
    )
    .run(
      internId,
      taskId,
      githubUrl || null,
      liveDemoUrl || null,
      figmaUrl || null,
      notes ? String(notes).trim() : '',
      JSON.stringify(fileReference || {})
    );

  const row = await db.prepare('SELECT * FROM submissions WHERE id = $1').get(info.lastInsertRowid);
  return toPublic(row);
}

export async function findById(id) {
  const row = await db
    .prepare(
      `SELECT s.*, u.full_name AS intern_name, u.email AS intern_email,
              t.title AS task_title, t.description AS task_description,
              tr.name AS track_name, tr.slug AS track_slug,
              w.week_number, w.title AS week_title
       FROM submissions s
       JOIN users u ON u.id = s.intern_id
       JOIN tasks t ON t.id = s.task_id
       JOIN tracks tr ON tr.id = t.track_id
       JOIN weeks w ON w.id = t.week_id
       WHERE s.id = $1`
    )
    .get(id);
  return toPublic(row);
}

export async function findCurrentByInternAndTask(internId, taskId) {
  const row = await db.prepare('SELECT * FROM submissions WHERE intern_id = $1 AND task_id = $2 AND is_current = 1').get(internId, taskId);
  return toPublic(row);
}

export async function findByInternId(internId, { status } = {}) {
  const where = ['s.intern_id = $1'];
  const args = [internId];
  if (status && STATUSES.includes(status)) { where.push('s.status = $2'); args.push(status); }

  const sql = `SELECT s.*, t.title AS task_title, t.description AS task_description, w.week_number, w.title AS week_title
               FROM submissions s
               JOIN tasks t ON t.id = s.task_id
               JOIN weeks w ON w.id = t.week_id
               WHERE ${where.join(' AND ')}
               ORDER BY s.submitted_at DESC`;
  return db.prepare(sql).all(...args).then((rows) => rows.map(toPublic));
}

export async function listAll({ status, trackId, weekId, taskId } = {}) {
  const where = [];
  const args = [];
  if (status && STATUSES.includes(status)) { where.push('s.status = $1'); args.push(status); }
  if (trackId) { where.push('t.track_id = $2'); args.push(trackId); }
  if (weekId) { where.push('w.id = $3'); args.push(weekId); }
  if (taskId) { where.push('t.id = $4'); args.push(taskId); }

  const sql = `SELECT s.*, u.full_name AS intern_name, u.email AS intern_email,
                      t.title AS task_title, t.track_id, tr.name AS track_name, w.week_number
               FROM submissions s
               JOIN users u ON u.id = s.intern_id
               JOIN tasks t ON t.id = s.task_id
               JOIN tracks tr ON tr.id = t.track_id
               JOIN weeks w ON w.id = t.week_id
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY s.submitted_at DESC`;
  return db.prepare(sql).all(...args).then((rows) => rows.map(toPublic));
}

export async function updateStatus(id, status, adminId, reviewNotes) {
  if (!STATUSES.includes(status)) throw badRequest('Invalid status.', 'validation_error', { status: `Must be one of: ${STATUSES.join(', ')}` });

  const existing = await db.prepare('SELECT * FROM submissions WHERE id = $1').get(id);
  if (!existing) throw notFound('Submission not found.');

  const reviewedAt = new Date().toISOString();
  await db.prepare(
    `UPDATE submissions SET status = $1, reviewed_at = $2, reviewed_by = $3, review_notes = $4, updated_at = datetime('now') WHERE id = $5`
  ).run(status, reviewedAt, adminId, reviewNotes ? String(reviewNotes).trim() : '', id);

  return toPublic(await db.prepare('SELECT * FROM submissions WHERE id = $1').get(id));
}

export async function resubmit(internId, taskId, { githubUrl, liveDemoUrl, figmaUrl, notes, fileReference }) {
  const intern = await db.prepare('SELECT id, track_id FROM users WHERE id = $1 AND role = $2').get(internId, 'intern');
  if (!intern) throw badRequest('Intern not found.', 'validation_error', { intern: 'Invalid intern.' });
  if (!intern.track_id) throw forbidden('Intern account has no assigned track.');

  const current = await db.prepare('SELECT id, status FROM submissions WHERE intern_id = $1 AND task_id = $2 AND is_current = 1').get(internId, taskId);
  if (!current) throw notFound('No submission found for this task.');
  if (current.status !== 'rejected') throw badRequest('Only rejected submissions can be resubmitted.', 'validation_error', { status: 'Task is not rejected.' });

  const task = await db.prepare('SELECT id, track_id, is_published, week_id FROM tasks WHERE id = $1').get(taskId);
  if (!task) throw notFound('Task not found.');
  if (task.track_id !== intern.track_id) throw forbidden('Task does not belong to your track.');
  if (!task.is_published) throw forbidden('Task is not published.');

  await db.prepare('UPDATE submissions SET is_current = 0 WHERE intern_id = $1 AND task_id = $2 AND is_current = 1').run(internId, taskId);

  const info = await db
    .prepare(
      `INSERT INTO submissions (intern_id, task_id, status, github_url, live_demo_url, figma_url, notes, file_reference, is_current)
       VALUES ($1, $2, 'pending_review', $3, $4, $5, $6, $7, 1)`
    )
    .run(
      internId,
      taskId,
      githubUrl || null,
      liveDemoUrl || null,
      figmaUrl || null,
      notes ? String(notes).trim() : '',
      JSON.stringify(fileReference || {})
    );

  const row = await db.prepare('SELECT * FROM submissions WHERE id = $1').get(info.lastInsertRowid);
  return toPublic(row);
}

export async function getProgress(internId) {
  const intern = await db.prepare('SELECT track_id FROM users WHERE id = $1 AND role = $2').get(internId, 'intern');
  if (!intern || !intern.track_id) throw forbidden('Intern not found or has no track.');

  const totalRow = await db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE track_id = $1 AND is_published = 1 AND is_required = 1').get(intern.track_id);
  const total = totalRow.c;

  const approvedRow = await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = $1 AND status = $2 AND is_current = 1').get(internId, 'approved');
  const completed = approvedRow.c;

  const pendingRow = await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = $1 AND status = $2 AND is_current = 1').get(internId, 'pending_review');
  const pending = pendingRow.c;

  const rejectedRow = await db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = $1 AND status = $2 AND is_current = 1').get(internId, 'rejected');
  const rejected = rejectedRow.c;

  const remaining = Math.max(0, total - completed);
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    total_tasks: total,
    completed_tasks: completed,
    remaining_tasks: remaining,
    pending_reviews: pending,
    rejected_tasks: rejected,
    completion_percentage: percentage,
  };
}

export async function getWeeklyProgress(internId) {
  const intern = await db.prepare('SELECT track_id FROM users WHERE id = $1 AND role = $2').get(internId, 'intern');
  if (!intern || !intern.track_id) throw forbidden('Intern not found or has no track.');

  const weeks = await db.prepare('SELECT id, week_number, title FROM weeks WHERE track_id = $1 ORDER BY week_number ASC').all(intern.track_id);
  const result = [];

  for (const week of weeks) {
    const totalRow = await db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE week_id = $1 AND is_published = 1 AND is_required = 1').get(week.id);
    const total = totalRow.c;

    const completedRow = await db
      .prepare(
        `SELECT COUNT(*) AS c FROM submissions s
         JOIN tasks t ON t.id = s.task_id
         WHERE s.intern_id = $1 AND t.week_id = $2 AND s.status = $3 AND s.is_current = 1`
      )
      .get(internId, week.id, 'approved');
    const completed = completedRow.c;

    result.push({
      week_id: week.id,
      week_number: week.week_number,
      week_title: week.title,
      total_tasks: total,
      completed_tasks: completed,
    });
  }

  return result;
}

export async function isEligibleForCertificate(internId) {
  const intern = await db.prepare('SELECT track_id FROM users WHERE id = $1 AND role = $2').get(internId, 'intern');
  if (!intern || !intern.track_id) return { eligible: false, reason: 'Intern not found or has no track.' };

  const requiredRow = await db
    .prepare('SELECT COUNT(*) AS c FROM tasks WHERE track_id = $1 AND is_published = 1 AND is_required = 1')
    .get(intern.track_id);
  const requiredCount = requiredRow.c;

  if (requiredCount === 0) return { eligible: true, reason: null };

  const approvedRow = await db
    .prepare(
      `SELECT COUNT(*) AS c FROM submissions s
       JOIN tasks t ON t.id = s.task_id
       WHERE s.intern_id = $1 AND s.status = $2 AND s.is_current = 1 AND t.track_id = $3`
    )
    .get(internId, 'approved', intern.track_id);
  const approvedCount = approvedRow.c;

  if (approvedCount >= requiredCount) {
    return { eligible: true, reason: null };
  }

  return { eligible: false, reason: `${requiredCount - approvedCount} required task(s) still need approval.` };
}

export async function getAdminStats() {
  const totalInternsRow = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'intern'").get();
  const totalInterns = totalInternsRow ? totalInternsRow.c : 0;
  const totalTasksRow = await db.prepare('SELECT COUNT(*) AS c FROM tasks').get();
  const totalTasks = totalTasksRow ? totalTasksRow.c : 0;
  const totalSubmissionsRow = await db.prepare('SELECT COUNT(*) AS c FROM submissions').get();
  const totalSubmissions = totalSubmissionsRow ? totalSubmissionsRow.c : 0;
  const pendingReviewsRow = await db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'pending_review' AND is_current = 1").get();
  const pendingReviews = pendingReviewsRow ? pendingReviewsRow.c : 0;
  const completedTasksRow = await db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'approved' AND is_current = 1").get();
  const completedTasks = completedTasksRow ? completedTasksRow.c : 0;
  const rejectedTasksRow = await db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'rejected' AND is_current = 1").get();
  const rejectedTasks = rejectedTasksRow ? rejectedTasksRow.c : 0;

  const eligibleInterns = await db.prepare("SELECT id FROM users WHERE role = 'intern'").all();
  let eligibleCount = 0;
  for (const intern of eligibleInterns) {
    const result = await isEligibleForCertificate(intern.id);
    if (result.eligible) eligibleCount++;
  }

  return {
    total_interns: totalInterns,
    total_tasks: totalTasks,
    total_submissions: totalSubmissions,
    pending_reviews: pendingReviews,
    completed_tasks: completedTasks,
    rejected_tasks: rejectedTasks,
    interns_eligible_for_certificates: eligibleCount,
  };
}

export { STATUSES };
