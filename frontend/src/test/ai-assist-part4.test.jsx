import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../i18n';
import {
  COMPARE_STATUS,
  computeCharDiff,
  compareMedicineFormWithOcr,
  buildDoubleCheckHints,
  summarizeItemPhotoQuality,
} from '../utils/pharmacistAssist';
import PharmacistAssistPanel from '../components/verification/PharmacistAssistPanel';
import VerificationDetail from '../pages/pharmacist/VerificationDetail';
import * as usePublicConfigModule from '../hooks/usePublicConfig';
import * as useOcrEngineModule from '../hooks/useOcrEngine';
import * as verificationApi from '../api/verification.api';
import * as donationApi from '../api/donation.api';
import * as publicApi from '../api/public.api';

vi.mock('../api/verification.api', () => ({
  getVerificationSummary: vi.fn(),
  getVerificationQueue: vi.fn(),
  getVerificationDonationDetail: vi.fn(),
  claimDonation: vi.fn(),
  releaseDonation: vi.fn(),
  submitMedicineDecision: vi.fn(),
  getVerificationHistory: vi.fn(),
  logVerificationAssistUsed: vi.fn().mockResolvedValue({ data: { logged: true } }),
}));

vi.mock('../api/donation.api', () => ({
  getItemPhotoBlob: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn(),
}));

vi.mock('../hooks/useOcrEngine', () => ({
  useOcrEngine: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'ph1', name: 'Priya Pharmacist', role: 'pharmacist' },
  }),
}));

describe('AI Assist Pack Part 4: Pharmacist Photo vs Form Comparison', () => {
  let mockRunScan;
  let mockCancelScan;
  let mockReset;

  beforeEach(async () => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    if (typeof URL.revokeObjectURL !== 'function') {
      URL.revokeObjectURL = vi.fn();
    }

    await act(async () => {
      await i18n.changeLanguage('en');
    });

    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: true,
      loaded: true,
    });
    publicApi.getPublicConfig.mockResolvedValue({
      data: {
        features: { pharmacistAssist: true, imageQuality: true },
      },
    });
    donationApi.getItemPhotoBlob.mockResolvedValue('blob:mock-photo');
    verificationApi.logVerificationAssistUsed.mockResolvedValue({ data: { logged: true } });

    mockRunScan = vi.fn();
    mockCancelScan = vi.fn().mockResolvedValue(undefined);
    mockReset = vi.fn().mockResolvedValue(undefined);
    useOcrEngineModule.useOcrEngine.mockReturnValue({
      availableEngines: [{ id: 'device', label: 'Device OCR' }],
      selectedEngineId: 'device',
      setSelectedEngineId: vi.fn(),
      scanning: false,
      progressInfo: { pct: 0, label: '' },
      errorMessage: '',
      scanResult: null,
      runScan: mockRunScan,
      cancelScan: mockCancelScan,
      reset: mockReset,
    });
  });

  it('pure comparison detects matches, mismatches, O/0 & I/1 confusion, missing, low-confidence Unclear, type contradiction, and restricted words', () => {
    // Character-level diff + O/0 and I/1 detection
    const oZeroDiff = computeCharDiff('B2O45', 'B2045');
    expect(oZeroDiff.hasConfusion).toBe(true);
    expect(oZeroDiff.confusionPairs).toEqual(['O/0']);
    expect(oZeroDiff.onlyConfusionDiffers).toBe(true);

    const iOneDiff = computeCharDiff('LI99I', 'L1991');
    expect(iOneDiff.hasConfusion).toBe(true);
    expect(iOneDiff.confusionPairs).toEqual(['I/1']);

    // Full item vs OCR fixture covering match, mismatch (medium/high), low => Unclear, missing, type contradiction & restricted keywords
    const formItem = {
      _id: 'med-1',
      name: 'Paracetamol 500mg',
      manufacturer: 'Micro Labs Ltd',
      batchNumber: 'B2O45',
      expiryDate: '2027-07-31T00:00:00Z',
      manufacturingDate: '2025-08-01T00:00:00Z',
      medicineType: 'tablet',
      unit: 'strip',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      isPrescriptionOnly: false,
    };

    const mergedOcr = {
      rawText:
        'Dolo 650 Syrup Oral Suspension. Schedule X Narcotic. Store between 2°C to 8°C Refrigerated.',
      fields: {
        batch: {
          best: { value: 'B2045', confidence: 0.86, band: 'high', photoIndices: [1] },
        },
        expiry: {
          best: { value: '2028-07', confidence: 0.88, band: 'high', photoIndices: [1] },
        },
        manufacturing: { best: null }, // not found
        name: {
          best: { value: 'Dolo 650', confidence: 0.9, band: 'high', photoIndices: [0] },
        },
        manufacturer: {
          // Low confidence MUST show Unclear, NEVER mismatch
          best: { value: 'Unknown Labs', confidence: 0.35, band: 'low', photoIndices: [0] },
        },
        medicineType: {
          best: { value: 'syrup', confidence: 0.82, band: 'high', photoIndices: [0] },
        },
        suggestedUnit: { best: null },
      },
    };

    const compared = compareMedicineFormWithOcr(formItem, mergedOcr);
    const byKey = Object.fromEntries(compared.rows.map((r) => [r.key, r]));

    expect(byKey.batch.status).toBe(COMPARE_STATUS.MISMATCH);
    expect(byKey.batch.diff.confusionPairs).toEqual(['O/0']);
    expect(byKey.expiry.status).toBe(COMPARE_STATUS.MISMATCH);
    expect(byKey.manufacturing.status).toBe(COMPARE_STATUS.NOT_FOUND);
    expect(byKey.name.status).toBe(COMPARE_STATUS.MISMATCH);
    expect(byKey.manufacturer.status).toBe(COMPARE_STATUS.UNCLEAR);
    expect(byKey.medicineType.status).toBe(COMPARE_STATUS.MISMATCH);

    const hintIds = compared.doubleCheckHints.map((h) => h.id);
    expect(hintIds).toContain('batch_differs');
    expect(hintIds).toContain('expiry_year_differs');
    expect(hintIds).toContain('name_differs_normalized');
    expect(hintIds).toContain('type_word_contradiction');
    expect(hintIds).toContain('restricted_keywords_unflagged');

    const restrictedHint = compared.doubleCheckHints.find(
      (h) => h.id === 'restricted_keywords_unflagged'
    );
    expect(restrictedHint.keywords).toMatch(/Schedule X/i);
    expect(restrictedHint.keywords).toMatch(/2°C to 8°C|Refrigerat/i);

    // Exact match scenario clears hints and increments match count cleanly
    const cleanMatch = compareMedicineFormWithOcr(
      {
        ...formItem,
        batchNumber: 'B-2045',
        name: 'Paracetamol 500mg Tablet',
        manufacturer: 'Micro Labs Private Limited',
      },
      {
        rawText: 'Paracetamol Tablets IP 500mg B2045 Blister Strip',
        fields: {
          batch: { best: { value: 'B2045', confidence: 0.9, band: 'high', photoIndices: [0] } },
          expiry: { best: { value: '2027-07', confidence: 0.9, band: 'high', photoIndices: [0] } },
          manufacturing: { best: { value: '2025-08', confidence: 0.9, band: 'high', photoIndices: [0] } },
          name: { best: { value: 'Paracetamol', confidence: 0.9, band: 'high', photoIndices: [0] } },
          manufacturer: { best: { value: 'Micro Labs Ltd', confidence: 0.85, band: 'high', photoIndices: [0] } },
          medicineType: { best: { value: 'tablet', confidence: 0.85, band: 'high', photoIndices: [0] } },
          suggestedUnit: { best: { value: 'strip', confidence: 0.8, band: 'high', photoIndices: [0] } },
        },
      }
    );
    expect(cleanMatch.summary.matchCount).toBe(7);
    expect(cleanMatch.summary.mismatchCount).toBe(0);
    expect(cleanMatch.doubleCheckHints).toEqual([]);

    const qSum = summarizeItemPhotoQuality([
      { _id: '1', qualityFlags: ['blurry'] },
      { _id: '2', qualityFlags: [] },
      { _id: '3', qualityFlags: ['glare', 'blurry'] },
    ]);
    expect(qSum).toEqual({
      totalPhotos: 3,
      flaggedCount: 2,
      uniqueFlags: ['blurry', 'glare'],
    });

    // Empty inputs never crash
    expect(buildDoubleCheckHints({}, {}, [])).toEqual([]);
  });

  it('never runs OCR automatically, caps at 4 photos, renders results + quality notice + i18n + zoom + no storage, and respects disabled flag', async () => {
    const item = {
      _id: 'med-ui-1',
      name: 'Paracetamol 500mg',
      manufacturer: 'Micro Labs',
      batchNumber: 'B2O45',
      expiryDate: '2027-07-31T00:00:00Z',
      medicineType: 'tablet',
      unit: 'strip',
      packagingCondition: 'sealed',
      photos: [
        { _id: 'p1', originalName: 'p1.jpg', mimeType: 'image/jpeg', qualityFlags: ['blurry'] },
        { _id: 'p2', originalName: 'p2.jpg', mimeType: 'image/jpeg', qualityFlags: [] },
        { _id: 'p3', originalName: 'p3.jpg', mimeType: 'image/jpeg', qualityFlags: [] },
        { _id: 'p4', originalName: 'p4.jpg', mimeType: 'image/jpeg', qualityFlags: [] },
        { _id: 'p5', originalName: 'p5.jpg', mimeType: 'image/jpeg', qualityFlags: [] },
      ],
    };
    const ocrResultFixture = {
      rawText: 'Paracetamol 500mg Tablets Strip B2045 EXP 07/2027',
      fields: {
        batch: { best: { value: 'B2045', confidence: 0.88, band: 'high', photoIndices: [0] } },
        expiry: { best: { value: '2027-07', confidence: 0.9, band: 'high', photoIndices: [0] } },
        manufacturing: { best: null },
        name: { best: { value: 'Paracetamol', confidence: 0.9, band: 'high', photoIndices: [0] } },
        manufacturer: { best: null },
        medicineType: { best: { value: 'tablet', confidence: 0.85, band: 'high', photoIndices: [0] } },
        suggestedUnit: { best: { value: 'strip', confidence: 0.85, band: 'high', photoIndices: [0] } },
      },
    };
    mockRunScan.mockResolvedValue(ocrResultFixture);
    const onZoom = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['img'], { type: 'image/jpeg' }),
    });

    const { rerender } = render(
      <PharmacistAssistPanel
        item={item}
        donationId="don123"
        photoUrls={{ p1: 'blob:p1', p2: 'blob:p2', p3: 'blob:p3', p4: 'blob:p4', p5: 'blob:p5' }}
        onZoomPhoto={onZoom}
      />
    );

    // Quality warning shown for Part 3 flagged photo, and OCR NEVER auto-starts
    expect(screen.getByTestId('assist-quality-warning')).toBeInTheDocument();
    expect(mockRunScan).not.toHaveBeenCalled();

    const storageBefore = JSON.stringify(window.localStorage);
    fireEvent.click(screen.getByRole('button', { name: /Read the photos/i }));

    await waitFor(() => {
      expect(mockRunScan).toHaveBeenCalledTimes(1);
    });
    // Reads up to 4 photos max
    expect(mockRunScan.mock.calls[0][0]).toHaveLength(4);
    expect(mockRunScan.mock.calls[0][1]).toEqual({ maxPhotos: 4 });

    // Re-render simulating hook returning scanResult
    useOcrEngineModule.useOcrEngine.mockReturnValue({
      availableEngines: [{ id: 'device', label: 'Device OCR' }],
      selectedEngineId: 'device',
      setSelectedEngineId: vi.fn(),
      scanning: false,
      progressInfo: { pct: 100, label: 'Done' },
      errorMessage: '',
      scanResult: ocrResultFixture,
      runScan: mockRunScan,
      cancelScan: mockCancelScan,
      reset: mockReset,
    });
    rerender(
      <PharmacistAssistPanel
        item={item}
        donationId="don123"
        photoUrls={{ p1: 'blob:p1', p2: 'blob:p2', p3: 'blob:p3', p4: 'blob:p4', p5: 'blob:p5' }}
        onZoomPhoto={onZoom}
      />
    );

    expect(screen.getByTestId('assist-summary-banner')).toBeInTheDocument();
    expect(screen.getAllByText(/Possible O\/0 reading confusion/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('assist-double-check-list')).toBeInTheDocument();

    // Zoom button opens lightbox preview cleanly
    const zoomBtn = screen.getByRole('button', { name: /Inspect photo for Batch number/i });
    fireEvent.click(zoomBtn);
    expect(onZoom).toHaveBeenCalledWith('blob:p1');

    // Confirm NOTHING stored in browser storage
    expect(JSON.stringify(window.localStorage)).toBe(storageBefore);
    expect(JSON.stringify(window.localStorage)).not.toMatch(/B2045|Paracetamol|assist/i);
    expect(window.sessionStorage.length).toBe(0);

    // Multilingual switching en -> hi -> mr
    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    expect(screen.getByText('फ़ॉर्म की तुलना फ़ोटो से करें')).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    expect(screen.getByText('फॉर्मची फोटोशी तुलना करा')).toBeInTheDocument();

    // Flag off hides entire panel
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    rerender(
      <PharmacistAssistPanel
        item={item}
        donationId="don123"
        photoUrls={{ p1: 'blob:p1' }}
        onZoomPhoto={onZoom}
      />
    );
    expect(screen.queryByTestId('pharmacist-assist-panel')).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it('assist action never changes checklist toggles or enables decision submit in VerificationDetail', async () => {
    const fakeDonation = {
      _id: '507f1f77bcf86cd799439011',
      donationCode: 'DON-2026-000900',
      status: 'under_verification',
      submittedAt: '2026-12-10T10:00:00Z',
      donor: { firstName: 'Asha', city: 'Pune' },
      isClaimedByMe: true,
      claim: { pharmacistId: 'ph1', expiresAt: '2026-12-16T10:00:00Z' },
      declarations: {
        sealedAndUnused: true,
        storedProperly: true,
        notControlled: true,
        genuineInfo: true,
      },
      items: [
        {
          _id: 'med-900',
          name: 'Paracetamol 500mg',
          manufacturer: 'Micro Labs',
          batchNumber: 'B2045',
          expiryDate: '2027-07-31T00:00:00Z',
          quantity: 3,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
          status: 'pending',
          photos: [{ _id: 'ph-1', originalName: 'strip.jpg', mimeType: 'image/jpeg', size: 1000 }],
        },
      ],
    };
    verificationApi.getVerificationDonationDetail.mockResolvedValue({ data: fakeDonation });
    mockRunScan.mockResolvedValue({
      rawText: 'Paracetamol 500mg Tablet B2045 EXP 07/2027',
      fields: {
        batch: { best: { value: 'B2045', confidence: 0.9, band: 'high', photoIndices: [0] } },
        expiry: { best: { value: '2027-07', confidence: 0.9, band: 'high', photoIndices: [0] } },
        name: { best: { value: 'Paracetamol', confidence: 0.9, band: 'high', photoIndices: [0] } },
      },
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['img'], { type: 'image/jpeg' }),
    });

    render(
      <MemoryRouter initialEntries={['/pharmacist/verification/507f1f77bcf86cd799439011']}>
        <Routes>
          <Route path="/pharmacist/verification/:donationId" element={<VerificationDetail />} />
        </Routes>
      </MemoryRouter>
    );

    const assistBtn = await screen.findByRole('button', { name: /Read the photos/i });

    // Checklist starts at "0 of 6 verified" and Submit stays disabled before running Assist
    expect(screen.getByText(/0 of 6 verified/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Approve/i }));
    expect(screen.getByRole('button', { name: /Confirm Clinical Approval/i })).toBeDisabled();

    fireEvent.click(assistBtn);
    await waitFor(() => {
      expect(mockRunScan).toHaveBeenCalledTimes(1);
    });

    // Checklist remains "0 of 6 verified", submit remains disabled, and no decision was auto-submitted
    expect(screen.getByText(/0 of 6 verified/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm Clinical Approval/i })).toBeDisabled();
    expect(verificationApi.submitMedicineDecision).not.toHaveBeenCalled();

    fetchSpy.mockRestore();
  });
});
