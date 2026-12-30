import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import request from 'supertest';
import {
  assertTestDatabaseUri,
  extractDbNameFromUri,
  maskMongoUri,
  restoreEncryptedBackup,
} from '../services/backup.service.js';
import { runConsistencyCheck } from '../../scripts/consistencyCheck.js';
import CustodyEvent from '../models/CustodyEvent.js';
import Medicine from '../models/Medicine.js';
import { verifyChain } from '../services/custody.service.js';
import syncDatabaseCollections from '../config/syncDatabase.js';

const { MongoClient } = mongoose.mongo;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function getArg(flag, argv = process.argv) {
  const idx = argv.indexOf(flag);
  if (idx !== -1 && argv[idx + 1]) return argv[idx + 1];
  const eqPrefix = `${flag}=`;
  const eqMatch = argv.find((arg) => arg.startsWith(eqPrefix));
  return eqMatch ? eqMatch.slice(eqPrefix.length) : null;
}

function normalizeUriIdentity(uri = '') {
  return String(uri || '')
    .trim()
    .split('?')[0]
    .replace(/\/+$/, '')
    .toLowerCase();
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * Refuses any restore target that does not look like a test/restore database or matches production URIs.
 */
export function assertSafeRestoreDrillTarget(targetUri, forbiddenUris = []) {
  const targetDbName = assertTestDatabaseUri(targetUri);
  const normTarget = normalizeUriIdentity(targetUri);

  for (const prodUri of forbiddenUris.filter(Boolean)) {
    if (normalizeUriIdentity(prodUri) === normTarget) {
      throw new Error(
        `Restore drill refused: target URI matches protected source/production URI (${maskMongoUri(targetUri)}).`
      );
    }
    const prodDb = extractDbNameFromUri(prodUri);
    if (prodDb && prodDb.toLowerCase() === targetDbName.toLowerCase()) {
      // Only allow same DB name if it explicitly includes restore-test/test AND URIs differ in cluster/instance
      if (!/restore[-_]?test|test/i.test(targetDbName)) {
        throw new Error(
          `Restore drill refused: target database "${targetDbName}" matches non-test source DB.`
        );
      }
    }
  }

  return targetDbName;
}

async function restoreFromGpgMongodump({ inputPath, targetUri, passphrase, sourceDbName }) {
  const targetDbName = assertTestDatabaseUri(targetUri);
  const tmpArchive = path.join(os.tmpdir(), `mbkp-restore-${process.pid}-${Date.now()}.archive.gz`);
  try {
    execFileSync(
      'gpg',
      [
        '--batch',
        '--yes',
        '--pinentry-mode',
        'loopback',
        '--passphrase-fd',
        '0',
        '--decrypt',
        '--output',
        tmpArchive,
        inputPath,
      ],
      {
        input: `${passphrase}\n`,
        stdio: ['pipe', 'pipe', 'pipe'],
      }
    );

    const nsArgs = sourceDbName
      ? [`--nsFrom=${sourceDbName}.*`, `--nsTo=${targetDbName}.*`]
      : [];

    execFileSync(
      'mongorestore',
      ['--uri', targetUri, '--gzip', `--archive=${tmpArchive}`, '--drop', '--quiet', ...nsArgs],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } finally {
    if (fs.existsSync(tmpArchive)) {
      fs.rmSync(tmpArchive, { force: true });
    }
  }
}

async function readRestoredCounts(targetUri) {
  const targetDbName = extractDbNameFromUri(targetUri);
  const client = new MongoClient(targetUri);
  await client.connect();
  try {
    const db = targetDbName ? client.db(targetDbName) : client.db();
    const infos = await db.listCollections({}, { nameOnly: true }).toArray();
    const counts = {};
    let totalDocuments = 0;
    for (const col of infos) {
      if (!col.name || col.name.startsWith('system.')) continue;
      const cnt = await db.collection(col.name).countDocuments({});
      counts[col.name] = cnt;
      totalDocuments += cnt;
    }
    return { collections: counts, totalDocuments };
  } finally {
    await client.close().catch(() => {});
  }
}

/**
 * Executes a full encrypted backup restore drill against a dedicated test/restore-test database:
 * 1) Validates target URI safety & non-production identity
 * 2) Decrypts + restores archive (GPG+mongorestore or native AES-256-GCM EJSON)
 * 3) Verifies restored collection counts against manifest (if provided)
 * 4) Runs custody hash-chain verification (custody:verify equivalent)
 * 5) Runs consistency check (qa:consistency equivalent)
 * 6) Boots the Express app against the restored DB and runs read-only API supertest checks
 */
export async function runRestoreDrill({
  inputPath,
  manifestPath = null,
  targetUri,
  passphrase,
  protectedUris = [
    process.env.MONGODB_URI,
    process.env.MONGODB_URI_BACKUP,
    process.env.PRODUCTION_MONGODB_URI,
  ],
  runAppBootChecks = true,
} = {}) {
  const totalStart = Date.now();
  if (!inputPath) {
    throw new Error('--in <path-to-encrypted-backup> is required.');
  }
  const resolvedIn = path.resolve(inputPath);
  if (!fs.existsSync(resolvedIn)) {
    throw new Error(`Encrypted backup archive not found: ${resolvedIn}`);
  }
  if (!passphrase || String(passphrase).length < 12) {
    throw new Error('BACKUP_PASSPHRASE is required (minimum 12 characters).');
  }

  const targetDbName = assertSafeRestoreDrillTarget(targetUri, protectedUris);

  const autoManifest = manifestPath
    ? path.resolve(manifestPath)
    : fs.existsSync(`${resolvedIn}.manifest.json`)
      ? `${resolvedIn}.manifest.json`
      : null;
  const manifest = autoManifest ? JSON.parse(fs.readFileSync(autoManifest, 'utf8')) : null;

  if (manifest?.sha256) {
    const actualSha = sha256File(resolvedIn);
    if (actualSha !== manifest.sha256) {
      throw new Error(
        `Encrypted archive SHA-256 mismatch against manifest (expected ${manifest.sha256}, got ${actualSha}).`
      );
    }
  }

  const logStep = (msg) => {
    if (process.env.DEBUG_RESTORE_DRILL === '1') console.error(`[restore-drill] ${msg}`);
  };
  logStep(`target=${targetDbName}`);

  // 1) Decrypt & Restore
  logStep('step1: decrypt+restore start');
  const restoreStart = Date.now();
  const isGpgArchive = resolvedIn.endsWith('.gpg') || manifest?.engine === 'mongodump-gpg';
  if (isGpgArchive) {
    await restoreFromGpgMongodump({
      inputPath: resolvedIn,
      targetUri,
      passphrase,
      sourceDbName: manifest?.databaseName || null,
    });
  } else {
    await restoreEncryptedBackup({
      inputPath: resolvedIn,
      targetUri,
      passphrase,
      dropExisting: true,
    });
  }
  const restoreMs = Date.now() - restoreStart;
  logStep(`step1 done (${restoreMs}ms)`);

  // 2) Verify restored collection counts match manifest
  logStep('step2: counts start');
  const countsStart = Date.now();
  const actualStats = await readRestoredCounts(targetUri);
  const countMismatches = [];
  if (manifest?.collections) {
    for (const [col, expectedCount] of Object.entries(manifest.collections)) {
      const actualCount = actualStats.collections[col] ?? 0;
      if (actualCount !== expectedCount) {
        countMismatches.push({ collection: col, expectedCount, actualCount });
      }
    }
    if (countMismatches.length > 0) {
      throw new Error(
        `Manifest count verification failed: ${JSON.stringify(countMismatches)}`
      );
    }
  }
  const countCheckMs = Date.now() - countsStart;
  logStep(`step2 done (${countCheckMs}ms), connecting mongoose`);

  // Connect Mongoose to targetUri for custody, consistency & Express boot verification
  const prevUri = process.env.MONGODB_URI;
  const hadConnection = mongoose.connection.readyState === 1;
  const ownMongooseConnect =
    !hadConnection || normalizeUriIdentity(process.env.MONGODB_URI) !== normalizeUriIdentity(targetUri);

  if (ownMongooseConnect) {
    if (hadConnection) {
      await mongoose.disconnect().catch(() => {});
    }
    process.env.MONGODB_URI = targetUri;
    await mongoose.connect(targetUri);
    logStep('mongoose connected; running syncDatabaseCollections');
    await syncDatabaseCollections();
    logStep('syncDatabaseCollections done');
  }

  try {
    // 3) custody:verify across all hash chains
    logStep('step3: custody verify start');
    const custodyStart = Date.now();
    const medIds = await CustodyEvent.distinct('medicineId');
    let brokenChains = 0;
    for (const medId of medIds) {
      const verification = await verifyChain(medId);
      if (!verification.valid) {
        brokenChains += 1;
      }
    }
    const custodyVerifyMs = Date.now() - custodyStart;
    if (brokenChains > 0) {
      throw new Error(`Custody hash chain verification failed: ${brokenChains} broken chain(s).`);
    }

    // 4) qa:consistency check
    logStep('step4: consistency check start');
    const consistencyStart = Date.now();
    const consistency = await runConsistencyCheck({
      uri: targetUri,
      checkLocalUploads: false,
    });
    const consistencyMs = Date.now() - consistencyStart;
    if (!consistency.ok) {
      throw new Error(
        `Consistency check reported anomalies after restore: ${JSON.stringify(consistency.anomalies)}`
      );
    }

    // 5) App boot + read-only API supertest verification against restored DB
    logStep('step5: express boot + supertest start');
    const apiStart = Date.now();
    const apiChecks = [];
    if (runAppBootChecks) {
      const { default: app } = await import('../app.js');

      const healthRes = await request(app).get('/api/health');
      if (healthRes.status !== 200) {
        throw new Error(`Restored app GET /api/health returned ${healthRes.status}`);
      }
      apiChecks.push({ endpoint: '/api/health', status: healthRes.status });

      const readyRes = await request(app).get('/api/health/ready');
      if (readyRes.status !== 200) {
        throw new Error(`Restored app GET /api/health/ready returned ${readyRes.status}`);
      }
      apiChecks.push({ endpoint: '/api/health/ready', status: readyRes.status });

      const configRes = await request(app).get('/api/public/config');
      if (configRes.status !== 200) {
        throw new Error(`Restored app GET /api/public/config returned ${configRes.status}`);
      }
      apiChecks.push({ endpoint: '/api/public/config', status: configRes.status });

      const impactRes = await request(app).get('/api/public/impact');
      if (impactRes.status !== 200) {
        throw new Error(`Restored app GET /api/public/impact returned ${impactRes.status}`);
      }
      apiChecks.push({ endpoint: '/api/public/impact', status: impactRes.status });

      const statsRes = await request(app).get('/api/public/stats');
      if (statsRes.status !== 200) {
        throw new Error(`Restored app GET /api/public/stats returned ${statsRes.status}`);
      }
      apiChecks.push({ endpoint: '/api/public/stats', status: statsRes.status });

      const sampleMed = await Medicine.findOne({}).select('medicineId').lean();
      if (sampleMed?.medicineId) {
        const verifyRes = await request(app).get(
          `/api/public/verify/${encodeURIComponent(sampleMed.medicineId)}`
        );
        if (verifyRes.status !== 200 || verifyRes.body?.data?.chainValid === false) {
          throw new Error(
            `Restored app GET /api/public/verify/${sampleMed.medicineId} failed (${verifyRes.status})`
          );
        }
        apiChecks.push({
          endpoint: `/api/public/verify/${sampleMed.medicineId}`,
          status: verifyRes.status,
        });
      }
    }
    const apiCheckMs = Date.now() - apiStart;

    return {
      status: 'verified',
      targetDatabaseName: targetDbName,
      archiveBytes: fs.statSync(resolvedIn).size,
      totalDocumentsRestored: actualStats.totalDocuments,
      collectionCounts: actualStats.collections,
      manifestVerified: Boolean(manifest),
      custodyChainsChecked: medIds.length,
      brokenChains,
      consistencyOk: consistency.ok,
      apiChecks,
      timingsMs: {
        restoreMs,
        countCheckMs,
        custodyVerifyMs,
        consistencyMs,
        apiCheckMs,
        totalMs: Date.now() - totalStart,
      },
    };
  } finally {
    if (ownMongooseConnect) {
      await mongoose.disconnect().catch(() => {});
      if (prevUri !== undefined) {
        process.env.MONGODB_URI = prevUri;
      } else {
        delete process.env.MONGODB_URI;
      }
    }
  }
}

async function main() {
  const argv = process.argv;
  const inputPath = getArg('--in', argv) || process.env.BACKUP_FILE;
  const manifestPath = getArg('--manifest', argv) || process.env.BACKUP_MANIFEST;
  const targetUri =
    getArg('--uri', argv) || process.env.TEST_MONGODB_URI || process.env.TARGET_MONGODB_URI;
  const passphrase = process.env.BACKUP_PASSPHRASE;

  const summary = await runRestoreDrill({
    inputPath,
    manifestPath,
    targetUri,
    passphrase,
  });

  console.log(JSON.stringify(summary, null, 2));
}

const isEntrypoint =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isEntrypoint) {
  main()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Restore drill failed:', err.message);
      process.exit(1);
    });
}
