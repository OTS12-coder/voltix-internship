// backend/src/models/track.js
// ---------------------------------------------------------------------------
// Tracks are a normalized entity so application/task data references them by
// ID instead of duplicating track names across the database.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { conflict, notFound } from '../utils/errors.js';

export async function listTracks() {
  return db.prepare('SELECT * FROM tracks ORDER BY id ASC').all();
}

export async function findById(id) {
  return db.prepare('SELECT * FROM tracks WHERE id = $1').get(id);
}

export async function createTrack({ name, slug, description = null }) {
  const existing = await db.prepare('SELECT id FROM tracks WHERE slug = $1 OR name = $2').get(slug, name);
  if (existing) throw conflict('A track with this name or slug already exists.', 'track_exists');
  const info = await db
    .prepare('INSERT INTO tracks (name, slug, description) VALUES ($1, $2, $3)')
    .run(name, slug, description);
  return db.prepare('SELECT * FROM tracks WHERE id = $1').get(info.lastInsertRowid);
}
