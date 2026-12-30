import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const distDir = path.resolve(process.cwd(), 'dist');
const mapStoreDir = path.resolve(process.cwd(), '.sourcemaps');

if (fs.existsSync(distDir)) {
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.map')) {
        const rel = path.relative(distDir, full);
        const dest = path.join(mapStoreDir, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.renameSync(full, dest);
      }
    }
  };
  walk(distDir);
}
