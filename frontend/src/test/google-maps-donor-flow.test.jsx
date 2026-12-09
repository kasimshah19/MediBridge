import { useState } from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { vi } from 'vitest';

const googleMockState = vi.hoisted(() => ({
  status: 'LOADED',
  triggerProviderError: false,
  panToSpy: vi.fn(),
  setZoomSpy: vi.fn(),
  currentZoom: 5,
  fetchSuggestionsSpy: vi.fn(),
  fetchFieldsSpy: vi.fn(),
  geocodeSpy: vi.fn(),
  sessionTokenInstances: 0,
  lastApiProviderProps: null,
  lastMapProps: null,
  lastMarkerProps: null,
  apiProviderRenderCount: 0,
}));

vi.mock('@vis.gl/react-google-maps', () => {
  const React = require('react');
  const APILoadingStatus = {
    NOT_LOADED: 'NOT_LOADED',
    LOADING: 'LOADING',
    LOADED: 'LOADED',
    FAILED: 'FAILED',
    AUTH_FAILURE: 'AUTH_FAILURE',
  };
  const ColorScheme = {
    DARK: 'DARK',
    LIGHT: 'LIGHT',
    FOLLOW_SYSTEM: 'FOLLOW_SYSTEM',
  };

  function APIProvider({ children, onLoad, onError, ...props }) {
    googleMockState.lastApiProviderProps = props;
    googleMockState.apiProviderRenderCount += 1;

    React.useEffect(() => {
      if (googleMockState.triggerProviderError) {
        onError?.(new Error('Script load failed'));
      } else if (googleMockState.status === 'LOADED') {
        onLoad?.();
      }
    }, [onLoad, onError]);

    return <div data-testid="google-api-provider">{children}</div>;
  }

  function Map({ children, onClick, ...props }) {
    googleMockState.lastMapProps = props;
    return (
      <div
        data-testid="google-map"
        onClick={() =>
          onClick?.({
            detail: {
              latLng: { lat: () => 19.1136, lng: () => 72.8697 },
            },
          })
        }
      >
        {children}
      </div>
    );
  }

  function AdvancedMarker({ children, position, onDragEnd, title }) {
    googleMockState.lastMarkerProps = { position, title, onDragEnd };
    return (
      <div
        data-testid="google-advanced-marker"
        data-lat={position?.lat}
        data-lng={position?.lng}
        data-title={title}
      >
        <button
          type="button"
          data-testid="mock-drag-inside"
          onClick={(e) => {
            e.stopPropagation();
            onDragEnd?.({
              latLng: { lat: () => 19.0822, lng: () => 72.8812 },
            });
          }}
        >
          Drag Inside India
        </button>
        <button
          type="button"
          data-testid="mock-drag-outside"
          onClick={(e) => {
            e.stopPropagation();
            onDragEnd?.({
              latLng: { lat: () => 51.5074, lng: () => -0.1278 },
            });
          }}
        >
          Drag Outside India
        </button>
        {children}
      </div>
    );
  }

  function Pin({ background }) {
    return <span data-testid="google-pin" data-bg={background} />;
  }

  const mockMapInstance = {
    panTo: googleMockState.panToSpy,
    setZoom: googleMockState.setZoomSpy,
    getZoom: () => googleMockState.currentZoom,
  };
  const mockPlacesLib = {
    AutocompleteSessionToken: class MockSessionToken {
      constructor() {
        googleMockState.sessionTokenInstances += 1;
        this.tokenId = googleMockState.sessionTokenInstances;
      }
    },
    AutocompleteSuggestion: {
      fetchAutocompleteSuggestions: googleMockState.fetchSuggestionsSpy,
    },
  };
  const mockGeocodingLib = {
    Geocoder: class MockGeocoder {
      geocode(req) {
        return googleMockState.geocodeSpy(req);
      }
    },
  };

  return {
    APILoadingStatus,
    ColorScheme,
    APIProvider,
    Map,
    AdvancedMarker,
    Pin,
    useApiLoadingStatus: () => googleMockState.status,
    useMap: () => mockMapInstance,
    useMapsLibrary: (name) => {
      if (name === 'places') return mockPlacesLib;
      if (name === 'geocoding') return mockGeocodingLib;
      return null;
    },
  };
});

vi.mock('react-leaflet', () => {
  const React = require('react');
  const MockLeafletMapContainer = React.forwardRef(function MockLeafletMapContainer(
    { children },
    _ref
  ) {
    return <div data-testid="leaflet-map-fallback">{children}</div>;
  });
  const MockLeafletMarker = React.forwardRef(function MockLeafletMarker() {
    return null;
  });
  return {
    MapContainer: MockLeafletMapContainer,
    TileLayer: () => null,
    Marker: MockLeafletMarker,
    Circle: () => null,
    useMapEvents: () => null,
    useMap: () => ({ setView: vi.fn(), getZoom: () => 14, fitBounds: vi.fn(), dragging: { enable: vi.fn(), disable: vi.fn() } }),
  };
});

vi.mock('../components/maps/leaflet/leafletSetup', () => ({
  OSM_ATTRIBUTION: 'OpenStreetMap',
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  INDIA_MAX_BOUNDS: [[6, 68], [38, 98]],
  createTealTeardropIcon: () => ({}),
}));

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn().mockResolvedValue({
    data: { user: { _id: 'don1', name: 'Aarav', role: 'donor', approvalStatus: 'not_required', phone: '9876543210', city: 'Mumbai', state: 'Maharashtra' } },
  }),
  getSession: vi.fn().mockResolvedValue({
    data: { authenticated: true, user: { _id: 'don1', name: 'Aarav', role: 'donor', approvalStatus: 'not_required', phone: '9876543210', city: 'Mumbai', state: 'Maharashtra' } },
  }),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

const donationApiMocks = vi.hoisted(() => ({
  createDraftDonation: vi.fn(),
  getDonationById: vi.fn(),
  updateDraftDonation: vi.fn(),
  uploadItemPhoto: vi.fn(),
  deleteItemPhoto: vi.fn(),
  getItemPhotoBlob: vi.fn().mockResolvedValue('blob:photo-preview'),
  submitDonation: vi.fn(),
}));

vi.mock('../api/donation.api', () => donationApiMocks);

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: { minShelfLifeDays: 90, maxItems: 10, maxPhotos: 4 },
  }),
}));

import GoogleMapProvider from '../components/maps/GoogleMapProvider';
import GoogleLocationPicker from '../components/maps/GoogleLocationPicker';
import LocationPickerSwitch from '../components/maps/LocationPickerSwitch';
import PreviewSwitch from '../components/maps/PreviewSwitch';
import DonateWizard from '../pages/donor/DonateWizard';
import { AuthProvider } from '../context/AuthContext';

describe('Google Maps Donor Donation Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.scrollTo = vi.fn();
    googleMockState.status = 'LOADED';
    googleMockState.triggerProviderError = false;
    googleMockState.sessionTokenInstances = 0;
    googleMockState.apiProviderRenderCount = 0;
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-api-key');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', 'test-map-id');

    googleMockState.fetchSuggestionsSpy.mockResolvedValue({
      suggestions: [
        {
          placePrediction: {
            placeId: 'place-andheri',
            text: { text: 'Andheri West, Mumbai, Maharashtra 400053, India' },
            toPlace: () => ({
              location: { lat: () => 19.1363, lng: () => 72.8296 },
              formattedAddress: 'Link Road, Andheri West, Mumbai, Maharashtra 400053, India',
              addressComponents: [
                { longText: 'Link Road', types: ['route'] },
                { longText: 'Andheri West', types: ['sublocality_level_1'] },
                { longText: 'Mumbai', types: ['locality'] },
                { longText: 'Maharashtra', types: ['administrative_area_level_1'] },
                { longText: '400053', types: ['postal_code'] },
              ],
              fetchFields: googleMockState.fetchFieldsSpy.mockResolvedValue(undefined),
            }),
          },
        },
      ],
    });

    googleMockState.geocodeSpy.mockResolvedValue({
      results: [
        {
          formatted_address: 'Bandra Kurla Complex, Mumbai, Maharashtra 400051, India',
          address_components: [
            { long_name: 'Bandra Kurla Complex', types: ['sublocality_level_1'] },
            { long_name: 'Mumbai', types: ['locality'] },
            { long_name: 'Maharashtra', types: ['administrative_area_level_1'] },
            { long_name: '400051', types: ['postal_code'] },
          ],
        },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.gm_authFailure;
  });

  it('LocationPickerSwitch selects Google when configured and falls back to Leaflet on missing key, script error, or gm_authFailure', async () => {
    // 1. Configured & healthy -> renders Google map without backup notice
    const view1 = render(
      <LocationPickerSwitch value={null} onChange={vi.fn()} onAddressResolved={vi.fn()} />
    );
    expect(await screen.findByTestId('google-map')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();
    view1.unmount();

    // 2. Missing key -> renders Leaflet silently without backup notice
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    const view2 = render(
      <LocationPickerSwitch value={null} onChange={vi.fn()} onAddressResolved={vi.fn()} />
    );
    expect(await screen.findByTestId('leaflet-map-fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();
    view2.unmount();

    // 3. Script load failure -> falls back to Leaflet
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'test-api-key');
    googleMockState.triggerProviderError = true;
    const view3 = render(
      <LocationPickerSwitch value={null} onChange={vi.fn()} onAddressResolved={vi.fn()} />
    );
    expect(await screen.findByTestId('leaflet-map-fallback')).toBeInTheDocument();
    expect(screen.getByText('Showing the backup map')).toBeInTheDocument();
    view3.unmount();

    // 4. gm_authFailure fires -> switches to Leaflet backup automatically
    googleMockState.triggerProviderError = false;
    const view4 = render(
      <GoogleMapProvider apiKey="test-api-key" mapId="test-map-id">
        <LocationPickerSwitch value={null} onChange={vi.fn()} onAddressResolved={vi.fn()} />
      </GoogleMapProvider>
    );
    expect(await screen.findByTestId('google-map')).toBeInTheDocument();
    act(() => {
      window.gm_authFailure?.();
    });
    expect(await screen.findByTestId('leaflet-map-fallback')).toBeInTheDocument();
    expect(screen.getByText('Showing the backup map')).toBeInTheDocument();
    view4.unmount();
  });

  it('GoogleLocationPicker debounces autocomplete with one session token, resolves place fields, caches reverse geocode, rejects outside India, and clears input', async () => {
    const onChange = vi.fn();
    const onAddressResolved = vi.fn();

    function ControlledPickerHarness() {
      const [val, setVal] = useState(null);
      return (
        <GoogleLocationPicker
          value={val}
          onChange={(next) => {
            setVal(next);
            onChange(next);
          }}
          onAddressResolved={onAddressResolved}
        />
      );
    }

    render(
      <GoogleMapProvider apiKey="test-api-key" mapId="test-map-id">
        <ControlledPickerHarness />
      </GoogleMapProvider>
    );

    const searchInput = await screen.findByLabelText(/Search pickup address or landmark/i);
    fireEvent.change(searchInput, { target: { value: 'Andheri West' } });

    await waitFor(
      () => {
        expect(googleMockState.fetchSuggestionsSpy).toHaveBeenCalledTimes(1);
      },
      { timeout: 1500 }
    );
    expect(googleMockState.sessionTokenInstances).toBe(1);

    const suggestionBtn = await screen.findByRole('button', { name: /Andheri West, Mumbai/i });
    fireEvent.click(suggestionBtn);

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith({ lat: 19.1363, lng: 72.8296 });
      expect(onAddressResolved).toHaveBeenCalledWith({
        line1: 'Link Road',
        area: 'Andheri West',
        city: 'Mumbai',
        district: '',
        state: 'Maharashtra',
        pincode: '400053',
        formattedAddress: 'Link Road, Andheri West, Mumbai, Maharashtra 400053, India',
      });
    });

    // Clear button resets query & session
    fireEvent.click(screen.getByRole('button', { name: /Clear address search/i }));
    expect(searchInput).toHaveValue('');

    // Drag outside India rejected without calling onChange
    const prevCallCount = onChange.mock.calls.length;
    fireEvent.click(screen.getByTestId('mock-drag-outside'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/inside India service bounds/i);
    expect(onChange).toHaveBeenCalledTimes(prevCallCount);

    // Drag inside India triggers reverse geocode once; clicking same dragged coord uses cache cleanly
    fireEvent.click(screen.getByTestId('mock-drag-inside'));
    await waitFor(
      () => {
        expect(googleMockState.geocodeSpy).toHaveBeenCalledTimes(1);
      },
      { timeout: 1500 }
    );
    expect(onChange).toHaveBeenCalledWith({ lat: 19.0822, lng: 72.8812 });

    // Drag inside with exact same coordinates hits coordinate cache -> no extra Geocoder API call
    fireEvent.click(screen.getByTestId('mock-drag-inside'));
    await new Promise((r) => setTimeout(r, 350));
    expect(googleMockState.geocodeSpy).toHaveBeenCalledTimes(1);

    // Map click moves pin and triggers reverse geocode
    fireEvent.click(screen.getByTestId('google-map'));
    await waitFor(
      () => {
        expect(onChange).toHaveBeenCalledWith({ lat: 19.1136, lng: 72.8697 });
        expect(googleMockState.geocodeSpy).toHaveBeenCalledTimes(2);
      },
      { timeout: 1500 }
    );
  });

  it('GoogleLocationPicker handles geolocation denied, timeout, and unavailable errors gracefully', async () => {
    const getCurrentPosition = vi.fn();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(
      <>
        <Toaster />
        <GoogleMapProvider apiKey="test-api-key" mapId="test-map-id">
          <GoogleLocationPicker value={null} onChange={vi.fn()} onAddressResolved={vi.fn()} />
        </GoogleMapProvider>
      </>
    );

    const gpsBtn = await screen.findByRole('button', { name: /Use my current location/i });

    // Code 1: Denied
    getCurrentPosition.mockImplementationOnce((_ok, err) => err({ code: 1 }));
    fireEvent.click(gpsBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/access was denied/i);

    // Code 3: Timeout
    getCurrentPosition.mockImplementationOnce((_ok, err) => err({ code: 3 }));
    fireEvent.click(gpsBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/timed out/i);

    // Code 2: Unavailable
    getCurrentPosition.mockImplementationOnce((_ok, err) => err({ code: 2 }));
    fireEvent.click(gpsBtn);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unavailable right now/i);
  });

  it('DonateWizard resumes draft pin, blocks Step 3 without pin, preserves manual address edits, and keeps { location: { lat, lng } } submit payload', async () => {
    donationApiMocks.getDonationById.mockResolvedValue({
      data: {
        _id: 'draft1',
        items: [
          {
            _id: 'item1',
            name: 'Amoxicillin 500mg',
            batchNumber: 'AMX-99',
            expiryDate: '2028-06',
            quantity: 10,
            unit: 'strip',
            medicineType: 'capsule',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            photos: [{ _id: 'photo1' }],
          },
        ],
        pickupAddress: { line1: 'Old Line', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
        contactPhone: '9876543210',
        preferredTimeSlot: 'Anytime (9 AM - 6 PM)',
      },
    });
    donationApiMocks.updateDraftDonation.mockResolvedValue({ data: { items: [] } });
    donationApiMocks.submitDonation.mockResolvedValue({ data: { _id: 'draft1', status: 'submitted', items: [] } });

    render(
      <MemoryRouter initialEntries={['/donor/donate/draft1']}>
        <Toaster />
        <AuthProvider>
          <Routes>
            <Route path="/donor/donate/:id" element={<DonateWizard />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    // Wait for draft load and advance Step 1 -> Step 2 -> Step 3
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));
    await waitFor(() => expect(donationApiMocks.updateDraftDonation).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));

    // Step 3 without a pin blocks advancing
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));
    expect(await screen.findByText(/Please set a pickup location pin on the map/i)).toBeInTheDocument();

    // Manually edit Address Line so auto-resolved pin won't overwrite it
    const line1Input = screen.getByPlaceholderText(/Plot 12, Near Civil Hospital Road/i);
    fireEvent.change(line1Input, { target: { value: 'Manual Flat 14B' } });

    // Select a suggestion -> moves pin and populates city/pincode while keeping manual line1
    const searchInput = await screen.findByLabelText(/Search pickup address or landmark/i);
    fireEvent.change(searchInput, { target: { value: 'Andheri West' } });
    fireEvent.click(await screen.findByRole('button', { name: /Andheri West, Mumbai/i }));

    await waitFor(() => {
      expect(screen.getByText(/19\.1363° N, 72\.8296° E/i)).toBeInTheDocument();
    });
    expect(line1Input).toHaveValue('Manual Flat 14B');
    expect(screen.getByLabelText(/PIN Code \(6 Digits\)/i)).toHaveValue('400053');

    // Clicking "Update address from pin" updates manually edited line1
    fireEvent.click(screen.getByRole('button', { name: /Update address from pin/i }));
    expect(line1Input).toHaveValue('Link Road');

    // Advance to Step 4 -> verify payload has exact { location: { lat, lng } } and read-only PreviewSwitch renders
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    await waitFor(() => expect(donationApiMocks.updateDraftDonation).toHaveBeenCalledTimes(2));
    const savedPayload = donationApiMocks.updateDraftDonation.mock.calls[1][1];
    expect(savedPayload.location).toEqual({ lat: 19.1363, lng: 72.8296 });
    expect(savedPayload).not.toHaveProperty('placeId');

    const mapsLink = await screen.findByRole('link', { name: /Open in Google Maps/i });
    expect(mapsLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(mapsLink).toHaveAttribute(
      'href',
      expect.stringContaining('https://www.google.com/maps/search/?api=1&query=')
    );
  });

  it('PreviewSwitch renders Open in Google Maps link with rel=noopener noreferrer and Leaflet preview silently when unconfigured', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', '');

    render(<PreviewSwitch value={{ lat: 19.076, lng: 72.8777 }} />);
    expect(await screen.findByTestId('leaflet-map-fallback')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();

    const extLink = screen.getByRole('link', { name: /Open in Google Maps/i });
    expect(extLink).toHaveAttribute('target', '_blank');
    expect(extLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(extLink).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=19.076000%2C72.877700'
    );
  });
});
