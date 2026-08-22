// backend/src/server.js
// ---------------------------------------------------------------------------
// Application entry point. Wires CORS -> JSON body parsing -> routing ->
// centralized error handling. Pure Node http server (no framework) so the
// foundation has zero runtime dependencies and runs anywhere Node 22+ runs.
// ---------------------------------------------------------------------------

import http from 'node:http';
import { config } from './config/env.js';
import './config/db.js'; // side-effect: opens DB, runs migrations, seeds tracks/admin
import { corsMiddleware } from './middleware/cors.js';
import { jsonBody } from './middleware/body.js';
import { errorHandler, notFound } from './utils/errors.js';
import { sendJson } from './utils/http.js';

import authRoutes from './routes/auth.routes.js';
import tracksRoutes from './routes/tracks.routes.js';
import applicationsRoutes from './routes/applications.routes.js';
import weeksRoutes from './routes/weeks.routes.js';
import tasksRoutes from './routes/tasks.routes.js';
import submissionsRoutes from './routes/submissions.routes.js';
import adminRoutes from './routes/admin.routes.js';
import configRoutes from './routes/config.routes.js';
import certificatesRoutes from './routes/certificates.routes.js';

// Compose all route tables into one matcher.
import { Router } from './core/router.js';
const router = new Router();
for (const r of [authRoutes, tracksRoutes, applicationsRoutes, weeksRoutes, tasksRoutes, submissionsRoutes, adminRoutes, configRoutes, certificatesRoutes]) {
  for (const route of r.routes) {
    router.routes.push(route);
  }
}

function runHandlers(handlers, req, res, done) {
  let i = 0;
  const next = (err) => {
    if (err) return done(err);
    const h = handlers[i++];
    if (!h) return done();
    try {
      const r = h(req, res, next);
      if (r && typeof r.then === 'function') r.catch(next);
    } catch (e) {
      next(e);
    }
  };
  next();
}

export function createApp() {
  return function app(req, res) {
    const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    req.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    req.query = Object.fromEntries(parsed.searchParams);

    if (req.pathname === '/' && req.method === 'GET') {
      return sendJson(res, 200, {
        name: 'VOLTIX Internship API',
        status: 'ok',
        version: '1.0.0',
      });
    }

    const match = router.match(req.method, req.pathname);

    corsMiddleware(req, res, () => {
      jsonBody(req, res, () => {
        if (!match) {
          return errorHandler(notFound('Route not found.'), req, res);
        }
        req.params = match.params || {};
        runHandlers(match.handlers, req, res, (err) => {
          if (err) return errorHandler(err, req, res);
          if (!res.writableEnded) errorHandler(notFound('Route not found.'), req, res);
        });
      });
    });
  };
}

export function startServer(port = config.port) {
  const server = http.createServer(createApp());
  return server.listen(port, config.host, () => {
    console.log(`[server] VOLTIX Internship API listening on http://${config.host}:${port}`);
  });
}

// Auto-start only when executed directly (not when imported by tests).
const invokedDirectly =
  process.argv[1] &&
  import.meta.url.replace(/^file:\/\//, '').replace(/^\/+/, '').replace(/%20/g, ' ') ===
  process.argv[1].replace(/\\/g, '/');
if (invokedDirectly) {
  startServer();
}
