// backend/src/models/application.js
// ---------------------------------------------------------------------------
// Internship applications submitted through the public form. Stored
// independently from user accounts because an applicant has no account yet.
// Status is intentionally limited to an extensible set: pending | accepted |
// rejected (more states can be added to the CHECK constraint later).
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { conflict, notFound } from '../utils/errors.js';

export function createApplication(data) {
  try {
    const info = db
      .prepare(
        `INSERT INTO applications
          (full_name, email, phone, university, faculty, age, track_id, skill_level, portfolio_url, motivation)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        data.fullName,
        data.email,
        data.phone,
        data.university,
        data.faculty,
        data.age,
        data.trackId,
        data.skillLevel,
        data.portfolioUrl,
        data.motivation
      );
    return findById(Number(info.lastInsertRowid));
  } catch (err) {
    if (err && /UNIQUE/.test(err.message || '')) {
      throw conflict(
        'An application with this email has already been submitted.',
        'duplicate_application'
      );
    }
    throw err;
  }
}

export function findById(id) {
  return db.prepare('SELECT * FROM applications WHERE id = ?').get(id);
}

export function listApplications({ status } = {}) {
  if (status) {
    return db
      .prepare('SELECT * FROM applications WHERE status = ? ORDER BY submitted_at DESC')
      .all(status);
  }
  return db.prepare('SELECT * FROM applications ORDER BY submitted_at DESC').all();
}

export function updateStatus(id, status) {
  const existing = findById(id);
  if (!existing) throw notFound('Application not found.');
  db.prepare("UPDATE applications SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    id
  );
  return findById(id);
}
