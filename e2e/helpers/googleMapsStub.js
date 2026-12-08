export const GOOGLE_STUB_SCRIPT = `
(function () {
  window.__e2eGoogleStub = {
    geocodeCalls: 0,
    suggestionCalls: 0,
    markers: [],
    circles: [],
    maps: [],
  };

  function LatLng(lat, lng) {
    this._lat = Number(lat);
    this._lng = Number(lng);
  }
  LatLng.prototype.lat = function () { return this._lat; };
  LatLng.prototype.lng = function () { return this._lng; };
  LatLng.prototype.toJSON = function () { return { lat: this._lat, lng: this._lng }; };
  LatLng.prototype.equals = function (o) { return o && o.lat() === this._lat && o.lng() === this._lng; };

  function LatLngBounds() {
    this._points = [];
  }
  LatLngBounds.prototype.extend = function (pt) {
    this._points.push(pt);
    return this;
  };
  LatLngBounds.prototype.getNorthEast = function () { return new LatLng(38, 98); };
  LatLngBounds.prototype.getSouthWest = function () { return new LatLng(6, 68); };
  LatLngBounds.prototype.toJSON = function () { return { north: 38, south: 6, east: 98, west: 68 }; };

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

  function addListenerOnce(target, eventName, handler) {
    if (eventName === 'idle') {
      setTimeout(function () { handler(); }, 0);
      return { remove: function () {} };
    }
    return addListener(target, eventName, handler);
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
      triggerEvent(self, 'click', { latLng: new LatLng(19.1136, 72.8697), stop: function () {} });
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
  MockMap.prototype.getBounds = function () { return new LatLngBounds(); };
  MockMap.prototype.getDiv = function () { return this.__container; };
  MockMap.prototype.fitBounds = function () {};
  MockMap.prototype.getMapCapabilities = function () { return { isAdvancedMarkersAvailable: true }; };
  MockMap.prototype.getProjection = function () {
    return { fromLatLngToPoint: function () { return new Point(100, 100); } };
  };

  function Point(x, y) {
    this.x = x;
    this.y = y;
  }

  function MockOverlayView() {}
  MockOverlayView.prototype.setMap = function (m) {
    this._overlayMap = m || null;
    if (m && typeof this.onAdd === 'function') this.onAdd();
    if (!m && typeof this.onRemove === 'function') this.onRemove();
  };
  MockOverlayView.prototype.getMap = function () { return this._overlayMap || null; };
  MockOverlayView.prototype.getProjection = function () {
    return {
      fromLatLngToDivPixel: function () { return new Point(100, 100); },
      fromDivPixelToLatLng: function () { return new LatLng(19.076, 72.8777); },
    };
  };

  function MockCircle(opts) {
    this._map = (opts && opts.map) || null;
    this._center = (opts && opts.center) || null;
    this._radius = (opts && opts.radius) || 0;
    this.__listeners = {};
    if (this._map) {
      window.__e2eGoogleStub.circles.push(this);
    }
  }
  MockCircle.prototype.setMap = function (m) { this._map = m; };
  MockCircle.prototype.setOptions = function (o) { Object.assign(this, o || {}); };
  MockCircle.prototype.addListener = function (ev, fn) { return addListener(this, ev, fn); };

  function MockInfoWindow(opts) {
    this._opts = opts || {};
    this._content = null;
    this.__listeners = {};
    this._box = document.createElement('div');
    this._box.setAttribute('data-testid', 'e2e-google-infowindow');
  }
  MockInfoWindow.prototype.setOptions = function (o) { this._opts = Object.assign({}, this._opts, o || {}); };
  MockInfoWindow.prototype.setContent = function (c) {
    this._content = c;
    if (c && c.nodeType) {
      this._box.innerHTML = '';
      this._box.appendChild(c);
    }
  };
  MockInfoWindow.prototype.open = function (opts) {
    var m = (opts && opts.map) || null;
    if (m && m.__container && !this._box.parentNode) {
      m.__container.appendChild(this._box);
    }
  };
  MockInfoWindow.prototype.close = function () {
    if (this._box.parentNode) this._box.parentNode.removeChild(this._box);
  };
  MockInfoWindow.prototype.addListener = function (ev, fn) { return addListener(this, ev, fn); };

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
    var self = this;
    this.element.addEventListener('click', function () {
      triggerEvent(self, 'click', {});
      triggerEvent(self, 'gmp-click', {});
    });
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
    maps: {
      Map: MockMap,
      LatLng: LatLng,
      LatLngBounds: LatLngBounds,
      Circle: MockCircle,
      InfoWindow: MockInfoWindow,
      ControlPosition: { TOP_RIGHT: 3 },
      ColorScheme: { LIGHT: 'LIGHT', DARK: 'DARK' },
    },
    marker: { AdvancedMarkerElement: MockAdvancedMarker, PinElement: MockPinElement },
    places: { AutocompleteSuggestion: MockAutocompleteSuggestion, AutocompleteSessionToken: MockSessionToken },
    geocoding: { Geocoder: MockGeocoder },
    geometry: { spherical: {} },
  };

  var settingsInstance = { internalUsageAttributionIds: [] };

  window.google = window.google || {};
  window.google.maps = Object.assign(window.google.maps || {}, {
    version: '3.62.0',
    Settings: { getInstance: function () { return settingsInstance; } },
    CollisionBehavior: { REQUIRED: 'REQUIRED', OPTIONAL_AND_HIDES_LOWER_PRIORITY: 'OPTIONAL_AND_HIDES_LOWER_PRIORITY' },
    Map: MockMap,
    LatLng: LatLng,
    LatLngBounds: LatLngBounds,
    Point: Point,
    OverlayView: MockOverlayView,
    Circle: MockCircle,
    InfoWindow: MockInfoWindow,
    ColorScheme: { LIGHT: 'LIGHT', DARK: 'DARK' },
    ControlPosition: { TOP_RIGHT: 3 },
    event: {
      addListener: addListener,
      addListenerOnce: addListenerOnce,
      removeListener: function (l) { if (l && l.remove) l.remove(); },
      trigger: triggerEvent,
      clearInstanceListeners: function () {},
    },
    marker: libs.marker,
    places: libs.places,
    geocoding: libs.geocoding,
    geometry: libs.geometry,
    importLibrary: async function (name) {
      return libs[name] || {};
    },
  });

  if (typeof window.google.maps.__ib__ === 'function') {
    window.google.maps.__ib__();
  }
})();
`;

export async function installGoogleMapsStub(page) {
  await page.route('**/maps.googleapis.com/maps/api/js*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: GOOGLE_STUB_SCRIPT,
    });
  });
}
