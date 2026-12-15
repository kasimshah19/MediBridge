import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { suggestCategoryClient } from '../utils/categorySuggestions';
import OcrResultCard from '../components/ocr/OcrResultCard';
import DonateWizard from '../pages/donor/DonateWizard';
import ItemReviewCard from '../components/verification/ItemReviewCard';
import NgoFindMedicines from '../pages/ngo/NgoFindMedicines';
import AdminAnalyticsPage from '../pages/admin/AdminAnalyticsPage';
import * as ngoApi from '../api/ngo.api';
import analyticsApi from '../api/analytics.api';

const mockConfigState = {
  config: {
    minShelfLifeDays: 90,
    maxItems: 10,
    maxPhotos: 4,
    geoRadiiKm: [5, 10, 25],
    features: {
      categories: true,
      nameNormalization: true,
      dupWarning: false,
      pharmacistAssist: false,
      imageQuality: false,
      matchRanking: false,
      routingSuggestions: false,
      labelLang: false,
    },
  },
  loading: false,
};

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => mockConfigState,
  usePublicConfig: () => mockConfigState,
  useFeatureEnabled: (key) => ({
    enabled: mockConfigState.config?.features?.[key] !== false,
    loading: false,
  }),
  isFeatureEnabled: (cfg, key) => cfg?.features?.[key] !== false,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: 'u1',
      name: 'Test User',
      role: 'donor',
      phone: '9876543210',
      organizationId: { location: { coordinates: [72.8777, 19.076] } },
    },
  }),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: {
      minShelfLifeDays: 90,
      maxItems: 10,
      maxPhotos: 4,
      ocr: { engines: ['device'], geminiAvailable: false },
      features: { categories: true },
    },
  }),
}));

vi.mock('../api/medicine.api', () => ({
  suggestMedicines: vi.fn().mockResolvedValue({
    data: { names: [], manufacturers: [], suggestedCategory: null },
  }),
  suggestMedicineCategory: vi.fn().mockResolvedValue({ data: { suggestion: null } }),
}));

vi.mock('../api/donation.api', () => ({
  createDraftDonation: vi.fn(),
  getDonationById: vi.fn(),
  updateDraftDonation: vi.fn(),
  uploadItemPhoto: vi.fn(),
  deleteItemPhoto: vi.fn(),
  getItemPhotoBlob: vi.fn().mockResolvedValue('blob:mock-photo'),
  submitDonation: vi.fn(),
  checkDonationDuplicates: vi.fn().mockResolvedValue({ data: { warnings: [] } }),
}));

vi.mock('../api/ngo.api', () => ({
  getAvailableMedicines: vi.fn(),
}));

vi.mock('../api/requirement.api', () => ({
  getMyRequirements: vi.fn().mockResolvedValue({ data: { requirements: [] } }),
}));

vi.mock('../api/claim.api', () => ({
  createClaim: vi.fn(),
}));

vi.mock('../api/analytics.api', () => ({
  default: {
    getOverview: vi.fn(),
    getTimeSeries: vi.fn(),
    getFunnel: vi.fn(),
    getRejections: vi.fn(),
    getExpiry: vi.fn(),
    getTopMedicines: vi.fn(),
    getOrganizations: vi.fn(),
    getPharmacists: vi.fn(),
    getGeo: vi.fn(),
    getSystem: vi.fn(),
    getCategories: vi.fn(),
  },
}));

describe('AI Assist Pack Part 9: Therapeutic Category Suggestions (Frontend)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockConfigState.config.features.categories = true;
    await i18n.changeLanguage('en');

    ngoApi.getAvailableMedicines.mockResolvedValue({
      data: {
        donations: [
          {
            _id: 'don-1',
            donationCode: 'DON-2026-000010',
            city: 'Mumbai',
            distanceKm: 2.1,
            bestMatchScore: 78,
            items: [
              {
                _id: 'med-1',
                name: 'Dolo 650',
                genericName: 'Paracetamol',
                status: 'approved',
                daysLeft: 200,
                category: 'analgesic_antipyretic',
                categorySource: 'suggested',
              },
            ],
          },
        ],
        total: 1,
      },
    });

    analyticsApi.getOverview.mockResolvedValue({ data: { current: {}, change: {} } });
    analyticsApi.getTimeSeries.mockResolvedValue({ data: { series: [] } });
    analyticsApi.getFunnel.mockResolvedValue({ data: { steps: [] } });
    analyticsApi.getRejections.mockResolvedValue({
      data: { autoScreening: [], pharmacist: [], receipt: [] },
    });
    analyticsApi.getExpiry.mockResolvedValue({ data: { distribution: {}, timeline: [] } });
    analyticsApi.getTopMedicines.mockResolvedValue({ data: { mostDonated: [], mostRequested: [] } });
    analyticsApi.getOrganizations.mockResolvedValue({ data: { organizations: [] } });
    analyticsApi.getPharmacists.mockResolvedValue({ data: { pharmacists: [] } });
    analyticsApi.getGeo.mockResolvedValue({ data: { donationCities: [] } });
    analyticsApi.getSystem.mockResolvedValue({ data: { collections: {}, security: {} } });
    analyticsApi.getCategories.mockResolvedValue({
      data: {
        categories: [{ category: 'analgesic_antipyretic', count: 5, totalQuantity: 12 }],
        minCellThreshold: 3,
        suppressedCategoriesCount: 1,
        suppressedItemsCount: 2,
        uncategorizedCount: 4,
        uncategorizedSuppressed: false,
      },
    });
  });

  it('client suggestCategoryClient resolves known generics/brands and returns null for unknown or typos', () => {
    expect(suggestCategoryClient({ name: 'Dolo 650' })?.category).toBe('analgesic_antipyretic');
    expect(suggestCategoryClient({ genericName: 'Azithromycin' })?.category).toBe('antibiotic');
    expect(suggestCategoryClient({ name: 'Omez 20mg' })?.category).toBe('antacid_gastro');
    expect(suggestCategoryClient({ name: 'Allegra 120' })?.category).toBe('antihistamine_allergy');
    expect(suggestCategoryClient({ name: 'Glycomet 500' })?.category).toBe('antidiabetic');
    expect(suggestCategoryClient({ name: 'Telma 40' })?.category).toBe('antihypertensive');
    expect(suggestCategoryClient({ genericName: 'Folic Acid' })?.category).toBe('vitamin_supplement');
    expect(suggestCategoryClient({ name: 'UnknownMagicPill' })).toBeNull();
    expect(suggestCategoryClient({ name: 'Paracetamoll' })).toBeNull();
  });

  it('OCR apply step adds Suggested Category as an UNTICKED-by-default row and honors flag gating', () => {
    const onApply = vi.fn();
    const scanResult = {
      engine: 'device',
      fields: {
        name: { best: { value: 'Dolo 650', confidence: 0.9, band: 'high' }, candidates: [] },
        batch: { best: { value: 'AB123', confidence: 0.88, band: 'high' }, candidates: [] },
        expiry: { best: { value: '2028-05', confidence: 0.9, band: 'high' }, candidates: [] },
      },
    };

    const { rerender } = render(
      <I18nextProvider i18n={i18n}>
        <OcrResultCard result={scanResult} onApply={onApply} categoriesEnabled />
      </I18nextProvider>
    );

    const catCheckbox = screen.getByRole('checkbox', { name: /Include Suggested Category/i });
    expect(catCheckbox).not.toBeChecked();

    // Without ticking category, Fill the form omits category
    fireEvent.click(screen.getByRole('button', { name: /Fill the form/i }));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0].category).toBeUndefined();

    // Ticking category includes suggested category + source 'suggested'
    onApply.mockClear();
    fireEvent.click(catCheckbox);
    expect(catCheckbox).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Fill the form/i }));
    expect(onApply.mock.calls[0][0].category).toBe('analgesic_antipyretic');
    expect(onApply.mock.calls[0][0].categorySource).toBe('suggested');

    // Editing dropdown marks categorySource 'manual'
    onApply.mockClear();
    fireEvent.change(screen.getByLabelText('Suggested Category'), {
      target: { value: 'other' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Fill the form/i }));
    expect(onApply.mock.calls[0][0].category).toBe('other');
    expect(onApply.mock.calls[0][0].categorySource).toBe('manual');

    // When flag is false, row is hidden
    rerender(
      <I18nextProvider i18n={i18n}>
        <OcrResultCard result={scanResult} onApply={onApply} categoriesEnabled={false} />
      </I18nextProvider>
    );
    expect(screen.queryByLabelText('Suggested Category')).not.toBeInTheDocument();
  });

  it('DonateWizard shows Suggested category chip for known drugs, none for unknown, supports manual edit, and respects flag', async () => {
    const { rerender } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DonateWizard />
        </MemoryRouter>
      </I18nextProvider>
    );

    await waitFor(() => {
      expect(document.getElementById('item-0-name')).toBeInTheDocument();
    });
    const nameInput = document.getElementById('item-0-name');
    fireEvent.change(nameInput, { target: { value: 'Dolo 650' } });

    const chip = await screen.findByTestId('item-category-suggestion-0');
    expect(chip).toHaveTextContent('Analgesic / Antipyretic');

    fireEvent.click(screen.getByTestId('item-category-apply-0'));
    expect(screen.getByTestId('item-category-select-0')).toHaveValue('analgesic_antipyretic');
    expect(screen.getByTestId('item-category-source-0')).toHaveTextContent(
      'Applied from suggestion (editable)'
    );

    // Manual override updates categorySource label
    fireEvent.change(screen.getByTestId('item-category-select-0'), {
      target: { value: 'other' },
    });
    expect(screen.getByTestId('item-category-source-0')).toHaveTextContent('Set manually');

    // Unknown medicine yields zero suggestion chip
    fireEvent.change(nameInput, { target: { value: 'CompletelyUnknownFormulaXYZ' } });
    expect(screen.queryByTestId('item-category-suggestion-0')).not.toBeInTheDocument();

    // Flag off hides category controls cleanly
    mockConfigState.config.features.categories = false;
    rerender(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DonateWizard />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('item-category-select-0')).not.toBeInTheDocument();
  });

  it('ItemReviewCard, NgoFindMedicines, and AdminAnalyticsPage render category info cleanly and hide when flag=false', async () => {
    // 1. Pharmacist ItemReviewCard
    const item = {
      _id: 'med-p1',
      name: 'Dolo 650',
      batchNumber: 'P123',
      expiryDate: '2028-05-01',
      quantity: 2,
      unit: 'strip',
      medicineType: 'tablet',
      packagingCondition: 'sealed',
      category: 'analgesic_antipyretic',
      categorySource: 'suggested',
      status: 'pending',
    };
    const { unmount } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <ItemReviewCard item={item} donationId="don-p1" index={0} />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.getByTestId('pharmacist-item-category')).toHaveTextContent(
      'Analgesic / Antipyretic'
    );
    unmount();

    // 2. NGO Find Medicines filter
    const { unmount: unmountNgo } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <NgoFindMedicines />
        </MemoryRouter>
      </I18nextProvider>
    );
    const ngoFilter = await screen.findByTestId('ngo-category-filter');
    expect(await screen.findByTestId('ngo-item-category-chip')).toHaveTextContent(
      'Analgesic / Antipyretic'
    );
    fireEvent.change(ngoFilter, { target: { value: 'antibiotic' } });
    await waitFor(() => {
      expect(ngoApi.getAvailableMedicines).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 'antibiotic' })
      );
    });
    unmountNgo();

    // 3. Admin Analytics category breakdown & < 3 suppression note
    const { rerender: rerenderAdmin } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnalyticsPage />
        </MemoryRouter>
      </I18nextProvider>
    );
    const catCard = await screen.findByTestId('admin-category-analytics');
    expect(catCard).toHaveTextContent('Analgesic / Antipyretic');
    expect(catCard).toHaveTextContent('5 items');
    expect(screen.getByTestId('admin-category-suppressed-note')).toHaveTextContent(
      '1 low-volume category group(s) (2 items) suppressed under the <3 privacy rule.'
    );

    mockConfigState.config.features.categories = false;
    rerenderAdmin(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <AdminAnalyticsPage />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('admin-category-analytics')).not.toBeInTheDocument();
  });
});
