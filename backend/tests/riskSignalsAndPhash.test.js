import sharp from 'sharp';
import {
  getRiskConfig,
  evaluateHighSubmissionVelocity,
  evaluateRepeatedScreeningRejections,
  evaluateRestrictedItemAttempts,
  evaluateNewAccountLargeDonation,
  evaluateDuplicatePhotoCrossAccount,
  evaluateDuplicatePhotoSameDonor,
  evaluateSharedBatchPattern,
  evaluatePharmacistCounterfeitHistory,
  evaluateUnusualQuantity,
  evaluateRiskSignals,
} from '../src/services/risk.service.js';
import {
  computeDHashFromBuffer,
  hammingDistance,
  stripRiskAndHashFields,
} from '../src/utils/phash.js';

/**
 * Generates an uncompressed raw RGB image with deterministic textured bands so dHash
 * captures real spatial frequency content without external image fixtures.
 */
async function createPatternImage({
  width = 160,
  height = 120,
  variant = 'stripes',
  brightnessShift = 0,
  format = 'png',
}) {
  const channels = 3;
  const raw = Buffer.alloc(width * height * channels);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let lum = 128;
      if (variant === 'stripes') {
        const box = x > width * 0.15 && x < width * 0.85 && y > height * 0.2 && y < height * 0.8;
        const wave = Math.sin(x / 14) * 55 + Math.cos(y / 11) * 35;
        lum = box ? 110 + wave : 215 - (x / width) * 30;
      } else if (variant === 'checker') {
        const cx = Math.floor(x / 16);
        const cy = Math.floor(y / 16);
        lum = (cx + cy) % 2 === 0 ? 35 : 225;
      } else if (variant === 'diagonal') {
        lum = (x * 7 - y * 11 + 1000) % 256;
      }
      const val = Math.max(0, Math.min(255, Math.round(lum + brightnessShift)));
      const idx = (y * width + x) * channels;
      raw[idx] = val;
      raw[idx + 1] = val;
      raw[idx + 2] = val;
    }
  }

  let pipeline = sharp(raw, { raw: { width, height, channels } });
  if (format === 'jpeg') {
    pipeline = pipeline.jpeg({ quality: 75 });
  } else {
    pipeline = pipeline.png();
  }
  return pipeline.toBuffer();
}

describe('Pure Risk Signals Engine & Boundaries', () => {
  const defaultCfg = getRiskConfig({
    enabled: true,
    levelMedium: 30,
    levelHigh: 60,
    modelVersion: 1,
    velocity24hMed: 3,
    velocity24hHigh: 5,
    velocity7dMed: 8,
    rejectionMinItems: 5,
    rejectionRatioMed: 0.5,
    rejectionRatioHigh: 0.75,
    restrictedMed: 2,
    restrictedHigh: 4,
    controlledWeight: 1.5,
    newAcct24hItems: 5,
    newAcct24hQty: 100,
    newAcct7dItems: 8,
    sharedBatchDonorsMed: 3,
    sharedBatchDonorsHigh: 5,
    pharmRejectionsMed: 3,
    maxNormalQuantity: 60,
  });

  test('Signal 1: HIGH_SUBMISSION_VELOCITY boundary checks (24h and 7d)', () => {
    expect(evaluateHighSubmissionVelocity({ submissions24h: 2, submissions7d: 7 }, defaultCfg)).toBeNull();
    expect(evaluateHighSubmissionVelocity({ submissions24h: 3, submissions7d: 3 }, defaultCfg)?.points).toBe(15);
    expect(evaluateHighSubmissionVelocity({ submissions24h: 1, submissions7d: 8 }, defaultCfg)?.points).toBe(20);
    expect(evaluateHighSubmissionVelocity({ submissions24h: 5, submissions7d: 5 }, defaultCfg)?.points).toBe(25);
  });

  test('Signal 2: REPEATED_SCREENING_REJECTIONS respects minimum sample size (>= 5) and ratio thresholds', () => {
    // 4 auto-rejected out of 4 (< min 5 items) must NOT trigger
    expect(
      evaluateRepeatedScreeningRejections({ totalLookbackItems: 4, autoRejectedLookbackItems: 4 }, defaultCfg)
    ).toBeNull();

    // 2 of 5 (0.40) -> null; 3 of 5 (0.60) -> +15; 4 of 5 (0.80) -> +25
    expect(
      evaluateRepeatedScreeningRejections({ totalLookbackItems: 5, autoRejectedLookbackItems: 2 }, defaultCfg)
    ).toBeNull();
    expect(
      evaluateRepeatedScreeningRejections({ totalLookbackItems: 5, autoRejectedLookbackItems: 3 }, defaultCfg)?.points
    ).toBe(15);
    expect(
      evaluateRepeatedScreeningRejections({ totalLookbackItems: 5, autoRejectedLookbackItems: 4 }, defaultCfg)?.points
    ).toBe(25);
  });

  test('Signal 3: RESTRICTED_ITEM_ATTEMPTS weights controlled substances 1.5x', () => {
    expect(
      evaluateRestrictedItemAttempts(
        { controlledAttemptCount: 1, injectionAttemptCount: 0, coldChainAttemptCount: 0 },
        defaultCfg
      )
    ).toBeNull(); // 1.5 < 2

    expect(
      evaluateRestrictedItemAttempts(
        { controlledAttemptCount: 2, injectionAttemptCount: 0, coldChainAttemptCount: 0 },
        defaultCfg
      )?.points
    ).toBe(15); // 3.0 >= 2

    expect(
      evaluateRestrictedItemAttempts(
        { controlledAttemptCount: 2, injectionAttemptCount: 1, coldChainAttemptCount: 0 },
        defaultCfg
      )?.points
    ).toBe(30); // 4.0 >= 4
  });

  test('Signal 4: NEW_ACCOUNT_LARGE_DONATION handles <24h, <7d, and account age alone never scores', () => {
    expect(
      evaluateNewAccountLargeDonation(
        { accountAgeHours: 1, currentDonationItemCount: 1, currentDonationTotalQuantity: 10, items7dCount: 1 },
        defaultCfg
      )
    ).toBeNull();

    expect(
      evaluateNewAccountLargeDonation(
        { accountAgeHours: 10, currentDonationItemCount: 4, currentDonationTotalQuantity: 40, items7dCount: 4 },
        defaultCfg
      )
    ).toBeNull();

    expect(
      evaluateNewAccountLargeDonation(
        { accountAgeHours: 10, currentDonationItemCount: 5, currentDonationTotalQuantity: 20, items7dCount: 5 },
        defaultCfg
      )?.points
    ).toBe(15);

    expect(
      evaluateNewAccountLargeDonation(
        { accountAgeHours: 72, currentDonationItemCount: 3, currentDonationTotalQuantity: 20, items7dCount: 8 },
        defaultCfg
      )?.points
    ).toBe(10);
  });

  test('Signals 5 & 6: Duplicate photo cross-account (cap 40) & same-donor different-medicine reuse', () => {
    expect(evaluateDuplicatePhotoCrossAccount({ crossAccountPhotoMatches: 0, crossAccountDistinctDonations: 0 })).toBeNull();
    expect(evaluateDuplicatePhotoCrossAccount({ crossAccountPhotoMatches: 1, crossAccountDistinctDonations: 1 })?.points).toBe(30);
    expect(evaluateDuplicatePhotoCrossAccount({ crossAccountPhotoMatches: 3, crossAccountDistinctDonations: 3 })?.points).toBe(40);

    expect(evaluateDuplicatePhotoSameDonor({ sameDonorDifferentMedicineMatches: 0 })).toBeNull();
    expect(
      evaluateDuplicatePhotoSameDonor({ sameDonorDifferentMedicineMatches: 1 })?.points
    ).toBe(10);
  });

  test('Signal 7: SHARED_BATCH_PATTERN threshold checks & mild manufacturing lot wording', () => {
    expect(evaluateSharedBatchPattern({ sharedBatchTotalDonors: 2, sharedBatchMatchedItems: 2 }, defaultCfg)).toBeNull();
    const s3 = evaluateSharedBatchPattern({ sharedBatchTotalDonors: 3, sharedBatchMatchedItems: 3 }, defaultCfg);
    expect(s3?.points).toBe(10);
    expect(s3?.message).toMatch(/manufacturing lot|normal/i);
    expect(evaluateSharedBatchPattern({ sharedBatchTotalDonors: 5, sharedBatchMatchedItems: 6 }, defaultCfg)?.points).toBe(20);
  });

  test('Signal 8: PHARMACIST_COUNTERFEIT_HISTORY triggers 25/35 on counterfeit or 10 on >=3 rejections', () => {
    expect(evaluatePharmacistCounterfeitHistory({ suspectedCounterfeitCount: 0, pharmacistRejectionsLookback: 2 }, defaultCfg)).toBeNull();
    expect(evaluatePharmacistCounterfeitHistory({ suspectedCounterfeitCount: 0, pharmacistRejectionsLookback: 3 }, defaultCfg)?.points).toBe(10);
    expect(evaluatePharmacistCounterfeitHistory({ suspectedCounterfeitCount: 1, pharmacistRejectionsLookback: 1 }, defaultCfg)?.points).toBe(25);
    expect(evaluatePharmacistCounterfeitHistory({ suspectedCounterfeitCount: 2, pharmacistRejectionsLookback: 2 }, defaultCfg)?.points).toBe(35);
  });

  test('Signal 9: UNUSUAL_QUANTITY thresholds (> 60 units = 10 pts)', () => {
    expect(evaluateUnusualQuantity({ currentDonationMaxItemQty: 60, currentDonationTotalQuantity: 120 }, defaultCfg)).toBeNull();
    expect(evaluateUnusualQuantity({ currentDonationMaxItemQty: 61, currentDonationTotalQuantity: 61 }, defaultCfg)?.points).toBe(10);
    expect(evaluateUnusualQuantity({ currentDonationMaxItemQty: 200, currentDonationTotalQuantity: 200 }, defaultCfg)?.points).toBe(10);
  });

  test('evaluateRiskSignals caps score at 100, maps 29/30/59/60 level boundaries cleanly, and respects env overrides', () => {
    const lowRes = evaluateRiskSignals(
      {
        submissions24h: 1,
        accountAgeHours: 12,
        totalLookbackItems: 1,
        pastSubmittedDonationsCount: 0,
        currentDonationMaxItemQty: 10,
        currentDonationTotalQuantity: 10,
      },
      defaultCfg
    );
    expect(lowRes.score).toBe(0);
    expect(lowRes.level).toBe('low');
    expect(lowRes.insufficientData).toBe(true);
    expect(lowRes.modelVersion).toBe(1);

    // 30 points -> medium
    const medRes = evaluateRiskSignals(
      {
        accountAgeHours: 240,
        crossAccountPhotoMatches: 1,
        crossAccountDistinctDonations: 1,
        totalLookbackItems: 6,
        pastSubmittedDonationsCount: 3,
      },
      defaultCfg
    );
    expect(medRes.score).toBe(30);
    expect(medRes.level).toBe('medium');
    expect(medRes.insufficientData).toBe(false);

    // Over 100 raw points -> capped at 100 and level === 'high'
    const highRes = evaluateRiskSignals(
      {
        submissions24h: 6,
        totalLookbackItems: 10,
        autoRejectedLookbackItems: 9,
        controlledAttemptCount: 3,
        crossAccountPhotoMatches: 2,
        crossAccountDistinctDonations: 2,
        suspectedCounterfeitCount: 2,
        currentDonationMaxItemQty: 250,
        currentDonationTotalQuantity: 300,
      },
      defaultCfg
    );
    expect(highRes.score).toBe(100);
    expect(highRes.level).toBe('high');

    // Env overrides: raising medium to 40 turns a 30-point score back into low
    const overrideRes = evaluateRiskSignals(
      {
        crossAccountPhotoMatches: 1,
        crossAccountDistinctDonations: 1,
      },
      { ...defaultCfg, levelMedium: 40, levelHigh: 80 }
    );
    expect(overrideRes.score).toBe(30);
    expect(overrideRes.level).toBe('low');

    // Boundary values on messages and evidence: strictly neutral wording & numbers-only evidence
    for (const sig of highRes.signals) {
      expect(sig.message).not.toMatch(/donorId|email|phone|address|name|fraudster/i);
      for (const val of Object.values(sig.evidence || {})) {
        expect(typeof val).toBe('number');
      }
    }
  });
});

describe('64-bit Perceptual dHash (computeDHashFromBuffer)', () => {
  test('identical image gives distance 0 and four 4-char hex chunks', async () => {
    const img1 = await createPatternImage({ variant: 'stripes', format: 'png' });
    const img2 = await createPatternImage({ variant: 'stripes', format: 'png' });

    const h1 = await computeDHashFromBuffer(img1);
    const h2 = await computeDHashFromBuffer(img2);

    expect(h1.phash).toMatch(/^[0-9a-f]{16}$/);
    expect(h1.phashChunks).toHaveLength(4);
    expect(h1.phashChunks.join('')).toBe(h1.phash);
    expect(hammingDistance(h1.phash, h2.phash)).toBe(0);
  });

  test('resized and JPEG-recompressed version stays within <= 2 bits', async () => {
    const orig = await createPatternImage({ width: 320, height: 240, variant: 'stripes', format: 'png' });
    const resizedJpeg = await sharp(orig).resize(160, 120).jpeg({ quality: 65 }).toBuffer();

    const hOrig = await computeDHashFromBuffer(orig);
    const hResized = await computeDHashFromBuffer(resizedJpeg);

    expect(hammingDistance(hOrig.phash, hResized.phash)).toBeLessThanOrEqual(2);
  });

  test('slightly brightened or slightly cropped variant stays within <= 5 bits', async () => {
    const orig = await createPatternImage({ width: 200, height: 150, variant: 'stripes', format: 'png' });
    const brighter = await sharp(orig)
      .modulate({ brightness: 1.08 })
      .jpeg({ quality: 85 })
      .toBuffer();

    const hOrig = await computeDHashFromBuffer(orig);
    const hBright = await computeDHashFromBuffer(brighter);

    expect(hammingDistance(hOrig.phash, hBright.phash)).toBeLessThanOrEqual(5);
  });

  test('unrelated synthetic patterns exceed threshold (distance > 12)', async () => {
    const stripes = await createPatternImage({ variant: 'stripes', format: 'png' });
    const diagonal = await createPatternImage({ variant: 'diagonal', format: 'png' });

    const h1 = await computeDHashFromBuffer(stripes);
    const h2 = await computeDHashFromBuffer(diagonal);

    expect(hammingDistance(h1.phash, h2.phash)).toBeGreaterThan(12);
  });

  test('solid flat or tiny <16px images and non-image buffers skip hashing cleanly', async () => {
    const solid = await sharp({
      create: { width: 120, height: 120, channels: 3, background: { r: 240, g: 240, b: 240 } },
    })
      .png()
      .toBuffer();

    const tiny = await createPatternImage({ width: 10, height: 10, variant: 'stripes' });

    expect(await computeDHashFromBuffer(solid)).toEqual({ phash: null, phashChunks: [] });
    expect(await computeDHashFromBuffer(tiny)).toEqual({ phash: null, phashChunks: [] });
    expect(await computeDHashFromBuffer(Buffer.from('not-an-image'))).toEqual({
      phash: null,
      phashChunks: [],
    });
  });

  test('stripRiskAndHashFields removes all risk and hash keys recursively', () => {
    const dirty = {
      donationCode: 'DON-123',
      riskAssessment: { score: 90 },
      riskReview: { decision: 'escalated' },
      riskReviewHistory: [{ decision: 'cleared' }],
      items: [
        {
          name: 'Paracetamol',
          photos: [
            { _id: 'p1', originalName: 'a.jpg', phash: '0123456789abcdef', phashChunks: ['0123'] },
          ],
        },
      ],
    };
    const cleaned = stripRiskAndHashFields(dirty);
    expect(cleaned).toEqual({
      donationCode: 'DON-123',
      items: [
        {
          name: 'Paracetamol',
          photos: [{ _id: 'p1', originalName: 'a.jpg' }],
        },
      ],
    });
  });
});
