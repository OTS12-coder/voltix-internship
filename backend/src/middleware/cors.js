// backend/src/middleware/cors.js
// ---------------------------------------------------------------------------
// CORS configured from FRONTEND_ORIGIN. When credentials (auth cookie) are
// involved we must echo the specific requesting origin rather than "*".
// In development, also allow null origins (e.g. file://) for local testing.
// ---------------------------------------------------------------------------

import { config } from '../config/env.js';

export function corsMiddleware(req, res, next) {
  const origin = req.headers.origin;
  const allowed = config.allowedOrigins;

  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  } else if (!origin && config.nodeEnv !== 'production') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  next();
}
