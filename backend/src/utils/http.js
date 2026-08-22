// backend/src/utils/http.js
// ---------------------------------------------------------------------------
// Small helpers for sending consistent JSON responses (Node http ServerResponse).
// Success shape:  { data }            (200)
// Created shape:  { data, message }  (201)
// The error shape is produced by utils/errors.js -> errorHandler.
// ---------------------------------------------------------------------------

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(payload);
}

export function sendJson(res, status, data) {
  json(res, status, { data });
}

export function sendCreated(res, data, message = 'Created') {
  json(res, 201, { data, message });
}

export function sendMessage(res, status, message) {
  json(res, status, { message });
}
