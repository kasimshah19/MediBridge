// Browser-only fixtures. No application or backend behavior is replaced in production.
export const demoDonation = {
  _id: 'art-donation', donationCode: 'DON-PREVIEW-041', status: 'submitted',
  donorId: { _id: 'art-user', name: 'Preview donor' },
  items: [{ _id: 'art-item', medicineId: 'MED-PREVIEW-041', name: 'Paracetamol', genericName: 'Paracetamol', batchNumber: 'PREVIEW41', expiryDate: '2028-12-31', quantity: 2, unit: 'box', medicineType: 'tablet', packagingCondition: 'sealed', storageCondition: 'room_temperature', photos: [], screening: { status: 'passed' } }],
  pickupAddress: { line1: 'Preview pickup', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
  location: { type: 'Point', coordinates: [72.8777, 19.076] }, contactPhone: '9876543210', createdAt: '2026-12-01T09:00:00Z', submittedAt: '2026-12-01T09:00:00Z',
};
export function fixtureUser(role = 'donor', approvalStatus = 'approved') {
  return { _id: 'art-user', name: 'Preview user', email: 'preview@example.invalid', role, approvalStatus, accountStatus: 'active', city: 'Mumbai', state: 'Maharashtra', phone: '9876543210', ngoContact: { organizationName: 'Preview community clinic' }, pharmacistProfile: { licenseNumber: 'PREVIEW-041' } };
}
export async function installIllustrationFixtures(page, state) {
  const pagination = { page: 1, total: 0, totalPages: 1, pages: 1, limit: 10 };
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const isFixtureApiOrigin =
      (url.hostname === 'localhost' && url.port === '5000') ||
      (url.hostname === '127.0.0.1' && url.port === '5055');
    if (!isFixtureApiOrigin || !url.pathname.startsWith('/api/')) return route.continue();
    const path = url.pathname.replace(/^\/api/, '');
    let data = { pagination, counts: {}, notifications: [], unreadCount: 0, logs: [], items: [], queue: [], history: [], claims: [], transfers: [], organizations: [], pharmacists: [], users: [], requirements: [], donations: [], activeClaims: [], recentActivity: [], recentClaims: [], documents: [] };
    if (path.startsWith('/auth/')) data = { user: state.role ? fixtureUser(state.role, state.approval || 'approved') : null };
    else if (path === '/public/config') data = { mapsProvider: 'leaflet', minShelfLifeDays: 60, defaultRadiusKm: 25, maxRadiusKm: 100 };
    else if (path === '/public/stats') data = { registeredDonors: 0, verifiedOrganizations: 0, verifiedPharmacists: 0, citiesCovered: 0 };
    else if (path === '/organizations/me') data = { organization: state.orgStatus ? { _id: 'art-org', name: 'Preview community clinic', registrationNumber: 'PREVIEW', type: 'ngo', verificationStatus: state.orgStatus, documents: [], submittedAt: '2026-12-01T09:00:00Z' } : null };
    else if (path === '/donations/my/summary') data = { total: state.populated ? 1 : 0, totalMedicineItems: state.populated ? 1 : 0, underVerification: state.populated ? 1 : 0, approved: 0, rejected: 0, needsResponse: 0 };
    else if (path === '/donations/my') data = { donations: state.populated ? [demoDonation] : [], counts: {}, pagination };
    else if (path === '/donations/art-donation') data = demoDonation;
    else if (path === '/verification/queue') {
      state.queueRequests = (state.queueRequests || 0) + 1;
      data = { queue: state.populated ? [{ donationId: demoDonation._id, donationCode: demoDonation.donationCode, status: 'submitted', donor: { firstName: 'Preview donor', city: 'Mumbai' }, itemCount: 1, pendingItemCount: 1, items: demoDonation.items, waitingHours: 2, submittedAt: demoDonation.submittedAt }] : [], counts: {}, pagination };
    }
    else if (path === '/claims/my') data = { claims: state.populated ? [{ _id: 'art-claim', claimCode: 'CLM-PREVIEW-041', status: 'pending', initiatedBy: state.role === 'ngo' ? 'donor' : 'ngo', donationId: demoDonation, donorId: { name: 'Preview donor' }, organizationId: { name: 'Preview community clinic', type: 'ngo', city: 'Mumbai' }, items: demoDonation.items.map(item => ({ medicineId: item.medicineId, snapshot: item, quantity: 1 })), createdAt: '2026-12-01T09:00:00Z' }] : [], pagination };
    else if (path === '/admin/users/all') data = { users: state.populated ? [fixtureUser('donor')] : [], counts: {}, total: state.populated ? 1 : 0, totalPages: 1 };
    else if (path === '/ngo/summary') data = { openRequirements: 0, fulfilledRequirements: 0, pendingClaims: 0, acceptedMatches: 0, recentClaims: [], recentRequirements: [] };
    else if (path.startsWith('/admin/analytics/')) {
      const kind = path.split('/').at(-1);
      const analytics = { timeseries: { series: [] }, funnel: { stages: [] }, expiry: { distribution: {}, timeline: [] }, rejections: { autoScreening: [], pharmacist: [], receipt: [] }, 'top-medicines': { mostDonated: [], mostRequested: [] }, organizations: { organizations: [] }, pharmacists: { pharmacists: [] }, geo: { donationCities: [], mapPoints: [] } };
      data = analytics[kind] || {};
    }
    if (state.failQueue && path === '/verification/queue') return route.fulfill({ status: 503, json: { message: 'Preview service unavailable' } });
    if (state.failClaims && path === '/claims/my') return route.fulfill({ status: 503, json: { message: 'Preview service unavailable' } });
    await route.fulfill({ status: 200, json: { success: true, data } });
  });
}
