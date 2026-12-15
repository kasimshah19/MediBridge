import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourcePath = path.resolve(__dirname, '../../backend/src/utils/medicineNames.js');
const targetPath = path.resolve(__dirname, '../src/utils/medicineNames.js');

if (!fs.existsSync(sourcePath)) {
  console.error(`Source file not found: ${sourcePath}`);
  process.exit(1);
}

const source = fs.readFileSync(sourcePath, 'utf8');
const banner = '// AUTO-GENERATED MIRROR from backend/src/utils/medicineNames.js — DO NOT EDIT DIRECTLY\n';

fs.mkdirSync(path.dirname(targetPath), { recursive: true });
fs.writeFileSync(targetPath, banner + source, 'utf8');
console.log(`Synced medicineNames.js -> ${targetPath}`);
