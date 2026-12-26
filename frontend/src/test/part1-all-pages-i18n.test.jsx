import { Suspense } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '../i18n';

const emptyApiResponse = vi.hoisted(() => ({
  data: {
    ok: true,
    authenticated: true,
    data: {
      donations: [],
      items: [],
      claims: [],
      requests: [],
      transfers: [],
      notifications: [],
      organizations: [],
      users: [],
      logs: [],
      requirements: [],
      summary: {},
      stats: {},
      distribution: {},
      mostDonated: [],
      mostRequested: [],
      autoScreening: [],
      pharmacist: [],
      receipt: [],
      donationCities: [],
      mapPoints: [],
      timeline: [],
      funnel: [],
      forecast: { sufficientData: false },
      features: {},
      geoRadiiKm: [5, 10, 20, 50, 100],
      defaultGeoRadiusKm: 10,
      unreadCount: 0,
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    },
    donations: [],
    items: [],
    claims: [],
    requests: [],
    transfers: [],
    notifications: [],
    organizations: [],
    users: [],
    logs: [],
    requirements: [],
    unreadCount: 0,
    features: {},
    geoRadiiKm: [5, 10, 20, 50, 100],
    defaultGeoRadiusKm: 10,
  },
}));

vi.mock('../api/axios', () => ({
  __esModule: true,
  clearAxiosAuth: vi.fn(),
  default: {
    get: vi.fn().mockResolvedValue(emptyApiResponse),
    post: vi.fn().mockResolvedValue(emptyApiResponse),
    patch: vi.fn().mockResolvedValue(emptyApiResponse),
    put: vi.fn().mockResolvedValue(emptyApiResponse),
    delete: vi.fn().mockResolvedValue(emptyApiResponse),
    defaults: { headers: { common: {} } },
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() },
    },
  },
}));

const mockAuthValue = vi.hoisted(() => ({
  user: {
    _id: 'qa-user-1',
    name: 'QA Reviewer',
    email: 'qa@medibridge.org',
    phone: '9876543210',
    role: 'admin',
    approvalStatus: 'approved',
    accountStatus: 'active',
    preferredLanguage: 'en',
    city: 'Pune',
    state: 'Maharashtra',
    organizationId: { _id: 'org-1', name: 'Seva Clinic', approvalStatus: 'approved' },
  },
  loading: false,
  rememberMe: false,
  sessionExpiresAt: null,
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  refreshUser: vi.fn(),
  updateProfile: vi.fn(),
  updateLanguage: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  __esModule: true,
  default: {
    Provider: ({ children }) => children,
  },
  getDashboardPathForUser: () => '/donor/dashboard',
  AuthProvider: ({ children }) => children,
  useAuth: () => mockAuthValue,
}));

vi.mock('../components/transfer/QrScanner', () => ({
  default: () => <div data-testid="mock-qr-scanner" />,
}));

vi.mock('../components/maps/LocationPickerSwitch', () => ({
  default: () => <div data-testid="mock-location-picker" />,
}));
vi.mock('../components/maps/PreviewSwitch', () => ({
  default: () => <div data-testid="mock-preview-map" />,
}));
vi.mock('../components/maps/MapViewSwitch', () => ({
  default: () => <div data-testid="mock-map-view" />,
}));
vi.mock('../components/maps/DensitySwitch', () => ({
  default: () => <div data-testid="mock-density-map" />,
}));
vi.mock('recharts', () => {
  const Box = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    AreaChart: Box,
    Area: Box,
    BarChart: Box,
    Bar: Box,
    LineChart: Box,
    Line: Box,
    PieChart: Box,
    Pie: Box,
    Cell: Box,
    XAxis: Box,
    YAxis: Box,
    CartesianGrid: Box,
    Tooltip: Box,
    Legend: Box,
  };
});

const pageModules = import.meta.glob('../pages/**/*.jsx', { eager: true });
const allPages = Object.entries(pageModules)
  .map(([filePath, mod]) => ({
    name: filePath.replace('../pages/', ''),
    Component: mod.default,
  }))
  .filter((p) => typeof p.Component === 'function')
  .sort((a, b) => a.name.localeCompare(b.name));

describe('Part 1: All-Pages Render Audit Across en, hi, mr, and en-XA', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
  });

  it(`discovers and renders all ${allPages.length} pages across en, hi, mr, and en-XA without missing keys`, async () => {
    expect(allPages.length).toBeGreaterThanOrEqual(50);

    for (const lng of ['en', 'hi', 'mr', 'en-XA']) {
      await act(async () => {
        await i18n.changeLanguage(lng);
      });

      for (const { name, Component } of allPages) {
        let unmount;
        let container;
        await act(async () => {
          const rendered = render(
            <MemoryRouter initialEntries={['/test/demo-id?code=TRF-1&token=DEMO1234']}>
              <Suspense fallback={<div>suspense</div>}>
                <Routes>
                  <Route path="*" element={<Component />} />
                </Routes>
              </Suspense>
            </MemoryRouter>
          );
          container = rendered.container;
          unmount = rendered.unmount;
        });

        const text = container?.textContent || '';
        expect(text.toLowerCase(), `Page ${name} (${lng}) showed "missing key"`).not.toContain(
          'missing key'
        );
        expect(text, `Page ${name} (${lng}) showed i18next raw prefix`).not.toContain('i18next::');
        expect(
          text,
          `Page ${name} (${lng}) leaked a raw namespace:key pattern`
        ).not.toMatch(
          /\b(?:common|auth|donor|pharmacist|ngo|admin|public|errors|notifications|emails-preview):[a-zA-Z0-9_.-]+/
        );
        expect(text, `Page ${name} (${lng}) rendered literal "undefined"`).not.toMatch(
          /\bundefined\b/
        );
        expect(text, `Page ${name} (${lng}) rendered literal "NaN"`).not.toMatch(/\bNaN\b/);
        expect(text, `Page ${name} (${lng}) rendered "[object Object]"`).not.toContain(
          '[object Object]'
        );
        const headings = [...container.querySelectorAll('h1, h2, h3, h4')];
        for (const h of headings) {
          expect(
            h.textContent?.trim(),
            `Page ${name} (${lng}) rendered an empty <${h.tagName.toLowerCase()}> heading`
          ).not.toBe('');
        }
        unmount();
      }
    }
  }, 60000);
});
