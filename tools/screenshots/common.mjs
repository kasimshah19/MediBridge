import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const TOOLS_DIR = __dirname;
export const ROOT_DIR = path.resolve(__dirname, '..', '..');
export const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
export const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
export const SHOTS_DIR = path.join(ROOT_DIR, 'screenshots');
export const DEMO_STATE_PATH = path.join(TOOLS_DIR, '.demo-state.json');
export const ENV_TEST_PATH = path.join(TOOLS_DIR, '.env.test');

const require = createRequire(import.meta.url);
export const sharp = require(path.join(BACKEND_DIR, 'node_modules/sharp'));
export const { chromium } = require(path.join(ROOT_DIR, 'e2e/node_modules/playwright'));

export function loadEnvTest() {
  if (!fs.existsSync(ENV_TEST_PATH)) return {};
  const loaded = {};
  const lines = fs.readFileSync(ENV_TEST_PATH, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    loaded[key] = val;
    if (!process.env[key]) process.env[key] = val;
  }
  return loaded;
}

export function extractMongoDbName(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const withoutQuery = uri.split('?')[0];
  const match = withoutQuery.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/]+)$/i);
  return match ? decodeURIComponent(match[1]) : '';
}

export function assertSafeTestDbUri(uri) {
  if (!uri) {
    throw new Error(
      'Missing TEST_MONGODB_URI (or MONGODB_URI). Put a local test URI in tools/screenshots/.env.test before seeding.'
    );
  }
  if (/^mongodb\+srv:\/\//i.test(uri)) {
    throw new Error('Refusing to seed against mongodb+srv:// Atlas URI. Use a local test MongoDB database.');
  }
  const dbName = extractMongoDbName(uri);
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `Refusing to seed: database name "${dbName || '(none)'}" MUST contain "test".`
    );
  }
  return dbName;
}

export async function createSyntheticLabelPng(line1, line2, accent = '#0F766E', extraLine = 'BATCH: DEMO2026   MFG: 04/2026   EXP: 10/2028') {
  const safe1 = String(line1).replace(/[<>&]/g, '');
  const safe2 = String(line2).replace(/[<>&]/g, '');
  const safe3 = String(extraLine).replace(/[<>&]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="560">
    <rect width="800" height="560" fill="#F8FAFC"/>
    <rect x="40" y="40" width="720" height="480" rx="22" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="4"/>
    <rect x="40" y="40" width="720" height="84" rx="18" fill="${accent}"/>
    <text x="72" y="95" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#FFFFFF">SYNTHETIC DEMO STRIP LABEL</text>
    <text x="72" y="210" font-family="Arial, sans-serif" font-size="42" font-weight="bold" fill="#0F172A">${safe1}</text>
    <text x="72" y="275" font-family="monospace" font-size="32" fill="#334155">${safe2}</text>
    <text x="72" y="345" font-family="Arial, sans-serif" font-size="24" fill="#475569">SEALED DEMO PACK · SYNTHETIC TEST IMAGE</text>
    <line x1="72" y1="385" x2="728" y2="385" stroke="#E2E8F0" stroke-width="3"/>
    <text x="72" y="445" font-family="monospace" font-size="24" fill="#0F766E">${safe3}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function apiJson(reqCtx, apiUrl, method, urlPath, { token = null, data = undefined, multipart = undefined } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  const opts = { headers };
  if (data !== undefined) opts.data = data;
  if (multipart !== undefined) opts.multipart = multipart;
  const res = await reqCtx[method.toLowerCase()](`${apiUrl}${urlPath}`, opts);
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    // Non-JSON response body
  }
  if (!res.ok()) {
    throw new Error(`${method} ${urlPath} failed (${res.status()}): ${json.message || text.slice(0, 220)}`);
  }
  return json.data ?? json;
}

export function writeDemoState(state) {
  fs.writeFileSync(DEMO_STATE_PATH, JSON.stringify(state, null, 2), 'utf8');
}

export function readDemoState() {
  if (!fs.existsSync(DEMO_STATE_PATH)) {
    throw new Error(`Missing ${DEMO_STATE_PATH}. Run "npm run shots:seed" first.`);
  }
  return JSON.parse(fs.readFileSync(DEMO_STATE_PATH, 'utf8'));
}
