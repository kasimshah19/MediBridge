import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: { geoRadiiKm: [5, 10, 25], minShelfLifeDays: 30 },
  }),
  getNearbyOrganizations: vi.fn().mockResolvedValue({
    data: {
      total: 1,
      organizations: [
        {
          _id: 'org-1',
          name: 'CareFirst Charitable Clinic',
          type: 'ngo',
          city: 'Mumbai',
          state: 'Maharashtra',
          distanceKm: 3.4,
          location: { type: 'Point', coordinates: [72.86, 19.08] },
        },
      ],
    },
  }),
  getHandoverDetails: vi.fn().mockResolvedValue({
    data: {
      claimCode: 'CLM-TEST-101',
      distanceKm: 3.4,
      donor: {
        name: 'Aarav Sharma',
        phone: '9876543210',
        pickupAddress: {
          line1: '21B Linking Road',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400050',
        },
        pickupTimings: '10 AM - 5 PM',
      },
      organization: {
        name: 'CareFirst Charitable Clinic',
        registrationNumber: 'NGO-MH-442',
        contactPerson: 'Dr. Nair',
        phone: '9123456789',
        email: 'clinic@carefirst.org',
        address: '14 Hill Road, Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400050',
      },
      items: [{ name: 'Paracetamol 500mg', quantity: 2, unit: 'strip' }],
    },
  }),
  getClaimById: vi.fn().mockResolvedValue({
    data: {
      claim: {
        _id: 'claim-1',
        donationId: {
          _id: 'don-1',
          donationCode: 'DON-001',
          location: { type: 'Point', coordinates: [72.83, 19.13] },
        },
      },
    },
  }),
  clustererClear: vi.fn(),
  clustererConstruct: vi.fn(),
}));

const mockGoogleMap = {
  panTo: vi.fn(),
  setZoom: vi.fn(),
  fitBounds: vi.fn(),
  getZoom: vi.fn(() => 12),
};

vi.mock('@vis.gl/react-google-maps', () => {
  const APILoadingStatus = {
    NOT_LOADED: 'NOT_LOADED',
    LOADING: 'LOADING',
    LOADED: 'LOADED',
    FAILED: 'FAILED',
    AUTH_FAILURE: 'AUTH_FAILURE',
  };
  const APIProviderContext = React.createContext({ status: APILoadingStatus.LOADED });
  return {
    APILoadingStatus,
    APIProviderContext,
    ColorScheme: { LIGHT: 'LIGHT', DARK: 'DARK' },
    useApiLoadingStatus: () => APILoadingStatus.LOADED,
    useMap: () => mockGoogleMap,
    useMapsLibrary: (name) => {
      if (name === 'marker') {
        return {
          AdvancedMarkerElement: vi.fn().mockImplementation((opts) => ({
            ...opts,
            addListener: vi.fn(),
            map: null,
          })),
        };
      }
      return {};
    },
    APIProvider: ({ children }) => <div data-testid="mock-google-api-provider">{children}</div>,
    Map: ({ children, colorScheme, restriction, gestureHandling }) => (
      <div
        data-testid="google-map-view"
        data-color-scheme={colorScheme}
        data-gesture={gestureHandling}
        data-north={restriction?.latLngBounds?.north}
      >
        {children}
      </div>
    ),
    AdvancedMarker: ({ children, title, onClick }) => (
      <button type="button" data-testid="google-adv-marker" aria-label={title} onClick={onClick}>
        {children}
      </button>
    ),
    InfoWindow: ({ children, onCloseClick }) => (
      <div data-testid="google-infowindow" role="dialog">
        {children}
        <button type="button" onClick={onCloseClick}>
          Close InfoWindow
        </button>
      </div>
    ),
    Pin: () => <span data-testid="google-pin" />,
  };
});

vi.mock('@googlemaps/markerclusterer', () => ({
  MarkerClusterer: vi.fn().mockImplementation((opts) => {
    apiMocks.clustererConstruct(opts);
    return { clearMarkers: apiMocks.clustererClear };
  }),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }) => <div data-testid="leaflet-backup-container">{children}</div>,
  TileLayer: () => null,
  Marker: ({ children }) => <div>{children}</div>,
  Popup: ({ children }) => <div>{children}</div>,
  Circle: () => null,
  CircleMarker: ({ children }) => <div>{children}</div>,
  Tooltip: ({ children }) => <div>{children}</div>,
  useMapEvents: () => null,
  useMap: () => ({ setView: vi.fn(), getZoom: () => 12, fitBounds: vi.fn(), dragging: { enable: vi.fn(), disable: vi.fn() } }),
}));

vi.mock('../components/maps/leaflet/leafletSetup', () => ({
  OSM_ATTRIBUTION: 'OpenStreetMap',
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  INDIA_MAX_BOUNDS: [[6, 68], [38, 98]],
  createTealTeardropIcon: () => ({}),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: apiMocks.getPublicConfig,
}));
vi.mock('../api/geo.api', () => ({
  getNearbyOrganizations: apiMocks.getNearbyOrganizations,
}));
vi.mock('../api/geocode.api', () => ({
  searchLocations: vi.fn().mockResolvedValue([
    {
      label: 'Indiranagar, Bengaluru, Bengaluru Urban, Karnataka 560038',
      lat: 12.9716,
      lng: 77.5946,
      road: '100 Feet Road',
      suburb: 'Indiranagar',
      city: 'Bengaluru',
      state_district: 'Bengaluru Urban District',
      state: 'Karnataka',
      postcode: '560038',
    },
  ]),
  reverseGeocodeLocation: vi.fn().mockResolvedValue(null),
}));
vi.mock('../api/donation.api', () => ({
  getMyDonations: vi.fn().mockResolvedValue({ data: { donations: [] } }),
}));
vi.mock('../api/claim.api', () => ({
  createClaim: vi.fn(),
  getHandoverDetails: apiMocks.getHandoverDetails,
  getClaimById: apiMocks.getClaimById,
}));
vi.mock('../api/organization.api', () => ({
  getMyOrganization: vi.fn().mockResolvedValue({
    success: true,
    data: {
      organization: {
        _id: 'org-draft-1',
        type: 'ngo',
        name: 'Seva Care Trust',
        registrationNumber: 'REG-2026-001',
        contactPerson: 'Dr. Mehta',
        email: 'seva@ngo.org',
        phone: '9876543210',
        address: 'Address Pending',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        servicesOffered: ['general_medicine'],
        verificationStatus: 'draft',
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
        documents: [],
      },
    },
  }),
  createOrganization: vi.fn(),
  updateMyOrganization: vi.fn().mockResolvedValue({
    success: true,
    data: { organization: { _id: 'org-draft-1' } },
  }),
  uploadDocument: vi.fn(),
  deleteDocument: vi.fn(),
  getDocumentBlob: vi.fn(),
  submitOrganization: vi.fn(),
}));
vi.mock('../api/auth.api', () => ({
  getMe: vi.fn().mockResolvedValue({
    data: {
      user: {
        _id: 'u-donor',
        name: 'Test Donor',
        role: 'donor',
        location: { type: 'Point', coordinates: [72.8777, 19.076] },
      },
    },
  }),
  getSession: vi.fn().mockResolvedValue({ data: { authenticated: false, user: null } }),
}));

import GoogleMapHost from '../components/maps/GoogleMapHost';
import GoogleMapProvider from '../components/maps/GoogleMapProvider';
import MapViewSwitch from '../components/maps/MapViewSwitch';
import DensitySwitch from '../components/maps/DensitySwitch';
import HandoverDetailsDrawer from '../components/matching/HandoverDetailsDrawer';
import RadiusSelector from '../components/matching/RadiusSelector';
import DonorNearby from '../pages/donor/DonorNearby';
import NgoOnboarding from '../pages/ngo/NgoOnboarding';
import { AuthProvider } from '../context/AuthContext';

describe('App-Wide Google Maps Architecture & Pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.google = {
      maps: {
        Circle: vi.fn().mockImplementation(() => ({
          setMap: vi.fn(),
          addListener: vi.fn(() => ({ remove: vi.fn() })),
          setOptions: vi.fn(),
        })),
        LatLngBounds: vi.fn().mockImplementation(() => ({ extend: vi.fn() })),
        event: { addListenerOnce: vi.fn((_m, _ev, cb) => cb()) },
      },
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  it('GoogleMapHost does not mount GoogleMapProvider on non-map routes and activates lazily once on Switch render', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'AIzaTestKey');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', 'MAP_ID_1');

    const { rerender } = render(
      <GoogleMapHost>
        <div>Landing Hero Content</div>
      </GoogleMapHost>
    );

    expect(screen.queryByTestId('mock-google-api-provider')).not.toBeInTheDocument();

    rerender(
      <GoogleMapHost>
        <MapViewSwitch
          origin={{ lat: 19.076, lng: 72.8777 }}
          radiusKm={10}
          markers={[{ id: 'm1', lat: 19.08, lng: 72.86, label: 'Clinic A', type: 'organization' }]}
        />
      </GoogleMapHost>
    );

    expect(await screen.findByTestId('mock-google-api-provider')).toBeInTheDocument();
    expect(await screen.findByTestId('google-map-view')).toHaveAttribute('data-color-scheme', 'LIGHT');
  });

  it('MapViewSwitch enforces LIGHT scheme, MarkerClusterer clustering, Escape-to-close InfoWindow, and Leaflet fallback', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'AIzaTestKey');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', 'MAP_ID_1');

    const onSelectMarker = vi.fn();
    const { rerender } = render(
      <GoogleMapProvider>
        <MapViewSwitch
          center={{ lat: 22.5, lng: 79 }}
          markers={[
            { id: 'org-1', lat: 19.08, lng: 72.86, label: 'Clinic A', type: 'organization' },
            { id: 'org-2', lat: 28.61, lng: 77.2, label: 'Clinic B', type: 'organization' },
          ]}
          selectedId="org-1"
          onSelectMarker={onSelectMarker}
          clustering={true}
        />
      </GoogleMapProvider>
    );

    expect(await screen.findByTestId('google-map-view')).toBeInTheDocument();
    await waitFor(() => expect(apiMocks.clustererConstruct).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('google-infowindow')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onSelectMarker).toHaveBeenCalledWith(null);

    // Missing credentials render LeafletMapView silently (no backup banner)
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', '');
    rerender(
      <MapViewSwitch
        center={{ lat: 22.5, lng: 79 }}
        markers={[{ id: 'org-1', lat: 19.08, lng: 72.86, label: 'Clinic A', type: 'organization' }]}
      />
    );
    expect(await screen.findByTestId('leaflet-map-view')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();
  });

  it('DensitySwitch renders city legend and never exposes raw numeric coordinates', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'AIzaTestKey');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', 'MAP_ID_1');

    const { rerender } = render(
      <GoogleMapProvider>
        <DensitySwitch
          points={[
            { city: 'Mumbai', lat: 19.08, lng: 72.88, count: 14 },
            { city: 'Pune', lat: 18.52, lng: 73.86, count: 5 },
          ]}
        />
      </GoogleMapProvider>
    );

    expect(await screen.findByTestId('google-map-view')).toBeInTheDocument();
    expect(screen.getByText(/Volume:/i)).toBeInTheDocument();
    expect(screen.queryByText(/19\.08/)).not.toBeInTheDocument();
    expect(screen.queryByText(/72\.88/)).not.toBeInTheDocument();

    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    rerender(<DensitySwitch points={[{ city: 'Mumbai', lat: 19.08, lng: 72.88, count: 14 }]} />);
    expect(await screen.findByTestId('leaflet-density-layer')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();
  });

  it('GoogleMapView supports Center on me callback and fitBounds with 0, 1, and multiple markers', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'AIzaTestKey');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', 'MAP_ID_1');
    const onCenterOnMe = vi.fn();
    const onMarkerClick = vi.fn();

    const { rerender } = render(
      <GoogleMapProvider>
        <MapViewSwitch
          center={{ lat: 22.5, lng: 79 }}
          markers={[]}
          showCenterOnMe={true}
          onCenterOnMe={onCenterOnMe}
        />
      </GoogleMapProvider>
    );
    expect(await screen.findByTestId('google-map-view')).toBeInTheDocument();
    await waitFor(() => expect(mockGoogleMap.panTo).toHaveBeenCalled());

    fireEvent.click(screen.getByRole('button', { name: /Center on me/i }));
    expect(onCenterOnMe).toHaveBeenCalledTimes(1);

    rerender(
      <GoogleMapProvider>
        <MapViewSwitch
          markers={[{ id: 'm1', lat: 19.08, lng: 72.86, label: 'Single Clinic', type: 'organization' }]}
          onMarkerClick={onMarkerClick}
        />
      </GoogleMapProvider>
    );
    await waitFor(() => expect(mockGoogleMap.setZoom).toHaveBeenCalledWith(13));
    fireEvent.click(screen.getByRole('button', { name: 'Single Clinic' }));
    expect(onMarkerClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'm1' }));

    rerender(
      <GoogleMapProvider>
        <MapViewSwitch
          origin={{ lat: 19.076, lng: 72.8777 }}
          radiusKm={10}
          markers={[
            { id: 'm1', lat: 19.08, lng: 72.86, label: 'Clinic 1', type: 'organization' },
            { id: 'm2', lat: 19.12, lng: 72.84, label: 'Clinic 2', type: 'organization' },
          ]}
        />
      </GoogleMapProvider>
    );
    await waitFor(() => expect(mockGoogleMap.fitBounds).toHaveBeenCalled());
  });

  it('NgoOnboarding blocks Step 2 advance until a facility pin is confirmed and restores pin when resuming non-pending draft', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');

    render(
      <MemoryRouter>
        <AuthProvider>
          <NgoOnboarding />
        </AuthProvider>
      </MemoryRouter>
    );

    await screen.findByDisplayValue('Seva Care Trust');
    const nextStep1 = await screen.findByRole('button', { name: /Next: Map Location/i });
    fireEvent.click(nextStep1);
    await waitFor(() => expect(screen.getByText(/Step 2: Location & Service Center Pin/i)).toBeInTheDocument());

    // Without clicking map / confirming pin, Next: Documents stays blocked
    const orgApi = await import('../api/organization.api');
    orgApi.updateMyOrganization.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /Next: Documents/i }));
    expect(orgApi.updateMyOrganization).not.toHaveBeenCalled();

    // Search Bengaluru via Nominatim Leaflet picker to confirm pin -> Step 2 saves { location: { lat, lng } } and advances
    const searchInput = await screen.findByRole(
      'combobox',
      { name: /Search pickup address/i },
      { timeout: 5000 }
    );
    fireEvent.change(searchInput, { target: { value: 'Bengaluru' } });
    fireEvent.click(await screen.findByRole('button', { name: /Indiranagar, Bengaluru/i }));
    fireEvent.click(screen.getByRole('button', { name: /Next: Documents/i }));
    await waitFor(() => expect(orgApi.updateMyOrganization).toHaveBeenCalled());
    const saved = orgApi.updateMyOrganization.mock.calls[0][0];
    expect(saved.location).toEqual({ lat: 12.9716, lng: 77.5946 });
  });

  it('RadiusSelector and DonorNearby load radii from /api/public/config dynamically', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');

    render(
      <MemoryRouter>
        <AuthProvider>
          <DonorNearby />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(apiMocks.getPublicConfig).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: '25 km' })).toBeInTheDocument();
  });

  it('RadiusSelector renders explicit radii prop when supplied', () => {
    const onChange = vi.fn();
    render(<RadiusSelector value={10} radii={[3, 10, 30]} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '30 km' }));
    expect(onChange).toHaveBeenCalledWith(30);
  });

  it('HandoverDetailsDrawer renders accepted pickup preview and safe Get directions links', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');

    render(
      <HandoverDetailsDrawer
        isOpen={true}
        onClose={vi.fn()}
        claimId="claim-1"
        userRole="ngo"
      />
    );

    const pickupDirLink = await screen.findByRole('link', { name: /Get directions to pickup/i });
    expect(pickupDirLink).toHaveAttribute('target', '_blank');
    expect(pickupDirLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(pickupDirLink).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=19.130000,72.830000'
    );

    const orgDirLink = screen.getByRole('link', { name: /Get directions to organization/i });
    expect(orgDirLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(orgDirLink.getAttribute('href')).toContain(
      'https://www.google.com/maps/dir/?api=1&destination='
    );
  });
});
