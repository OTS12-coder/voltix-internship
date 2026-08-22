// backend/src/controllers/admin.controller.js
// ---------------------------------------------------------------------------
// Admin-only dashboard and management endpoints.
// ---------------------------------------------------------------------------

import { sendJson } from '../utils/http.js';
import { notFound, forbidden } from '../utils/errors.js';
import * as Application from '../models/application.js';
import * as User from '../models/user.js';
import * as Task from '../models/task.js';
import * as Submission from '../models/submission.js';

export function getStats(req, res) {
  const totalApplications = Application.listApplications().length;
  const pendingApplications = Application.listApplications({ status: 'pending' }).length;
  const acceptedApplications = Application.listApplications({ status: 'accepted' }).length;

  const interns = User.listUsers().filter((u) => u.role === 'intern');
  const activeInterns = interns.length;

  let completedInterns = 0;
  for (const intern of interns) {
    const eligibility = Submission.isEligibleForCertificate(intern.id);
    if (eligibility.eligible) completedInterns++;
  }

  const totalTasks = Task.listTasks().length;
  const pendingReviews = Submission.listAll({ status: 'pending_review' }).length;

  const certificateEligible = completedInterns;

  sendJson(res, 200, {
    stats: {
      total_applications: totalApplications,
      pending_applications: pendingApplications,
      accepted_applications: acceptedApplications,
      active_interns: activeInterns,
      completed_interns: completedInterns,
      total_tasks: totalTasks,
      pending_reviews: pendingReviews,
      certificate_eligible_interns: certificateEligible,
    },
  });
}

export function listInterns(req, res) {
  const trackId = req.query.trackId ? Number(req.query.trackId) : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;

  let users = User.listUsers().filter((u) => u.role === 'intern');

  if (trackId) {
    users = users.filter((u) => u.track_id === trackId);
  }
  if (status) {
    const eligibleIds = new Set();
    if (status === 'eligible') {
      for (const u of users) {
        const eligibility = Submission.isEligibleForCertificate(u.id);
        if (eligibility.eligible) eligibleIds.add(u.id);
      }
      users = users.filter((u) => eligibleIds.has(u.id));
    } else if (status === 'in_progress') {
      const eligibleIds = new Set();
      for (const u of users) {
        const eligibility = Submission.isEligibleForCertificate(u.id);
        if (eligibility.eligible) eligibleIds.add(u.id);
      }
      users = users.filter((u) => !eligibleIds.has(u.id));
    }
  }

  const enriched = users.map((u) => {
    const progress = Submission.getProgress(u.id);
    const weekly = Submission.getWeeklyProgress(u.id);
    const eligibility = Submission.isEligibleForCertificate(u.id);
    const track = u.track_id ? { id: u.track_id } : null;
    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      role: u.role,
      track_id: u.track_id,
      track: track,
      created_at: u.created_at,
      progress,
      weekly_progress: weekly,
      certificate_eligible: eligibility.eligible,
      certificate_reason: eligibility.reason,
    };
  });

  sendJson(res, 200, { interns: enriched, count: enriched.length });
}

export function getIntern(req, res) {
  const user = User.findById(Number(req.params.id));
  if (!user) throw notFound('Intern not found.');
  if (user.role !== 'intern') throw notFound('User is not an intern.');

  const progress = Submission.getProgress(user.id);
  const weekly = Submission.getWeeklyProgress(user.id);
  const eligibility = Submission.isEligibleForCertificate(user.id);
  const track = user.track_id ? { id: user.track_id } : null;

  sendJson(res, 200, {
    intern: {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      track_id: user.track_id,
      track: track,
      created_at: user.created_at,
      progress,
      weekly_progress: weekly,
      certificate_eligible: eligibility.eligible,
      certificate_reason: eligibility.reason,
    },
  });
}

export function getInternProgress(req, res) {
  const user = User.findById(Number(req.params.id));
  if (!user) throw notFound('Intern not found.');
  if (user.role !== 'intern') throw notFound('User is not an intern.');

  const progress = Submission.getProgress(user.id);
  sendJson(res, 200, { progress });
}

export function getInternWeeklyProgress(req, res) {
  const user = User.findById(Number(req.params.id));
  if (!user) throw notFound('Intern not found.');
  if (user.role !== 'intern') throw notFound('User is not an intern.');

  const weekly = Submission.getWeeklyProgress(user.id);
  sendJson(res, 200, { weekly_progress: weekly });
}
