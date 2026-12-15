import express from 'express';
import request from 'supertest';
import env from '../src/config/env.js';
import { isFeatureEnabled, requireFeature } from '../src/middleware/featureFlag.middleware.js';
import { getPublicConfig } from '../src/controllers/public.controller.js';
import { runAssistiveHint } from '../src/utils/assistFailSafe.js';

const AI_ASSIST_FEATURE_PAIRS = [
  ['nameNormalization', 'FEATURE_NAME_NORMALIZATION'],
  ['dupWarning', 'FEATURE_DUP_WARNING'],
  ['pharmacistAssist', 'FEATURE_PHARMACIST_ASSIST'],
  ['imageQuality', 'FEATURE_IMAGE_QUALITY'],
  ['matchRanking', 'FEATURE_MATCH_RANKING'],
  ['routingSuggestions', 'FEATURE_ROUTING_SUGGESTIONS'],
  ['anomalyAlerts', 'FEATURE_ANOMALY_ALERTS'],
  ['labelLang', 'FEATURE_LABEL_LANG'],
  ['categories', 'FEATURE_CATEGORIES'],
  ['helpAssistant', 'FEATURE_HELP_ASSISTANT'],
  ['photoCompare', 'FEATURE_PHOTO_COMPARE'],
];

describe('AI Assist Pack Part 0: Feature Flags & Fail-Safe Execution Helper', () => {
  it('defaults all 11 AI Assist flags to true and exposes them under /api/public/config features', async () => {
    const testApp = express();
    testApp.get('/api/public/config', getPublicConfig);

    const res = await request(testApp).get('/api/public/config');
    expect(res.status).toBe(200);
    const features = res.body.data.features;

    for (const [publicKey, envKey] of AI_ASSIST_FEATURE_PAIRS) {
      expect(env[envKey]).toBe(true);
      expect(features[publicKey]).toBe(true);
      expect(isFeatureEnabled(publicKey)).toBe(true);
      expect(isFeatureEnabled(envKey)).toBe(true);
    }
    expect(env.ASSIST_TIMEOUT_MS).toBe(300);
  });

  it('disabling any AI Assist flag causes requireFeature() to return 404 and reflects false in /api/public/config', async () => {
    const app = express();
    for (const [publicKey] of AI_ASSIST_FEATURE_PAIRS) {
      app.get(`/assist/${publicKey}`, requireFeature(publicKey), (_req, res) =>
        res.status(200).json({ ok: true })
      );
    }
    app.get('/api/public/config', getPublicConfig);
    app.use((err, _req, res, _next) => {
      res.status(err.statusCode || 500).json({ success: false, message: err.message });
    });

    for (const [publicKey, envKey] of AI_ASSIST_FEATURE_PAIRS) {
      const prev = env[envKey];
      env[envKey] = false;
      try {
        const blocked = await request(app).get(`/assist/${publicKey}`);
        expect(blocked.status).toBe(404);

        const cfg = await request(app).get('/api/public/config');
        expect(cfg.body.data.features[publicKey]).toBe(false);
      } finally {
        env[envKey] = prev;
      }
    }
  });

  it('runAssistiveHint resolves fast values, swallows thrown errors, and enforces timeout fallback', async () => {
    const fast = await runAssistiveHint(() => ({ hint: 'matched' }), { timeoutMs: 200 });
    expect(fast).toEqual({ hint: 'matched' });

    const logged = [];
    const safeLogger = { warn: (meta, msg) => logged.push({ meta, msg }) };

    const crashed = await runAssistiveHint(
      () => {
        throw new Error('sensitive OCR text must not leak');
      },
      { timeoutMs: 200, fallback: { skipped: true }, label: 'unit_crash', logger: safeLogger }
    );
    expect(crashed).toEqual({ skipped: true });
    expect(JSON.stringify(logged)).not.toContain('sensitive OCR text');

    const timedOut = await runAssistiveHint(
      () => new Promise((resolve) => setTimeout(() => resolve({ late: true }), 150)),
      { timeoutMs: 25, fallback: null, label: 'unit_timeout', logger: safeLogger }
    );
    expect(timedOut).toBeNull();
  });
});
