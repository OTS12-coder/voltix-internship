// backend/src/models/track.js
// ---------------------------------------------------------------------------
// Tracks are a normalized entity so application/task data references them by
// ID instead of duplicating track names across the database.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { conflict, notFound } from '../utils/errors.js';

export function listTracks() {
  return db.prepare('SELECT * FROM tracks ORDER BY id ASC').all();
}

export function findById(id) {
  return db.prepare('SELECT * FROM tracks WHERE id = ?').get(id);
}

export function createTrack({ name, slug, description = null }) {
  const existing = db.prepare('SELECT id FROM tracks WHERE slug = ? OR name = ?').get(slug, name);
  if (existing) throw conflict('A track with this name or slug already exists.', 'track_exists');
  const info = db
    .prepare('INSERT INTO tracks (name, slug, description) VALUES (?, ?, ?)')
    .run(name, slug, description);
  return db.prepare('SELECT * FROM tracks WHERE id = ?').get(info.lastInsertRowid);
}
