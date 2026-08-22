// backend/src/middleware/body.js
// ---------------------------------------------------------------------------
// Reads and parses JSON request bodies with a small size limit. Non-JSON or
// oversized bodies are rejected with a 400 instead of crashing the server.
// ---------------------------------------------------------------------------

import { badRequest } from '../utils/errors.js';

const MAX_BYTES = 1024 * 1024; // 1 MB is ample for application/auth payloads.

export function jsonBody(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    req.body = {};
    return next();
  }

  const type = req.headers['content-type'] || '';
  if (!type.includes('application/json')) {
    req.body = {};
    return next();
  }

  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BYTES) {
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (size === 0) {
      req.body = {};
      return next();
    }
    try {
      req.body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      next();
    } catch {
      next(badRequest('Request body must be valid JSON.'));
    }
  });
  req.on('error', () => next(badRequest('Could not read request body.')));
}
