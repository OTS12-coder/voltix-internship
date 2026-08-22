// backend/test/tasks.test.js
// ---------------------------------------------------------------------------
// Task API smoke tests. Starts its own server instance on a unique port.
// ---------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import http from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, '..', '.env');

let databaseUrl = '';
try {
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('DATABASE_URL=')) {
      databaseUrl = trimmed.slice('DATABASE_URL='.length).trim();
      break;
    }
  }
} catch {
  // No .env file — fall back to process.env.
}

process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-please-change-1234567890';
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;
process.env.PORT = '4130';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';
process.env.ADMIN_NAME = 'Test Admin';
process.env.ADMIN_EMAIL = 'admin@voltix.test';
process.env.ADMIN_PASSWORD = 'SuperSecret123!';

const BASE = 'http://localhost:4130';
let cookie = '';

function request(method, path, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE);
    const options = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
      },
    };
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        const setCookie = res.headers['set-cookie'];
        if (setCookie) {
          const match = setCookie.find((c) => c.startsWith('voltix_token='));
          if (match) cookie = match.split(';')[0];
        }
        resolve({ status: res.statusCode, body: data ? JSON.parse(data) : null });
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function run() {
  let failures = 0;
  const check = async (name, fn) => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      console.log(`  ✗ ${name}: ${err.message}`);
      failures++;
    }
  };

  console.log('[Task API Smoke Tests]');

  const { startServer } = await import('../src/server.js');
  const server = startServer(4130);

  await new Promise((r) => setTimeout(r, 150));

  try {
    await request('POST', '/api/auth/login', { email: 'admin@voltix.test', password: 'SuperSecret123!' });

    await check('GET /api/tasks (admin, status 200)', async () => {
      const r = await request('GET', '/api/tasks');
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      if (!Array.isArray(r.body.data.tasks)) throw new Error('Missing tasks array');
    });

    await check('GET /api/tasks/:id (existing task)', async () => {
      const list = await request('GET', '/api/tasks');
      const tasks = list.body.data.tasks;
      if (!tasks.length) throw new Error('No tasks to test');
      const r = await request('GET', '/api/tasks/' + tasks[0].id);
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      if (!r.body.data.task.title) throw new Error('Missing task title');
    });

    await check('GET /api/tasks/:id (non-existent -> 404)', async () => {
      const r = await request('GET', '/api/tasks/99999');
      if (r.status !== 404) throw new Error(`Expected 404, got ${r.status}`);
    });

    await check('POST /api/tasks (create, status 201)', async () => {
      const tracks = await request('GET', '/api/tracks');
      const trackId = tracks.body.data.tracks[0].id;
      const weeks = await request('GET', '/api/weeks?trackId=' + trackId);
      const weekId = weeks.body.data.weeks[0].id;
      const r = await request('POST', '/api/tasks', {
        trackId,
        weekId,
        title: 'Test Task Admin',
        description: 'A test task created by admin smoke test.',
        deadline: '2026-12-31',
        isPublished: true,
        isRequired: true,
      });
      if (r.status !== 201) throw new Error(`Expected 201, got ${r.status}: ${JSON.stringify(r.body)}`);
      if (!r.body.data.task.id) throw new Error('Missing task id');
    });

    await check('PATCH /api/tasks/:id (update, status 200)', async () => {
      const list = await request('GET', '/api/tasks');
      const tasks = list.body.data.tasks;
      const task = tasks.find((t) => t.title === 'Test Task Admin');
      if (!task) throw new Error('Test task not found');
      const r = await request('PATCH', '/api/tasks/' + task.id, {
        title: 'Test Task Admin Updated',
        description: 'Updated description.',
      });
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      if (r.body.data.task.title !== 'Test Task Admin Updated') throw new Error('Title not updated');
    });

    await check('PATCH /api/tasks/:id/publish (status 200)', async () => {
      const list = await request('GET', '/api/tasks');
      const tasks = list.body.data.tasks;
      const task = tasks.find((t) => t.title === 'Test Task Admin Updated');
      if (!task) throw new Error('Test task not found');
      const r = await request('PATCH', '/api/tasks/' + task.id + '/publish', {});
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      if (!r.body.data.task.is_published) throw new Error('Task not published');
    });

    await check('PATCH /api/tasks/:id/unpublish (status 200)', async () => {
      const list = await request('GET', '/api/tasks');
      const tasks = list.body.data.tasks;
      const task = tasks.find((t) => t.title === 'Test Task Admin Updated');
      if (!task) throw new Error('Test task not found');
      const r = await request('PATCH', '/api/tasks/' + task.id + '/unpublish', {});
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
      if (r.body.data.task.is_published) throw new Error('Task still published');
    });

    await check('DELETE /api/tasks/:id (status 200)', async () => {
      const list = await request('GET', '/api/tasks');
      const tasks = list.body.data.tasks;
      const task = tasks.find((t) => t.title === 'Test Task Admin Updated');
      if (!task) throw new Error('Test task not found');
      const r = await request('DELETE', '/api/tasks/' + task.id);
      if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    });

    await check('POST /api/tasks (no auth -> 401)', async () => {
      cookie = '';
      const r = await request('POST', '/api/tasks', {
        trackId: 1, weekId: 1, title: 'X', description: 'X', deadline: '2026-12-31',
      });
      if (r.status !== 401) throw new Error(`Expected 401, got ${r.status}`);
    });

    await check('DELETE /api/tasks/:id (intern auth -> 403)', async () => {
      await request('POST', '/api/auth/login', { email: 'intern@test.com', password: 'internpass123' });
      const r = await request('DELETE', '/api/tasks/1');
      if (r.status !== 403) throw new Error(`Expected 403, got ${r.status}`);
    });

    console.log(`\nResults: ${10 - failures}/${10} passed, ${failures} failed`);
    process.exit(failures > 0 ? 1 : 0);
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('Test runner error:', err);
  process.exit(1);
});
