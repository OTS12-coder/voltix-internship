// backend/src/controllers/applications.controller.js
// ---------------------------------------------------------------------------
// Applications API.
//  - POST   /api/applications        public (the frontend form submits here)
//  - GET    /api/applications         admin only
//  - GET    /api/applications/:id      admin only
//  - PATCH  /api/applications/:id      admin only (status update)
// The status field is intentionally extensible: pending | accepted | rejected.
// ---------------------------------------------------------------------------

import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest, notFound, conflict } from '../utils/errors.js';
import { validateApplication } from '../utils/validation.js';
import { createUser, findByEmail, verifyCredentials } from '../models/user.js';
import { generateTempPassword, hashPassword, verifyPassword } from '../utils/password.js';
import { sendEmail } from '../services/email.js';
import { acceptanceEmail } from '../services/templates.js';
import { config } from '../config/env.js';
import { db } from '../config/db.js';
import * as Application from '../models/application.js';
import * as Track from '../models/track.js';

const STATUS_VALUES = ['pending', 'accepted', 'rejected'];

export async function create(req, res) {
  const data = await validateApplication(req.body);
  const application = await Application.createApplication(data);
  sendCreated(res, { application }, 'Application received.');
}

export async function list(req, res) {
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;
  const applications = await Application.listApplications({ status });
  sendJson(res, 200, { applications, count: applications.length });
}

export async function get(req, res) {
  const application = await Application.findById(Number(req.params.id));
  if (!application) throw notFound('Application not found.');
  sendJson(res, 200, { application });
}

export async function updateStatus(req, res) {
  const status = typeof req.body.status === 'string' ? req.body.status.trim().toLowerCase() : '';
  if (!STATUS_VALUES.includes(status)) {
    throw badRequest('Invalid status.', 'validation_error', {
      status: `Must be one of: ${STATUS_VALUES.join(', ')}.`,
    });
  }

  const application = await Application.updateStatus(Number(req.params.id), status);
  let tempPassword = null;
  let emailSent = true;
  let warning = null;

  if (status === 'accepted') {
    const existingUser = await findByEmail(application.email);
    if (!existingUser) {
      tempPassword = generateTempPassword();
      await createUser({
        fullName: application.full_name,
        email: application.email,
        password: tempPassword,
        role: 'intern',
        trackId: application.track_id,
        mustChangePassword: 1,
      });
    }

    if (config.internshipPlatformUrl && tempPassword) {
      try {
        const trackRecord = application.track_id ? await Track.findById(Number(application.track_id)) : null;
        const trackName = trackRecord ? trackRecord.name : 'Selected Track';

        const html = acceptanceEmail({
          fullName: application.full_name,
          trackName,
          email: application.email,
          temporaryPassword: tempPassword,
          platformUrl: config.internshipPlatformUrl,
        });

        await sendEmail({
          to: application.email,
          subject: 'Congratulations! You’ve Been Accepted into the VOLTIX Internship Program 🎉',
          html,
        });
      } catch (err) {
        emailSent = false;
        warning = 'Applicant accepted, but the acceptance email could not be sent. You can resend it later.';
        console.error('[email] Acceptance email failed:', err.message || err);
      }
    }
  }

  const responseData = { application, emailSent };
  if (warning) responseData.warning = warning;

  sendJson(res, 200, responseData);
}

export async function resendAcceptanceEmail(req, res) {
  const application = await Application.findById(Number(req.params.id));
  if (!application) throw notFound('Application not found.');
  if (application.status !== 'accepted') {
    throw badRequest('Only accepted applications can receive acceptance emails.', 'invalid_status');
  }

  const user = await findByEmail(application.email);
  if (!user) {
    throw badRequest('No intern account exists for this application. Accept the application first.', 'no_account');
  }

  const newPassword = generateTempPassword();
  const passwordHash = hashPassword(newPassword);

  await db.prepare("UPDATE users SET password_hash = $1, must_change_password = 1, updated_at = datetime('now') WHERE id = $2").run(passwordHash, user.id);

  const trackRecord = application.track_id ? await Track.findById(Number(application.track_id)) : null;
  const trackName = trackRecord ? trackRecord.name : 'Selected Track';

  let emailSent = true;
  let warning = null;

  if (config.internshipPlatformUrl) {
    try {
      const html = acceptanceEmail({
        fullName: application.full_name,
        trackName,
        email: application.email,
        temporaryPassword: newPassword,
        platformUrl: config.internshipPlatformUrl,
      });

      await sendEmail({
        to: application.email,
        subject: 'Congratulations! You’ve Been Accepted into the VOLTIX Internship Program 🎉',
        html,
      });
    } catch (err) {
      emailSent = false;
      warning = 'Acceptance email could not be resent. Please try again later.';
      console.error('[email] Resend acceptance email failed:', err.message || err);
    }
  }

  const responseData = { emailSent, application: { id: application.id, status: application.status } };
  if (warning) responseData.warning = warning;

  sendJson(res, 200, responseData);
}
