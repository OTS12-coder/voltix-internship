// backend/src/models/task.js
import { db } from '../config/db.js';
import { notFound, conflict } from '../utils/errors.js';

export function listTasks({ trackId, weekId, publishedOnly = false } = {}) {
  const where = [];
  const args = [];
  if (trackId !== undefined) { where.push('t.track_id = ?'); args.push(trackId); }
  if (weekId !== undefined) { where.push('t.week_id = ?'); args.push(weekId); }
  if (publishedOnly) { where.push('t.is_published = 1'); }

  const sql = `SELECT t.*, tr.name AS track_name, tr.slug AS track_slug, w.week_number, w.title AS week_title,
                      COUNT(s.id) AS submission_count
               FROM tasks t
               JOIN tracks tr ON tr.id = t.track_id
               JOIN weeks w ON w.id = t.week_id
               LEFT JOIN submissions s ON s.task_id = t.id AND s.is_current = 1
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               GROUP BY t.id
               ORDER BY t.week_id ASC, t.id ASC`;
  return db.prepare(sql).all(...args);
}

export function findById(id) {
  return db
    .prepare(`SELECT t.*, tr.name AS track_name, tr.slug AS track_slug, w.week_number, w.title AS week_title,
                     COUNT(s.id) AS submission_count
              FROM tasks t
              JOIN tracks tr ON tr.id = t.track_id
              JOIN weeks w ON w.id = t.week_id
              LEFT JOIN submissions s ON s.task_id = t.id AND s.is_current = 1
              WHERE t.id = ?
              GROUP BY t.id`)
    .get(id);
}

export function createTask({ trackId, weekId, title, description, instructions, requirements, deliverable, deadline, isPublished = true, isRequired = true, fileReference = {} }) {
  const info = db
    .prepare(
      `INSERT INTO tasks (track_id, week_id, title, description, instructions, requirements, deliverable, deadline, is_published, is_required, file_reference)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(trackId, weekId, title, description, instructions, requirements, deliverable, deadline, isPublished ? 1 : 0, isRequired ? 1 : 0, JSON.stringify(fileReference || {}));
  return findById(Number(info.lastInsertRowid));
}

export function updateTask(id, { title, description, instructions, requirements, deliverable, deadline, isPublished, isRequired, fileReference }) {
  const existing = findById(id);
  if (!existing) throw notFound('Task not found.');

  const set = [];
  const args = [];
  if (title !== undefined) { set.push('title = ?'); args.push(title); }
  if (description !== undefined) { set.push('description = ?'); args.push(description); }
  if (instructions !== undefined) { set.push('instructions = ?'); args.push(instructions); }
  if (requirements !== undefined) { set.push('requirements = ?'); args.push(requirements); }
  if (deliverable !== undefined) { set.push('deliverable = ?'); args.push(deliverable); }
  if (deadline !== undefined) { set.push('deadline = ?'); args.push(deadline); }
  if (isPublished !== undefined) { set.push('is_published = ?'); args.push(isPublished ? 1 : 0); }
  if (isRequired !== undefined) { set.push('is_required = ?'); args.push(isRequired ? 1 : 0); }
  if (fileReference !== undefined) { set.push('file_reference = ?'); args.push(JSON.stringify(fileReference || {})); }
  set.push("updated_at = datetime('now')");
  args.push(id);

  db.prepare(`UPDATE tasks SET ${set.join(', ')} WHERE id = ?`).run(...args);
  return findById(id);
}

export function deleteTask(id) {
  const existing = findById(id);
  if (!existing) throw notFound('Task not found.');
  db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  return existing;
}

export function isTaskOwnedByTrack(taskId, trackId) {
  const row = db.prepare('SELECT track_id FROM tasks WHERE id = ?').get(taskId);
  return row ? row.track_id === trackId : false;
}
