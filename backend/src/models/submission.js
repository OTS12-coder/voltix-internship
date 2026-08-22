// backend/src/models/submission.js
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

export function createSubmission({ internId, taskId, githubUrl, liveDemoUrl, figmaUrl, notes, fileReference }) {
  const intern = db.prepare('SELECT id, track_id FROM users WHERE id = ? AND role = ?').get(internId, 'intern');
  if (!intern) throw badRequest('Intern not found.', 'validation_error', { intern: 'Invalid intern.' });
  if (!intern.track_id) throw forbidden('Intern account has no assigned track.');

  const task = db.prepare('SELECT id, track_id, is_published, week_id FROM tasks WHERE id = ?').get(taskId);
  if (!task) throw notFound('Task not found.');
  if (task.track_id !== intern.track_id) throw forbidden('Task does not belong to your track.');
  if (!task.is_published) throw forbidden('Task is not published.');

  const current = db.prepare('SELECT id, status FROM submissions WHERE intern_id = ? AND task_id = ? AND is_current = 1').get(internId, taskId);
  if (current) {
    if (current.status === 'pending_review') {
      throw conflict('You already have a submission pending review for this task.', 'duplicate_submission');
    }
    if (current.status === 'approved') {
      throw conflict('This task has already been approved.', 'duplicate_submission');
    }
    db.prepare('UPDATE submissions SET is_current = 0 WHERE intern_id = ? AND task_id = ? AND is_current = 1').run(internId, taskId);
  }

  const info = db
    .prepare(
      `INSERT INTO submissions (intern_id, task_id, status, github_url, live_demo_url, figma_url, notes, file_reference)
       VALUES (?, ?, 'pending_review', ?, ?, ?, ?, ?)`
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

  const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(info.lastInsertRowid);
  return toPublic(row);
}

export function findById(id) {
  const row = db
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
       WHERE s.id = ?`
    )
    .get(id);
  return toPublic(row);
}

export function findCurrentByInternAndTask(internId, taskId) {
  const row = db.prepare('SELECT * FROM submissions WHERE intern_id = ? AND task_id = ? AND is_current = 1').get(internId, taskId);
  return toPublic(row);
}

export function findByInternId(internId, { status } = {}) {
  const where = ['s.intern_id = ?'];
  const args = [internId];
  if (status && STATUSES.includes(status)) { where.push('s.status = ?'); args.push(status); }

  const sql = `SELECT s.*, t.title AS task_title, t.description AS task_description, w.week_number, w.title AS week_title
               FROM submissions s
               JOIN tasks t ON t.id = s.task_id
               JOIN weeks w ON w.id = t.week_id
               WHERE ${where.join(' AND ')}
               ORDER BY s.submitted_at DESC`;
  return db.prepare(sql).all(...args).map(toPublic);
}

export function listAll({ status, trackId, weekId, taskId } = {}) {
  const where = [];
  const args = [];
  if (status && STATUSES.includes(status)) { where.push('s.status = ?'); args.push(status); }
  if (trackId) { where.push('t.track_id = ?'); args.push(trackId); }
  if (weekId) { where.push('w.id = ?'); args.push(weekId); }
  if (taskId) { where.push('t.id = ?'); args.push(taskId); }

  const sql = `SELECT s.*, u.full_name AS intern_name, u.email AS intern_email,
                      t.title AS task_title, t.track_id, tr.name AS track_name, w.week_number
               FROM submissions s
               JOIN users u ON u.id = s.intern_id
               JOIN tasks t ON t.id = s.task_id
               JOIN tracks tr ON tr.id = t.track_id
               JOIN weeks w ON w.id = t.week_id
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY s.submitted_at DESC`;
  return db.prepare(sql).all(...args).map(toPublic);
}

export function updateStatus(id, status, adminId, reviewNotes) {
  if (!STATUSES.includes(status)) throw badRequest('Invalid status.', 'validation_error', { status: `Must be one of: ${STATUSES.join(', ')}` });

  const existing = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id);
  if (!existing) throw notFound('Submission not found.');

  const reviewedAt = new Date().toISOString();
  db.prepare(
    `UPDATE submissions SET status = ?, reviewed_at = ?, reviewed_by = ?, review_notes = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(status, reviewedAt, adminId, reviewNotes ? String(reviewNotes).trim() : '', id);

  return toPublic(db.prepare('SELECT * FROM submissions WHERE id = ?').get(id));
}

export function resubmit(internId, taskId, { githubUrl, liveDemoUrl, figmaUrl, notes, fileReference }) {
  const intern = db.prepare('SELECT id, track_id FROM users WHERE id = ? AND role = ?').get(internId, 'intern');
  if (!intern) throw badRequest('Intern not found.', 'validation_error', { intern: 'Invalid intern.' });
  if (!intern.track_id) throw forbidden('Intern account has no assigned track.');

  const current = db.prepare('SELECT id, status FROM submissions WHERE intern_id = ? AND task_id = ? AND is_current = 1').get(internId, taskId);
  if (!current) throw notFound('No submission found for this task.');
  if (current.status !== 'rejected') throw badRequest('Only rejected submissions can be resubmitted.', 'validation_error', { status: 'Task is not rejected.' });

  const task = db.prepare('SELECT id, track_id, is_published, week_id FROM tasks WHERE id = ?').get(taskId);
  if (!task) throw notFound('Task not found.');
  if (task.track_id !== intern.track_id) throw forbidden('Task does not belong to your track.');
  if (!task.is_published) throw forbidden('Task is not published.');

  db.prepare('UPDATE submissions SET is_current = 0 WHERE intern_id = ? AND task_id = ? AND is_current = 1').run(internId, taskId);

  const info = db
    .prepare(
      `INSERT INTO submissions (intern_id, task_id, status, github_url, live_demo_url, figma_url, notes, file_reference, is_current)
       VALUES (?, ?, 'pending_review', ?, ?, ?, ?, ?, 1)`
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

  const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(info.lastInsertRowid);
  return toPublic(row);
}

export function getProgress(internId) {
  const intern = db.prepare('SELECT track_id FROM users WHERE id = ? AND role = ?').get(internId, 'intern');
  if (!intern || !intern.track_id) throw forbidden('Intern not found or has no track.');

  const totalRow = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE track_id = ? AND is_published = 1 AND is_required = 1').get(intern.track_id);
  const total = totalRow.c;

  const approvedRow = db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = ? AND status = ? AND is_current = 1').get(internId, 'approved');
  const completed = approvedRow.c;

  const pendingRow = db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = ? AND status = ? AND is_current = 1').get(internId, 'pending_review');
  const pending = pendingRow.c;

  const rejectedRow = db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE intern_id = ? AND status = ? AND is_current = 1').get(internId, 'rejected');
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

export function getWeeklyProgress(internId) {
  const intern = db.prepare('SELECT track_id FROM users WHERE id = ? AND role = ?').get(internId, 'intern');
  if (!intern || !intern.track_id) throw forbidden('Intern not found or has no track.');

  const weeks = db.prepare('SELECT id, week_number, title FROM weeks WHERE track_id = ? ORDER BY week_number ASC').all(intern.track_id);
  const result = [];

  for (const week of weeks) {
    const totalRow = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE week_id = ? AND is_published = 1 AND is_required = 1').get(week.id);
    const total = totalRow.c;

    const completedRow = db.prepare(
      `SELECT COUNT(*) AS c FROM submissions s
       JOIN tasks t ON t.id = s.task_id
       WHERE s.intern_id = ? AND t.week_id = ? AND s.status = ? AND s.is_current = 1`
    ).get(internId, week.id, 'approved');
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

export function isEligibleForCertificate(internId) {
  const intern = db.prepare('SELECT track_id FROM users WHERE id = ? AND role = ?').get(internId, 'intern');
  if (!intern || !intern.track_id) return { eligible: false, reason: 'Intern not found or has no track.' };

  const requiredRow = db.prepare(
    'SELECT COUNT(*) AS c FROM tasks WHERE track_id = ? AND is_published = 1 AND is_required = 1'
  ).get(intern.track_id);
  const requiredCount = requiredRow.c;

  if (requiredCount === 0) return { eligible: true, reason: null };

  const approvedRow = db.prepare(
    `SELECT COUNT(*) AS c FROM submissions s
     JOIN tasks t ON t.id = s.task_id
     WHERE s.intern_id = ? AND s.status = ? AND s.is_current = 1 AND t.track_id = ?`
  ).get(internId, 'approved', intern.track_id);
  const approvedCount = approvedRow.c;

  if (approvedCount >= requiredCount) {
    return { eligible: true, reason: null };
  }

  return { eligible: false, reason: `${requiredCount - approvedCount} required task(s) still need approval.` };
}

export function getAdminStats() {
  const totalInterns = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'intern'").get().c;
  const totalTasks = db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c;
  const totalSubmissions = db.prepare('SELECT COUNT(*) AS c FROM submissions').get().c;
  const pendingReviews = db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'pending_review' AND is_current = 1").get().c;
  const completedTasks = db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'approved' AND is_current = 1").get().c;
  const rejectedTasks = db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'rejected' AND is_current = 1").get().c;

  const eligibleInterns = db.prepare("SELECT id FROM users WHERE role = 'intern'").all();
  let eligibleCount = 0;
  for (const intern of eligibleInterns) {
    const result = isEligibleForCertificate(intern.id);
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
