import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORT_DIR = path.resolve(__dirname, '..');

function run(cmd, args) {
  console.log(`\n=== ${cmd} ${args.join(' ')} ===`);
  const res = spawnSync(cmd, args, {
    cwd: REPORT_DIR,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

run('node', ['tools/collect-facts.mjs']);
run('node', ['tools/render-diagrams.mjs']);
run('node', ['tools/take-screenshots.mjs']);
run('node', ['tools/build-tables.mjs']);
run('python', ['tools/build_docx.py']);
run('node', ['tools/convert-pdf.mjs']);
run('python', ['tools/check_report.py']);
