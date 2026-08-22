import http from 'node:http';

const BASE = 'http://localhost:4000';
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

  console.log('[Admin API Smoke Tests]');

  await request('POST', '/api/auth/login', { email: 'admin@voltix-eg.com', password: 'ChangeMe123!' });

  await check('GET /api/admin/stats (status 200)', async () => {
    const r = await request('GET', '/api/admin/stats');
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    if (!r.body.data || typeof r.body.data.stats !== 'object') throw new Error('Missing stats object');
  });

  await check('GET /api/admin/interns (status 200)', async () => {
    const r = await request('GET', '/api/admin/interns');
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    if (!Array.isArray(r.body.data.interns)) throw new Error('Missing interns array');
  });

  await check('GET /api/admin/interns/:id (status 200)', async () => {
    const r = await request('GET', '/api/admin/interns/2');
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    if (r.body.data.intern.role !== 'intern') throw new Error('Not an intern');
  });

  await check('GET /api/admin/interns/:id/progress (status 200)', async () => {
    const r = await request('GET', '/api/admin/interns/2/progress');
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    if (typeof r.body.data.progress.completion_percentage !== 'number') throw new Error('Missing progress');
  });

  await check('GET /api/admin/interns/:id/weekly-progress (status 200)', async () => {
    const r = await request('GET', '/api/admin/interns/2/weekly-progress');
    if (r.status !== 200) throw new Error(`Expected 200, got ${r.status}`);
    if (!Array.isArray(r.body.data.weekly_progress)) throw new Error('Missing weekly_progress');
  });

  await check('GET /api/admin/interns/:id (non-existent -> 404)', async () => {
    const r = await request('GET', '/api/admin/interns/99999');
    if (r.status !== 404) throw new Error(`Expected 404, got ${r.status}`);
  });

  await check('GET /api/admin/stats (no auth -> 401)', async () => {
    cookie = '';
    const r = await request('GET', '/api/admin/stats');
    if (r.status !== 401) throw new Error(`Expected 401, got ${r.status}`);
  });

  await check('GET /api/admin/stats (intern auth -> 403)', async () => {
    await request('POST', '/api/auth/login', { email: 'intern@test.com', password: 'internpass123' });
    const r = await request('GET', '/api/admin/stats');
    if (r.status !== 403) throw new Error(`Expected 403, got ${r.status}`);
  });

  console.log(`\nResults: ${8 - failures}/${8} passed, ${failures} failed`);
  process.exit(failures > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error('Test runner error:', err);
  process.exit(1);
});
