import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const targetDir = path.join(frontendDir, 'public', 'ocr');

const workerSrc = path.join(frontendDir, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
const coreDir = path.join(frontendDir, 'node_modules', 'tesseract.js-core');

if (!fs.existsSync(workerSrc) || !fs.existsSync(coreDir)) {
  console.log('[ocr:assets] Tesseract packages not installed yet; skipping copy.');
  process.exit(0);
}

fs.mkdirSync(targetDir, { recursive: true });

// 1. Worker script
fs.copyFileSync(workerSrc, path.join(targetDir, 'worker.min.js'));

// 2. WASM JS / WASM core variants expected when corePath points to /ocr
const coreFiles = fs
  .readdirSync(coreDir)
  .filter((name) => /^tesseract-core.*\.(wasm\.js|wasm|js)$/i.test(name));
for (const file of coreFiles) {
  fs.copyFileSync(path.join(coreDir, file), path.join(targetDir, file));
}

// 3. Language traineddata files (fast quantized 4.0.0_best_int preferred over 4.0.0)
const LANGUAGES = ['eng', 'hin', 'mar'];
const sizesBytes = {};

for (const lang of LANGUAGES) {
  const fastIntSrc = path.join(
    frontendDir,
    'node_modules',
    '@tesseract.js-data',
    lang,
    '4.0.0_best_int',
    `${lang}.traineddata.gz`
  );
  const fallbackSrc = path.join(
    frontendDir,
    'node_modules',
    '@tesseract.js-data',
    lang,
    '4.0.0',
    `${lang}.traineddata.gz`
  );
  const src = fs.existsSync(fastIntSrc) ? fastIntSrc : fallbackSrc;
  if (!fs.existsSync(src)) {
    if (lang === 'eng') {
      throw new Error(`Could not find ${lang}.traineddata.gz inside @tesseract.js-data/${lang}`);
    }
    console.warn(`[ocr:assets] Optional language pack @tesseract.js-data/${lang} missing; skipping.`);
    continue;
  }
  const dest = path.join(targetDir, `${lang}.traineddata.gz`);
  fs.copyFileSync(src, dest);
  sizesBytes[lang] = fs.statSync(dest).size;
}

fs.writeFileSync(
  path.join(targetDir, 'languages.json'),
  JSON.stringify(
    {
      model: '4.0.0_best_int',
      files: sizesBytes,
      modes: {
        eng: {
          code: 'eng',
          downloadBytes: sizesBytes.eng || 0,
        },
        'eng+hin': {
          code: 'eng+hin',
          extraLang: 'hin',
          extraBytes: sizesBytes.hin || 0,
          downloadBytes: (sizesBytes.eng || 0) + (sizesBytes.hin || 0),
        },
        'eng+mar': {
          code: 'eng+mar',
          extraLang: 'mar',
          extraBytes: sizesBytes.mar || 0,
          downloadBytes: (sizesBytes.eng || 0) + (sizesBytes.mar || 0),
        },
      },
    },
    null,
    2
  ) + '\n',
  'utf8'
);

const summary = Object.entries(sizesBytes)
  .map(([lang, bytes]) => `${lang}.traineddata.gz (${(bytes / 1024).toFixed(1)} KB)`)
  .join(', ');

console.log(
  `[ocr:assets] Copied worker.min.js, ${coreFiles.length} core files, and ${summary} to public/ocr/`
);
