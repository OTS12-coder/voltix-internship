// backend/src/models/week.js
import { db } from '../config/db.js';
import { notFound } from '../utils/errors.js';

export function listWeeksByTrack(trackId) {
  return db
    .prepare('SELECT * FROM weeks WHERE track_id = ? ORDER BY week_number ASC')
    .all(trackId);
}

export function listAll() {
  return db
    .prepare('SELECT * FROM weeks ORDER BY track_id ASC, week_number ASC')
    .all();
}

export function findById(id) {
  return db.prepare('SELECT * FROM weeks WHERE id = ?').get(id);
}

export function findByTrackAndWeek(trackId, weekNumber) {
  return db
    .prepare('SELECT * FROM weeks WHERE track_id = ? AND week_number = ?')
    .get(trackId, weekNumber);
}

export function createWeek({ trackId, title, description, weekNumber, startDate = null, endDate = null, isPublished = true }) {
  const info = db
    .prepare(
      'INSERT INTO weeks (track_id, title, description, week_number, start_date, end_date, is_published) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(trackId, title, description, weekNumber, startDate, endDate, isPublished ? 1 : 0);
  return db.prepare('SELECT * FROM weeks WHERE id = ?').get(info.lastInsertRowid);
}

export function updateWeek(id, { title, description, startDate, endDate, isPublished }) {
  const existing = findById(id);
  if (!existing) throw notFound('Week not found.');

  const set = [];
  const args = [];
  if (title !== undefined) { set.push('title = ?'); args.push(title); }
  if (description !== undefined) { set.push('description = ?'); args.push(description); }
  if (startDate !== undefined) { set.push('start_date = ?'); args.push(startDate); }
  if (endDate !== undefined) { set.push('end_date = ?'); args.push(endDate); }
  if (isPublished !== undefined) { set.push('is_published = ?'); args.push(isPublished ? 1 : 0); }
  set.push("updated_at = datetime('now')");
  args.push(id);

  db.prepare(`UPDATE weeks SET ${set.join(', ')} WHERE id = ?`).run(...args);
  return findById(id);
}

export function deleteWeek(id) {
  const existing = findById(id);
  if (!existing) throw notFound('Week not found.');
  db.prepare('DELETE FROM weeks WHERE id = ?').run(id);
  return existing;
}
