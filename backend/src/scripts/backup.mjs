import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import {
  exportEncryptedBackup,
  extractDbNameFromUri,
  maskMongoUri,
} from '../services/backup.service.js';

const { MongoClient } = mongoose.mongo;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const CRITICAL_COLLECTIONS = [
  'users',
  'organizations',
  'donations',
  'medicines',
  'verifications',
  'claims',
  'transfers',
  'custodyevents',
  'inventorylots',
  'inventorymovements',
  'auditlogs',
];

const DEFAULT_MAX_MB = 400;

function getArg(flag, argv = process.argv) {
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1]) return argv[idx + 1];
  const eqPrefix = `${flag}=`;
  const eqMatch = argv.find((arg) => arg.startsWith(eqPrefix));
  return eqMatch ? eqMatch.slice(eqPrefix.length) : null;
}

function hasBinary(cmd) {
  try {
    execFileSync(cmd, ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function getMongodumpVersion() {
  try {
    const out = execFileSync('mongodump', ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return out.split(/\r?\n/)[0]?.trim() || 'installed';
  } catch {
    return 'not-installed (native-ejson-aes256gcm)';
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const buf = fs.readFileSync(filePath);
  hash.update(buf);
  return { sha256: hash.digest('hex'), bytes: buf.length };
}

function isProductionLikeDatabase(uri = '') {
  const dbName = extractDbNameFromUri(uri);
  if (!dbName) return true;
  return !/test/i.test(dbName);
}

/**
 * Queries live collection counts safely via read-only countDocuments without leaking any PII.
 */
async function collectManifestCounts({ uri, mode }) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const explicitDb = extractDbNameFromUri(uri);
    const db = explicitDb ? client.db(explicitDb) : client.db();
    const infos = await db.listCollections({}, { nameOnly: true }).toArray();
    const allowSet = mode === 'critical_only' ? new Set(CRITICAL_COLLECTIONS) : null;
    const names = infos
      .map((c) => c.name)
      .filter((name) => name && !name.startsWith('system.') && (!allowSet || allowSet.has(name)))
      .sort();

    const collections = {};
    let totalDocuments = 0;
    for (const name of names) {
      const count = await db.collection(name).countDocuments({});
      collections[name] = count;
      totalDocuments += count;
    }

    return {
      databaseName: db.databaseName,
      collections,
      collectionCount: names.length,
      totalDocuments,
    };
  } finally {
    await client.close().catch(() => {});
  }
}

/**
 * Creates a compressed & encrypted backup + PII-free manifest JSON.
 * Uses `mongodump --archive --gzip` + `gpg --symmetric --cipher-algo AES256` when available
 * (CI Ubuntu runner), or falls back cleanly to gzip-compressed EJSON + AES-256-GCM when
 * `--engine=native` is specified or MongoDB Database Tools are absent locally.
 */
export async function runEncryptedBackup({
  uri,
  passphrase,
  outputPath,
  manifestPath = null,
  mode = 'full',
  engine = 'auto',
  maxSizeMb = DEFAULT_MAX_MB,
  allowProduction = false,
  ciBackup = false,
} = {}) {
  const startedAt = Date.now();
  if (!uri) {
    throw new Error('Source MongoDB URI is required (set MONGODB_URI_BACKUP or MONGODB_URI).');
  }
  if (!passphrase || String(passphrase).length < 12) {
    throw new Error('BACKUP_PASSPHRASE is required and must be at least 12 characters.');
  }
  if (!['full', 'critical_only'].includes(mode)) {
    throw new Error(`Unsupported backup mode "${mode}". Use "full" or "critical_only".`);
  }

  const prodUri = isProductionLikeDatabase(uri);
  if (prodUri && !allowProduction && !ciBackup) {
    throw new Error(
      `Refusing local backup against non-test database "${extractDbNameFromUri(uri) || '<default>'}" (${maskMongoUri(uri)}). Re-run with --i-know-this-is-production to proceed.`
    );
  }
  if (prodUri && allowProduction && !ciBackup) {
    console.warn(
      `⚠️  WARNING: Running local backup against PRODUCTION database "${extractDbNameFromUri(uri)}" (--i-know-this-is-production). Ensure encrypted output is deleted promptly after use.`
    );
  }

  const parsedMaxMb = Number(maxSizeMb);
  const effectiveMaxMb =
    Number.isFinite(parsedMaxMb) && parsedMaxMb > 0 ? parsedMaxMb : DEFAULT_MAX_MB;
  const maxBytes = Math.max(1, Math.floor(effectiveMaxMb * 1024 * 1024));
  const resolvedOut = path.resolve(outputPath);
  const resolvedManifest = path.resolve(manifestPath || `${resolvedOut}.manifest.json`);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  fs.mkdirSync(path.dirname(resolvedManifest), { recursive: true });

  const hasTools = hasBinary('mongodump') && hasBinary('gpg');
  const resolvedEngine =
    engine === 'auto' ? (hasTools ? 'mongodump-gpg' : 'native-aes256gcm') : engine;

  if (resolvedEngine === 'mongodump-gpg' && !hasTools) {
    throw new Error('Requested mongodump-gpg engine, but mongodump or gpg binary is not installed.');
  }

  const dbStats = await collectManifestCounts({ uri, mode });
  let archiveBytes = 0;
  let encryptionCipher = 'AES-256-GCM (scrypt)';
  let mongodumpVersion = getMongodumpVersion();

  if (resolvedEngine === 'mongodump-gpg') {
    const tmpArchive = path.join(
      os.tmpdir(),
      `mbkp-${process.pid}-${Date.now()}.archive.gz`
    );
    try {
      const args = ['--uri', uri, `--archive=${tmpArchive}`, '--gzip', '--quiet'];
      if (mode === 'critical_only') {
        // Dump only critical non-GridFS collections via repeating --excludeCollection for non-critical ones
        const dumpSet = new Set(CRITICAL_COLLECTIONS);
        const allInfo = Object.keys(await collectManifestCounts({ uri, mode: 'full' }).then((r) => r.collections));
        for (const colName of allInfo) {
          if (!dumpSet.has(colName)) {
            args.push('--excludeCollection', colName);
          }
        }
        // Always exclude GridFS collections in critical_only mode even if empty
        if (!allInfo.includes('fs.files')) args.push('--excludeCollection', 'fs.files');
        if (!allInfo.includes('fs.chunks')) args.push('--excludeCollection', 'fs.chunks');
      }

      execFileSync('mongodump', args, { stdio: ['ignore', 'pipe', 'pipe'] });
      archiveBytes = fs.statSync(tmpArchive).size;

      if (archiveBytes > maxBytes) {
        throw new Error(
          `Backup archive size (${(archiveBytes / (1024 * 1024)).toFixed(2)} MB) exceeds configured limit (${maxSizeMb} MB). Advice: exclude GridFS (--mode=critical_only) or switch to metadata-only/files-only backup.`
        );
      }

      execFileSync(
        'gpg',
        [
          '--batch',
          '--yes',
          '--pinentry-mode',
          'loopback',
          '--passphrase-fd',
          '0',
          '--symmetric',
          '--cipher-algo',
          'AES256',
          '--output',
          resolvedOut,
          tmpArchive,
        ],
        {
          input: `${passphrase}\n`,
          stdio: ['pipe', 'pipe', 'pipe'],
        }
      );
      encryptionCipher = 'GPG Symmetric AES256';
    } finally {
      if (fs.existsSync(tmpArchive)) {
        fs.rmSync(tmpArchive, { force: true });
      }
    }
  } else {
    const summary = await exportEncryptedBackup({
      uri,
      outputPath: resolvedOut,
      passphrase,
      includeCollections: mode === 'critical_only' ? CRITICAL_COLLECTIONS : null,
    });
    archiveBytes = summary.archiveBytes || summary.bytesEncrypted;
    if (archiveBytes > maxBytes) {
      fs.rmSync(resolvedOut, { force: true });
      throw new Error(
        `Backup archive size (${(archiveBytes / (1024 * 1024)).toFixed(2)} MB) exceeds configured limit (${maxSizeMb} MB). Advice: exclude GridFS (--mode=critical_only) or switch to files-only backup.`
      );
    }
    mongodumpVersion = 'native-node-ejson-gzip';
  }

  const { sha256: encryptedSha256, bytes: encryptedBytes } = sha256File(resolvedOut);
  const durationMs = Date.now() - startedAt;

  // Strict PII-free manifest summary
  const manifest = {
    format: resolvedEngine === 'mongodump-gpg' ? 'mongodump-gzip-gpg-aes256' : 'medibridge-backup-v1',
    mode,
    engine: resolvedEngine,
    timestamp: new Date().toISOString(),
    databaseName: dbStats.databaseName,
    mongodumpVersion,
    encryptionCipher,
    collectionCount: dbStats.collectionCount,
    totalDocuments: dbStats.totalDocuments,
    collections: dbStats.collections,
    archiveBytes,
    encryptedBytes,
    sha256: encryptedSha256,
    durationMs,
  };

  fs.writeFileSync(resolvedManifest, JSON.stringify(manifest, null, 2), { mode: 0o600 });

  return {
    outputPath: resolvedOut,
    manifestPath: resolvedManifest,
    manifest,
  };
}

async function main() {
  const argv = process.argv;
  const ciBackup = argv.includes('--ci-backup');
  const allowProduction = argv.includes('--i-know-this-is-production');
  const mode = getArg('--mode', argv) || process.env.BACKUP_MODE || 'full';
  const engine = getArg('--engine', argv) || process.env.BACKUP_ENGINE || 'auto';
  const maxSizeMb = Number(getArg('--max-mb', argv) || process.env.BACKUP_MAX_MB || DEFAULT_MAX_MB);

  const uri =
    getArg('--uri', argv) ||
    (ciBackup ? process.env.MONGODB_URI_BACKUP : null) ||
    process.env.MONGODB_URI;
  const passphrase = process.env.BACKUP_PASSPHRASE;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const defaultExt = hasBinary('mongodump') && hasBinary('gpg') && engine !== 'native-aes256gcm'
    ? 'archive.gz.gpg'
    : 'mbkp.enc';
  const outArg =
    getArg('--out', argv) ||
    path.resolve(__dirname, `../../backups/medibridge-${mode}-${stamp}.${defaultExt}`);
  const manifestOut = getArg('--manifest-out', argv) || `${outArg}.manifest.json`;

  const result = await runEncryptedBackup({
    uri,
    passphrase,
    outputPath: outArg,
    manifestPath: manifestOut,
    mode,
    engine,
    maxSizeMb,
    allowProduction,
    ciBackup,
  });

  console.log(JSON.stringify({ status: 'ok', outputPath: result.outputPath, manifestPath: result.manifestPath, manifest: result.manifest }, null, 2));

  if (process.env.GITHUB_STEP_SUMMARY) {
    const mdLines = [
      `### Encrypted Backup Manifest (\`${result.manifest.mode}\`)`,
      `- **Timestamp:** ${result.manifest.timestamp}`,
      `- **Database:** \`${result.manifest.databaseName}\``,
      `- **Engine / Cipher:** \`${result.manifest.engine}\` / \`${result.manifest.encryptionCipher}\``,
      `- **Tools Version:** \`${result.manifest.mongodumpVersion}\``,
      `- **Collections / Docs:** ${result.manifest.collectionCount} collections, ${result.manifest.totalDocuments} documents`,
      `- **Archive Bytes / Encrypted Bytes:** ${result.manifest.archiveBytes} B / ${result.manifest.encryptedBytes} B`,
      `- **Encrypted File SHA-256:** \`${result.manifest.sha256}\``,
      `- **Duration:** ${result.manifest.durationMs} ms`,
      '',
      '| Collection | Document Count |',
      '| :--- | ---: |',
      ...Object.entries(result.manifest.collections).map(([col, cnt]) => `| \`${col}\` | ${cnt} |`),
    ].join('\n');
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${mdLines}\n`);
  }
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  main()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Backup failed:', err.message);
      process.exit(1);
    });
}
