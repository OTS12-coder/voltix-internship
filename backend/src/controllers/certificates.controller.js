// backend/src/controllers/certificates.controller.js
import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest, notFound, forbidden, conflict } from '../utils/errors.js';
import * as User from '../models/user.js';
import * as Submission from '../models/submission.js';
import * as Certificate from '../models/certificate.js';

export function list(req, res) {
  const trackId = req.query.trackId ? Number(req.query.trackId) : undefined;
  const internId = req.query.internId ? Number(req.query.internId) : undefined;
  const certificates = Certificate.listCertificates({ trackId, internId });
  sendJson(res, 200, { certificates, count: certificates.length });
}

export function get(req, res) {
  const certificate = Certificate.findById(Number(req.params.id));
  if (!certificate) throw notFound('Certificate not found.');
  sendJson(res, 200, { certificate });
}

export function getByCertificateId(req, res) {
  const certificate = Certificate.findByCertificateId(req.params.certificateId);
  if (!certificate) throw notFound('Certificate not found.');
  sendJson(res, 200, { certificate });
}

export function getEligibility(req, res) {
  const eligibility = Certificate.isEligibleForCertificate(req.user.id);
  sendJson(res, 200, { eligibility });
}

export function issue(req, res) {
  const internId = Number(req.body.internId);
  const trackId = Number(req.body.trackId);

  if (!internId || !trackId) {
    throw badRequest('internId and trackId are required.', 'validation_error', { internId: 'Required.', trackId: 'Required.' });
  }

  const intern = User.findById(internId);
  if (!intern || intern.role !== 'intern') {
    throw notFound('Intern not found.');
  }
  if (intern.track_id !== trackId) {
    throw badRequest('Intern is not assigned to the specified track.', 'validation_error', { trackId: 'Track mismatch.' });
  }

  const eligibility = Certificate.isEligibleForCertificate(internId);
  if (!eligibility.eligible) {
    throw forbidden('Intern is not eligible for a certificate. ' + (eligibility.reason || ''));
  }

  const certificate = Certificate.createCertificate(internId, trackId);
  sendCreated(res, { certificate }, 'Certificate issued successfully.');
}

export function getStats(req, res) {
  const stats = Certificate.getCertificateStats();
  sendJson(res, 200, { stats });
}

export function verifyPublic(req, res) {
  const certificate = Certificate.findByCertificateId(req.params.certificateId);
  if (!certificate) {
    return sendJson(res, 404, {
      certificate: null,
      status: 'not_found',
      message: 'Certificate Not Found / Invalid Certificate',
    });
  }
  const publicData = {
    certificate_id: certificate.certificate_id,
    intern_name: certificate.intern_name,
    track_name: certificate.track_name,
    track_slug: certificate.track_slug,
    issued_at: certificate.issued_at,
    status: 'issued',
  };
  sendJson(res, 200, { certificate: publicData, status: 'valid' });
}

export function adminList(req, res) {
  const trackId = req.query.trackId ? Number(req.query.trackId) : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;

  let users = User.listUsers().filter((u) => u.role === 'intern');

  if (trackId) {
    users = users.filter((u) => u.track_id === trackId);
  }

  const enriched = users.map((u) => {
    const progress = Submission.getProgress(u.id);
    const eligibility = Certificate.isEligibleForCertificate(u.id);
    const cert = u.track_id ? Certificate.listCertificates({ internId: u.id, trackId: u.track_id })[0] : null;
    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      track_id: u.track_id,
      created_at: u.created_at,
      progress,
      certificate_eligible: eligibility.eligible,
      certificate_reason: eligibility.reason,
      certificate_status: cert ? 'issued' : (eligibility.eligible ? 'eligible' : 'not_eligible'),
      certificate_id: cert ? cert.certificate_id : null,
      issued_at: cert ? cert.issued_at : null,
    };
  });

  if (status === 'eligible') {
    enriched = enriched.filter((u) => u.certificate_status === 'eligible');
  } else if (status === 'issued') {
    enriched = enriched.filter((u) => u.certificate_status === 'issued');
  } else if (status === 'not_eligible') {
    enriched = enriched.filter((u) => u.certificate_status === 'not_eligible');
  }

  sendJson(res, 200, { interns: enriched, count: enriched.length });
}
