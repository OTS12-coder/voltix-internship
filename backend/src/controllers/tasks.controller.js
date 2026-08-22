// backend/src/controllers/tasks.controller.js
// ---------------------------------------------------------------------------
// Tasks API. Admin CRUD plus intern read access.
// ---------------------------------------------------------------------------

import { sendJson, sendCreated } from '../utils/http.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import * as Task from '../models/task.js';
import * as Week from '../models/week.js';
import * as Track from '../models/track.js';

export async function list(req, res) {
  const user = req.user;
  let trackId = Number(req.query.trackId);

  if (user.role === 'intern') {
    if (!user.track_id) throw forbidden('Intern account has no assigned track.');
    trackId = user.track_id;
  } else if (user.role === 'admin' && !trackId) {
    trackId = undefined;
  }

  const weekId = req.query.weekId ? Number(req.query.weekId) : undefined;
  const tasks = await Task.listTasks({ trackId, weekId, publishedOnly: user.role === 'intern' });
  sendJson(res, 200, { tasks });
}

export async function get(req, res) {
  const task = await Task.findById(Number(req.params.id));
  if (!task) throw notFound('Task not found.');

  const user = req.user;
  if (user.role === 'intern') {
    if (!user.track_id) throw forbidden('Intern account has no assigned track.');
    if (task.track_id !== user.track_id) throw forbidden('You do not have access to this task.');
    if (!task.is_published) throw forbidden('This task is not published.');
  }

  sendJson(res, 200, { task });
}

export async function create(req, res) {
  const { trackId, weekId, title, description, instructions, requirements, deliverable, deadline, isPublished, isRequired, fileReference } = req.body;

  if (!trackId) throw badRequest('trackId is required.', 'validation_error', { trackId: 'Track ID is required.' });
  if (!weekId) throw badRequest('weekId is required.', 'validation_error', { weekId: 'Week ID is required.' });
  if (!title || typeof title !== 'string' || title.trim().length < 2) {
    throw badRequest('Title is required.', 'validation_error', { title: 'Title must be at least 2 characters.' });
  }
  if (!description || typeof description !== 'string' || description.trim().length < 5) {
    throw badRequest('Description is required.', 'validation_error', { description: 'Description must be at least 5 characters.' });
  }
  if (!deadline || typeof deadline !== 'string' || deadline.trim().length < 1) {
    throw badRequest('Deadline is required.', 'validation_error', { deadline: 'Deadline is required.' });
  }
  if (new Date(deadline).toString() === 'Invalid Date') {
    throw badRequest('Invalid deadline.', 'validation_error', { deadline: 'Must be a valid date.' });
  }

  const track = await Track.findById(Number(trackId));
  if (!track) throw badRequest('Track not found.', 'validation_error', { trackId: 'Invalid track.' });

  const week = await Week.findById(Number(weekId));
  if (!week) throw badRequest('Week not found.', 'validation_error', { weekId: 'Invalid week.' });
  if (week.track_id !== Number(trackId)) {
    throw badRequest('Week does not belong to the selected track.', 'validation_error', { weekId: 'Week/track mismatch.' });
  }

  const task = await Task.createTask({
    trackId: Number(trackId),
    weekId: Number(weekId),
    title: title.trim(),
    description: description.trim(),
    instructions: instructions ? String(instructions).trim() : '',
    requirements: requirements ? String(requirements).trim() : '',
    deliverable: deliverable ? String(deliverable).trim() : '',
    deadline: deadline.trim(),
    isPublished: isPublished !== undefined ? !!isPublished : true,
    isRequired: isRequired !== undefined ? !!isRequired : true,
    fileReference: fileReference || {},
  });
  sendCreated(res, { task }, 'Task created.');
}

export async function update(req, res) {
  const { title, description, instructions, requirements, deliverable, deadline, isPublished, isRequired, fileReference } = req.body;
  const task = await Task.updateTask(Number(req.params.id), {
    title,
    description,
    instructions,
    requirements,
    deliverable,
    deadline,
    isPublished,
    isRequired,
    fileReference,
  });
  sendJson(res, 200, { task }, 'Task updated.');
}

export async function remove(req, res) {
  const task = await Task.deleteTask(Number(req.params.id));
  sendJson(res, 200, { task }, 'Task deleted.');
}

export async function publish(req, res) {
  const task = await Task.updateTask(Number(req.params.id), { isPublished: true });
  sendJson(res, 200, { task }, 'Task published.');
}

export async function unpublish(req, res) {
  const task = await Task.updateTask(Number(req.params.id), { isPublished: false });
  sendJson(res, 200, { task }, 'Task unpublished.');
}
