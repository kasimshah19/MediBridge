import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const localesRoot = path.join(frontendRoot, 'src', 'locales');
const backendErrorCodesPath = path.resolve(frontendRoot, '..', 'backend', 'src', 'config', 'errorCodes.js');

const TARGET_LANGUAGES = ['hi', 'mr'];
const PSEUDO_LANGUAGE = 'en-XA';

// Strings legitimately shared across languages (brand, technical tokens, emails, pure placeholders/units)
const ALLOWED_IDENTICAL_STRINGS = new Set([
  'MediBridge',
  'MediBridge AI',
  'MediBridge © {{year}}',
  '© {{year}} MediBridge',
  'GENESIS',
  'OCR',
  'QR',
  'PDF',
  'CSV',
  'OTP',
  'Tesseract.js',
  'OpenStreetMap',
  'Google Maps',
  'Leaflet',
  'support@medibridge.org',
  'grievance@medibridge.org',
  '{{count}}%',
  '{{pct}}%',
  '{{size}} KB',
  '{{ms}}ms',
  '{{minutes}} min',
  '{{km}} km',
  '{{hours}}h',
  '+{{points}}',
  '+{{points}} pts',
  'ID: {{id}}',
  '{{code}}',
  '{{name}}',
  '{{count}}',
]);

function flattenKeys(node, prefix = '', out = {}) {
  if (typeof node === 'string') {
    out[prefix] = node;
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => flattenKeys(item, `${prefix}[${idx}]`, out));
    return out;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      const next = prefix ? `${prefix}.${k}` : k;
      flattenKeys(v, next, out);
    }
  }
  return out;
}

function extractPlaceholders(str) {
  const matches = str.match(/\{\{[^}]+\}\}/g) || [];
  return [...new Set(matches.map((m) => m.replace(/\s+/g, '')))].sort();
}

function isAllowedIdentical(str) {
  const trimmed = str.trim();
  if (ALLOWED_IDENTICAL_STRINGS.has(trimmed)) return true;
  // Pure placeholder + symbols/digits/short unit tokens (<= 4 chars outside {{...}})
  const withoutPlaceholders = trimmed.replace(/\{\{[^}]+\}\}/g, '').replace(/[^A-Za-z]/g, '');
  if (withoutPlaceholders.length <= 3) return true;
  // Pure example placeholders like "e.g. DOLO 650" or codes like CLM-2026
  if (/^(MB|DON|MED|CLM|TRN|DNR)-/i.test(trimmed)) return true;
  return false;
}

const errors = [];
const warnings = [];

const enDir = path.join(localesRoot, 'en');
if (!fs.existsSync(enDir)) {
  console.error(`Missing English locale directory: ${enDir}`);
  process.exit(1);
}

const namespaces = fs.readdirSync(enDir).filter((f) => f.endsWith('.json')).sort();
if (namespaces.length === 0) {
  console.error('No English JSON locale files found.');
  process.exit(1);
}

for (const nsFile of namespaces) {
  const enJson = JSON.parse(fs.readFileSync(path.join(enDir, nsFile), 'utf8'));
  const enFlat = flattenKeys(enJson);

  for (const [key, val] of Object.entries(enFlat)) {
    if (typeof val !== 'string' || val.trim().length === 0) {
      errors.push(`[en/${nsFile}] Empty translation value at "${key}"`);
    }
  }

  for (const lng of [...TARGET_LANGUAGES, PSEUDO_LANGUAGE]) {
    const targetPath = path.join(localesRoot, lng, nsFile);
    if (!fs.existsSync(targetPath)) {
      errors.push(`[${lng}/${nsFile}] Missing namespace file`);
      continue;
    }

    let targetJson;
    try {
      targetJson = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
    } catch (err) {
      errors.push(`[${lng}/${nsFile}] Invalid JSON: ${err.message}`);
      continue;
    }

    const targetFlat = flattenKeys(targetJson);

    for (const [key, enVal] of Object.entries(enFlat)) {
      if (!(key in targetFlat)) {
        errors.push(`[${lng}/${nsFile}] Missing key "${key}"`);
        continue;
      }

      const targetVal = targetFlat[key];
      if (typeof targetVal !== 'string' || targetVal.trim().length === 0) {
        errors.push(`[${lng}/${nsFile}] Empty translation value at "${key}"`);
        continue;
      }

      const enVars = extractPlaceholders(enVal);
      const targetVars = extractPlaceholders(targetVal);
      if (JSON.stringify(enVars) !== JSON.stringify(targetVars)) {
        errors.push(
          `[${lng}/${nsFile}] Placeholder mismatch at "${key}": en=${JSON.stringify(enVars)} vs ${lng}=${JSON.stringify(targetVars)}`
        );
      }

      if (lng !== PSEUDO_LANGUAGE && targetVal === enVal && !isAllowedIdentical(enVal)) {
        warnings.push(`[${lng}/${nsFile}] Identical to English at "${key}": ${JSON.stringify(enVal)}`);
      }
    }

    for (const key of Object.keys(targetFlat)) {
      if (!(key in enFlat)) {
        errors.push(`[${lng}/${nsFile}] Extra orphaned key not in en: "${key}"`);
      }
    }
  }
}

// Verify static literal t()/i18n.t()/i18n.exists() keys referenced in frontend/src exist in en locales
const enKeyMaps = {};
for (const nsFile of namespaces) {
  const nsName = nsFile.replace(/\.json$/, '');
  const raw = JSON.parse(fs.readFileSync(path.join(enDir, nsFile), 'utf8'));
  const flat = flattenKeys(raw);
  // Also preserve array parent keys used via returnObjects: true
  const walkArrays = (node, prefix = '') => {
    if (Array.isArray(node)) {
      flat[prefix] = node;
    } else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        walkArrays(v, prefix ? `${prefix}.${k}` : k);
      }
    }
  };
  walkArrays(raw);
  enKeyMaps[nsName] = flat;
}

function walkSourceFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (['test', 'locales', '__tests__'].includes(ent.name)) continue;
      walkSourceFiles(full, out);
    } else if (/\.(js|jsx)$/.test(ent.name) && !/\.test\.(js|jsx)$/.test(ent.name)) {
      out.push(full);
    }
  }
  return out;
}

for (const file of walkSourceFiles(path.join(frontendRoot, 'src'))) {
  const code = fs.readFileSync(file, 'utf8');
  const nsMatch = code.match(/useTranslation\(\s*(?:\[\s*['"]([^'"]+)['"]|['"]([^'"]+)['"])/);
  const defaultNs = nsMatch ? (nsMatch[1] || nsMatch[2]) : 'common';

  for (const m of code.matchAll(/\b(?:t|i18n\.t|i18n\.exists)\(\s*['"]([^'"]+)['"]/g)) {
    const rawKey = m[1];
    if (!rawKey || rawKey.includes('${') || rawKey.endsWith('.')) continue;
    let ns = defaultNs;
    let key = rawKey;
    if (rawKey.includes(':')) {
      [ns, key] = rawKey.split(':');
    }
    const dict = enKeyMaps[ns];
    const hasExact =
      dict &&
      (key in dict || `${key}_one` in dict || `${key}_other` in dict || `${key}_zero` in dict);
    if (!hasExact) {
      errors.push(
        `[${path.relative(frontendRoot, file)}] Missing referenced i18n key "${rawKey}" (resolved ns="${ns}", key="${key}")`
      );
    }
  }
}

// Verify errors.json covers all backend ERROR_CODES
if (fs.existsSync(backendErrorCodesPath)) {
  const src = fs.readFileSync(backendErrorCodesPath, 'utf8');
  const blockMatch = src.match(/export const ERROR_CODES = \{([\s\S]*?)\};/);
  if (blockMatch) {
    const codeMatches = [...blockMatch[1].matchAll(/:\s*['"]([A-Z0-9_]+)['"]/g)].map((m) => m[1]);
    for (const lng of ['en', ...TARGET_LANGUAGES]) {
      const errJsonPath = path.join(localesRoot, lng, 'errors.json');
      if (fs.existsSync(errJsonPath)) {
        const errJson = JSON.parse(fs.readFileSync(errJsonPath, 'utf8'));
        for (const code of codeMatches) {
          if (!errJson[code] || !String(errJson[code]).trim()) {
            errors.push(`[${lng}/errors.json] Missing translation for backend ERROR_CODE "${code}"`);
          }
        }
      }
    }
  }
}

if (warnings.length > 0) {
  console.warn(`\ni18n:check warnings (${warnings.length} strings identical to English):`);
  warnings.slice(0, 40).forEach((w) => console.warn(`  WARN  ${w}`));
  if (warnings.length > 40) {
    console.warn(`  ... and ${warnings.length - 40} more`);
  }
}

if (errors.length > 0) {
  console.error(`\ni18n:check FAILED with ${errors.length} error(s):`);
  errors.forEach((e) => console.error(`  ERR   ${e}`));
  process.exit(1);
}

console.log(
  `\ni18n:check PASSED across ${namespaces.length} namespaces (${TARGET_LANGUAGES.join(', ')}, ${PSEUDO_LANGUAGE}) and backend ERROR_CODES.${
    warnings.length ? ` (${warnings.length} warnings)` : ''
  }`
);
