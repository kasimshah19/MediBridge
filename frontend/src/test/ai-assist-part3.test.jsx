import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../i18n';
import {
  QUALITY_ISSUE_CODES,
  rgbaToGrayArray,
  analyzeGrayscalePixels,
} from '../utils/imageQuality';
import * as imageQualityUtils from '../utils/imageQuality';
import ImageQualityNotice from '../components/donations/ImageQualityNotice';
import OcrScanPanel from '../components/ocr/OcrScanPanel';
import ItemReviewCard from '../components/verification/ItemReviewCard';
import DonateWizard from '../pages/donor/DonateWizard';
import * as usePublicConfigModule from '../hooks/usePublicConfig';
import * as donationApi from '../api/donation.api';
import * as publicApi from '../api/public.api';
import * as authContext from '../context/AuthContext';

vi.mock('../api/donation.api', () => ({
  createDraftDonation: vi.fn(),
  getDonationById: vi.fn(),
  updateDraftDonation: vi.fn(),
  uploadItemPhoto: vi.fn(),
  deleteItemPhoto: vi.fn(),
  getItemPhotoBlob: vi.fn(),
  submitDonation: vi.fn(),
  checkDonationDuplicates: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn(),
}));

vi.mock('../api/medicine.api', () => ({
  suggestMedicines: vi.fn().mockResolvedValue({ data: { names: [], manufacturers: [] } }),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const mockOcrEngineState = {
  availableEngines: [{ id: 'device', label: 'Device OCR' }],
  selectedEngineId: 'device',
  setSelectedEngineId: vi.fn(),
  scanning: false,
  progressInfo: { label: '', pct: 0 },
  errorMessage: '',
  setErrorMessage: vi.fn(),
  scanResult: null,
  setScanResult: vi.fn(),
  runScan: vi.fn(),
  cancelScan: vi.fn(),
  reset: vi.fn(),
};

vi.mock('../hooks/useOcrEngine', () => ({
  useOcrEngine: () => mockOcrEngineState,
}));

function makeGrayGrid(width, height, pixelFn) {
  const arr = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      arr[y * width + x] = pixelFn(x, y);
    }
  }
  return arr;
}

describe('AI Assist Pack Part 3: Client Image Quality Check', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: true,
      loaded: true,
    });
    publicApi.getPublicConfig.mockResolvedValue({
      data: {
        minShelfLifeDays: 90,
        maxItems: 10,
        maxPhotos: 4,
        ocr: { engines: ['device'], geminiAvailable: false },
        features: { imageQuality: true, dupWarning: true },
      },
    });
    authContext.useAuth.mockReturnValue({
      user: {
        _id: 'u1',
        name: 'Asha Donor',
        role: 'donor',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        phone: '9876543210',
      },
    });
    donationApi.getItemPhotoBlob.mockResolvedValue('blob:mock-photo');
    window.scrollTo = vi.fn();
    donationApi.updateDraftDonation.mockResolvedValue({
      data: { _id: 'don-draft-1', status: 'draft', items: [{ _id: 'item-1' }] },
    });
    donationApi.checkDonationDuplicates.mockResolvedValue({
      data: { hasDuplicates: false, matches: [] },
    });
  });

  it('evaluates rgbaToGrayArray and synthetic grayscale arrays accurately on client', () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 255]);
    const gray = rgbaToGrayArray(rgba, 3);
    expect(gray[0]).toBe(76);
    expect(gray[1]).toBe(150);
    expect(gray[2]).toBe(255);

    // Crisp checkerboard blocks (sharp text-like edges) -> passes
    const sharp = makeGrayGrid(640, 480, (x, y) =>
      Math.floor(x / 12) % 2 === 0 && Math.floor(y / 12) % 2 === 0 ? 25 : 230
    );
    const sharpRes = analyzeGrayscalePixels({
      grayPixels: sharp,
      width: 640,
      height: 480,
      originalWidth: 800,
      originalHeight: 600,
    });
    expect(sharpRes.ok).toBe(true);
    expect(sharpRes.issues).toEqual([]);

    // Smooth low-frequency gradient -> blurry
    const smoothBlur = makeGrayGrid(640, 480, (x) =>
      Math.round(140 + 40 * Math.sin((x / 640) * Math.PI * 2))
    );
    const blurRes = analyzeGrayscalePixels({
      grayPixels: smoothBlur,
      width: 640,
      height: 480,
      originalWidth: 800,
      originalHeight: 600,
    });
    expect(blurRes.ok).toBe(false);
    expect(blurRes.issues.map((i) => i.code)).toContain(QUALITY_ISSUE_CODES.BLURRY);

    // Very dark image -> too_dark
    const dark = makeGrayGrid(640, 480, () => 20);
    const darkRes = analyzeGrayscalePixels({ grayPixels: dark, width: 640, height: 480 });
    expect(darkRes.issues.map((i) => i.code)).toContain(QUALITY_ISSUE_CODES.TOO_DARK);

    // Low resolution original -> low_resolution
    const lowRes = analyzeGrayscalePixels({
      grayPixels: sharp,
      width: 240,
      height: 180,
      originalWidth: 240,
      originalHeight: 180,
    });
    expect(lowRes.issues.map((i) => i.code)).toContain(QUALITY_ISSUE_CODES.LOW_RESOLUTION);
  });

  it('renders ImageQualityNotice with Retake / Use anyway, blurry OCR warning, i18n (en/hi/mr), and flag hide', async () => {
    const onRetake = vi.fn();
    const onUseAnyway = vi.fn();

    const { rerender } = render(
      <ImageQualityNotice
        issues={[
          { code: QUALITY_ISSUE_CODES.BLURRY, severity: 'warn', message: 'blur' },
          { code: QUALITY_ISSUE_CODES.GLARE, severity: 'warn', message: 'glare' },
        ]}
        isOcrContext
        onRetake={onRetake}
        onUseAnyway={onUseAnyway}
      />
    );

    expect(screen.getByTestId('image-quality-notice')).toBeInTheDocument();
    expect(screen.getByText(/OCR text reading may be unreliable/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retake/i }));
    expect(onRetake).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Use anyway/i }));
    expect(onUseAnyway).toHaveBeenCalledTimes(1);

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    expect(screen.getByText('फ़ोटो गुणवत्ता संकेत')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /दोबारा लें/i })).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    expect(screen.getByText('फोटो गुणवत्ता सूचना')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /पुन्हा घ्या/i })).toBeInTheDocument();

    // Flag off hides notice cleanly
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    rerender(
      <ImageQualityNotice
        issues={[{ code: QUALITY_ISSUE_CODES.BLURRY, severity: 'warn', message: 'blur' }]}
        onRetake={onRetake}
        onUseAnyway={onUseAnyway}
      />
    );
    expect(screen.queryByTestId('image-quality-notice')).not.toBeInTheDocument();
  });

  it('shows pre-OCR blurry quality hint in OcrScanPanel without blocking scan', async () => {
    const mockFile = new File(['dummy'], 'blur-strip.jpg', { type: 'image/jpeg' });
    vi.spyOn(imageQualityUtils, 'analyzeImageQuality').mockResolvedValue({
      ok: false,
      issues: [{ code: 'blurry', severity: 'warn', message: 'Photo appears blurry' }],
      metrics: { laplacianVariance: 14 },
    });

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:preview');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }

    render(
      <OcrScanPanel
        open
        onClose={vi.fn()}
        onApply={vi.fn()}
        initialFile={mockFile}
      />
    );

    const notice = await screen.findByTestId('image-quality-notice');
    expect(notice).toBeInTheDocument();
    expect(screen.getByText(/OCR text reading may be unreliable/i)).toBeInTheDocument();

    // Scan button stays clickable (never blocked)
    expect(screen.getByRole('button', { name: /Read text/i })).toBeEnabled();

    // Clicking "Use anyway" dismisses banner cleanly
    fireEvent.click(screen.getByRole('button', { name: /Use anyway/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('image-quality-notice')).not.toBeInTheDocument();
    });
  });

  it('shows "Photo may be blurry" chip on pharmacist ItemReviewCard when flag is enabled and hides when disabled', async () => {
    const item = {
      _id: 'med1',
      name: 'Dolo 650',
      batchNumber: 'B123',
      expiryDate: '2027-08-31T00:00:00Z',
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      storageCondition: 'room_temperature',
      photos: [
        {
          _id: 'p1',
          originalName: 'strip.jpg',
          mimeType: 'image/jpeg',
          size: 12000,
          qualityFlags: ['blurry'],
        },
      ],
    };

    const { rerender } = render(
      <ItemReviewCard item={item} donationId="don1" index={0} isSelected />
    );
    await waitFor(() => {
      expect(donationApi.getItemPhotoBlob).toHaveBeenCalled();
    });
    expect(screen.getByText('Photo may be blurry')).toBeInTheDocument();

    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    rerender(<ItemReviewCard item={item} donationId="don1" index={0} isSelected />);
    expect(screen.queryByText('Photo may be blurry')).not.toBeInTheDocument();
  });

  it('checks photo quality before upload in DonateWizard Step 2 and uploads on "Use anyway"', async () => {
    vi.spyOn(imageQualityUtils, 'analyzeImageQuality').mockResolvedValue({
      ok: false,
      issues: [{ code: 'blurry', severity: 'warn', message: 'Blurry' }],
      metrics: { laplacianVariance: 12 },
    });
    donationApi.uploadItemPhoto.mockResolvedValue({
      data: {
        _id: 'ph-new',
        originalName: 'strip.jpg',
        mimeType: 'image/jpeg',
        size: 1024,
        qualityFlags: ['blurry'],
      },
    });
    const draftPayload = {
      _id: 'don-draft-1',
      status: 'draft',
      items: [
        {
          _id: 'item-1',
          name: 'Paracetamol 500mg',
          batchNumber: 'B999',
          expiryDate: `${new Date().getFullYear() + 1}-06-30T00:00:00Z`,
          quantity: 2,
          unit: 'strip',
          medicineType: 'tablet',
          packagingCondition: 'sealed',
          storageCondition: 'room_temperature',
          photos: [],
        },
      ],
    };
    donationApi.getDonationById.mockResolvedValue({ data: draftPayload });
    donationApi.updateDraftDonation.mockResolvedValue({ data: draftPayload });

    const { container } = render(
      <MemoryRouter initialEntries={['/donor/donate/don-draft-1']}>
        <Routes>
          <Route path="/donor/donate/:id" element={<DonateWizard />} />
        </Routes>
      </MemoryRouter>
    );

    await screen.findByDisplayValue('Paracetamol 500mg');
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 2 reserved quality slot exists immediately (no layout shift)
    const slot = await screen.findByTestId('quality-slot-0');
    expect(slot).toBeInTheDocument();

    const fileInput = container.querySelector('input[type="file"]');
    const badFile = new File(['blur'], 'blur.jpg', { type: 'image/jpeg' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    await screen.findByTestId('image-quality-notice');
    expect(donationApi.uploadItemPhoto).not.toHaveBeenCalled();

    // Retake clears warning without uploading
    fireEvent.click(screen.getByRole('button', { name: /Retake/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('image-quality-notice')).not.toBeInTheDocument();
    });
    expect(donationApi.uploadItemPhoto).not.toHaveBeenCalled();

    // Choose again and click Use anyway -> proceeds with upload!
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await screen.findByTestId('image-quality-notice');
    fireEvent.click(screen.getByRole('button', { name: /Use anyway/i }));

    await waitFor(() => {
      expect(donationApi.uploadItemPhoto).toHaveBeenCalledTimes(1);
    });
  });
});
