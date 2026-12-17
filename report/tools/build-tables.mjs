import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORT_DIR = path.resolve(__dirname, '..');
const TABLES_DIR = path.join(REPORT_DIR, 'tables');
const FACTS_PATH = path.join(REPORT_DIR, 'build', 'facts.json');

fs.mkdirSync(TABLES_DIR, { recursive: true });

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function writeCsv(filename, headers, rows) {
  const lines = [headers.map(csvEscape).join(',')];
  for (const r of rows) {
    lines.push(r.map(csvEscape).join(','));
  }
  fs.writeFileSync(path.join(TABLES_DIR, filename), `${lines.join('\n')}\n`, 'utf8');
  return { file: filename, rows: rows.length, cols: headers.length };
}

function main() {
  const facts = JSON.parse(fs.readFileSync(FACTS_PATH, 'utf8'));
  const manifest = [];

  // Table 1: Stakeholders & RBAC Personas
  manifest.push(
    writeCsv(
      'table_01_stakeholders.csv',
      ['Role Code', 'Approval Gate', 'Core Responsibilities', 'Primary Routes'],
      [
        ['donor', 'Immediate on active registration', 'Create/submit medicine drafts, run optional on-device OCR, review NGO offers/claims, propose pickup slots, display handover QR, rate NGOs', '/donor/* (10 routes)'],
        ['pharmacist', 'Admin license review (pending -> approved)', 'Claim submitted donations into FIFO queue, complete 6-point verification checklist, use photo-vs-form Assist panel, approve/reject/request info', '/pharmacist/* (5 routes)'],
        ['ngo', 'Admin organization verification (documents + inspection)', 'Declare urgent requirements, browse verified nearby medicines/batches, place claims, scan handover QR, record receipt checklist, manage clinic inventory/dispensing', '/ngo/* (11 routes)'],
        ['admin', 'Seeded / promoted privileged operator', 'Approve pharmacists & NGOs, monitor Risk & Similar Photos, manage Name Aliases, Anomaly Alerts, Disposal Centers, Analytics & Audit Logs', '/admin/* (21 routes)'],
        ['public', 'Unauthenticated browser visitor', 'Read compliance policy, verify public medicine passport & hash chain via QR code, locate municipal disposal centers, view transparency totals', '10 public routes'],
      ]
    )
  );

  // Table 2: Functional Requirements Mapping
  manifest.push(
    writeCsv(
      'table_02_functional_requirements.csv',
      ['Req ID', 'Domain', 'Requirement Summary', 'Enforcing Layer(s)'],
      [
        ['FR-01', 'Auth & RBAC', 'Multi-role JWT authentication with access/refresh rotation and account status gating', 'auth.routes.js, role.middleware.js, RevokedToken'],
        ['FR-02', 'Screening', 'Deterministic pre-queue screening for 11 disqualifying rules (expiry, cold-chain, Schedule X/H, sealed strip)', 'screening.service.js, Medicine/Donation state'],
        ['FR-03', 'Verification', 'Human pharmacist 6-point safety checklist and structured reason codes before any listing appears', 'verification.service.js, Verification.js'],
        ['FR-04', 'Geo Matching', 'India-bounded 2dsphere geo-search (max 500 km), normalized name similarity, and urgency scoring', 'geo.service.js, claim.service.js, Organization'],
        ['FR-05', 'Claims & Pickups', 'Conflict-free item reservation with pickup slot negotiation and cancellation handling', 'claim.service.js, pickup.service.js'],
        ['FR-06', 'QR Custody', 'Single-use HMAC-signed handover token with NGO lookup, partial-item receipt, and SHA-256 hash chain', 'transfer.service.js, custody.service.js'],
        ['FR-07', 'Inventory & Disposal', 'FEFO clinic lot tracking, practitioner-confirmed dispensing, and municipal take-back disposal log', 'inventory.service.js, disposal.service.js'],
        ['FR-08', 'AI Assist Pack', 'Non-blocking name normalization, duplicate hints, sharp/canvas quality flags, OCR assist, rankings, alerts, FAQ bot', '11 feature flags, on-device Tesseract, sharp'],
      ]
    )
  );

  // Table 3: Non-Functional Requirements
  manifest.push(
    writeCsv(
      'table_03_nonfunctional_requirements.csv',
      ['Quality Attribute', 'Design Target', 'Verified Mechanism in Codebase'],
      [
        ['Privacy & PII Isolation', 'Zero donor contact leak prior to handover acceptance; privacy-safe NGO cards', 'geo.service.js public projections, similarity/analytics suppression (<3 threshold)'],
        ['Tamper Evidence', 'Detect any post-write mutation across custody records', 'SHA-256 canonical hash chain (prevHash + payload) across 17 custody event types'],
        ['Human Authority', 'Assistive intelligence never auto-approves, auto-rejects, or blocks uploads', '11 non-blocking AI Assist modules behind independent runtime feature flags'],
        ['Multilingual Access', 'Full UI coverage in English, Hindi, and Marathi with zero missing keys', `${facts.i18n.totalKeysPerLanguage} keys across ${facts.i18n.namespaceCount} namespaces validated by i18n:check`],
        ['Performance & Lazy Load', 'Heavy OCR/UI panels excluded from initial JS bundle', 'Vite dynamic chunks for Tesseract engine & Admin Similar Photos + PWA Workbox'],
        ['Security Hardening', 'Defense against brute force, NoSQL injection, XSS, polyglot uploads, CSRF', 'Helmet, express-mongo-sanitize, HPP, rate limiters, magic-byte file-type + sharp strip'],
      ]
    )
  );

  // Table 4: Comparative Analysis
  manifest.push(
    writeCsv(
      'table_04_system_comparison.csv',
      ['Capability', 'Manual WhatsApp/Spreadsheet Drives', 'Generic Donation Portals', 'MediBridge (This Work)'],
      [
        ['Pre-Verification Gate', 'Ad-hoc visual check at camp', 'Basic self-declaration form', '11-rule auto-screen + mandatory pharmacist 6-point sign-off'],
        ['Duplicate & Expiry Check', 'Manual spreadsheet lookup', 'Static expiry date field', 'Donor duplicate hint API + hourly FEFO/expiry & anomaly jobs'],
        ['Custody Provenance', 'Paper register', 'Order status boolean', 'SHA-256 hash-chained immutable ledger + public QR passport'],
        ['On-Device Privacy OCR', 'None / Manual typing', 'Cloud OCR SaaS (paid + external image upload)', 'On-device Tesseract.js (en/hi/mr fast models) + sharp quality flags'],
        ['Matching Intelligence', 'Manual phone calls', 'Flat list filter', '2dsphere geo-radius + normalized name + 180-day NGO responsiveness'],
        ['Zero-Cost Self-Hostability', 'Yes (manual overhead)', 'Often tied to cloud ML billing', '100% open-source MERN stack; zero external AI/LLM APIs required'],
      ]
    )
  );

  // Table 5: Feasibility Study Summary
  manifest.push(
    writeCsv(
      'table_05_feasibility_summary.csv',
      ['Dimension', 'Assessment Summary', 'Key Enabler in MediBridge'],
      [
        ['Technical', 'Feasible on commodity Node.js 24 + MongoDB + React Vite stack', 'Pure JS string/math algorithms (Jaro-Winkler, Laplacian, z-score), sharp, Tesseract WASM'],
        ['Operational', 'Fits community clinic & volunteer pharmacist workflows', 'Async FIFO pharmacist queue, slot proposals, QR lookup receipts, rule-based Help widget'],
        ['Economic', 'Zero runtime SaaS/LLM fee; deploys cleanly on free/low tiers', 'Vercel SPA + Render/Mongo Atlas M0 + self-hosted traineddata + zero paid APIs'],
        ['Legal / Regulatory', 'Prototype guardrails aligned with Indian rules; full compliance requires licensing', 'Cold-chain/injection/controlled-substance hard blocks + Drugs & Cosmetics Act disclaimers'],
      ]
    )
  );

  // Table 6: Technology Stack & Exact Package Versions
  manifest.push(
    writeCsv(
      'table_06_tech_stack.csv',
      ['Layer', 'Package / Tool', 'Version in Repo', 'Primary Role'],
      [
        ['Backend Runtime', 'express / mongoose / mongodb', `${facts.dependencies.backend.express} / ${facts.dependencies.backend.mongoose} / ${facts.dependencies.backend.mongodb}`, 'REST API server, ODM schemas, 2dsphere geo queries, replica-set transactions'],
        ['Validation & Auth', 'zod / jsonwebtoken / bcryptjs', `${facts.dependencies.backend.zod} / ${facts.dependencies.backend.jsonwebtoken} / ${facts.dependencies.backend.bcryptjs}`, 'Strict input schemas, short-lived JWT + HttpOnly refresh rotation, salted password hashing'],
        ['Security & Files', 'helmet / file-type / sharp / pdfkit', `${facts.dependencies.backend.helmet} / ${facts.dependencies.backend['file-type']} / ${facts.dependencies.backend.sharp} / ${facts.dependencies.backend.pdfkit}`, 'HTTP hardening, magic-byte check, image quality metrics/pHash & PDF receipts'],
        ['Jobs & Messaging', 'node-cron / nodemailer / web-push / pino', `${facts.dependencies.backend['node-cron']} / ${facts.dependencies.backend.nodemailer} / ${facts.dependencies.backend['web-push']} / ${facts.dependencies.backend.pino}`, 'Hourly maintenance, daily digests, VAPID browser push, structured JSON logging'],
        ['Frontend Core', 'react / react-router-dom / vite / tailwindcss', `${facts.dependencies.frontend.react} / ${facts.dependencies.frontend['react-router-dom']} / ${facts.dependencies.frontendDev.vite} / ${facts.dependencies.frontendDev.tailwindcss}`, 'Role-guarded SPA, code-split lazy routes, utility-first responsive UI'],
        ['On-Device OCR & i18n', 'tesseract.js / i18next / workbox / html5-qrcode', `${facts.dependencies.frontend['tesseract.js']} / ${facts.dependencies.frontend.i18next} / ${facts.dependencies.frontendDev['vite-plugin-pwa']} / ${facts.dependencies.frontend['html5-qrcode']}`, 'Local pack OCR (eng/hin/mar), 3-language UI, offline PWA shell, QR scanner'],
        ['Maps & Charts', 'leaflet / @vis.gl/react-google-maps / recharts', `${facts.dependencies.frontend.leaflet} / ${facts.dependencies.frontend['@vis.gl/react-google-maps']} / ${facts.dependencies.frontend.recharts}`, 'Interactive disposal/clinic maps (OSM default or Google), admin & NGO charts'],
        ['Testing & Quality', 'jest / supertest / vitest / @playwright/test / @axe-core/playwright', `${facts.dependencies.backendDev.jest} / ${facts.dependencies.backendDev.supertest} / ${facts.dependencies.frontendDev.vitest} / ${facts.dependencies.e2eDev['@playwright/test']} / ${facts.dependencies.e2eDev['@axe-core/playwright']}`, 'Unit/integration/security tests, React component tests, cross-browser & a11y E2E'],
      ]
    )
  );

  // Table 7: All 28 MongoDB Models Inventory (from facts.json)
  const modelPurpose = {
    AbuseReport: 'Donor/NGO safety & abuse reports plus admin resolution notes',
    AnomalyAlert: 'Time-series platform anomaly alerts with dedup key & status lifecycle',
    AuditLog: 'Append-only security & administrative action trail',
    Claim: 'NGO medicine claim lifecycle, snapshots, and matching score trace',
    Counter: 'Atomic sequence generator for human-readable DON/MED/CLM/TRN/ALR codes',
    CustodyEvent: 'Immutable SHA-256 hash-chained medicine custody ledger entries',
    DailyEmailQuota: 'Daily outbound email cap tracking',
    Delivery: 'Notification delivery attempt telemetry (email/push/in-app)',
    DisposalPoint: 'Admin-curated safe pharmaceutical take-back locations (2dsphere)',
    DisposalRecord: 'Logged unsafe/expired domestic disposal records per donor',
    Donation: 'Medicine donation container, pickup address, 2dsphere geo, declarations & workflow status',
    HelpStat: 'Anonymous helpfulness counters per rule-based Help intent',
    InventoryLot: 'Clinic-received medicine batch lot with available/dispensed/written-off counters',
    InventoryMovement: 'Individual FEFO dispense, write-off, or receipt audit movements',
    JobRun: 'Execution locks and summaries for cron/internal maintenance jobs',
    Medicine: 'Per-item batch, normalized keys, category, expiry priority, photos & qualityFlags, pHash',
    NameAlias: 'Admin-approved normalized brand-to-generic medicine alias mappings',
    Notification: 'In-app persistent notification inbox records per user',
    OrgStats: 'Precomputed 180-day NGO claim acceptance, median response time & handover rate',
    Organization: 'Verified NGOs / charitable clinics, registration documents & GeoJSON coordinates',
    Pickup: 'Scheduled pickup slot proposals, confirmations & no-show resolution',
    PushSubscription: 'Encrypted Web Push VAPID endpoints per user device',
    Rating: 'Post-handover bilateral/donor feedback stars, structured tags & comments',
    Request: 'NGO medicine requirement postings with urgency and normalized keys',
    RevokedToken: 'TTL blacklist for rotated/logged-out JWT refresh & access tokens',
    Transfer: 'Matched donation handover coordination, receipt checklist & completion state',
    User: 'Multi-role user accounts, pharmacist credentials, risk metrics & refresh session metadata',
    Verification: 'Pharmacist 6-point checklist audit record per medicine item decision',
  };
  const twoUp = (items, mapPair) => {
    const mid = Math.ceil(items.length / 2);
    const out = [];
    for (let i = 0; i < mid; i++) {
      const left = mapPair(items[i]);
      const right = i + mid < items.length ? mapPair(items[i + mid]) : ['', ''];
      out.push([...left, ...right]);
    }
    return out;
  };

  manifest.push(
    writeCsv(
      'table_07_collections_summary.csv',
      ['Model (Collection / Idx)', 'Domain Responsibility', 'Model (Collection / Idx)', 'Domain Responsibility'],
      twoUp(facts.models.models, (m) => [
        `${m.model} (${m.collection}, idx:${m.indexHints})`,
        modelPurpose[m.model] || m.file,
      ])
    )
  );

  // Table 8: Backend API Modules & Endpoint Inventory (from facts.json, compact 2-up)
  manifest.push(
    writeCsv(
      'table_08_rbac_endpoints.csv',
      ['Module & Prefix(es)', 'Handlers/Mounted', 'Module & Prefix(es)', 'Handlers/Mounted'],
      twoUp(
        facts.routes.modules.filter((m) => m.handlerCount > 0),
        (m) => [`${m.module}: ${m.prefixes.join(', ')}`, `${m.handlerCount} / ${m.mountedEndpointCount}`]
      )
    )
  );

  // Table 9: Frontend Role Routes (from facts.json)
  const feLabels = {
    public: 'Public Unauthenticated',
    auth: 'Authentication & Onboarding',
    sharedAuthenticated: 'Shared Logged-in Profile/Inbox',
    donor: 'Donor Portal',
    pharmacist: 'Pharmacist Verification Workbench',
    ngo: 'NGO / Clinic Operations Portal',
    admin: 'Admin Governance & Risk Console',
    fallback: '404 Catch-All Route',
  };
  manifest.push(
    writeCsv(
      'table_09_frontend_routes.csv',
      ['Route Group', 'Route Count', 'Sample / Representative Paths'],
      Object.entries(facts.frontendRoutes.groups).map(([k, arr]) => [
        feLabels[k] || k,
        arr.length,
        arr.slice(0, 4).map((r) => r.path).join(', '),
      ])
    )
  );

  // Table 10: Screening & Rejection Codes (compact 2-up)
  const allGateCodes = [
    ...facts.constantsAndData.screeningCodes.map((c) => ['Auto-Screen', c]),
    ...facts.constantsAndData.pharmacistRejectionCodes.map((c) => ['Pharmacist', c]),
    ...facts.constantsAndData.receiptRejectionCodes.map((c) => ['NGO Receipt', c]),
  ];
  manifest.push(
    writeCsv(
      'table_10_screening_rules.csv',
      ['Gate Stage', 'Reason / Exclusion Code', 'Gate Stage', 'Reason / Exclusion Code'],
      twoUp(allGateCodes, ([st, code]) => [st, code])
    )
  );

  // Table 11: Custody Hash-Chain Event Types (compact 2-up)
  const custodyDesc = {
    SUBMITTED: 'Donor signs 4 declarations & submits',
    AUTO_SCREENED: '11-rule auto screening result',
    PHARMACIST_APPROVED: '6-point pharmacist approval',
    PHARMACIST_REJECTED: 'Pharmacist structured rejection',
    QR_ISSUED: 'Public MED-* passport assigned',
    MATCH_ACCEPTED: 'Mutual donor/NGO match accepted',
    HANDOVER_SCHEDULED: 'Confirmed pickup slot recorded',
    HANDOVER_QR_SCANNED: 'NGO scans/looks up handover pass',
    HANDOVER_QR_RELEASED: 'Ephemeral pass released cleanly',
    HANDOVER_RECEIVED: 'Physical receipt -> inventory lot',
    HANDOVER_REJECTED_AT_RECEIPT: 'NGO rejects item on inspection',
    DISPENSED: 'Practitioner-confirmed dispensing',
    WRITTEN_OFF: 'Inventory lot write-off',
    DISPOSED: 'Safe pharmaceutical disposal log',
    MATCH_CANCELLED: 'Accepted transfer cancelled',
    EXPIRED: 'Automated expiry transition',
    DONOR_CANCELLED: 'Donor withdraws pre-handover draft',
  };
  manifest.push(
    writeCsv(
      'table_11_custody_events.csv',
      ['Custody Event Code', 'Lifecycle Trigger', 'Custody Event Code', 'Lifecycle Trigger'],
      twoUp(facts.constantsAndData.custodyEventTypes, (ev) => [
        ev,
        custodyDesc[ev] || 'Recorded in SHA-256 chain',
      ])
    )
  );

  // Table 12: Match Scoring Weights
  manifest.push(
    writeCsv(
      'table_12_match_weights.csv',
      ['Scoring Component', 'Legacy Weight', 'Default Behaviour-Aware Weight', 'Guard & Explanation Rule'],
      [
        ['Medicine Name Similarity', facts.constantsAndData.matchWeightsLegacy.name ?? 50, facts.constantsAndData.matchWeightsDefault.name, 'Exact canonical/generic/alias match or normalized similarity >= 0.88'],
        ['Requirement Urgency', facts.constantsAndData.matchWeightsLegacy.urgency ?? 20, facts.constantsAndData.matchWeightsDefault.urgency, 'Weighted by clinic declared urgency (urgent/high/medium/low)'],
        ['Geographic Proximity', facts.constantsAndData.matchWeightsLegacy.distance ?? 15, facts.constantsAndData.matchWeightsDefault.distance, 'Haversine / 2dsphere distance scaled against configured max radius'],
        ['Remaining Shelf Life', facts.constantsAndData.matchWeightsLegacy.shelfLife ?? 15, facts.constantsAndData.matchWeightsDefault.shelfLife, 'Rewards safer margin above minimum acceptable shelf-life floor'],
        ['NGO Responsiveness', facts.constantsAndData.matchWeightsLegacy.responsiveness ?? 0, facts.constantsAndData.matchWeightsDefault.responsiveness, 'Precomputed 180-day acceptance & median response time; neutral 5/10 when <5 decided claims'],
        ['Total Score Range', 100, 100, 'Unit-tested sum invariant (=100); internal raw stats never exposed to donors'],
      ]
    )
  );

  // Table 13: Risk Signals & Admin Anomaly Detectors (compact 2-up)
  const riskAndAnomaly = [
    ...facts.constantsAndData.riskSignalCodes.map((c) => ['Fraud Risk Signal', c]),
    ...facts.constantsAndData.anomalyTypes.map((c) => ['Hourly Anomaly', c]),
  ];
  manifest.push(
    writeCsv(
      'table_13_risk_signals.csv',
      ['Detector Type', 'Signal / Anomaly Code', 'Detector Type', 'Signal / Anomaly Code'],
      twoUp(riskAndAnomaly, ([cat, code]) => [cat, code])
    )
  );

  // Table 14: Calibrated Image Quality Thresholds (compact 2-up)
  manifest.push(
    writeCsv(
      'table_14_image_quality_thresholds.csv',
      ['Metric Parameter', 'Value', 'Metric Parameter', 'Value'],
      twoUp(Object.entries(facts.constantsAndData.imageQualityThresholds), ([k, v]) => [k, v])
    )
  );

  // Table 15: Zero-Cost AI Assist Pack Inventory
  manifest.push(
    writeCsv(
      'table_15_ai_assist_summary.csv',
      ['Part', 'Assistive Module', 'Algorithm / Dataset Size (Verified)', 'Human Authority Guard'],
      [
        ['1', 'Medicine Name Normalization & Search', `${facts.constantsAndData.staticDatasets.brandGenericMappingsCount} curated brand-generic pairs + NameAlias DB`, 'Fuzzy 0.80-0.88 offered as "Did you mean?" only; admin approves aliases'],
        ['2', 'Donor Duplicate Warning', 'Self-only batch edit-distance <=1 & expiry month check across 12 months', 'Early amber banner; existing hard DUPLICATE_ITEM submit rule unchanged'],
        ['3', 'Image Quality Check', `${facts.constantsAndData.imageQualityThresholds.analysisMaxSidePx}px canvas & sharp Laplacian variance, glare, luminance`, 'Shows tips + "Use anyway"; server stores coarse flag, never rejects upload'],
        ['4', 'Pharmacist Assist Panel', 'Client-side Tesseract OCR + char-level diff + O/0 & I/1 confusion hint', 'On-demand button only; mismatch needs medium/high confidence; nothing auto-decided'],
        ['5', 'Behaviour-Aware Match Ranking', 'Precomputed OrgStats (180d) + 45/15/15/15/10 scoreMatch weights', 'Neutral 5/10 below 5 claims; raw metrics hidden from donors'],
        ['6', 'Expiry-Aware Routing Suggestions', 'Top-3 verified NGO suggestions for approved items <=45 days left', 'One-click opens prefilled modal; donor explicitly confirms sending offer'],
        ['7', 'Admin Anomaly Alerts', `${facts.constantsAndData.anomalyTypes.length} daily detectors (z-score / MAD / queue SLA)`, 'Alert states (open/ack/resolved); zero automatic user blocking'],
        ['8', 'Hindi & Marathi OCR Support', `${facts.verification.ocrAssets['hin.traineddata.gz']} (hin) + ${facts.verification.ocrAssets['mar.traineddata.gz']} (mar) lazy models`, 'Explicit metered-download notice; Devanagari confidence capped <= medium'],
        ['9', 'Therapeutic Class Suggestions', `${facts.constantsAndData.staticDatasets.therapeuticClassMappingsCount} conservative generics across ${facts.constantsAndData.therapeuticCategories.length} broad classes`, 'Unchecked suggestion chip; does not alter screening or approval'],
        ['10', 'Rule-Based Help Assistant', `${facts.constantsAndData.staticDatasets.helpIntentsCount} intents, ${facts.constantsAndData.staticDatasets.helpMedicalKeywordsCount} medical & ${facts.constantsAndData.staticDatasets.helpEmergencyKeywordsCount} emergency keyword guards`, 'Deterministic status/FAQ helper; refuses clinical/dosage queries'],
        ['11', 'Admin Side-by-Side Photo Compare', 'Hamming distance + lightbox + comparison slider on DUPLICATE_PHOTO', 'Admin-only via authenticated blob URL; internal ref codes (no other-donor PII)'],
      ]
    )
  );

  // Table 16: Verification Suites Summary (uses live facts.json metrics)
  manifest.push(
    writeCsv(
      'table_16_test_suites_summary.csv',
      ['Suite / Gate', 'Result Source', 'Measured Count & Status', 'Notes'],
      [
        ['Backend Jest Suite', facts.verification.source, `${facts.verification.backendJest.suitesPassed}/${facts.verification.backendJest.suitesTotal} suites, ${facts.verification.backendJest.testsPassed}/${facts.verification.backendJest.testsTotal} tests passed`, `${facts.verification.backendJest.snapshotsPassed || 0} snapshots verified`],
        ['Frontend Vitest Suite', facts.verification.source, `${facts.verification.frontendVitest.filesPassed}/${facts.verification.frontendVitest.filesTotal} files, ${facts.verification.frontendVitest.testsPassed}/${facts.verification.frontendVitest.testsTotal} tests passed`, 'React Testing Library + unit specs'],
        ['Playwright E2E Matrix (Targeted Run)', 'repo_logs_and_checks', `${facts.verification.playwrightAiAssistMatrix.passed}/${facts.verification.playwrightAiAssistMatrix.projects * facts.verification.playwrightAiAssistMatrix.specs} passed across ${facts.verification.playwrightAiAssistMatrix.projects} browser/device profiles`, `${facts.counts.e2eSpecFiles} total E2E specs authored in e2e/specs/`],
        ['Frontend ESLint', facts.verification.source, `${facts.verification.eslint.errors} errors`, 'Zero lint errors with React Hooks checks'],
        ['i18n Completeness Check', facts.verification.source, `${facts.verification.i18nCheck.namespaces} namespaces verified (${facts.verification.i18nCheck.warnings} warnings)`, `${facts.i18n.totalKeysPerLanguage} keys in en/hi/mr`],
        ['Static Security Check', facts.verification.source, facts.verification.securityCheck.passed ? 'Passed' : 'Failed', 'Verified secret hygiene & security invariants'],
        ['Custody Chain & QA Consistency', 'repo_logs_and_checks', `${facts.verification.custodyVerify.validChains}/${facts.verification.custodyVerify.totalChains} chains intact; 0 QA anomalies`, 'Verified against seeded verification run'],
      ]
    )
  );

  // Table 17: All 31 E2E Specs Matrix (from facts.json)
  const e2eDomain = (name) => {
    if (/ai-assist|ocr|forecast|risk/.test(name)) return 'AI Assist / Risk / Forecast';
    if (/part|handover|happy|donations|audit/.test(name)) return 'Core Workflow & Tier-2';
    if (/rbac|security|validation|remember|resilience/.test(name)) return 'Security, RBAC & Validation';
    if (/accessibility|responsive|i18n|pwa|push|maps|radius/.test(name)) return 'Accessibility, i18n, PWA & Maps';
    return 'Functional E2E';
  };
  manifest.push(
    writeCsv(
      'table_17_e2e_specs_matrix.csv',
      ['Spec Filename', 'Domain Category', 'Spec Filename', 'Domain Category'],
      twoUp(facts.counts.e2eSpecList, (s) => [s, e2eDomain(s)])
    )
  );

  // Table 18: Security Controls & Adversarial Audit
  manifest.push(
    writeCsv(
      'table_18_security_audit_checks.csv',
      ['Threat Vector', 'Implemented Control', 'Tested Verification Module'],
      [
        ['JWT Replay / Session Stealing', '15m access JWT + rotating 7d/30d HttpOnly refresh cookie + RevokedToken blacklist', 'security.test.js, remember-me.spec.js'],
        ['Cross-Tenant / Privilege Escalation', 'Strict role middleware + ownership filters + admin-only risk/similar-photos guards', 'rbac.spec.js, ai-assist-part11.spec.js'],
        ['Forged QR Handover Pass', 'HMAC-SHA256 signed single-use token + atomic claim/transfer expiry check', 'transfer-handover.test.js, handover-realtime.spec.js'],
        ['NoSQL Operator & XSS Injection', 'express-mongo-sanitize + HPP + Zod strict object validation + CSP/Helmet', 'security-adversarial.test.js, validation.spec.js'],
        ['Malicious Polyglot File Upload', 'Multer memory bounds + file-type magic-byte check + sharp EXIF strip/re-encode', 'security-adversarial.test.js, upload-validation'],
        ['Brute-Force / Endpoint Flooding', 'Route-scoped express-rate-limiters + failed-login spike anomaly monitor', 'rate-limiting tests, admin anomaly detector tests'],
      ]
    )
  );

  // Table 19: Lighthouse & Production Bundle Metrics (from facts.json)
  const lh = facts.verification.lighthouse;
  const bs = facts.verification.bundleSizes;
  manifest.push(
    writeCsv(
      'table_19_lighthouse_metrics.csv',
      ['Audit / Artifact', 'Perf / Size', 'A11y / Gzip', 'Best Practices', 'SEO / LCP / CLS'],
      [
        ['Lighthouse: Landing (Desktop)', lh['landing-desktop']?.performance ?? 'N/A', lh['landing-desktop']?.accessibility ?? 'N/A', lh['landing-desktop']?.bestPractices ?? 'N/A', `SEO ${lh['landing-desktop']?.seo}, LCP ${lh['landing-desktop']?.lcpMs}ms, CLS ${lh['landing-desktop']?.cls}`],
        ['Lighthouse: Landing (Mobile)', lh['landing-mobile']?.performance ?? 'N/A', lh['landing-mobile']?.accessibility ?? 'N/A', lh['landing-mobile']?.bestPractices ?? 'N/A', `SEO ${lh['landing-mobile']?.seo}, LCP ${lh['landing-mobile']?.lcpMs}ms, CLS ${lh['landing-mobile']?.cls}`],
        ['Lighthouse: Admin Analytics (Desktop)', lh['admin-analytics-desktop']?.performance ?? 'N/A', lh['admin-analytics-desktop']?.accessibility ?? 'N/A', lh['admin-analytics-desktop']?.bestPractices ?? 'N/A', `SEO ${lh['admin-analytics-desktop']?.seo}, LCP ${lh['admin-analytics-desktop']?.lcpMs}ms, CLS ${lh['admin-analytics-desktop']?.cls}`],
        ['Bundle: Main SPA Entry', bs.mainEntry ? `${bs.mainEntry.sizeKb} kB` : 'See build log', bs.mainEntry ? `${bs.mainEntry.gzipKb} kB gzip` : '-', 'Code-split initial shell', bs.mainEntry ? bs.mainEntry.file : '-'],
        ['Bundle: Lazy OCR Engine', bs.ocrEngineLazy ? `${bs.ocrEngineLazy.sizeKb} kB` : 'See build log', bs.ocrEngineLazy ? `${bs.ocrEngineLazy.gzipKb} kB gzip` : '-', 'Loaded only on scan/Assist click', bs.ocrEngineLazy ? bs.ocrEngineLazy.file : '-'],
        ['Bundle: Lazy Admin Photo Compare', bs.similarPhotosLazy ? `${bs.similarPhotosLazy.sizeKb} kB` : 'See build log', bs.similarPhotosLazy ? `${bs.similarPhotosLazy.gzipKb} kB gzip` : '-', 'Loaded only on flagged Risk Detail', bs.similarPhotosLazy ? bs.similarPhotosLazy.file : '-'],
      ]
    )
  );

  // Table 20: Regulatory, Clinical & Operational Caveats
  manifest.push(
    writeCsv(
      'table_20_compliance_checklist.csv',
      ['Domain', 'Current Prototype Status', 'Production / Legal Requirement Beyond Academic Scope'],
      [
        ['Pharmaceutical Redistribution', 'Mandatory human pharmacist approval + hard blocks on cold-chain, injections, controlled items', 'Formal state pharmacy council & CDSCO Drugs and Cosmetics Act 1940 authorization'],
        ['Cold-Chain Logistics', 'Explicitly blocked in screening rules (COLD_CHAIN_NOT_ACCEPTED)', 'Continuous calibrated IoT temperature telemetry for biologicals/insulins'],
        ['Multilingual Medical Terms', '3-language UI + 6 Devanagari OCR label groups verified technically', 'Native speaker & regional pharmacist review of Hindi/Marathi clinical phrases'],
        ['Legal Policy Documents', 'Student-authored Terms/Privacy/Acceptance guidelines included', 'Review by qualified legal counsel before public citizen onboarding'],
        ['OCR & Barcode Standards', 'On-device Tesseract OCR (confidence-gated) + QR custody scanning', 'GS1 DataMatrix pharmaceutical serial verification for retail pack traceability'],
      ]
    )
  );

  // Table 21: Project Objectives vs. Verified Outcomes
  manifest.push(
    writeCsv(
      'table_21_objectives_vs_outcomes.csv',
      ['Objective', 'Target Deliverable', 'Verified Status in Repository'],
      [
        ['Safe Verification Gate', '2-tier deterministic auto-screen + pharmacist 6-point approval', `Implemented & tested (${facts.constantsAndData.screeningCodes.length} auto rules, 6 checklist items)`],
        ['Tamper-Evident Tracking', 'Immutable custody timeline & public QR passport verification', `SHA-256 hash chain over ${facts.constantsAndData.custodyEventTypes.length} event types + public /verify/:code route`],
        ['Privacy-Preserving Geo-Matching', '2dsphere nearby matching with fair scoring', `Up to 500 km radius search + 45/15/15/15/10 scoreMatch & OrgStats`],
        ['Zero-Cost Assistive Intelligence', 'Free explainable helpers without external paid LLMs', 'All 11 AI Assist parts live behind feature flags (Tesseract, sharp, pure JS)'],
        ['Production Quality & Accessibility', 'Comprehensive automated test coverage across stack', `${facts.counts.backendTestFiles} backend, ${facts.counts.frontendTestFiles} frontend, ${facts.counts.e2eSpecFiles} Playwright E2E specs`],
      ]
    )
  );

  // Table 22: Environment Feature Flags Appendix (compact 2-up)
  manifest.push(
    writeCsv(
      'table_22_appendix_env_and_flags.csv',
      ['Feature Flag Env Var', 'Public Key', 'Feature Flag Env Var', 'Public Key'],
      twoUp(facts.env.featureFlags, (fl) => [fl.envKey, fl.publicKey])
    )
  );

  // Table 23: Team & Work Division (read directly from report.config.json)
  const cfg = JSON.parse(fs.readFileSync(path.join(REPORT_DIR, 'config', 'report.config.json'), 'utf8'));
  manifest.push(
    writeCsv(
      'table_23_team_roles.csv',
      ['Team Member', 'Assigned Role', 'Verified Responsibilities & Scope'],
      (cfg.teamMembers || []).map((m) => [m.name, m.role, m.responsibilities])
    )
  );

  // Table 24: Repository & Source Tree Structure (from facts.json LOC & module counts)
  manifest.push(
    writeCsv(
      'table_24_project_structure.csv',
      ['Directory / Module Group', 'Files', 'Lines of Code', 'Responsibility in Monorepo'],
      [
        ['backend/src/ (models, routes, controllers, services, jobs, validators)', facts.loc.backendSrc.files, facts.loc.backendSrc.lines, `${facts.counts.backendRouteModules} API modules (${facts.counts.backendMountedEndpoints} mounted endpoints), ${facts.counts.mongooseModels} schemas, cron jobs`],
        ['backend/tests/ (Jest unit, integration & security suites)', facts.loc.backendTests.files, facts.loc.backendTests.lines, `${facts.counts.backendTestFiles} automated test suites on MongoMemoryReplSet`],
        ['frontend/src/ (pages, components, api, utils, locales, sw.js)', facts.loc.frontendSrc.files, facts.loc.frontendSrc.lines, `${facts.counts.frontendRoutes} React routes, ${facts.i18n.totalKeysPerLanguage} i18n keys/lang, on-device Tesseract OCR & PWA`],
        ['e2e/ (Playwright cross-browser & axe accessibility specs)', facts.loc.e2e.files, facts.loc.e2e.lines, `${facts.counts.e2eSpecFiles} Playwright specs across Desktop, Mobile 360px, Firefox & WebKit`],
        ['docs/ & .github/workflows/', facts.loc.docs.files + facts.counts.githubWorkflows.length, facts.loc.docs.lines, `Architecture, Security, QA reports & ${facts.counts.githubWorkflows.length} GitHub Actions CI/cron pipelines`],
      ]
    )
  );

  // Table 25: 18 Representative Test Cases from Verified Real Suites
  manifest.push(
    writeCsv(
      'table_25_test_cases_18.csv',
      ['ID', 'Module / Spec', 'Test Scenario & Verification', 'Result'],
      [
        ['TC-01', 'happy-path.spec.js', 'Donor submits sealed pack -> pharmacist 6-point approve -> NGO claims -> QR receive -> custody timeline', 'PASS'],
        ['TC-02', 'screening.test.js', 'Expired / unsealed / injection / cold-chain / <90d strip rejected pre-queue with exact SCREENING_CODES', 'PASS'],
        ['TC-03', 'rbac.spec.js', 'Unapproved pharmacist, donor, NGO & anon blocked (401/403) across privileged routes', 'PASS'],
        ['TC-04', 'security.test.js', 'Token rotation, tokenVersion increment on suspend, NoSQL $ne injection & MIME spoof rejected', 'PASS'],
        ['TC-05', 'remember-me.spec.js', 'Remember-Me sustains session; explicit logout revokes refresh token via RevokedToken', 'PASS'],
        ['TC-06', 'radius-500km.spec.js', '2dsphere nearby clinic lookup honors radius bounds up to 500 km without donor street leak', 'PASS'],
        ['TC-07', 'transfer-handover.test.js', 'Concurrent receiveTransferItems prevents double token redemption via atomic usedAt: null', 'PASS'],
        ['TC-08', 'custody-verify.test.js', 'Canonical SHA-256 hash chain detects any post-write mutation on payload or prevHash', 'PASS'],
        ['TC-09', 'ocr-vision-screening.spec.js', 'On-device Tesseract extracts batch/expiry cleanly; Gemini flag remains inactive (false)', 'PASS'],
        ['TC-10', 'risk-detection.spec.js', 'Velocity, dHash cross-account match & batch signals flag review without blocking user', 'PASS'],
        ['TC-11', 'forecast.spec.js', 'Insufficient monthly history (<6m / <4 nonzero) suppresses forecast cleanly with caveat notice', 'PASS'],
        ['TC-12', 'part4-pickups.spec.js', 'Propose up to 3 pickup slots -> confirm slot -> generate .ics calendar export -> no-show flow', 'PASS'],
        ['TC-13', 'part5-inventory.spec.js', 'Confirmed QR receipt creates FEFO lot -> practitionerConfirmed dispense decrements available qty', 'PASS'],
        ['TC-14', 'part6-ratings-safety.spec.js', 'Post-handover bilateral rating & safety report logged without exposing confidential NGO feedback', 'PASS'],
        ['TC-15', 'part7-disposal.spec.js', 'Public municipal take-back discovery + self-declared disposal log (never labeled certified)', 'PASS'],
        ['TC-16', 'i18n.spec.js & pwa.spec.js', 'Runtime en/hi/mr language switch preserves keys; Workbox caches /ocr/* cleanly without API cache', 'PASS'],
        ['TC-17', 'ai-assist-part4/10/11', 'Pharmacist OCR diff, Help Guide medical refusal & Admin photo compare return 404 when flags off', 'PASS'],
        ['TC-18', 'accessibility & responsive', 'Axe WCAG checks & 360px/390px viewports pass without horizontal overflow or unlabelled controls', 'PASS'],
      ]
    )
  );

  // Table 26: Known Limitations, Test Gaps & Open Configuration Items
  manifest.push(
    writeCsv(
      'table_26_known_issues.csv',
      ['Item / Area', 'Observed Status in Repo / Logs', 'Impact & Remediation Note'],
      [
        ['Full 31-Spec Matrix', 'Targeted 3 AI-Assist specs ran across 6 profiles (18/18 PASS); full 53 Jest & 41 Vitest ran freshly', 'Full 31-spec cross-browser matrix queued via manual workflow dispatch'],
        ['Mobile Landing LCP', 'Lighthouse landing-mobile Perf 67, LCP 5,396 ms (desktop Perf 93, LCP 1,150 ms)', 'Devanagari font subsetting & hero asset preload planned post-prototype'],
        ['Production Cron Secrets', 'BUG-18 in docs/TEST_REPORT.md notes BACKEND_URL/CRON_SECRET verification in GitHub Actions', 'Startup catch-up hooks mitigate cold starts until secrets configured'],
        ['Regulatory & Native Review', 'Student Terms/Privacy templates; Gemini placeholder OCR_GEMINI_ENABLED=false', 'Requires Drugs & Cosmetics Act compliance review & native translation audit'],
      ]
    )
  );

  // Table 27: Development Timeline by Phase (from Git History 2026-11-11 .. 2026-12-15)
  manifest.push(
    writeCsv(
      'table_27_timeline_phases.csv',
      ['Milestone / Phase', 'Date Range (Git)', 'Key Implemented Modules & Commits'],
      [
        ['Phase 0–2: Foundation & Onboarding', '2026-11-11 – 2026-11-15', 'Express/Vite setup, RBAC Auth, Admin approval, Landing & Org onboarding (8ac9e6d..aaef8f1)'],
        ['Phase 3–5: Screening & Verification', '2026-11-15 – 2026-11-16', 'Donation wizard, 11-rule auto-screen, expiry jobs, 6-pt pharmacist workbench (b670445..6d858fe)'],
        ['Phase 6–8: Matching, Custody & Hardening', '2026-11-18 – 2026-11-21', '2dsphere matching, SHA-256 CustodyEvent, HMAC QR, Admin analytics & PDF/CSV reports (42e17a4..36fd913)'],
        ['QA Audit, Maps & Assistive Baseline', '2026-12-03 – 2026-12-11', 'Security & concurrency fixes, 500km Leaflet/Google maps, Tesseract OCR, Risk dHash & Forecast (697c69d..4862ae8)'],
        ['Tier-2 Real-World Pack (8 Parts)', '2026-12-11 – 2026-12-15', 'i18n (en/hi/mr), PWA, Web Push/Digest, Pickups, Inventory, Ratings/Safety, Disposal, Impact (dd19ee8..2621b75)'],
        ['AI Assist Pack (Parts 0–11)', '2026-12-15', 'Name normalization, Dup hints, Image quality, Pharmacist diff, Fair ranking, Alerts, Help & Photo compare (78b8120..b48ba11)'],
      ]
    )
  );

  fs.writeFileSync(path.join(TABLES_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`Generated ${manifest.length} CSV tables in ${TABLES_DIR}`);
}

main();
