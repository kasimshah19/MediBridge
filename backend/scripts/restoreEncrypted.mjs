import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { assertTestDatabaseUri, restoreEncryptedBackup } from '../src/services/backup.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return null;
}

async function main() {
  const inputPath = getArg('--in');
  const targetUri =
    getArg('--uri') || process.env.TEST_MONGODB_URI || process.env.TARGET_MONGODB_URI;
  const passphrase = process.env.BACKUP_PASSPHRASE;
  const dropExisting = !process.argv.includes('--no-drop');

  if (!inputPath) {
    console.error('❌ --in <path/to/archive.mbkp.enc> is required.');
    process.exit(1);
  }
  if (!passphrase || passphrase.length < 12) {
    console.error('❌ BACKUP_PASSPHRASE must be set (minimum 12 characters).');
    process.exit(1);
  }

  // Strictly refuse any non-test database URI before touching MongoDB
  const targetDbName = assertTestDatabaseUri(targetUri);
  console.log(`🛡️ Verified test target database "${targetDbName}". Restoring encrypted archive...`);

  const summary = await restoreEncryptedBackup({
    inputPath,
    targetUri,
    passphrase,
    dropExisting,
  });

  console.log(JSON.stringify({ status: 'restored', ...summary }, null, 2));
}

main().catch((err) => {
  console.error('❌ Restore failed:', err.message);
  process.exit(1);
});
