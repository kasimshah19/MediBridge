import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, SHOTS_DIR, TOOLS_DIR } from './common.mjs';

const MAX_FILE_BYTES = 400 * 1024;
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;

function walkPngs(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkPngs(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) out.push(full);
  }
  return out;
}

function main() {
  const errors = [];
  const readmePath = path.join(ROOT_DIR, 'README.md');
  const readme = fs.readFileSync(readmePath, 'utf8');

  // 1. Ensure ## Screenshots section exists in README.md
  const secStart = readme.search(/^##\s+Screenshots\b/m);
  let secText = '';
  if (secStart < 0) {
    errors.push('README.md is missing a "## Screenshots" section.');
  } else {
    const rest = readme.slice(secStart);
    const nextH2 = rest.slice(3).search(/^##\s+/m);
    secText = nextH2 >= 0 ? rest.slice(0, nextH2 + 3) : rest;
    // Verify all <img src="..."> inside Screenshots section exist
    const imgSrcs = [...secText.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
    const mdLinks = [...secText.matchAll(/\[[^\]]+\]\(([^)#]+)\)/g)]
      .map((m) => m[1])
      .filter((u) => !/^https?:\/\//i.test(u));

    if (imgSrcs.length < 20) {
      errors.push(`Expected a comprehensive gallery in README.md Screenshots section, found only ${imgSrcs.length} <img> tags.`);
    }
    for (const rel of [...imgSrcs, ...mdLinks]) {
      const target = path.resolve(ROOT_DIR, rel);
      if (!fs.existsSync(target)) {
        errors.push(`Broken path referenced in README.md Screenshots section: ${rel}`);
      }
    }
    if (!secText.includes('screenshots/SCREENSHOT_INDEX.md')) {
      errors.push('README.md Screenshots section must link to screenshots/SCREENSHOT_INDEX.md');
    }
  }

  // 2. Validate PNG sizes and total folder budget
  const pngs = walkPngs(SHOTS_DIR);
  if (pngs.length === 0) {
    errors.push('No PNG screenshots found inside screenshots/ folder.');
  }
  let totalBytes = 0;
  for (const p of pngs) {
    const sz = fs.statSync(p).size;
    totalBytes += sz;
    if (sz === 0) errors.push(`Empty 0-byte PNG: ${path.relative(ROOT_DIR, p)}`);
    if (sz > MAX_FILE_BYTES) {
      errors.push(`Screenshot exceeds 400 KB (${(sz / 1024).toFixed(1)} KB): ${path.relative(ROOT_DIR, p)}`);
    }
  }
  if (totalBytes > MAX_TOTAL_BYTES) {
    errors.push(`Total screenshots/ size ${(totalBytes / (1024 * 1024)).toFixed(2)} MB exceeds 25 MB limit.`);
  }

  // 3. Validate markdown links in screenshots/INDEX & INVENTORY
  for (const mdName of ['SCREENSHOT_INDEX.md', 'PAGE_INVENTORY.md']) {
    const p = path.join(SHOTS_DIR, mdName);
    if (!fs.existsSync(p)) {
      errors.push(`Missing screenshots/${mdName}`);
      continue;
    }
    const content = fs.readFileSync(p, 'utf8');
    for (const m of content.matchAll(/\[[^\]]+\]\((\.\/[^)]+)\)/g)) {
      const target = path.resolve(SHOTS_DIR, m[1]);
      if (!fs.existsSync(target)) {
        errors.push(`Broken link in screenshots/${mdName}: ${m[1]}`);
      }
    }
  }

  // 4. Secret / Real PII scan across screenshots/*.md, README Screenshots section & tools/screenshots/README.md
  const textTargets = [
    { name: 'screenshots/SCREENSHOT_INDEX.md', path: path.join(SHOTS_DIR, 'SCREENSHOT_INDEX.md') },
    { name: 'screenshots/PAGE_INVENTORY.md', path: path.join(SHOTS_DIR, 'PAGE_INVENTORY.md') },
    { name: 'tools/screenshots/README.md', path: path.join(TOOLS_DIR, 'README.md') },
  ];

  const allowedEmails = new Set([
    'demo@example.com',
    'demo.admin@example.com',
    'demo.donor@example.com',
    'demo.donor2@example.com',
    'demo.pharmacist@example.com',
    'demo.pending.pharm@example.com',
    'demo.clinic@example.com',
    'clinic.contact@example.com',
    'demo.sahyog@example.com',
    'sahyog.contact@example.com',
    'demo.onboarding.ngo@example.com',
    'support@medibridge.org',
  ]);

  const scanText = (label, txt) => {
    if (/mongodb\+srv:\/\/[^<\s]+@[^<\s]+/i.test(txt)) {
      errors.push(`Non-placeholder Atlas mongodb+srv URI detected in ${label}`);
    }
    if (/AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}/.test(txt)) {
      errors.push(`API/GitHub token pattern detected in ${label}`);
    }
    if (/JWT_SECRET\s*=\s*(?!your_long_random)[A-Za-z0-9_!@#$%^&*-]{12,}/i.test(txt)) {
      errors.push(`Potential real JWT_SECRET detected in ${label}`);
    }
    for (const m of txt.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)) {
      const em = m[0].toLowerCase();
      if (!allowedEmails.has(em) && !em.endsWith('@example.com')) {
        errors.push(`Unexpected real-looking email "${em}" in ${label}`);
      }
    }
    for (const m of txt.matchAll(/\b[6-9]\d{9}\b/g)) {
      const ph = m[0];
      if (!/^900000000\d$/.test(ph) && !/^9XXXXXXXXX$/i.test(ph)) {
        errors.push(`Unexpected 10-digit phone number "${ph}" in ${label}`);
      }
    }
  };

  for (const t of textTargets) {
    if (fs.existsSync(t.path)) scanText(t.name, fs.readFileSync(t.path, 'utf8'));
  }
  if (secText) scanText('README.md (Screenshots section)', secText);
  // Also scan whole README.md for non-placeholder tokens/secrets/phones
  scanText('README.md', readme);

  if (errors.length) {
    console.error('\n[shots:check] FAILED:');
    for (const e of errors) console.error(' -', e);
    process.exit(1);
  }

  console.log(
    `\n[shots:check] PASSED: ${pngs.length} PNGs verified (<= 400 KB each), total ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (<= 25 MB), all README links valid, zero secret/PII leaks.`
  );
}

main();
