import { readFileSync } from 'node:fs';
import { Pool } from 'pg';

const raw = readFileSync('.env', 'utf8');
let url = '';
for (const line of raw.split('\n')) {
  const trimmed = line.trim();
  if (trimmed.startsWith('DATABASE_URL=')) {
    url = trimmed.slice('DATABASE_URL='.length).trim();
    break;
  }
}

const pool = new Pool({ connectionString: url });
const tables = await pool.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
console.log('Tables:', tables.rows.map(r => r.tablename));
await pool.end();
