// backend/src/controllers/weeks.controller.js
// ---------------------------------------------------------------------------
// Weeks API. Structured curriculum content within tracks.
// ---------------------------------------------------------------------------

import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest, notFound } from '../utils/errors.js';
import * as Week from '../models/week.js';
import * as Track from '../models/track.js';

export async function list(req, res) {
  const user = req.user;
  let trackId = Number(req.query.trackId);

  if (user.role === 'intern') {
    if (!user.track_id) throw badRequest('Intern account has no assigned track.', 'forbidden');
    trackId = user.track_id;
  } else if (user.role === 'admin' && !trackId) {
    trackId = undefined;
  }

  const weeks = trackId ? await Week.listWeeksByTrack(trackId) : await Week.listAll();
  sendJson(res, 200, { weeks });
}

export async function get(req, res) {
  const week = await Week.findById(Number(req.params.id));
  if (!week) throw notFound('Week not found.');

  const user = req.user;
  if (user.role === 'intern') {
    if (!user.track_id) throw badRequest('Intern account has no assigned track.', 'forbidden');
    if (week.track_id !== user.track_id) throw badRequest('You do not have access to this week.', 'forbidden');
  }

  sendJson(res, 200, { week });
}

export async function create(req, res) {
  const { trackId, title, description, weekNumber, startDate, endDate, isPublished } = req.body;

  if (!trackId) throw badRequest('trackId is required.', 'validation_error', { trackId: 'Track ID is required.' });
  if (!title || typeof title !== 'string' || title.trim().length < 2) {
    throw badRequest('Title is required.', 'validation_error', { title: 'Title must be at least 2 characters.' });
  }
  if (!weekNumber || !Number.isInteger(Number(weekNumber)) || Number(weekNumber) < 1) {
    throw badRequest('weekNumber is required.', 'validation_error', { weekNumber: 'Must be a positive integer.' });
  }

  const track = await Track.findById(Number(trackId));
  if (!track) throw badRequest('Track not found.', 'validation_error', { trackId: 'Invalid track.' });

  const existing = await Week.findByTrackAndWeek(Number(trackId), Number(weekNumber));
  if (existing) {
    throw badRequest('A week with this number already exists for the selected track.', 'validation_error', { weekNumber: 'Week already exists for this track.' });
  }

  const week = await Week.createWeek({
    trackId: Number(trackId),
    title: title.trim(),
    description: description ? String(description).trim() : null,
    weekNumber: Number(weekNumber),
    startDate: startDate || null,
    endDate: endDate || null,
    isPublished: isPublished !== undefined ? !!isPublished : true,
  });
  sendCreated(res, { week }, 'Week created.');
}

export async function update(req, res) {
  const { title, description, startDate, endDate, isPublished } = req.body;
  const week = await Week.updateWeek(Number(req.params.id), {
    title,
    description,
    startDate,
    endDate,
    isPublished,
  });
  sendJson(res, 200, { week }, 'Week updated.');
}

export async function remove(req, res) {
  const week = await Week.deleteWeek(Number(req.params.id));
  sendJson(res, 200, { week }, 'Week deleted.');
}
