// backend/src/controllers/tracks.controller.js
// ---------------------------------------------------------------------------
// Tracks API. Listing is public (the frontend form needs the track list);
// creation is admin-only. Tracks are normalized so tasks/applications
// reference them by id.
// ---------------------------------------------------------------------------

import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest } from '../utils/errors.js';
import * as Track from '../models/track.js';

export async function list(req, res) {
  const tracks = await Track.listTracks();
  sendJson(res, 200, { tracks });
}

export async function create(req, res) {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const slug = typeof req.body.slug === 'string' ? req.body.slug.trim() : '';
  const description =
    typeof req.body.description === 'string' ? req.body.description.trim() : null;

  if (name.length < 2) throw badRequest('Track name is required.', 'validation_error', { name: 'Name is required.' });
  if (!/^[a-z0-9-]+$/.test(slug)) {
    throw badRequest('Track slug must use lowercase letters, numbers and dashes.', 'validation_error', {
      slug: 'Invalid slug.',
    });
  }

  const track = await Track.createTrack({ name, slug, description });
  sendCreated(res, { track }, 'Track created.');
}
