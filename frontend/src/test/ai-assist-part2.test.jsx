import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../i18n';
import DuplicateWarningNotice, {
  findLocalDraftDuplicates,
} from '../components/donations/DuplicateWarningNotice';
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

describe('AI Assist Pack Part 2: Donor Early Duplicate & Near-Duplicate Warnings', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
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
        features: { nameNormalization: true, dupWarning: true },
      },
    });
    authContext.useAuth.mockReturnValue({
      user: { _id: 'u1', name: 'Asha Donor', role: 'donor', city: 'Pune', state: 'Maharashtra', pincode: '411001', phone: '9876543210' },
    });
  });

  it('detects within-draft exact and near-duplicate cards cleanly', () => {
    const warnings = findLocalDraftDuplicates([
      { name: 'Paracetamol 500mg', batchNumber: 'B240987', expiryDate: '2027-06-30' },
      { name: 'Paracetamol Tab', batchNumber: 'b-240987', expiryDate: '2027-06-30' },
    ]);
    expect(warnings[0]?.level).toBe('exact');
    expect(warnings[0]?.otherIndex).toBe(1);
    expect(warnings[1]?.level).toBe('exact');
    expect(warnings[1]?.otherIndex).toBe(0);

    const similarWarnings = findLocalDraftDuplicates([
      { name: 'Paracetamol 500mg', batchNumber: 'B240987', expiryDate: '2027-06-30' },
      { name: 'Paracetamol 500mg', batchNumber: 'B240988', expiryDate: '2027-06-30' },
    ]);
    expect(similarWarnings[0]?.level).toBe('similar');
  });

  it('renders DuplicateWarningNotice states for likely/exact warnings and translations (en/hi/mr)', async () => {
    const onContinue = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <DuplicateWarningNotice
          serverWarning={{
            level: 'likely',
            matchedDonationId: 'don1',
            matchedDonationCode: 'DON-2026-000111',
            matchedStatus: 'under_verification',
          }}
          onContinueAnyway={onContinue}
        />
      </MemoryRouter>
    );

    expect(
      screen.getByText(/You already submitted this medicine \(DON-2026-000111/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edit existing/i })).toHaveAttribute(
      'href',
      '/donor/donations/don1'
    );
    fireEvent.click(screen.getByRole('button', { name: /Continue anyway/i }));
    expect(onContinue).toHaveBeenCalledTimes(1);

    await act(async () => {
      await i18n.changeLanguage('hi');
    });
    expect(screen.getByText(/आपने यह दवा पहले ही सबमिट की है/i)).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('mr');
    });
    expect(screen.getByText(/तुम्ही हे औषध आधीच सादर केले आहे/i)).toBeInTheDocument();

    await act(async () => {
      await i18n.changeLanguage('en');
    });

    // Exact duplicate warns server rejects at submit and omits "Continue anyway"
    rerender(
      <MemoryRouter>
        <DuplicateWarningNotice
          serverWarning={{
            level: 'exact',
            matchedDonationId: 'don2',
            matchedDonationCode: 'DON-2026-000222',
            matchedStatus: 'draft',
          }}
          onContinueAnyway={onContinue}
        />
      </MemoryRouter>
    );
    expect(
      screen.getByText(/server will reject this medicine at submission/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Continue anyway/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Edit existing/i })).toHaveAttribute(
      'href',
      '/donor/donate/don2'
    );
  });

  it('calls duplicate-check after debounce in DonateWizard Step 1 and respects disabled flag', async () => {
    donationApi.checkDonationDuplicates.mockResolvedValue({
      data: {
        hasDuplicates: true,
        matches: [
          {
            index: 0,
            level: 'likely',
            matchedDonationId: 'don3',
            matchedDonationCode: 'DON-2026-000333',
            matchedStatus: 'approved',
          },
        ],
      },
    });

    const { unmount } = render(
      <MemoryRouter>
        <DonateWizard />
      </MemoryRouter>
    );

    const nameInput = screen.getByLabelText(/Medicine Brand Name/i);
    const batchInput = screen.getByLabelText(/Batch Number/i);
    const monthSelect = screen.getByLabelText(/Expiration \(MM\/YYYY\).*month/i);
    const yearSelect = screen.getByLabelText(/Expiration \(MM\/YYYY\).*year/i);

    fireEvent.change(nameInput, { target: { value: 'Paracetamol 500mg' } });
    fireEvent.change(batchInput, { target: { value: 'B240987' } });
    fireEvent.change(monthSelect, { target: { value: '06' } });
    fireEvent.change(yearSelect, { target: { value: String(new Date().getFullYear() + 1) } });

    await waitFor(
      () => {
        expect(donationApi.checkDonationDuplicates).toHaveBeenCalled();
      },
      { timeout: 1500 }
    );
    await waitFor(() => {
      expect(screen.getByTestId('duplicate-warning-notice')).toBeInTheDocument();
    });

    unmount();

    // When dupWarning is off, duplicate-check is never invoked
    vi.clearAllMocks();
    vi.spyOn(usePublicConfigModule, 'useFeatureEnabled').mockReturnValue({
      enabled: false,
      loaded: true,
    });
    render(
      <MemoryRouter>
        <DonateWizard />
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/Medicine Brand Name/i), {
      target: { value: 'Paracetamol 500mg' },
    });
    fireEvent.change(screen.getByLabelText(/Batch Number/i), {
      target: { value: 'B240987' },
    });
    await new Promise((r) => setTimeout(r, 450));
    expect(donationApi.checkDonationDuplicates).not.toHaveBeenCalled();
  });
});
