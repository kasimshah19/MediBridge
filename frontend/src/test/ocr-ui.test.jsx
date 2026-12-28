import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import OcrScanPanel from '../components/ocr/OcrScanPanel';
import ItemReviewCard from '../components/verification/ItemReviewCard';
import DonateWizard from '../pages/donor/DonateWizard';
import * as tesseractEngine from '../utils/ocr/tesseractEngine';
import { OCR_ENGINES, getAvailableEngines } from '../utils/ocr/engines';
import * as donationApi from '../api/donation.api';

vi.mock('../utils/ocr/tesseractEngine', () => ({
  runOnDeviceOcr: vi.fn(),
  runMultiPhotoOnDeviceOcr: vi.fn(),
  terminateOcrWorker: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'u1', name: 'Test Donor', role: 'donor', phone: '9876543210' },
  }),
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

vi.mock('../api/medicine.api', () => ({
  suggestMedicines: vi.fn().mockResolvedValue({
    data: { names: ['Dolo 650'], manufacturers: ['Micro Labs Ltd'] },
  }),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: {
      minShelfLifeDays: 90,
      maxItems: 10,
      maxPhotos: 4,
      ocr: { engines: ['device'], geminiAvailable: false },
    },
  }),
}));

if (typeof URL.createObjectURL !== 'function') {
  URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
  URL.revokeObjectURL = vi.fn();
}

const makeMockFile = (name = 'strip.jpg') =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], name, { type: 'image/jpeg' });

describe('OCR UI Components, Full-Form Review Table & Engine Registry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: false, effectiveType: '4g' },
    });
  });

  it('engine registry contains ONLY the free on-device engine and renders zero Gemini controls/text', () => {
    expect(OCR_ENGINES.map((e) => e.id)).toEqual(['device']);
    expect(getAvailableEngines({ ocr: { geminiAvailable: true } }).map((e) => e.id)).toEqual([
      'device',
    ]);

    const { container } = render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
          config={{ ocr: { engines: ['device'], geminiAvailable: true } }}
        />
      </MemoryRouter>
    );

    expect(container.textContent).not.toMatch(/gemini/i);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(
      screen.getByText(/Scanned on your device\. Your photo is not uploaded for reading\./i)
    ).toBeInTheDocument();
  });

  it('warns on Data Saver / slow connection and lets donor choose manual entry', () => {
    const onClose = vi.fn();
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { saveData: true, effectiveType: '2g' },
    });

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={onClose}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/Data Saver mode is enabled/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Enter manually/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it('terminates Tesseract worker when Cancel is clicked and when scanner closes/unmounts', async () => {
    tesseractEngine.runOnDeviceOcr.mockImplementation(
      (_file, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const err = new Error('Scan cancelled');
            err.code = 'OCR_CANCELLED';
            reject(err);
          });
        })
    );

    const { unmount } = render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
          initialFile={makeMockFile()}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));
    const cancelBtn = await screen.findByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(tesseractEngine.terminateOcrWorker).toHaveBeenCalled();
    });

    unmount();
    expect(tesseractEngine.terminateOcrWorker).toHaveBeenCalledTimes(2);
  });

  it('review table ticks high/medium rows (including batch), leaves low unticked, picks candidates, and skips conflict check for untouched form defaults', async () => {
    const onApply = vi.fn();
    tesseractEngine.runOnDeviceOcr.mockResolvedValue({
      engine: 'device',
      rawText: 'Dolo 650\nB.No. BO123\nEXP 08/2027\n2-8°C',
      parsed: {
        name: {
          best: { value: 'Dolo 650', confidence: 0.91, band: 'high' },
          candidates: [{ value: 'Dolo 650', confidence: 0.91, band: 'high' }],
        },
        medicineType: {
          best: { value: 'tablet', confidence: 0.85, band: 'high' },
          candidates: [{ value: 'tablet', confidence: 0.85, band: 'high' }],
        },
        storageCondition: {
          best: { value: 'room_temperature', confidence: 0.4, band: 'low' },
          candidates: [{ value: 'room_temperature', confidence: 0.4, band: 'low' }],
        },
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
          existingValues={{
            batchNumber: 'TYPED-99',
            expiryDate: '2028-01',
            medicineType: 'tablet',
            unit: 'strip',
            storageCondition: 'room_temperature',
            dirtyFields: {},
          }}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));
    await screen.findByText(/Review detected packaging details/i);

    // High/medium ticked by default; low-confidence row unticked
    expect(screen.getByRole('checkbox', { name: /Include Batch/i })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Include Storage Condition/i })).not.toBeChecked();
    expect(screen.getByText(/Possible match, please verify/i)).toBeInTheDocument();

    // Pick alternate batch candidate
    fireEvent.click(screen.getByRole('radio', { name: 'BO123' }));
    fireEvent.click(screen.getByRole('button', { name: /Show raw text/i }));
    expect(screen.getByText(/B\.No\. BO123/i)).toBeInTheDocument();

    // Only user-typed conflicts (Batch & Expiry) appear — untouched defaults do NOT trigger false conflict
    fireEvent.click(screen.getByRole('button', { name: /Fill the form/i }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog.textContent).toMatch(/Replace these 2 values/i);
    expect(onApply).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Yes, replace values/i }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Dolo 650',
        expiryDate: '2027-08',
        manufacturingDate: '2025-09',
        batchNumber: 'BO123',
        medicineType: 'tablet',
        engine: 'device',
      })
    );
    expect(onApply.mock.calls[0][0]).not.toHaveProperty('storageCondition');
  });

  it('batch bug regression & multi-photo merge: fills whole form (leaves quantity & packaging empty + focused), uploads both scan photos, and clears chip on edit', async () => {
    const frontFile = makeMockFile('front-box.jpg');
    const backFile = makeMockFile('back-strip.jpg');

    tesseractEngine.runOnDeviceOcr
      .mockResolvedValueOnce({
        engine: 'device',
        rawText: 'Dolo 650\nParacetamol Tablets IP 650 mg\n15 Tablets\nMfd. by: ABC Pharma Ltd',
        parsed: {
          name: {
            best: { value: 'Dolo 650', confidence: 0.91, band: 'high' },
            candidates: [{ value: 'Dolo 650', confidence: 0.91, band: 'high' }],
          },
          strength: {
            best: { value: '650 mg', confidence: 0.88, band: 'high' },
            candidates: [{ value: '650 mg', confidence: 0.88, band: 'high' }],
          },
          genericName: {
            best: { value: 'Paracetamol', confidence: 0.86, band: 'high' },
            candidates: [{ value: 'Paracetamol', confidence: 0.86, band: 'high' }],
          },
          manufacturer: {
            best: { value: 'ABC Pharma Ltd', confidence: 0.88, band: 'high' },
            candidates: [{ value: 'ABC Pharma Ltd', confidence: 0.88, band: 'high' }],
          },
          medicineType: {
            best: { value: 'tablet', confidence: 0.85, band: 'high' },
            candidates: [{ value: 'tablet', confidence: 0.85, band: 'high' }],
          },
          unitsPerPack: {
            best: { value: 15, unit: 'tablets', confidence: 0.87, band: 'high' },
            candidates: [{ value: 15, unit: 'tablets', confidence: 0.87, band: 'high' }],
          },
          warnings: [],
        },
      })
      .mockResolvedValueOnce({
        engine: 'device',
        rawText: 'B.No. xy1234 EXP 08/2028',
        parsed: {
          batch: {
            best: { value: 'XY1234', confidence: 0.92, band: 'high' },
            candidates: [{ value: 'XY1234', confidence: 0.92, band: 'high' }],
          },
          expiry: {
            best: { value: '2028-08', confidence: 0.94, band: 'high' },
            candidates: [{ value: '2028-08', confidence: 0.94, band: 'high' }],
          },
          warnings: [],
        },
      });

    donationApi.createDraftDonation.mockResolvedValue({
      data: {
        _id: 'don_multi_1',
        items: [{ _id: 'med_multi_1', name: 'Dolo 650 mg', batchNumber: 'XY1234EDITED', expiryDate: '2028-08', photos: [] }],
      },
    });
    donationApi.uploadItemPhoto
      .mockResolvedValueOnce({ data: { _id: 'p1', originalName: 'front-box.jpg', size: 120 } })
      .mockResolvedValueOnce({ data: { _id: 'p2', originalName: 'back-strip.jpg', size: 120 } });
    donationApi.getItemPhotoBlob.mockResolvedValue('blob:uploaded-preview');

    render(
      <MemoryRouter>
        <DonateWizard />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Scan from photo/i }));
    const galleryInput = await screen.findByTestId('ocr-gallery-input', {}, { timeout: 5000 });
    fireEvent.change(galleryInput, { target: { files: [frontFile] } });

    fireEvent.click(await screen.findByRole('button', { name: /Add another side/i }, { timeout: 5000 }));
    fireEvent.change(galleryInput, { target: { files: [backFile] } });

    fireEvent.click(screen.getByRole('button', { name: /Read all 2 photos/i }));
    await screen.findByText(/Review detected packaging details/i, {}, { timeout: 5000 });

    fireEvent.click(screen.getByRole('button', { name: /Fill the form/i }));

    // Summary shows missing required fields, batch is uppercase applied, quantity & packaging left empty + highlighted
    await screen.findByText(/Please enter: quantity, packaging condition\./i, {}, { timeout: 5000 });
    expect(screen.getByPlaceholderText('e.g. Augmentin 625 Duo, Dolo 650')).toHaveValue('Dolo 650 mg');
    expect(screen.getByPlaceholderText('e.g. B240987')).toHaveValue('XY1234');
    expect(screen.getByPlaceholderText('e.g. Sun Pharma, Cipla')).toHaveValue('ABC Pharma Ltd');
    expect(screen.getByPlaceholderText('Enter count (e.g. 2)')).toHaveValue(null);
    expect(screen.getAllByText('Please enter this yourself').length).toBe(2);

    // Focus moves automatically to missing quantity input
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByPlaceholderText('Enter count (e.g. 2)'));
    });

    // Editing batch clears its "Filled by scan" chip (becomes scan_edited)
    const chipsBeforeEdit = screen.getAllByText('Filled by scan, please verify').length;
    expect(chipsBeforeEdit).toBeGreaterThanOrEqual(5);
    fireEvent.change(screen.getByPlaceholderText('e.g. B240987'), {
      target: { value: 'XY1234EDITED' },
    });
    expect(screen.getAllByText('Filled by scan, please verify').length).toBe(chipsBeforeEdit - 1);

    // Donor completes quantity and packaging condition manually -> autosaves & uploads BOTH photos!
    fireEvent.change(screen.getByPlaceholderText('Enter count (e.g. 2)'), {
      target: { value: '3' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sealed & Intact/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    await waitFor(() => {
      expect(donationApi.createDraftDonation).toHaveBeenCalled();
      expect(donationApi.uploadItemPhoto).toHaveBeenCalledWith('don_multi_1', 'med_multi_1', frontFile);
      expect(donationApi.uploadItemPhoto).toHaveBeenCalledWith('don_multi_1', 'med_multi_1', backFile);
    });
  });

  it('shows clear manual fallback when OCR fails or times out and on camera denied', async () => {
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'denied' }),
      },
    });
    tesseractEngine.runOnDeviceOcr.mockRejectedValue(
      new Error('Reading took too long (40s timeout).')
    );

    render(
      <MemoryRouter>
        <OcrScanPanel
          open
          onClose={vi.fn()}
          onApply={vi.fn()}
        />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Take photo/i }));
    await screen.findByText(/Camera permission was denied/i, {}, { timeout: 5000 });

    const galleryInput = screen.getByTestId('ocr-gallery-input');
    fireEvent.change(galleryInput, { target: { files: [makeMockFile('blur.jpg')] } });
    fireEvent.click(screen.getByRole('button', { name: /Read text/i }));

    await screen.findByText(/40s timeout/i, {}, { timeout: 5000 });
  });

  it('displays "Prefilled by scan" badge only for scan_device on extended fields inside pharmacist ItemReviewCard', () => {
    render(
      <MemoryRouter>
        <ItemReviewCard
          item={{
            _id: 'med_1',
            name: 'Dolo 650 mg',
            genericName: 'Paracetamol',
            manufacturer: 'Micro Labs Ltd',
            medicineType: 'tablet',
            unitsPerPack: 15,
            batchNumber: 'B240987',
            expiryDate: '2028-08-31T00:00:00Z',
            quantity: 2,
            unit: 'strip',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            isPrescriptionOnly: false,
            status: 'pending',
            fieldSources: {
              name: 'scan_device',
              genericName: 'scan_device',
              manufacturer: 'scan_edited',
              medicineType: 'scan_device',
              unitsPerPack: 'scan_device',
              batch: 'scan_device',
              expiry: 'scan_device',
              manufacturing: 'manual',
            },
            photos: [],
          }}
          isClaimedByMe
          onSelect={vi.fn()}
          onDecisionSuccess={vi.fn()}
        />
      </MemoryRouter>
    );

    const chips = screen.getAllByText('Prefilled by scan');
    // name, genericName, medicineType, unitsPerPack, batch, expiry = 6 chips (manufacturer is scan_edited)
    expect(chips.length).toBe(6);
    expect(chips[0]).toHaveAttribute(
      'title',
      'Compare with the photo carefully; automated reading can be wrong'
    );
  });
});
