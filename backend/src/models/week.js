// backend/src/models/week.js
// ---------------------------------------------------------------------------
// Weeks structure track content over time.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { notFound } from '../utils/errors.js';

export async function listWeeksByTrack(trackId) {
  return db
    .prepare('SELECT * FROM weeks WHERE track_id = $1 ORDER BY week_number ASC')
    .all(trackId);
}

export async function listAll() {
  return db
    .prepare('SELECT * FROM weeks ORDER BY track_id ASC, week_number ASC')
    .all();
}

export async function findById(id) {
  return db.prepare('SELECT * FROM weeks WHERE id = $1').get(id);
}

export async function findByTrackAndWeek(trackId, weekNumber) {
  return db
    .prepare('SELECT * FROM weeks WHERE track_id = $1 AND week_number = $2')
    .get(trackId, weekNumber);
}

export async function createWeek({ trackId, title, description, weekNumber, startDate = null, endDate = null, isPublished = true }) {
  const info = await db
    .prepare(
      'INSERT INTO weeks (track_id, title, description, week_number, start_date, end_date, is_published) VALUES ($1, $2, $3, $4, $5, $6, $7)'
    )
    .run(trackId, title, description, weekNumber, startDate, endDate, isPublished ? 1 : 0);
  return db.prepare('SELECT * FROM weeks WHERE id = $1').get(info.lastInsertRowid);
}

export async function updateWeek(id, { title, description, startDate, endDate, isPublished }) {
  const existing = await findById(id);
  if (!existing) throw notFound('Week not found.');

  const set = [];
  const args = [];
  if (title !== undefined) { set.push('title = $1'); args.push(title); }
  if (description !== undefined) { set.push('description = $2'); args.push(description); }
  if (startDate !== undefined) { set.push('start_date = $3'); args.push(startDate); }
  if (endDate !== undefined) { set.push('end_date = $4'); args.push(endDate); }
  if (isPublished !== undefined) { set.push('is_published = $5'); args.push(isPublished ? 1 : 0); }
  set.push("updated_at = datetime('now')");
  args.push(id);

  await db.prepare(`UPDATE weeks SET ${set.join(', ')} WHERE id = $${args.length}`).run(...args);
  return findById(id);
}

export async function deleteWeek(id) {
  const existing = await findById(id);
  if (!existing) throw notFound('Week not found.');
  await db.prepare('DELETE FROM weeks WHERE id = $1').run(id);
  return existing;
}
