import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OcrScanPanel from '../components/ocr/OcrScanPanel';
import ItemReviewCard from '../components/verification/ItemReviewCard';
import DonateWizard from '../pages/donor/DonateWizard';
import * as tesseractEngine from '../utils/ocr/tesseractEngine';
import * as ocrApi from '../api/ocr.api';
import * as donationApi from '../api/donation.api';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'u1', name: 'Test Donor', role: 'donor', phone: '9876543210' },
  }),
}));

vi.mock('../utils/ocr/tesseractEngine', () => ({
  runOnDeviceOcr: vi.fn(),
  terminateOcrWorker: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../api/ocr.api', () => ({
  scanMedicineWithGemini: vi.fn(),
}));

vi.mock('../api/donation.api', () => ({
  createDraftDonation: vi.fn(),
  getDonationById: vi.fn(),
  updateDraftDonation: vi.fn(),
  uploadItemPhoto: vi.fn(),
  deleteItemPhoto: vi.fn(),
  getItemPhotoBlob: vi.fn(),
  submitDonation: vi.fn(),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: {
      minShelfLifeDays: 90,
      maxItems: 10,
      maxPhotos: 4,
      ocr: { geminiAvailable: false, dailyLimitPerUser: 10 },
    },
  }),
}));

if (typeof URL.createObjectURL !== 'function') {
  URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
  URL.revokeObjectURL = vi.fn();
}

const makeMockFile = (name = 'strip.jpg') =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], name, { type: 'image/jpeg' });

describe('OCR UI Components', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides Gemini option when geminiAvailable is false and keeps privacy footer local', () => {
    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
          config={{ ocr: { geminiAvailable: false } }}
        />
      </MemoryRouter>
    );

    expect(screen.queryByText(/Use Gemini \(more accurate\)/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Scanned on your device\. Your photo is not uploaded for reading\./i)).toBeInTheDocument();
  });

  it('gates Gemini behind unchecked explicit consent checkbox and updates privacy footer when selected', () => {
    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
          config={{ ocr: { geminiAvailable: true, dailyLimitPerUser: 10 } }}
        />
      </MemoryRouter>
    );

    const geminiRadio = screen.getByRole('radio', { name: /Use Gemini \(more accurate\)/i });
    fireEvent.click(geminiRadio);

    expect(
      screen.getByText(/Read by Gemini · Photo sent securely to MediBridge server/i)
    ).toBeInTheDocument();

    const scanBtn = screen.getByRole('button', { name: /Read with Gemini/i });
    expect(scanBtn).toBeDisabled();

    const consentBox = screen.getByRole('checkbox', {
      name: /My photo will be sent to Google's Gemini service/i,
    });
    expect(consentBox).not.toBeChecked();
    fireEvent.click(consentBox);
    expect(scanBtn).toBeEnabled();
  });

  it('cancels an active on-device scan and terminates the Tesseract worker', async () => {
    tesseractEngine.runOnDeviceOcr.mockImplementation(
      (_file, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const err = new Error('OCR_CANCELLED');
            err.name = 'AbortError';
            reject(err);
          });
        })
    );

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
          config={{ ocr: { geminiAvailable: false } }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));
    const cancelBtn = await screen.findByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(tesseractEngine.terminateOcrWorker).toHaveBeenCalled();
    });
  });

  it('prompts before overwriting typed fields and supports alternative batch candidates & raw text toggle', async () => {
    const onApply = vi.fn();
    tesseractEngine.runOnDeviceOcr.mockResolvedValue({
      engine: 'device',
      rawText: 'BATCH NO. BO123\nEXP. 08/2027',
      parsed: {
        expiry: {
          best: { value: '2027-08', confidence: 0.9, band: 'high' },
          candidates: [{ value: '2027-08', confidence: 0.9, band: 'high' }],
        },
        manufacturing: {
          best: { value: '2025-09', confidence: 0.85, band: 'high' },
          candidates: [{ value: '2025-09', confidence: 0.85, band: 'high' }],
        },
        batch: {
          best: { value: 'B0123', confidence: 0.72, band: 'medium' },
          candidates: [
            { value: 'B0123', confidence: 0.72, band: 'medium' },
            { value: 'BO123', confidence: 0.57, band: 'medium' },
          ],
        },
        warnings: [],
      },
    });

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={onApply}
          initialFile={makeMockFile()}
          existingValues={{ batchNumber: 'TYPED-99', expiryDate: '2028-01' }}
          config={{ ocr: { geminiAvailable: false } }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));

    await screen.findByText(/Suggested medicine details/i);

    // Choose alternative batch candidate
    fireEvent.click(screen.getByRole('radio', { name: 'BO123' }));

    // Collapsible raw text check
    fireEvent.click(screen.getByRole('button', { name: /Show raw text/i }));
    expect(screen.getByText(/BATCH NO\. BO123/i)).toBeInTheDocument();

    // Clicking Use these values triggers overwrite confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: /Use these values/i }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Yes, replace values/i }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        expiryDate: '2027-08',
        manufacturingDate: '2025-09',
        batchNumber: 'BO123',
        engine: 'device',
      })
    );
  });

  it('offers fallback to free on-device reader when Gemini fails', async () => {
    ocrApi.scanMedicineWithGemini.mockRejectedValue({
      response: { data: { message: 'Cloud vision unavailable' } },
    });
    tesseractEngine.runOnDeviceOcr.mockResolvedValue({
      engine: 'device',
      rawText: 'EXP 04/2028 DEV-44',
      parsed: {
        expiry: {
          best: { value: '2028-04', confidence: 0.85, band: 'high' },
          candidates: [{ value: '2028-04', confidence: 0.85, band: 'high' }],
        },
        manufacturing: { best: null, candidates: [] },
        batch: {
          best: { value: 'DEV-44', confidence: 0.85, band: 'high' },
          candidates: [{ value: 'DEV-44', confidence: 0.85, band: 'high' }],
        },
        warnings: [],
      },
    });

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
          config={{ ocr: { geminiAvailable: true } }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('radio', { name: /Use Gemini \(more accurate\)/i }));
    fireEvent.click(screen.getByRole('checkbox', { name: /My photo will be sent to Google's Gemini service/i }));
    fireEvent.click(screen.getByRole('button', { name: /Read with Gemini/i }));

    const fallbackBtn = await screen.findByRole('button', {
      name: /Use free on-device reader instead/i,
    });
    fireEvent.click(fallbackBtn);

    await screen.findByText('DEV-44');
    expect(tesseractEngine.runOnDeviceOcr).toHaveBeenCalled();
  });

  it('shows camera denied fallback guidance when camera permission is denied', async () => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'denied' }),
      },
    });

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          config={{ ocr: { geminiAvailable: false } }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Take photo/i }));
    await screen.findByText(/Camera permission was denied/i);
  });

  it('displays "Prefilled by scan" badge with tooltip on pharmacist ItemReviewCard when scan-sourced', () => {
    render(
      <ItemReviewCard
        donationId="don1"
        item={{
          _id: 'med1',
          name: 'Paracetamol 650',
          batchNumber: 'PC-2026',
          expiryDate: '2028-06-30',
          quantity: 5,
          unit: 'strip',
          packagingCondition: 'sealed',
          status: 'pending',
          fieldSources: {
            batch: 'scan_device',
            expiry: 'scan_gemini',
            manufacturing: 'manual',
          },
          photos: [],
        }}
        isClaimedByMe={false}
        onDecisionSuccess={vi.fn()}
      />
    );

    const chips = screen.getAllByText('Prefilled by scan');
    expect(chips.length).toBeGreaterThanOrEqual(1);
    expect(chips[0]).toHaveAttribute(
      'title',
      'Compare with the photo carefully; automated reading can be wrong'
    );
  });

  it('DonateWizard shows "Filled by scan, please verify" chip, clears it on edit, and uploads queued photo on Next Step', async () => {
    window.scrollTo = vi.fn();
    tesseractEngine.runOnDeviceOcr.mockResolvedValue({
      engine: 'device',
      rawText: 'EXP 08/2028 B.NO: WIZ409',
      parsed: {
        expiry: {
          best: { value: '2028-08', confidence: 0.92, band: 'high' },
          candidates: [{ value: '2028-08', confidence: 0.92, band: 'high' }],
        },
        manufacturing: { best: null, candidates: [] },
        batch: {
          best: { value: 'WIZ409', confidence: 0.9, band: 'high' },
          candidates: [{ value: 'WIZ409', confidence: 0.9, band: 'high' }],
        },
        warnings: [],
      },
    });
    donationApi.createDraftDonation.mockResolvedValue({
      data: {
        _id: 'don_wiz_1',
        items: [{ _id: 'med_wiz_1', name: 'Dolo 650', batchNumber: 'WIZ409', expiryDate: '2028-08', photos: [] }],
      },
    });
    donationApi.uploadItemPhoto.mockResolvedValue({
      data: { _id: 'photo_1', originalName: 'strip.jpg', size: 120 },
    });
    donationApi.getItemPhotoBlob.mockResolvedValue('blob:uploaded-preview');

    render(
      <MemoryRouter>
        <DonateWizard />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Scan from photo/i }));
    const galleryInput = await screen.findByTestId('ocr-gallery-input');
    const photoFile = makeMockFile('wizard-strip.jpg');
    fireEvent.change(galleryInput, { target: { files: [photoFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));
    await screen.findByText(/Suggested medicine details/i);
    fireEvent.click(screen.getByRole('button', { name: /Use these values/i }));

    // Two scan chips appear (batch & expiry)
    expect(screen.getAllByText('Filled by scan, please verify').length).toBe(2);

    // Edit batch manually -> only expiry keeps "Filled by scan" chip
    fireEvent.change(screen.getByPlaceholderText('e.g. Augmentin 625 Duo, Dolo 650'), {
      target: { value: 'Dolo 650' },
    });
    const batchInput = screen.getByPlaceholderText('e.g. B240987');
    fireEvent.change(batchInput, { target: { value: 'WIZ409EDITED' } });
    expect(screen.getAllByText('Filled by scan, please verify').length).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    await waitFor(() => {
      expect(donationApi.createDraftDonation).toHaveBeenCalled();
      expect(donationApi.uploadItemPhoto).toHaveBeenCalledWith('don_wiz_1', 'med_wiz_1', photoFile);
    });
  });
});
