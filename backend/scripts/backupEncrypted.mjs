import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { exportEncryptedBackup, extractDbNameFromUri } from '../src/services/backup.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return null;
}

async function main() {
  const uri = getArg('--uri') || process.env.MONGODB_URI;
  const passphrase = process.env.BACKUP_PASSPHRASE;
  const stamp = new Date().toISOString().slice(0, 10);
  const outArg =
    getArg('--out') ||
    path.resolve(__dirname, `../backups/medibridge-backup-${stamp}.mbkp.enc`);

  if (!uri) {
    console.error('❌ MONGODB_URI (or --uri) is required.');
    process.exit(1);
  }
  if (!passphrase || passphrase.length < 12) {
    console.error('❌ BACKUP_PASSPHRASE must be set (minimum 12 characters).');
    process.exit(1);
  }

  const dbName = extractDbNameFromUri(uri) || '<default>';
  console.log(`🔐 Starting AES-256-GCM encrypted backup for database "${dbName}"...`);

  const summary = await exportEncryptedBackup({
    uri,
    outputPath: outArg,
    passphrase,
  });

  console.log(
    JSON.stringify(
      {
        status: 'ok',
        databaseName: summary.databaseName,
        collectionCount: summary.collectionCount,
        totalDocuments: summary.totalDocuments,
        bytesEncrypted: summary.bytesEncrypted,
        payloadSha256: summary.payloadSha256,
        outputPath: summary.outputPath,
        createdAt: summary.createdAt,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('❌ Backup failed:', err.message);
  process.exit(1);
});
