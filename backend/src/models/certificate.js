// backend/src/models/certificate.js
// ---------------------------------------------------------------------------
// Certificates are issued when an intern completes all required tasks.
// ---------------------------------------------------------------------------

import { db } from '../config/db.js';
import { notFound, conflict } from '../utils/errors.js';
import { randomBytes } from 'node:crypto';

function generateCertificateId() {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `VOLTIX-CERT-${ts}-${rand}`;
}

export async function createCertificate(internId, trackId) {
  const intern = await db.prepare('SELECT id, full_name, track_id, role FROM users WHERE id = $1').get(internId);
  if (!intern || intern.role !== 'intern') throw notFound('Intern not found.');
  if (!trackId) throw notFound('Track not found.');

  const track = await db.prepare('SELECT id, name, slug FROM tracks WHERE id = $1').get(trackId);
  if (!track) throw notFound('Track not found.');

  const existing = await db.prepare('SELECT id FROM certificates WHERE intern_id = $1 AND track_id = $2').get(internId, trackId);
  if (existing) throw conflict('A certificate for this intern and track already exists.', 'certificate_exists');

  const certificateId = generateCertificateId();
  const issuedAt = new Date().toISOString();

  const info = await db.prepare(
    'INSERT INTO certificates (certificate_id, intern_id, track_id, issued_at) VALUES ($1, $2, $3, $4)'
  ).run(certificateId, internId, trackId, issuedAt);

  const row = await db.prepare('SELECT * FROM certificates WHERE id = $1').get(info.lastInsertRowid);
  return toPublic(row, intern, track);
}

export async function findById(id) {
  const row = await db.prepare('SELECT * FROM certificates WHERE id = $1').get(id);
  if (!row) return null;
  return getCertificateWithDetails(row);
}

export async function findByCertificateId(certificateId) {
  const row = await db.prepare('SELECT * FROM certificates WHERE certificate_id = $1').get(certificateId);
  if (!row) return null;
  return getCertificateWithDetails(row);
}

export async function listCertificates({ trackId, internId } = {}) {
  const where = [];
  const args = [];
  if (trackId) { where.push('c.track_id = $1'); args.push(trackId); }
  if (internId) { where.push('c.intern_id = $2'); args.push(internId); }

  const sql = `SELECT c.*, u.full_name AS intern_name, u.email AS intern_email,
                      t.name AS track_name, t.slug AS track_slug
               FROM certificates c
               JOIN users u ON u.id = c.intern_id
               JOIN tracks t ON t.id = c.track_id
               ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
               ORDER BY c.issued_at DESC`;
  return db.prepare(sql).all(...args).then((rows) => rows.map((row) => toPublic(row, { full_name: row.intern_name, email: row.intern_email }, { name: row.track_name, slug: row.track_slug })));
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

export async function getCertificateStats() {
  const totalInternsRow = await db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'intern'").get();
  const totalInterns = totalInternsRow ? totalInternsRow.c : 0;
  const totalCertificatesRow = await db.prepare('SELECT COUNT(*) AS c FROM certificates').get();
  const totalCertificates = totalCertificatesRow ? totalCertificatesRow.c : 0;

  const eligibleInterns = await db.prepare("SELECT id FROM users WHERE role = 'intern'").all();
  let eligibleCount = 0;
  for (const intern of eligibleInterns) {
    const result = await isEligibleForCertificate(intern.id);
    if (result.eligible) eligibleCount++;
  }

  return {
    total_interns: totalInterns,
    total_certificates: totalCertificates,
    eligible_interns: eligibleCount,
  };
}

async function getCertificateWithDetails(row) {
  const intern = await db.prepare('SELECT full_name, email FROM users WHERE id = $1').get(row.intern_id);
  const track = await db.prepare('SELECT name, slug FROM tracks WHERE id = $1').get(row.track_id);
  return toPublic(row, intern, track);
}

function toPublic(row, intern, track) {
  if (!row) return null;
  const { id, ...rest } = row;
  return {
    id,
    certificate_id: rest.certificate_id,
    intern_id: rest.intern_id,
    track_id: rest.track_id,
    issued_at: rest.issued_at,
    created_at: rest.created_at,
    updated_at: rest.updated_at,
    intern_name: intern ? intern.full_name : null,
    intern_email: intern ? intern.email : null,
    track_name: track ? track.name : null,
    track_slug: track ? track.slug : null,
  };
}
