import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const targetDir = path.join(frontendDir, 'public', 'ocr');

const workerSrc = path.join(frontendDir, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js');
const coreDir = path.join(frontendDir, 'node_modules', 'tesseract.js-core');
const langBestIntSrc = path.join(
  frontendDir,
  'node_modules',
  '@tesseract.js-data',
  'eng',
  '4.0.0_best_int',
  'eng.traineddata.gz'
);
const langFallbackSrc = path.join(
  frontendDir,
  'node_modules',
  '@tesseract.js-data',
  'eng',
  '4.0.0',
  'eng.traineddata.gz'
);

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

// 3. English fast/int traineddata (~2.88 MB)
const langSrc = fs.existsSync(langBestIntSrc) ? langBestIntSrc : langFallbackSrc;
if (!fs.existsSync(langSrc)) {
  throw new Error('Could not find eng.traineddata.gz inside @tesseract.js-data/eng');
}
fs.copyFileSync(langSrc, path.join(targetDir, 'eng.traineddata.gz'));

const langKb = (fs.statSync(path.join(targetDir, 'eng.traineddata.gz')).size / 1024).toFixed(1);
console.log(
  `[ocr:assets] Copied worker.min.js, ${coreFiles.length} core files, and eng.traineddata.gz (${langKb} KB) to public/ocr/`
);
