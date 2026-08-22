// backend/src/models/application.js
// ---------------------------------------------------------------------------
// Internship applications submitted through the public form. Stored
// independently from user accounts because an applicant has no account yet.
// Status is intentionally limited to an extensible set: pending | accepted |
// rejected (more states can be added to the CHECK constraint later).
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { conflict, notFound } from '../utils/errors.js';

export async function createApplication(data) {
  try {
    const info = await db
      .prepare(
        `INSERT INTO applications
          (full_name, email, phone, university, faculty, age, track_id, skill_level, portfolio_url, motivation)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`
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

export async function findById(id) {
  return db.prepare('SELECT * FROM applications WHERE id = $1').get(id);
}

export async function listApplications({ status } = {}) {
  if (status) {
    return db
      .prepare('SELECT * FROM applications WHERE status = $1 ORDER BY submitted_at DESC')
      .all(status);
  }
  return db.prepare('SELECT * FROM applications ORDER BY submitted_at DESC').all();
}

export async function updateStatus(id, status) {
  const existing = await findById(id);
  if (!existing) throw notFound('Application not found.');
  await db.prepare("UPDATE applications SET status = $1, updated_at = datetime('now') WHERE id = $2").run(
    status,
    id
  );
  return findById(id);
}
