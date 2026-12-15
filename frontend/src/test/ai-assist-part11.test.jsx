import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import SimilarPhotosPanel from '../components/risk/SimilarPhotosPanel';
import ItemReviewCard from '../components/verification/ItemReviewCard';
import * as riskApi from '../api/risk.api';
import * as donationApi from '../api/donation.api';

const mockFeatures = {
  photoCompare: true,
  imageQuality: true,
  categories: true,
  pharmacistAssist: false,
};

vi.mock('../hooks/usePublicConfig', () => ({
  default: () => ({ config: { features: mockFeatures }, loading: false }),
  usePublicConfig: () => ({ config: { features: mockFeatures }, loading: false }),
  useFeatureEnabled: (key) => ({
    enabled: mockFeatures[key] !== false,
    loading: false,
  }),
}));

vi.mock('../api/risk.api', () => ({
  getAdminRiskSimilarPhotos: vi.fn(),
  getAdminRiskPhotoBlob: vi.fn(),
}));

vi.mock('../api/donation.api', () => ({
  getItemPhotoBlob: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { _id: 'adm1', role: 'admin', name: 'Admin' } }),
}));

describe('AI Assist Pack Part 11: Side-by-Side Similar Photos & Visibility Isolation', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockFeatures.photoCompare = true;
    await i18n.changeLanguage('en');

    global.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    global.URL.revokeObjectURL = vi.fn();

    riskApi.getAdminRiskSimilarPhotos.mockResolvedValue({
      data: {
        donationId: 'don-flagged',
        donationCode: 'DON-2026-FLAG01',
        phashMaxDistance: 8,
        hasDuplicatePhotoSignal: true,
        totalFound: 1,
        cappedAt: 6,
        matches: [
          {
            matchKey: 'm1',
            matchScope: 'cross_account',
            hammingDistance: 2,
            similarityPct: 97,
            sourcePhoto: {
              donationId: 'don-flagged',
              donationCode: 'DON-2026-FLAG01',
              itemId: 'item1',
              medicineName: 'Dolo 650',
              batchNumber: 'B11',
              photoId: 'ph1',
              qualityFlags: ['blurry'],
            },
            matchedPhoto: {
              donationId: 'don-other',
              donationCode: 'DON-2026-OTHER2',
              donorRef: 'DNR-ABC123',
              itemId: 'item2',
              medicineName: 'Crocin 650',
              batchNumber: 'B22',
              photoId: 'ph2',
              qualityFlags: ['glare'],
              adminRiskRoute: '/admin/risk/don-other',
            },
          },
        ],
      },
    });
    riskApi.getAdminRiskPhotoBlob
      .mockResolvedValueOnce('blob:flagged-photo')
      .mockResolvedValueOnce('blob:matched-photo');
    donationApi.getItemPhotoBlob.mockResolvedValue('blob:item-photo');
  });

  it('renders side-by-side similar photos with Hamming distance, quality flags, redacted donor ref, compare slider & zoom lightbox', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <SimilarPhotosPanel
            donationId="don-flagged"
            signals={[{ code: 'DUPLICATE_PHOTO_CROSS_ACCOUNT', points: 30 }]}
          />
        </MemoryRouter>
      </I18nextProvider>
    );

    const section = await screen.findByTestId('similar-photos-section');
    expect(section).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId('similar-photo-match-0')).toBeTruthy();
      expect(riskApi.getAdminRiskPhotoBlob).toHaveBeenCalledTimes(2);
    });

    const text = section.textContent || '';
    expect(text).toContain('Hamming d=2');
    expect(text).toContain('DNR-ABC123');
    expect(text).toContain('DON-2026-OTHER2');
    expect(text).toContain('Photo may be blurry');
    expect(text).toContain('Photo has flash glare');

    const matchLink = screen.getByTestId('similar-match-link-0');
    expect(matchLink.getAttribute('href')).toBe('/admin/risk/don-other');

    // Swipe / compare slider
    fireEvent.click(screen.getByTestId('similar-compare-btn-0'));
    const slider = await screen.findByTestId('similar-compare-slider-0');
    fireEvent.change(slider, { target: { value: '75' } });
    expect(slider.value).toBe('75');

    // Lightbox zoom opens cleanly
    const zoomButtons = screen.getAllByRole('button', { name: /zoom/i });
    fireEvent.click(zoomButtons[0]);
    expect(screen.getByRole('button', { name: /close/i })).toBeTruthy();
  });

  it('hides SimilarPhotosPanel when photoCompare flag is off or when pharmacist views ItemReviewCard', async () => {
    mockFeatures.photoCompare = false;
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <SimilarPhotosPanel
            donationId="don-flagged"
            signals={[{ code: 'DUPLICATE_PHOTO_CROSS_ACCOUNT', points: 30 }]}
          />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(container.firstChild).toBeNull();
    expect(riskApi.getAdminRiskSimilarPhotos).not.toHaveBeenCalled();

    // Pharmacist ItemReviewCard shows neutral card without SimilarPhotosPanel
    mockFeatures.photoCompare = true;
    render(
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <ItemReviewCard
            donationId="don-flagged"
            isClaimedByMe
            item={{
              _id: 'item1',
              name: 'Dolo 650',
              batchNumber: 'B11',
              expiryDate: '2028-01-01',
              quantity: 2,
              unit: 'strip',
              medicineType: 'tablet',
              status: 'pending_verification',
              photos: [{ _id: 'ph1', qualityFlags: ['blurry'] }],
            }}
          />
        </MemoryRouter>
      </I18nextProvider>
    );
    expect(screen.queryByTestId('similar-photos-section')).toBeNull();
  });
});
