import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pairs = [
  {
    src: path.resolve(__dirname, '../../backend/src/utils/medicineNames.js'),
    dest: path.resolve(__dirname, '../src/utils/medicineNames.js'),
    banner: '// AUTO-GENERATED MIRROR from backend/src/utils/medicineNames.js — DO NOT EDIT DIRECTLY\n',
  },
  {
    src: path.resolve(__dirname, '../../backend/src/utils/imageQualityCore.js'),
    dest: path.resolve(__dirname, '../src/utils/imageQualityCore.js'),
    banner: '// AUTO-GENERATED MIRROR from backend/src/utils/imageQualityCore.js — DO NOT EDIT DIRECTLY\n',
  },
  {
    src: path.resolve(__dirname, '../../backend/src/utils/therapeuticCategories.js'),
    dest: path.resolve(__dirname, '../src/utils/therapeuticCategories.js'),
    banner: '// AUTO-GENERATED MIRROR from backend/src/utils/therapeuticCategories.js — DO NOT EDIT DIRECTLY\n',
  },
  {
    src: path.resolve(__dirname, '../../backend/src/data/therapeuticClasses.json'),
    dest: path.resolve(__dirname, '../src/data/therapeuticClasses.json'),
    banner: '',
  },
  {
    src: path.resolve(__dirname, '../../backend/src/data/brandGenericMap.json'),
    dest: path.resolve(__dirname, '../src/data/brandGenericMap.json'),
    banner: '',
  },
];

for (const { src, dest, banner } of pairs) {
  if (!fs.existsSync(src)) {
    console.error(`Source file not found: ${src}`);
    process.exit(1);
  }
  const source = fs.readFileSync(src, 'utf8');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, banner + source, 'utf8');
  console.log(`Synced ${path.basename(src)} -> ${dest}`);
}
