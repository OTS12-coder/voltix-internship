// backend/src/models/task.js
// ---------------------------------------------------------------------------
// Tasks are the atomic assignments interns complete.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { notFound, conflict } from '../utils/errors.js';

export async function listTasks({ trackId, weekId, publishedOnly = false } = {}) {
  const where = [];
  const args = [];
  if (trackId !== undefined) { where.push('t.track_id = $1'); args.push(trackId); }
  if (weekId !== undefined) { where.push('t.week_id = $2'); args.push(weekId); }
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

export async function findById(id) {
  return db
    .prepare(`SELECT t.*, tr.name AS track_name, tr.slug AS track_slug, w.week_number, w.title AS week_title,
                     COUNT(s.id) AS submission_count
              FROM tasks t
              JOIN tracks tr ON tr.id = t.track_id
              JOIN weeks w ON w.id = t.week_id
              LEFT JOIN submissions s ON s.task_id = t.id AND s.is_current = 1
              WHERE t.id = $1
              GROUP BY t.id`)
    .get(id);
}

export async function createTask({ trackId, weekId, title, description, instructions, requirements, deliverable, deadline, isPublished = true, isRequired = true, fileReference = {} }) {
  const info = await db
    .prepare(
      `INSERT INTO tasks (track_id, week_id, title, description, instructions, requirements, deliverable, deadline, is_published, is_required, file_reference)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`
    )
    .run(trackId, weekId, title, description, instructions, requirements, deliverable, deadline, isPublished ? 1 : 0, isRequired ? 1 : 0, JSON.stringify(fileReference || {}));
  return findById(Number(info.lastInsertRowid));
}

export async function updateTask(id, { title, description, instructions, requirements, deliverable, deadline, isPublished, isRequired, fileReference }) {
  const existing = await findById(id);
  if (!existing) throw notFound('Task not found.');

  const set = [];
  const args = [];
  if (title !== undefined) { set.push('title = $1'); args.push(title); }
  if (description !== undefined) { set.push('description = $2'); args.push(description); }
  if (instructions !== undefined) { set.push('instructions = $3'); args.push(instructions); }
  if (requirements !== undefined) { set.push('requirements = $4'); args.push(requirements); }
  if (deliverable !== undefined) { set.push('deliverable = $5'); args.push(deliverable); }
  if (deadline !== undefined) { set.push('deadline = $6'); args.push(deadline); }
  if (isPublished !== undefined) { set.push('is_published = $7'); args.push(isPublished ? 1 : 0); }
  if (isRequired !== undefined) { set.push('is_required = $8'); args.push(isRequired ? 1 : 0); }
  if (fileReference !== undefined) { set.push('file_reference = $9'); args.push(JSON.stringify(fileReference || {})); }
  set.push("updated_at = datetime('now')");
  args.push(id);

  await db.prepare(`UPDATE tasks SET ${set.join(', ')} WHERE id = $${args.length}`).run(...args);
  return findById(id);
}

export async function deleteTask(id) {
  const existing = await findById(id);
  if (!existing) throw notFound('Task not found.');
  await db.prepare('DELETE FROM tasks WHERE id = $1').run(id);
  return existing;
}

export async function isTaskOwnedByTrack(taskId, trackId) {
  const row = await db.prepare('SELECT track_id FROM tasks WHERE id = $1').get(taskId);
  return row ? row.track_id === trackId : false;
}
