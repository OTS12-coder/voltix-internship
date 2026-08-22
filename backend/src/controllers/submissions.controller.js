// backend/src/controllers/submissions.controller.js
// ---------------------------------------------------------------------------
// Submissions API. Interns create and view their own; admins review and filter.
// ---------------------------------------------------------------------------

import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest, notFound, forbidden, conflict } from '../utils/errors.js';
import { validateSubmission } from '../utils/validation.js';
import * as Submission from '../models/submission.js';

export async function create(req, res) {
  const data = validateSubmission(req.body);
  const submission = await Submission.createSubmission({
    internId: req.user.id,
    taskId: data.taskId,
    githubUrl: data.githubUrl,
    liveDemoUrl: data.liveDemoUrl,
    figmaUrl: data.figmaUrl,
    notes: data.notes,
    fileReference: req.body.fileReference || {},
  });
  sendCreated(res, { submission }, 'Submission created. Pending review.');
}

export async function list(req, res) {
  const user = req.user;
  let submissions;

  if (user.role === 'admin') {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const trackId = req.query.trackId ? Number(req.query.trackId) : undefined;
    const weekId = req.query.weekId ? Number(req.query.weekId) : undefined;
    const taskId = req.query.taskId ? Number(req.query.taskId) : undefined;
    submissions = await Submission.listAll({ status, trackId, weekId, taskId });
  } else {
    submissions = await Submission.findByInternId(user.id);
  }

  sendJson(res, 200, { submissions, count: submissions.length });
}

export async function get(req, res) {
  const submission = await Submission.findById(Number(req.params.id));
  if (!submission) throw notFound('Submission not found.');

  const user = req.user;
  if (user.role === 'intern' && submission.intern_id !== user.id) {
    throw forbidden('You do not have access to this submission.');
  }

  sendJson(res, 200, { submission });
}

export async function resubmit(req, res) {
  const data = validateSubmission(req.body);
  const submission = await Submission.resubmit(req.user.id, data.taskId, {
    githubUrl: data.githubUrl,
    liveDemoUrl: data.liveDemoUrl,
    figmaUrl: data.figmaUrl,
    notes: data.notes,
    fileReference: req.body.fileReference || {},
  });
  sendCreated(res, { submission }, 'Task resubmitted. Pending review.');
}

export async function review(req, res) {
  const status = typeof req.body.status === 'string' ? req.body.status.trim().toLowerCase() : '';
  const reviewNotes = typeof req.body.reviewNotes === 'string' ? req.body.reviewNotes : (typeof req.body.review_notes === 'string' ? req.body.review_notes : '');

  const submission = await Submission.updateStatus(Number(req.params.id), status, req.user.id, reviewNotes);
  sendJson(res, 200, { submission }, `Submission ${status}.`);
}

export async function getProgress(req, res) {
  const progress = await Submission.getProgress(req.user.id);
  sendJson(res, 200, { progress });
}

export async function getWeeklyProgress(req, res) {
  const weekly = await Submission.getWeeklyProgress(req.user.id);
  sendJson(res, 200, { weekly });
}

export async function getCompletionStatus(req, res) {
  const eligibility = await Submission.isEligibleForCertificate(req.user.id);
  sendJson(res, 200, { eligibility });
}

export async function getStats(req, res) {
  const stats = await Submission.getAdminStats();
  sendJson(res, 200, { stats });
}
