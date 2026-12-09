import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { vi } from 'vitest';
import api from '../api/axios';
import * as requirementApi from '../api/requirement.api';
import * as transferApi from '../api/transfer.api';
import * as orgApi from '../api/organization.api';
import * as authApi from '../api/auth.api';
import { AuthProvider } from '../context/AuthContext';
import NgoRequirements from '../pages/ngo/NgoRequirements';
import NgoHandoverScanPage from '../pages/ngo/NgoHandoverScanPage';
import NgoOnboarding from '../pages/ngo/NgoOnboarding';
import DonateWizard from '../pages/donor/DonateWizard';

vi.mock('html5-qrcode', () => {
  const Html5Qrcode = vi.fn().mockImplementation(() => ({
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
  }));
  Html5Qrcode.getCameras = vi.fn().mockResolvedValue([]);
  return {
    Html5QrcodeScanner: vi.fn().mockImplementation(() => ({
      render: vi.fn(),
      clear: vi.fn().mockResolvedValue(undefined),
    })),
    Html5Qrcode,
  };
});

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="mock-map">{children}</div>,
  TileLayer: () => null,
  Marker: () => null,
  Circle: () => null,
  Popup: ({ children }) => <div>{children}</div>,
  Tooltip: ({ children }) => <div>{children}</div>,
  useMapEvents: () => null,
  useMap: () => ({ setView: vi.fn(), getZoom: () => 14, fitBounds: vi.fn(), dragging: { enable: vi.fn(), disable: vi.fn() } }),
}));

vi.mock('../components/maps/leaflet/leafletSetup', () => ({
  OSM_ATTRIBUTION: 'OpenStreetMap',
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  INDIA_MAX_BOUNDS: [[6, 68], [38, 98]],
  createTealTeardropIcon: () => ({}),
}));

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));
vi.mock('../api/requirement.api', () => ({
  getMyRequirements: vi.fn().mockResolvedValue({ data: { requirements: [] } }),
  createRequirement: vi.fn(),
  updateRequirement: vi.fn(),
  closeRequirement: vi.fn(),
}));
vi.mock('../api/transfer.api', () => ({
  lookupHandoverTransfer: vi.fn(),
  receiveTransferItems: vi.fn(),
}));
vi.mock('../api/organization.api', () => ({
  getMyOrganization: vi.fn().mockResolvedValue({ data: { organization: null } }),
  createOrganization: vi.fn(),
  updateMyOrganization: vi.fn(),
  uploadDocument: vi.fn(),
  deleteDocument: vi.fn(),
  getDocumentBlob: vi.fn(),
  submitOrganization: vi.fn(),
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
    data: { minShelfLifeDays: 90, maxItems: 10, maxPhotos: 4 },
  }),
}));

describe('Section C.2 & C.3: Wizard/Form Validations & Axios Interceptors', () => {
  it('NgoRequirements shows compliance warnings for controlled and cold-chain medicines and blocks submit', async () => {
    render(
      <MemoryRouter>
        <Toaster />
        <NgoRequirements />
      </MemoryRouter>
    );

    const newBtn = await screen.findByRole('button', { name: /Post New Requirement/i });
    fireEvent.click(newBtn);

    const medInput = await screen.findByPlaceholderText(/Paracetamol 500mg, Amoxicillin/i);
    fireEvent.change(medInput, { target: { value: 'Insulin Glargine' } });
    expect(await screen.findByText(/Cold-chain items/i)).toBeInTheDocument();

    fireEvent.change(medInput, { target: { value: 'Tramadol 50mg' } });
    expect(await screen.findByText(/Controlled substances/i)).toBeInTheDocument();

    // Verify submit does not call createRequirement when complianceWarning is active
    fireEvent.click(screen.getByRole('button', { name: /Publish Requirement/i }));
    await waitFor(() => {
      expect(requirementApi.createRequirement).not.toHaveBeenCalled();
    });
  });

  it('NgoOnboarding renders 4-step wizard navigation and validates Step 1 fields before API save', async () => {
    authApi.getMe.mockResolvedValue({
      data: { user: { _id: 'ngo1', name: 'NGO User', role: 'ngo', approvalStatus: 'pending' } },
    });
    render(
      <MemoryRouter>
        <Toaster />
        <AuthProvider>
          <NgoOnboarding />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Register healthcare organization/i)).toBeInTheDocument();
    const nextBtn = await screen.findByRole('button', { name: /Next: Map Location/i });
    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(orgApi.createOrganization).not.toHaveBeenCalled();
    });
    expect(await screen.findByText(/Organization name is required/i)).toBeInTheDocument();
  });

  it('DonateWizard validates empty medicine item before advancing past step 1', async () => {
    authApi.getMe.mockResolvedValue({
      data: { user: { _id: 'don1', name: 'Donor User', role: 'donor', approvalStatus: 'not_required' } },
    });
    render(
      <MemoryRouter>
        <Toaster />
        <AuthProvider>
          <DonateWizard />
        </AuthProvider>
      </MemoryRouter>
    );

    const nextBtn = await screen.findByRole('button', { name: /Next Step/i });
    fireEvent.click(nextBtn);
    expect(await screen.findByText(/Please provide medicine name for item #1/i)).toBeInTheDocument();
  });

  it('NgoHandoverScanPage switches to manual input, enables verify button, and surfaces invalid-token error', async () => {
    transferApi.lookupHandoverTransfer.mockRejectedValueOnce({
      response: { data: { message: 'Invalid handover token. 4 attempt(s) remaining.' } },
    });
    render(
      <MemoryRouter>
        <NgoHandoverScanPage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Manual Code/i }));
    const verifyBtn = screen.getByRole('button', { name: /Verify Handover Pass/i });
    expect(verifyBtn).toBeDisabled();

    const codeInput = screen.getByPlaceholderText(/ABCDE-FGHIJ/i);
    fireEvent.change(codeInput, { target: { value: 'ABCDEFGHJK' } });
    expect(verifyBtn).toBeEnabled();

    fireEvent.click(verifyBtn);
    expect(await screen.findByText(/Invalid handover token\. 4 attempt\(s\) remaining\./i)).toBeInTheDocument();
  });

  it('axios response interceptor clears mb_auth_token on 401 and dispatches api-session-expired and api-rate-limited', async () => {
    sessionStorage.setItem('mb_auth_token', 'stale-jwt');
    const expiredListener = vi.fn();
    const rateListener = vi.fn();
    window.addEventListener('api-session-expired', expiredListener);
    window.addEventListener('api-rate-limited', rateListener);

    const rejectHandler = api.interceptors.response.handlers[0].rejected;

    await expect(
      rejectHandler({
        config: { url: '/donations/my' },
        response: { status: 401, data: { message: 'Token expired' }, headers: {} },
      })
    ).rejects.toBeDefined();

    expect(sessionStorage.getItem('mb_auth_token')).toBeNull();
    expect(expiredListener).toHaveBeenCalledTimes(1);

    await expect(
      rejectHandler({
        config: { url: '/donations/my' },
        response: { status: 429, data: { message: 'Rate limited' }, headers: { 'retry-after': '30' } },
      })
    ).rejects.toBeDefined();
    expect(rateListener).toHaveBeenCalledTimes(1);

    window.removeEventListener('api-session-expired', expiredListener);
    window.removeEventListener('api-rate-limited', rateListener);
  });
});
