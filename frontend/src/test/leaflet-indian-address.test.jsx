import { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import {
  mapNominatimToIndianAddress,
  normalizeIndianStateName,
  INDIAN_STATES,
  hasPinAddressMismatch,
} from '../components/maps/indiaGeo';
import LocationPickerSwitch from '../components/maps/LocationPickerSwitch';
import MapViewSwitch from '../components/maps/MapViewSwitch';
import PreviewSwitch from '../components/maps/PreviewSwitch';
import DensitySwitch from '../components/maps/DensitySwitch';
import DonateWizard from '../pages/donor/DonateWizard';
import * as geocodeApi from '../api/geocode.api';
import * as donationApi from '../api/donation.api';

vi.mock('react-dropzone', () => ({
  useDropzone: () => ({
    getRootProps: () => ({}),
    getInputProps: () => ({}),
    isDragActive: false,
  }),
}));

vi.mock('../api/auth.api', () => ({
  getMe: vi.fn().mockResolvedValue({
    data: { user: { _id: 'don1', name: 'Asha', role: 'donor', phone: '9876543210' } },
  }),
  getSession: vi.fn().mockResolvedValue({
    data: { authenticated: true, user: { _id: 'don1', name: 'Asha', role: 'donor', phone: '9876543210' } },
  }),
}));

vi.mock('../api/public.api', () => ({
  getPublicConfig: vi.fn().mockResolvedValue({
    data: { minShelfLifeDays: 90, maxItems: 10, maxPhotos: 4, geoRadiiKm: [5, 10, 20] },
  }),
}));

vi.mock('../api/donation.api', () => ({
  createDraftDonation: vi.fn().mockResolvedValue({
    data: { _id: 'draft-1', items: [{ _id: 'item-1', name: 'Crocin', photos: [] }] },
  }),
  getDonationById: vi.fn(),
  updateDraftDonation: vi.fn().mockResolvedValue({
    data: { _id: 'draft-1', items: [{ _id: 'item-1', name: 'Crocin', photos: [{ _id: 'ph1' }] }] },
  }),
  uploadItemPhoto: vi.fn(),
  deleteItemPhoto: vi.fn(),
  getItemPhotoBlob: vi.fn().mockResolvedValue('blob:mock'),
  submitDonation: vi.fn(),
}));

const leafletMockState = vi.hoisted(() => ({
  lastCircleProps: null,
  lastMapClick: null,
  lastMarkerDragEnd: null,
  scriptAppendSpy: null,
}));

vi.mock('react-leaflet', () => {
  const React = require('react');
  return {
    MapContainer: React.forwardRef(function MockMap({ children }, _ref) {
      return <div data-testid="leaflet-container-mock">{children}</div>;
    }),
    TileLayer: ({ attribution }) => (
      <div data-testid="osm-tile-attribution">{attribution}</div>
    ),
    Marker: ({ eventHandlers }) => {
      leafletMockState.lastMarkerDragEnd = eventHandlers?.dragend || null;
      return <div data-testid="leaflet-marker-mock" />;
    },
    Circle: (props) => {
      leafletMockState.lastCircleProps = props;
      return (
        <div
          data-testid="leaflet-accuracy-circle"
          data-radius={String(props.radius)}
        />
      );
    },
    CircleMarker: ({ children }) => <div>{children}</div>,
    Popup: ({ children }) => <div>{children}</div>,
    Tooltip: ({ children }) => <div>{children}</div>,
    useMapEvents: (handlers) => {
      leafletMockState.lastMapClick = handlers?.click || null;
      return null;
    },
    useMap: () => ({
      setView: vi.fn(),
      getZoom: () => 14,
      fitBounds: vi.fn(),
      dragging: { enable: vi.fn(), disable: vi.fn() },
    }),
  };
});

vi.mock('../components/maps/leaflet/leafletSetup', () => ({
  OSM_ATTRIBUTION: '&copy; OpenStreetMap contributors',
  OSM_TILE_URL: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  INDIA_MAX_BOUNDS: [[6, 68], [38, 98]],
  createTealTeardropIcon: () => ({}),
}));

vi.mock('../api/geocode.api', () => ({
  searchLocations: vi.fn(),
  reverseGeocodeLocation: vi.fn(),
}));

import { AuthProvider } from '../context/AuthContext';
import LeafletLocationPicker from '../components/maps/leaflet/LeafletLocationPicker';

describe('mapNominatimToIndianAddress pure mapper', () => {
  it('maps Dondaicha (Dhule district, Maharashtra, 425408) accurately', () => {
    const mapped = mapNominatimToIndianAddress({
      house_number: '14',
      road: 'Station Road',
      hamlet: 'Dondaicha',
      town: 'Dondaicha',
      county: 'Shindkheda',
      state_district: 'Dhule District',
      state: 'Maharashtra',
      postcode: '425408',
      display_name: 'Station Road, Dondaicha, Shindkheda, Dhule District, Maharashtra, 425408, India',
    });

    expect(mapped).toMatchObject({
      line1: '14, Station Road',
      area: 'Dondaicha',
      city: 'Dondaicha',
      district: 'Dhule',
      state: 'Maharashtra',
      pincode: '425408',
    });
  });

  it('maps a small village with hamlet and county (no state_district)', () => {
    const mapped = mapNominatimToIndianAddress({
      hamlet: 'Borgaon Pada',
      village: 'Waghode',
      county: 'Sindkheda',
      state: 'Maharashtra',
      postcode: '425408',
    });

    expect(mapped.area).toBe('Borgaon Pada');
    expect(mapped.city).toBe('Waghode');
    expect(mapped.district).toBe('Sindkheda');
    expect(mapped.state).toBe('Maharashtra');
    expect(mapped.pincode).toBe('425408');
  });

  it('maps a Mumbai metro suburb accurately', () => {
    const mapped = mapNominatimToIndianAddress({
      road: 'Link Road',
      suburb: 'Andheri West',
      city: 'Mumbai',
      state_district: 'Mumbai Suburban',
      state: 'Maharashtra',
      postcode: '400053',
    });

    expect(mapped.line1).toBe('Link Road');
    expect(mapped.area).toBe('Andheri West');
    expect(mapped.city).toBe('Mumbai');
    expect(mapped.district).toBe('Mumbai Suburban');
    expect(mapped.state).toBe('Maharashtra');
    expect(mapped.pincode).toBe('400053');
  });

  it('normalizes Delhi variants (NCT of Delhi -> Delhi) and handles missing/invalid pincodes', () => {
    expect(INDIAN_STATES).toHaveLength(36);
    expect(normalizeIndianStateName('NCT of Delhi')).toBe('Delhi');

    const delhi = mapNominatimToIndianAddress({
      neighbourhood: 'Karol Bagh',
      city_district: 'Central Delhi',
      city: 'New Delhi',
      state: 'NCT of Delhi',
      postcode: '110005',
    });
    expect(delhi.area).toBe('Karol Bagh');
    expect(delhi.city).toBe('New Delhi');
    expect(delhi.state).toBe('Delhi');
    expect(delhi.pincode).toBe('110005');

    const missingPin = mapNominatimToIndianAddress({
      village: 'Nimgaon',
      county: 'Nandurbar',
      state: 'Maharashtra',
    });
    expect(missingPin.pincode).toBe('');

    const badPinShort = mapNominatimToIndianAddress({
      city: 'Solapur',
      state: 'Maharashtra',
      postcode: '41300',
    });
    expect(badPinShort.pincode).toBe('');

    const badPinZero = mapNominatimToIndianAddress({
      city: 'Solapur',
      state: 'Maharashtra',
      postcode: '013001',
    });
    expect(badPinZero.pincode).toBe('');
  });
});

describe('Leaflet Primary Default Switch & No Google Network Script', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', '');
    leafletMockState.lastCircleProps = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders all 4 Switches on Leaflet silently without "Showing the backup map" or loading maps.googleapis.com', async () => {
    const appendSpy = vi.spyOn(document.head, 'appendChild');

    render(
      <div>
        <LocationPickerSwitch value={null} onChange={vi.fn()} />
        <MapViewSwitch center={{ lat: 21.32, lng: 74.56 }} markers={[]} />
        <PreviewSwitch value={{ lat: 21.32, lng: 74.56 }} />
        <DensitySwitch points={[{ city: 'Dhule', lat: 20.9, lng: 74.77, count: 4 }]} />
      </div>
    );

    expect(await screen.findByTestId('leaflet-location-picker')).toBeInTheDocument();
    expect(await screen.findByTestId('leaflet-map-view')).toBeInTheDocument();
    expect(await screen.findByTestId('leaflet-static-preview')).toBeInTheDocument();
    expect(await screen.findByTestId('leaflet-density-layer')).toBeInTheDocument();
    expect(screen.queryByTestId('backup-map-notice')).not.toBeInTheDocument();
    expect(screen.queryByText(/Showing the backup map/i)).not.toBeInTheDocument();

    const appendedGoogleScript = appendSpy.mock.calls.some(([node]) =>
      String(node?.src || '').includes('maps.googleapis.com')
    );
    expect(appendedGoogleScript).toBe(false);
    expect(document.querySelector('script[src*="maps.googleapis.com"]')).toBeNull();
  });
});

describe('LeafletLocationPicker watchPosition GPS, accuracy circle, warnings, search & DonateWizard integration', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '');
    vi.stubEnv('VITE_GOOGLE_MAPS_MAP_ID', '');
    leafletMockState.lastCircleProps = null;
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('picks best watchPosition reading <=50m early, draws accuracy circle, and reverse-geocodes Dondaicha', async () => {
    geocodeApi.reverseGeocodeLocation.mockResolvedValue({
      village: 'Dondaicha',
      town: 'Dondaicha',
      state_district: 'Dhule District',
      state: 'Maharashtra',
      postcode: '425408',
      lat: 21.3223,
      lng: 74.5668,
    });

    const clearWatchSpy = vi.fn();
    const watchPositionSpy = vi.fn((successCb) => {
      // First reading coarse (180m), second reading accurate (32m <= 50m -> stops early)
      setTimeout(() => {
        successCb({ coords: { latitude: 21.32, longitude: 74.56, accuracy: 180 } });
      }, 0);
      setTimeout(() => {
        successCb({ coords: { latitude: 21.3223, longitude: 74.5668, accuracy: 32 } });
      }, 5);
      return 77;
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: watchPositionSpy, clearWatch: clearWatchSpy },
    });

    const onChange = vi.fn();
    const onAddressResolved = vi.fn();

    render(
      <LeafletLocationPicker
        value={null}
        onChange={onChange}
        onAddressResolved={onAddressResolved}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }));

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith({ lat: 21.3223, lng: 74.5668 });
    });
    expect(clearWatchSpy).toHaveBeenCalledWith(77);
    expect(screen.getByText(/Accuracy about 32 m/i)).toBeInTheDocument();
    expect(screen.getByTestId('leaflet-accuracy-circle')).toHaveAttribute('data-radius', '32');
    expect(screen.queryByText(/location may be approximate/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(onAddressResolved).toHaveBeenCalledWith(
        expect.objectContaining({
          area: 'Dondaicha',
          city: 'Dondaicha',
          district: 'Dhule',
          state: 'Maharashtra',
          pincode: '425408',
        })
      );
    });
  });

  it('shows amber approximate warning when GPS accuracy > 500m and handles outside-India & denied permission gracefully', async () => {
    geocodeApi.reverseGeocodeLocation.mockResolvedValue({
      town: 'Dondaicha',
      state_district: 'Dhule',
      state: 'Maharashtra',
      postcode: '425408',
    });

    vi.useFakeTimers({ shouldAdvanceTime: true });

    const clearWatchSpy = vi.fn();
    const watchPositionSpy = vi.fn((successCb) => {
      successCb({ coords: { latitude: 21.3223, longitude: 74.5668, accuracy: 820 } });
      return 88;
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: watchPositionSpy, clearWatch: clearWatchSpy },
    });

    render(<LeafletLocationPicker value={null} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }));

    await act(async () => {
      vi.advanceTimersByTime(15100);
    });

    expect(await screen.findByText(/Accuracy about 820 m/i)).toBeInTheDocument();
    expect(
      screen.getByText(/This device's location may be approximate/i)
    ).toBeInTheDocument();
    vi.useRealTimers();

    // Outside India rejected
    const outSpy = vi.fn((successCb) => {
      successCb({ coords: { latitude: 51.5074, longitude: -0.1278, accuracy: 15 } });
      return 89;
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: outSpy, clearWatch: clearWatchSpy },
    });
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/outside India/i);

    // Denied permission keeps search available
    const deniedSpy = vi.fn((_, errCb) => {
      errCb({ code: 1 });
      return 90;
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: deniedSpy, clearWatch: clearWatchSpy },
    });
    fireEvent.click(screen.getByRole('button', { name: /Use my current location/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Location access was denied/i);
    expect(screen.getByRole('combobox')).toBeEnabled();
  });

  it('DonateWizard Step 3 guards manual edits, flags state/pincode mismatch chip, and applies "Update address from pin"', async () => {
    geocodeApi.searchLocations.mockResolvedValue([
      {
        label: 'Dondaicha, Dhule, Maharashtra 425408',
        lat: 21.3223,
        lng: 74.5668,
        road: 'Station Road',
        hamlet: 'Dondaicha',
        town: 'Dondaicha',
        state_district: 'Dhule District',
        state: 'Maharashtra',
        postcode: '425408',
      },
    ]);

    donationApi.getDonationById.mockResolvedValue({
      data: {
        _id: 'draft-dondaicha',
        items: [
          {
            _id: 'm1',
            name: 'Paracetamol',
            batchNumber: 'P100',
            expiryDate: '2029-05',
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            photos: [{ _id: 'p1' }],
          },
        ],
        pickupAddress: {
          line1: 'Manual House 9',
          area: '',
          city: 'Mumbai',
          district: '',
          state: 'Maharashtra',
          pincode: '400001',
        },
        location: { type: 'Point', coordinates: [75.9282, 17.653] },
        contactPhone: '9876543210',
      },
    });

    render(
      <MemoryRouter initialEntries={['/donor/donate/draft-dondaicha']}>
        <AuthProvider>
          <Toaster />
          <Routes>
            <Route path="/donor/donate/:id" element={<DonateWizard />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await screen.findByDisplayValue('Paracetamol');
    // Advance Step 1 -> Step 2 -> Step 3
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));
    await waitFor(() => expect(donationApi.updateDraftDonation).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: /Next Step/i }));

    // Edit city and pincode manually first
    const cityInput = await screen.findByLabelText(/City \/ Town/i);
    const pinInput = screen.getByLabelText(/PIN Code \(6 Digits\)/i);
    fireEvent.change(cityInput, { target: { value: 'Manual City' } });
    fireEvent.change(pinInput, { target: { value: '411001' } });

    // Search and select Dondaicha -> non-edited district/area fill cleanly; manual city/pincode preserved; mismatch chip appears!
    const searchBox = screen.getByRole('combobox', { name: /Search pickup address/i });
    fireEvent.change(searchBox, { target: { value: 'Dondaicha' } });
    fireEvent.click(await screen.findByRole('button', { name: /Dondaicha, Dhule, Maharashtra 425408/i }));

    expect(cityInput).toHaveValue('Manual City');
    expect(pinInput).toHaveValue('411001');
    expect(screen.getByPlaceholderText(/e\.g\. Dhule, Solapur/i)).toHaveValue('Dhule');
    expect(screen.getByTestId('pin-address-mismatch-chip')).toHaveTextContent(
      /Address does not match the pin/i
    );

    // One-click Update address from pin overwrites manual edits and clears mismatch chip
    fireEvent.click(
      screen.getByTestId('pin-address-mismatch-chip').querySelector('button')
    );
    expect(cityInput).toHaveValue('Dondaicha');
    expect(pinInput).toHaveValue('425408');
    expect(screen.queryByTestId('pin-address-mismatch-chip')).not.toBeInTheDocument();
  });
});
