import express from 'express';
import request from 'supertest';
import axios from 'axios';
import { createDonationSchema } from '../src/validators/donation.validator.js';
import { createOrganizationSchema } from '../src/validators/organization.validator.js';
import {
  reverseGeocode,
  searchLocation,
  _resetGeocodeStateForTests,
} from '../src/controllers/geocode.controller.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

const testApp = express();
testApp.get('/api/geocode/search', searchLocation);
testApp.get('/api/geocode/reverse', reverseGeocode);
testApp.use(errorHandler);

describe('Geocode Proxy & Optional District/Area Schemas', () => {
  const originalAdapter = axios.defaults.adapter;

  beforeEach(() => {
    _resetGeocodeStateForTests();
  });

  afterEach(() => {
    axios.defaults.adapter = originalAdapter;
  });

  describe('Optional district and area fields validation', () => {
    const baseDonation = {
      items: [
        {
          name: 'Paracetamol',
          batchNumber: 'B1',
          expiryDate: '2029-05',
          quantity: 1,
        },
      ],
      pickupAddress: {
        line1: '12 Station Road',
        city: 'Dondaicha',
        state: 'Maharashtra',
        pincode: '425408',
      },
      location: { lat: 21.3223, lng: 74.5668 },
      contactPhone: '9876543210',
    };

    const baseOrg = {
      name: 'Seva Clinic Trust',
      type: 'ngo',
      registrationNumber: 'REG-DH-1001',
      contactPerson: 'Dr. Patil',
      email: 'seva@clinic.org',
      phone: '9876543210',
      address: 'Main Road, Dondaicha',
      city: 'Dondaicha',
      state: 'Maharashtra',
      pincode: '425408',
      location: { lat: 21.3223, lng: 74.5668 },
    };

    test('accepts valid optional area/district and allows omitting them', () => {
      const withoutExtra = createDonationSchema.safeParse(baseDonation);
      expect(withoutExtra.success).toBe(true);

      const withExtra = createDonationSchema.safeParse({
        ...baseDonation,
        pickupAddress: {
          ...baseDonation.pickupAddress,
          area: '  Dondaicha ',
          district: ' Dhule ',
        },
      });
      expect(withExtra.success).toBe(true);
      expect(withExtra.data.pickupAddress.area).toBe('Dondaicha');
      expect(withExtra.data.pickupAddress.district).toBe('Dhule');

      expect(createOrganizationSchema.safeParse(baseOrg).success).toBe(true);
      const orgWithExtra = createOrganizationSchema.safeParse({
        ...baseOrg,
        area: 'Dondaicha',
        district: 'Dhule',
      });
      expect(orgWithExtra.success).toBe(true);
    });

    test('rejects district or area exceeding 80 characters', () => {
      const tooLong = 'x'.repeat(81);
      expect(
        createDonationSchema.safeParse({
          ...baseDonation,
          pickupAddress: { ...baseDonation.pickupAddress, district: tooLong },
        }).success
      ).toBe(false);
      expect(
        createDonationSchema.safeParse({
          ...baseDonation,
          pickupAddress: { ...baseDonation.pickupAddress, area: tooLong },
        }).success
      ).toBe(false);
      expect(
        createOrganizationSchema.safeParse({
          ...baseOrg,
          district: tooLong,
        }).success
      ).toBe(false);
      expect(
        createOrganizationSchema.safeParse({
          ...baseOrg,
          area: tooLong,
        }).success
      ).toBe(false);
    });
  });

  describe('GET /api/geocode/reverse & /search Nominatim proxy', () => {
    test('caches 4-decimal rounded coordinates and sends User-Agent + accept-language=en', async () => {
      const calls = [];
      axios.defaults.adapter = async (config) => {
        calls.push(config);
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            display_name: '14, Station Road, Dondaicha, Dhule, Maharashtra 425408',
            lat: '21.3223',
            lon: '74.5668',
            address: {
              house_number: '14',
              road: 'Station Road',
              hamlet: 'Dondaicha',
              town: 'Dondaicha',
              state_district: 'Dhule District',
              state: 'Maharashtra',
              postcode: '425408',
            },
          },
        };
      };

      const res1 = await request(testApp).get('/api/geocode/reverse?lat=21.32231&lng=74.56681');
      expect(res1.status).toBe(200);
      expect(res1.body.data.location.town).toBe('Dondaicha');
      expect(res1.body.data.location.district).toBe('Dhule');
      expect(res1.body.data.location.pincode).toBe('425408');
      expect(calls).toHaveLength(1);
      expect(calls[0].headers['User-Agent'] || calls[0].headers?.get?.('User-Agent')).toMatch(
        /MediBridge/i
      );
      expect(calls[0].params['accept-language']).toBe('en');
      expect(calls[0].params.zoom).toBe(18);

      // Repeat within 4-decimal grid (21.32234, 74.56684) -> hits cache without hitting Nominatim
      const res2 = await request(testApp).get('/api/geocode/reverse?lat=21.32234&lng=74.56684');
      expect(res2.status).toBe(200);
      expect(res2.body.message).toMatch(/cached/i);
      expect(calls).toHaveLength(1);
    });

    test('falls back to zoom=16 when zoom=18 omits settlement and fills missing postcode within 15 km', async () => {
      const calls = [];
      axios.defaults.adapter = async (config) => {
        calls.push(config);
        if (config.url.includes('/reverse') && config.params.zoom === 18) {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: {
              display_name: 'SH-1, Maharashtra',
              address: { road: 'SH-1', county: 'Shindkheda', state: 'Maharashtra' },
            },
          };
        }
        if (config.url.includes('/reverse') && config.params.zoom === 16) {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: {
              display_name: 'Dondaicha, Shindkheda, Dhule District, Maharashtra',
              address: {
                village: 'Dondaicha',
                county: 'Shindkheda',
                state_district: 'Dhule District',
                state: 'Maharashtra',
              },
            },
          };
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: [
            {
              lat: '21.3250',
              lon: '74.5690',
              address: { postcode: '425408' },
            },
          ],
        };
      };

      const res = await request(testApp).get('/api/geocode/reverse?lat=21.3223&lng=74.5668');
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(3);
      expect(res.body.data.location.village).toBe('Dondaicha');
      expect(res.body.data.location.pincode).toBe('425408');
    });

    test('enforces >= 1 second throttle between uncached upstream Nominatim requests', async () => {
      axios.defaults.adapter = async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: [
          {
            lat: '21.3223',
            lon: '74.5668',
            display_name: `${config.params.q}, Maharashtra`,
            address: {
              town: config.params.q,
              state_district: 'Dhule District',
              state: 'Maharashtra',
              postcode: '425408',
            },
          },
        ],
      });

      const t0 = Date.now();
      const r1 = await request(testApp).get('/api/geocode/search?q=Dondaicha');
      const r2 = await request(testApp).get('/api/geocode/search?q=Solapur');
      const elapsed = Date.now() - t0;

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(elapsed).toBeGreaterThanOrEqual(950);
    });
  });
});
