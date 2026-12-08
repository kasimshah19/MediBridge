import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  API_URL,
  VALID_PNG_BUFFER,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

const GOOGLE_STUB_SCRIPT = `
(function () {
  window.__e2eGoogleStub = {
    geocodeCalls: 0,
    suggestionCalls: 0,
    markers: [],
    maps: [],
  };

  function LatLng(lat, lng) {
    this._lat = Number(lat);
    this._lng = Number(lng);
  }
  LatLng.prototype.lat = function () { return this._lat; };
  LatLng.prototype.lng = function () { return this._lng; };

  function addListener(target, eventName, handler) {
    if (!target.__listeners) target.__listeners = {};
    if (!target.__listeners[eventName]) target.__listeners[eventName] = [];
    target.__listeners[eventName].push(handler);
    return {
      remove: function () {
        target.__listeners[eventName] = (target.__listeners[eventName] || []).filter(function (h) {
          return h !== handler;
        });
      },
    };
  }

  function triggerEvent(target, eventName, payload) {
    var list = (target && target.__listeners && target.__listeners[eventName]) || [];
    list.forEach(function (fn) {
      fn(payload);
    });
  }

  function MockMap(container, opts) {
    this.__container = container;
    this.__opts = opts || {};
    this.__zoom = (opts && opts.zoom) || 5;
    this.__center = (opts && opts.center) || { lat: 22.5, lng: 79 };
    this.__listeners = {};

    var surface = document.createElement('div');
    surface.setAttribute('data-testid', 'e2e-google-map-surface');
    surface.setAttribute('data-gesture', (opts && opts.gestureHandling) || '');
    surface.style.width = '100%';
    surface.style.height = '100%';
    surface.style.position = 'relative';
    surface.textContent = 'Google Maps Interactive Surface';

    var self = this;
    surface.addEventListener('click', function () {
      triggerEvent(self, 'click', { latLng: new LatLng(19.1136, 72.8697) });
    });

    container.innerHTML = '';
    container.appendChild(surface);
    window.__e2eGoogleStub.maps.push(this);
  }
  MockMap.prototype.addListener = function (ev, fn) { return addListener(this, ev, fn); };
  MockMap.prototype.setOptions = function (opts) {
    this.__opts = Object.assign({}, this.__opts, opts || {});
    if (opts && opts.gestureHandling && this.__container.firstChild) {
      this.__container.firstChild.setAttribute('data-gesture', opts.gestureHandling);
    }
  };
  MockMap.prototype.panTo = function (c) { this.__center = c; };
  MockMap.prototype.setCenter = function (c) { this.__center = c; };
  MockMap.prototype.getCenter = function () { return new LatLng(this.__center.lat || 19.076, this.__center.lng || 72.8777); };
  MockMap.prototype.setZoom = function (z) { this.__zoom = z; };
  MockMap.prototype.getZoom = function () { return this.__zoom; };
  MockMap.prototype.getHeading = function () { return 0; };
  MockMap.prototype.setHeading = function () {};
  MockMap.prototype.getTilt = function () { return 0; };
  MockMap.prototype.setTilt = function () {};
  MockMap.prototype.moveCamera = function () {};
  MockMap.prototype.getBounds = function () {
    return {
      getNorthEast: function () { return new LatLng(38, 98); },
      getSouthWest: function () { return new LatLng(6, 68); },
      toJSON: function () { return { north: 38, south: 6, east: 98, west: 68 }; },
    };
  };
  MockMap.prototype.getDiv = function () { return this.__container; };
  MockMap.prototype.fitBounds = function () {};

  function MockPinElement(opts) {
    var el = document.createElement('span');
    el.setAttribute('data-testid', 'e2e-google-pin');
    el.setAttribute('data-bg', (opts && opts.background) || '#0F766E');
    el.element = el;
    return el;
  }

  function MockAdvancedMarker(opts) {
    this._map = (opts && opts.map) || null;
    this._position = (opts && opts.position) || null;
    this._content = document.createElement('div');
    this.gmpDraggable = Boolean(opts && opts.gmpDraggable);
    this.gmpClickable = false;
    this.__listeners = {};
    this.element = document.createElement('div');
    this.element.setAttribute('data-testid', 'e2e-google-marker');
    this.element.appendChild(this._content);
    this.element.addEventListener = function () {};
    window.__e2eGoogleStub.markers.push(this);
  }
  Object.defineProperty(MockAdvancedMarker.prototype, 'map', {
    get: function () { return this._map; },
    set: function (m) {
      this._map = m;
      if (m && m.__container && !this.element.parentNode) {
        m.__container.appendChild(this.element);
      } else if (!m && this.element.parentNode) {
        this.element.parentNode.removeChild(this.element);
      }
    },
  });
  Object.defineProperty(MockAdvancedMarker.prototype, 'position', {
    get: function () { return this._position; },
    set: function (p) {
      this._position = p;
      if (p) {
        this.element.setAttribute('data-lat', String(typeof p.lat === 'function' ? p.lat() : p.lat));
        this.element.setAttribute('data-lng', String(typeof p.lng === 'function' ? p.lng() : p.lng));
      }
    },
  });
  Object.defineProperty(MockAdvancedMarker.prototype, 'content', {
    get: function () { return this._content; },
    set: function (c) {
      this._content = c;
      if (c && c.nodeType) {
        this.element.innerHTML = '';
        this.element.appendChild(c);
      }
    },
  });
  MockAdvancedMarker.prototype.addListener = function (ev, fn) { return addListener(this, ev, fn); };

  function MockSessionToken() {}

  var MockAutocompleteSuggestion = {
    fetchAutocompleteSuggestions: async function (req) {
      window.__e2eGoogleStub.suggestionCalls += 1;
      return {
        suggestions: [
          {
            placePrediction: {
              placeId: 'e2e-andheri-place',
              text: { text: (req && req.input ? 'Andheri West, Mumbai, Maharashtra 400053, India' : 'Mumbai') },
              toPlace: function () {
                return {
                  location: new LatLng(19.1363, 72.8296),
                  formattedAddress: 'Link Road, Andheri West, Mumbai, Maharashtra 400053, India',
                  addressComponents: [
                    { longText: 'Link Road', types: ['route'] },
                    { longText: 'Andheri West', types: ['sublocality_level_1'] },
                    { longText: 'Mumbai', types: ['locality'] },
                    { longText: 'Maharashtra', types: ['administrative_area_level_1'] },
                    { longText: '400053', types: ['postal_code'] },
                  ],
                  fetchFields: async function () {},
                };
              },
            },
          },
        ],
      };
    },
  };

  function MockGeocoder() {}
  MockGeocoder.prototype.geocode = async function () {
    window.__e2eGoogleStub.geocodeCalls += 1;
    return {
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
    };
  };

  var libs = {
    maps: { Map: MockMap, LatLng: LatLng, ControlPosition: { TOP_RIGHT: 3 }, ColorScheme: { LIGHT: 'LIGHT', DARK: 'DARK' } },
    marker: { AdvancedMarkerElement: MockAdvancedMarker, PinElement: MockPinElement },
    places: { AutocompleteSuggestion: MockAutocompleteSuggestion, AutocompleteSessionToken: MockSessionToken },
    geocoding: { Geocoder: MockGeocoder },
  };

  var settingsInstance = { internalUsageAttributionIds: [] };

  window.google = window.google || {};
  window.google.maps = Object.assign(window.google.maps || {}, {
    version: '3.62.0',
    Settings: { getInstance: function () { return settingsInstance; } },
    CollisionBehavior: { REQUIRED: 'REQUIRED', OPTIONAL_AND_HIDES_LOWER_PRIORITY: 'OPTIONAL_AND_HIDES_LOWER_PRIORITY' },
    Map: MockMap,
    LatLng: LatLng,
    ColorScheme: { LIGHT: 'LIGHT', DARK: 'DARK' },
    ControlPosition: { TOP_RIGHT: 3 },
    event: { addListener: addListener, trigger: triggerEvent, clearInstanceListeners: function () {} },
    marker: libs.marker,
    places: libs.places,
    geocoding: libs.geocoding,
    importLibrary: async function (name) {
      return libs[name] || {};
    },
  });

  if (typeof window.google.maps.__ib__ === 'function') {
    window.google.maps.__ib__();
  }
})();
`;

async function installGoogleMapsStub(page) {
  await page.route('**/maps.googleapis.com/maps/api/js*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: GOOGLE_STUB_SCRIPT,
    });
  });
}

async function advanceWizardToStep3(page, tag) {
  await page.waitForURL(/\/donor\/dashboard/, { timeout: 15000 });
  await page.goto('/donor/donate');
  await page.getByPlaceholder(/Augmentin 625/i).fill(`Ibuprofen ${tag}`);
  await page.getByPlaceholder(/B240987/i).fill(`IBU-${tag.slice(-5)}`);
  const monthSelect = page.locator('select[aria-label*="Month"]').first();
  const yearSelect = page.locator('select[aria-label*="Year"]').first();
  await monthSelect.selectOption('09');
  await yearSelect.selectOption(String(new Date().getFullYear() + 2));

  // Step 1 -> Step 2
  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Photograph Verification Guidelines/i).waitFor({ timeout: 15000 });

  // Upload photo in Step 2
  const fileInput = page.locator('input[type="file"]').first();
  await fileInput.setInputFiles({
    name: 'pack.png',
    mimeType: 'image/png',
    buffer: VALID_PNG_BUFFER,
  });
  await page.getByText(/Photo Attached/i).waitFor({ timeout: 15000 });

  // Step 2 -> Step 3
  await page.getByRole('button', { name: /Next Step/i }).click();
  await page.getByText(/Pickup Address & Contact Details/i).waitFor({ timeout: 15000 });
}

test.describe('E2E Donor Donation Flow Google Maps & Fallback', () => {
  test('lazy-loads Google Maps only in donor pickup/detail flow (never on landing page) and completes full wizard with mocked Google script & axe scans', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    const mapsRequests = [];
    page.on('request', (req) => {
      if (req.url().includes('maps.googleapis.com')) {
        mapsRequests.push(req.url());
      }
    });
    await installGoogleMapsStub(page);

    const donorCtx = await playwright.request.newContext();
    try {
      // Landing page must NOT request Google Maps scripts
      await page.goto('/');
      await page.locator('h1:visible').first().waitFor({ timeout: 15000 });
      expect(mapsRequests).toHaveLength(0);

      // Register & sign in donor
      const tag = uniqueTag();
      const email = `e2e.gmap.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Aarav GoogleMap',
        email,
        phone: '9876500111',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);

      // Deny geolocation in browser context cleanly to verify denied message
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'geolocation', {
          configurable: true,
          value: {
            getCurrentPosition: (_ok, err) => err({ code: 1 }),
          },
        });
      });

      await advanceWizardToStep3(page, tag);

      // Step 3 loaded -> Google Maps stub surface rendered cleanly without fallback notice
      await page.getByTestId('e2e-google-map-surface').waitFor({ timeout: 15000 });
      expect(mapsRequests.length).toBeGreaterThan(0);
      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);

      // Geolocation denied message renders cleanly without blocking search
      await page.getByRole('button', { name: /Use my current location/i }).click();
      await expect(page.getByRole('alert').filter({ hasText: /denied/i })).toBeVisible();

      // Places search -> select suggestion -> auto-fills address
      const searchBox = page.getByLabel(/Search pickup address or landmark/i);
      await searchBox.fill('Andheri West');
      await page.getByRole('button', { name: /Andheri West, Mumbai/i }).click();
      await expect(page.getByText(/19\.1363° N, 72\.8296° E/i)).toBeVisible();
      await expect(page.getByPlaceholder(/400001/i)).toHaveValue('400053');

      // Drag marker cleanly -> reverse geocode fires and updates coordinates
      await page.evaluate(() => {
        const stub = window.__e2eGoogleStub;
        const marker = stub.markers[stub.markers.length - 1];
        const latLng = new window.google.maps.LatLng(19.0822, 72.8812);
        window.google.maps.event.trigger(marker, 'dragend', { latLng });
      });
      await expect(page.getByText(/19\.0822° N, 72\.8812° E/i)).toBeVisible({ timeout: 10000 });

      // Run Axe accessibility scan on Step 3
      const axeStep3 = await new AxeBuilder({ page }).include('main').analyze();
      const step3Critical = axeStep3.violations.filter((v) => v.impact === 'critical');
      expect(step3Critical, `Step 3 axe criticals: ${JSON.stringify(step3Critical)}`).toEqual([]);

      // Step 3 -> Step 4 Review & submit: read-only mini map + Open in Google Maps link
      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });
      const reviewExtLink = page.getByRole('link', { name: /Open in Google Maps/i });
      await expect(reviewExtLink).toBeVisible();
      await expect(reviewExtLink).toHaveAttribute('rel', 'noopener noreferrer');

      // Accept all 4 compliance checkboxes & submit
      const checkboxes = page.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit for Pharmacist Verification/i }).click();
      await page.getByRole('button', { name: /Confirm & Submit/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });

      // Navigate to Donation Detail and verify read-only map preview + axe scan
      await page.getByRole('link', { name: /View Donation Details/i }).click();
      await page.getByText(/Pickup Location Details/i).waitFor({ timeout: 15000 });
      await expect(page.getByRole('link', { name: /Open in Google Maps/i })).toBeVisible();

      const axeDetail = await new AxeBuilder({ page }).include('main').analyze();
      const detailCritical = axeDetail.violations.filter((v) => v.impact === 'critical');
      expect(detailCritical, `Detail axe criticals: ${JSON.stringify(detailCritical)}`).toEqual([]);

      // Verify Donor Nearby (out of scope) STILL uses Leaflet
      await page.goto('/donor/nearby');
      await page.locator('.leaflet-container').waitFor({ timeout: 15000 });

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await donorCtx.dispose();
    }
  });

  test('automatically falls back to Leaflet backup map when maps.googleapis.com is blocked and completes wizard', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
      await page.unroute('**/maps.googleapis.com/**').catch(() => {});
      await page.route('**/maps.googleapis.com/**', (route) => route.abort());

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.fallback.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Fallback Donor',
        email,
        phone: '9876500222',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      await expect(page.getByTestId('backup-map-notice')).toHaveText(/Showing the backup map/i, {
        timeout: 15000,
      });
      await page.locator('.leaflet-container').waitFor({ timeout: 15000 });

      // Fill required address details & click Leaflet map to set pin
      await page.getByPlaceholder(/Flat 302, Palm Heights/i).fill('202 Backup Lane');
      await page.getByPlaceholder(/400001/i).fill('400001');
      await page.locator('.leaflet-container').click();
      await expect(page.getByText(/° N, .*° E/)).toBeVisible({ timeout: 10000 });

      await page.getByRole('button', { name: /Next Step/i }).click();
      await page.getByText(/Donation Summary Review/i).waitFor({ timeout: 15000 });

      // Complete wizard in Leaflet backup mode
      const checkboxes = page.locator('input[type="checkbox"]');
      const count = await checkboxes.count();
      for (let i = 0; i < count; i++) {
        await checkboxes.nth(i).check();
      }
      await page.getByRole('button', { name: /Submit for Pharmacist Verification/i }).click();
      await page.getByRole('button', { name: /Confirm & Submit/i }).click();
      await page.getByRole('link', { name: /View Donation Details/i }).waitFor({ timeout: 20000 });
    } finally {
      await donorCtx.dispose();
    }
  });

  test('renders cleanly at 360px mobile viewport without overflow or page scroll trapping', async ({
    page,
    playwright,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 360, height: 800 });
    await installGoogleMapsStub(page);

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.mob.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Mobile Donor',
        email,
        phone: '9876500333',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      const surface = page.getByTestId('e2e-google-map-surface');
      await surface.waitFor({ timeout: 15000 });
      await expect(surface).toHaveAttribute('data-gesture', 'cooperative');

      const layoutMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        maxScrollable: document.documentElement.scrollHeight - window.innerHeight,
      }));
      expect(layoutMetrics.scrollWidth).toBeLessThanOrEqual(layoutMetrics.innerWidth + 2);
      expect(layoutMetrics.maxScrollable).toBeGreaterThan(0);

      // Page scrolls cleanly without being trapped by map
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(150);
      const scrollY = await page.evaluate(() => window.scrollY);
      expect(scrollY).toBeGreaterThan(0);
    } finally {
      await donorCtx.dispose();
    }
  });

  test('@live-google loads real Google Maps when live API key and Map ID are provided', async ({
    page,
    playwright,
  }) => {
    test.skip(
      !process.env.VITE_GOOGLE_MAPS_API_KEY || !process.env.VITE_GOOGLE_MAPS_MAP_ID,
      'Skipped without real local VITE_GOOGLE_MAPS_API_KEY and VITE_GOOGLE_MAPS_MAP_ID'
    );

    const donorCtx = await playwright.request.newContext();
    try {
      const tag = uniqueTag();
      const email = `e2e.liveg.${tag}@example.com`;
      const password = 'Password123!';
      await registerUserViaApi(donorCtx, {
        name: 'Live Google Donor',
        email,
        phone: '9876500444',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
      await loginInBrowser(page, email, password);
      await advanceWizardToStep3(page, tag);

      await expect(page.getByTestId('backup-map-notice')).toHaveCount(0);
    } finally {
      await donorCtx.dispose();
    }
  });
});
