// backend/src/models/config.js
// ---------------------------------------------------------------------------
// Simple site configuration stored in a JSON file. Used for toggles like
// "applications open" without requiring database migrations or a CMS.
// ---------------------------------------------------------------------------

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = join(__dirname, '..', '..', 'data', 'site-config.json');

const DEFAULTS = {
  applicationsOpen: true,
};

function ensureConfig() {
  try {
    readFileSync(CONFIG_PATH, 'utf8');
  } catch {
    writeFileSync(CONFIG_PATH, JSON.stringify(DEFAULTS, null, 2), 'utf8');
  }
}

export function getConfig() {
  ensureConfig();
  try {
    const raw = readFileSync(CONFIG_PATH, 'utf8');
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setConfig(key, value) {
  ensureConfig();
  const current = getConfig();
  current[key] = value;
  writeFileSync(CONFIG_PATH, JSON.stringify(current, null, 2), 'utf8');
  return current;
}
