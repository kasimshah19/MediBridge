import { installIllustrationFixtures, fixtureUser, demoDonation } from './illustration-fixtures.mjs';
import fs from 'node:fs/promises';
const photo = await fs.readFile(new URL('../frontend/src/assets/illustrations/parcel.webp', import.meta.url));

const day = '2026-12-08T10:00:00Z';
const names = ['Paracetamol 500 mg', 'Metformin hydrochloride 500 mg', 'Amoxicillin 250 mg', 'Oral rehydration salts', 'Cetirizine 10 mg', 'Calcium and vitamin D3 tablets', 'Amlodipine 5 mg', 'Omeprazole delayed release 20 mg', 'Iron and folic acid tablets', 'Zinc sulphate 20 mg'];
export const donor = { ...fixtureUser('donor'), firstName: 'Audit', lastName: 'Donor', name: 'Audit donor', email: 'donor@example.invalid', city: 'Mumbai', district: 'Mumbai', pincode: '400001', address: { line1: 'Audit pickup address', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' } };
export const organizations = Array.from({ length: 20 }, (_, i) => ({ _id: `org-${i}`, name: i === 0 ? 'Seva Community Health and Charitable Dispensary' : `Audit community clinic ${i + 1}`, type: i % 2 ? 'ngo' : 'charitable_clinic', registrationNumber: `AUDIT-REG-${i + 1}`, verificationStatus: 'pending', status: 'pending', contactPerson: 'Audit coordinator', email: 'clinic@example.invalid', phone: '9876543210', address: 'Audit facility address', city: 'Mumbai', area: 'Fort', state: 'Maharashtra', pincode: '400001', servicesOffered: ['general_medicine', 'chronic_care'], documents: [], beneficiariesPerMonth: 120, operatingHours: '09:00–17:00', location: { type: 'Point', coordinates: [72.8777 + i * .001, 19.076 + i * .001] }, distanceKm: 1.2 + i * .7, createdAt: day, submittedAt: day }));
export const donations = Array.from({ length: 20 }, (_, i) => ({ ...demoDonation, _id: i === 0 ? 'art-donation' : `donation-${i}`, donationCode: `DON-202612-${String(i + 41).padStart(6, '0')}`, status: ['under_verification', 'approved', 'more_info_required', 'matched', 'completed'][i % 5], donorId: donor, donor: donor, donorDisplayName: 'Audit donor', donorFirstName: 'Audit', donorCity: 'Mumbai', itemCount: 1, waitingHours: i * 3, isClaimedByMe: true, isReadOnly: false, declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true }, statusHistory: [{ status: 'submitted', at: day, note: 'Submitted for pharmacist inspection' }], items: [{ ...demoDonation.items[0], _id: `item-${i}`, medicineId: `MED-202612-${String(i + 41).padStart(6, '0')}`, name: names[i % names.length], status: 'pending', expiryDate: i % 3 ? '2027-12-31T00:00:00Z' : '2027-01-05T00:00:00Z', quantity: 2 + i, unit: 'strip', manufacturer: 'Audit manufacturer', effectivePriority: i % 3 ? 'normal' : 'critical', daysLeft: i % 3 ? 386 : 26, photos: [] }], createdAt: day, submittedAt: day }));
export const transfers = donations.map((d, i) => ({ _id: i === 0 ? 'art-transfer' : `transfer-${i}`, transferCode: `TRF-202612-${String(i + 41).padStart(6, '0')}`, donationId: d, donorId: donor, donorDisplayName: donor.name, organizationId: organizations[i], claimId: { claimCode: `CLM-202612-${String(i + 41).padStart(6, '0')}` }, status: i % 2 ? 'completed' : 'scheduled', items: d.items.map(item => ({ medicineId: item.medicineId, medicineCode: item.medicineId, snapshot: item, status: i % 2 ? 'received' : 'pending', receivedQuantity: i % 2 ? item.quantity : null })), createdAt: day, completedAt: i % 2 ? day : null }));
export const requirements = names.map((name, i) => ({ _id: `req-${i}`, medicineName: name, genericName: name, quantityNeeded: 12 + i, quantityFulfilled: i, unit: 'strip', urgency: i % 3 ? 'normal' : 'high', status: 'open', description: 'For the regular community outpatient clinic', neededBy: '2027-01-15T00:00:00Z', organizationId: organizations[i], createdAt: day }));
export const claims = donations.map((d, i) => ({ _id: `claim-${i}`, claimCode: `CLM-202612-${String(i + 41).padStart(6, '0')}`, status: i % 3 ? 'pending' : 'accepted', initiatedBy: 'ngo', donationId: d, donorId: donor, organizationId: organizations[i], items: d.items.map(item => ({ medicineId: item.medicineId, snapshot: item, requestedQuantity: 2, quantity: 2 })), note: 'Audit fixture: requested for clinic stock', statusHistory: [], createdAt: day, responseDeadline: '2027-01-01T00:00:00Z' }));

export async function installAuditFixtures(page, state) {
  await installIllustrationFixtures(page, state);
  await page.route('http://localhost:5000/api/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api', '');
    if (path.startsWith('/auth/') && request.method() === 'GET') {
      return route.fulfill({ json: { success: true, data: { user: state.role ? { ...donor, ...fixtureUser(state.role, state.approval || 'approved'), firstName: 'Audit', lastName: 'Reviewer', email: 'audit@example.invalid', address: 'Audit pickup address', ngoContact: { organizationName: organizations[0].name } } : null } } });
    }
    if (state.delay && !path.startsWith('/auth/') && !path.includes('/public/config') && !path.includes('/health')) await new Promise(resolve => setTimeout(resolve, state.delay));
    if ((state.error || state.errorPaths?.some(value => path.startsWith(value))) && !path.startsWith('/auth/') && !path.includes('/public/config') && !path.includes('/health')) return route.fulfill({ status: state.errorStatus || 500, json: { success: false, message: 'Audit fixture: service temporarily unavailable' } });
    const rich = state.mode === 'rich';
    const sparse = state.mode === 'sparse';
    const limit = Number(url.searchParams.get('limit') || 15);
    const take = values => rich ? values.slice(0, limit) : sparse ? values.slice(0, 1) : [];
    const pagination = { page: 1, limit, total: rich ? 20 : sparse ? 1 : 0, totalPages: rich ? 2 : 1, pages: rich ? 2 : 1 };
    const counts = { all: rich ? 20 : sparse ? 1 : 0, under_verification: rich ? 6 : 0, approved: rich ? 5 : 0, completed: rich ? 3 : 0, needsResponse: rich ? 2 : 0, more_info_required: rich ? 2 : 0 };
    let data;
    if (path.includes('/photos/') && path.endsWith('/file')) return route.fulfill({ contentType: 'image/webp', body: photo });
    if (path === '/public/config') data = { minShelfLifeDays: 60, maxItems: 10, maxPhotos: 4, geoRadiiKm: [5,10,15,20], defaultRadiusKm: 10, maxRadiusKm: 20, claimResponseTtlHours: 48, handoverTokenTtlMinutes: 15 };
    else if (path === '/public/stats') data = { registeredDonors: rich ? 84 : 0, verifiedOrganizations: rich ? 12 : 0, verifiedPharmacists: rich ? 7 : 0, citiesCovered: rich ? 3 : 0 };
    else if (path === '/public/organizations') data = { organizations: take(organizations).map(o => ({ ...o, verificationStatus: 'verified' })) };
    else if (path === '/donations/my' || path === '/admin/donations') data = { donations: /NO-MATCH/.test(url.searchParams.get('search') || '') ? [] : take(donations), counts, pagination };
    else if (/^\/admin\/donations\/[^/]+$/.test(path)) data = { donation: donations[0] };
    else if (/^\/donations\/[^/]+$/.test(path) && !['/donations/my', '/donations/my/summary'].includes(path)) data = { ...donations[0], status: state.draft ? 'draft' : state.donationStatus || donations[0].status, items: donations[0].items.map(item => ({ ...item, photos: state.draft ? [{ _id: 'audit-photo' }] : item.photos })) };
    else if (path === '/donations/my/summary') data = { total: counts.all, totalMedicineItems: counts.all * 2, underVerification: counts.under_verification, approved: counts.approved, completed: counts.completed, rejected: 0, needsResponse: counts.needsResponse, incomingRequests: rich ? 2 : 0 };
    else if (path === '/verification/queue') data = { queue: take(donations).map(d => ({ donationId: d._id, donationCode: d.donationCode, donor, status: 'under_verification', submittedAt: day, waitingHours: d.waitingHours, itemCount: 1, pendingItemCount: 1, mostUrgentItem: d.items[0] })), counts: { awaiting: rich ? 20 : 0, mine: 0, needs_info: 0, all: rich ? 20 : 0 }, pagination };
    else if (path.startsWith('/verification/donations/')) data = { ...donations[0], status: 'under_verification', claim: { claimedByName: 'Audit pharmacist', minutesLeft: 45, claimExpiresAt: new Date(Date.now() + 45 * 60000).toISOString() }, isClaimedByMe: true, isReadOnly: false };
    else if (path === '/verification/summary') data = { awaitingReview: rich ? 20 : 0, inReviewByMe: rich ? 2 : 0, awaitingDonorInfo: rich ? 3 : 0, decidedToday: rich ? 8 : 0, approvedByMe: rich ? 42 : 0, rejectedByMe: rich ? 4 : 0, avgReviewHoursLast30Days: rich ? 3.2 : null, activeClaims: [] };
    else if (path === '/verification/history') data = { history: take(donations).map(d => ({ ...d.items[0], _id: d._id, donationCode: d.donationCode, medicineName: d.items[0].name, decision: 'approved', status: 'approved', decidedAt: day, verifiedAt: day, round: 1, createdAt: day, donor })), pagination, summary: { total: counts.all, approved: counts.all } };
    else if (path === '/organizations/me') data = { organization: state.orgStatus ? { ...organizations[0], verificationStatus: state.orgStatus } : null };
    else if (path === '/geo/organizations/nearby' || path === '/admin/organizations/map' || path.endsWith('/nearby-organizations')) data = { organizations: take(organizations), total: pagination.total };
    else if (path === '/ngo/available') data = { donations: take(donations).map(d => ({ ...d, city: 'Mumbai', distanceKm: 2.4, availableItems: d.items })), total: pagination.total, pagination };
    else if (path === '/ngo/summary') data = { openRequirements: rich ? 8 : 0, fulfilledRequirements: rich ? 5 : 0, pendingClaims: rich ? 3 : 0, acceptedMatches: rich ? 4 : 0, recentClaims: take(claims).slice(0, 5), recentRequirements: take(requirements).slice(0, 5) };
    else if (path.includes('/requirements')) data = { requirements: take(requirements), pagination };
    else if (path === '/claims/my' || path === '/admin/claims') data = { claims: take(claims), pagination };
    else if (path === '/transfers/my' || path === '/admin/transfers') data = { transfers: take(transfers), pagination };
    else if (/^\/transfers\/[^/]+$/.test(path)) data = { ...transfers[0], status: state.transferStatus || transfers[0].status };
    else if (path.endsWith('/handover-token')) data = { token: 'AUDIT12345', expiresAt: '2026-12-11T10:00:00Z' };
    else if (path === '/transfers/handover/lookup') data = transfers[0];
    else if (path === '/transfers/art-transfer/receive') data = { ...transfers[0], status: 'completed' };
    else if (path === '/admin/transfers/summary') data = { scheduled: rich ? 10 : 0, completed: rich ? 10 : 0, partially_completed: 0, cancelled: 0, total: pagination.total };
    else if (path === '/admin/overview') data = { donationsAwaitingVerification: rich ? 20 : 0, pendingOrganizations: rich ? 3 : 0, verifiedOrganizations: rich ? 12 : 0, pendingPharmacists: rich ? 2 : 0, approvedPharmacists: rich ? 7 : 0, totalDonors: rich ? 84 : 0, totalUsers: rich ? 103 : 0, oldestWaitingHours: rich ? 42 : 0, recentActivity: [] };
    else if (path === '/admin/organizations') data = { organizations: take(organizations), counts, pagination };
    else if (/^\/admin\/organizations\//.test(path)) data = { organization: organizations[0] };
    else if (path === '/admin/users/all' || path === '/admin/users') data = { users: take(donations).map((d, i) => ({ ...donor, _id: `user-${i}`, name: `Audit user ${i + 1}`, role: i % 3 ? 'donor' : 'pharmacist', approvalStatus: 'pending', accountStatus: 'active', createdAt: day, pharmacistProfile: { licenseNumber: `AUDIT-LIC-${i + 1}`, pharmacyName: 'Audit pharmacy' } })), counts, total: pagination.total, totalPages: pagination.totalPages, pagination };
    else if (path === '/expiry/summary') data = { total: pagination.total, critical: rich ? 4 : 0, high: rich ? 6 : 0, medium: rich ? 3 : 0, normal: rich ? 7 : 0, expired: 0, byStatus: {}, totals: {} };
    else if (path === '/expiry/timeline') data = { timeline: rich ? ['Dec 2026', 'Jan 2027', 'Feb 2027', 'Mar 2027', 'Apr 2027', 'May 2027'].map((label, i) => ({ label, count: 19 + i, critical: i + 1, high: 4, medium: 6, normal: 8 })) : [] };
    else if (path === '/expiry/items') data = { items: take(donations).map(d => ({ ...d.items[0], status: 'approved', donationId: d, donationCode: d.donationCode, currentHolder: donor, donorId: donor, donor, daysLeft: 26, effectivePriority: 'critical', isExpired: false })), pagination };
    else if (path === '/notifications') data = { notifications: take(donations).map((d, i) => ({ _id: `notification-${i}`, title: i % 2 ? 'Pharmacist clarification requested' : 'Donation status updated', message: `${d.donationCode}: ${i % 2 ? 'Add a clearer photograph of the batch and expiry markings to continue review.' : 'Your donation is ready for the next stage of review.'}`, type: 'donation_status', link: `/donor/donations/${d._id}`, isRead: i % 2 === 0, createdAt: day })), unreadCount: rich ? 10 : 0, total: pagination.total, totalPages: pagination.totalPages };
    else if (path.includes('/audit')) data = { logs: take(donations).map((d, i) => ({ _id: `log-${i}`, action: 'DONATION_SUBMITTED', entityType: 'Donation', entityId: d._id, actor: donor, user: donor, userId: donor, role: 'donor', createdAt: day, ipAddress: '127.0.0.1', details: { donationCode: d.donationCode } })), pagination };
    else if (path.startsWith('/custody/')) data = { items: [], events: [], chainValid: true };
    else if (path.startsWith('/public/verify/')) data = { medicine: { ...donations[0].items[0], status: 'approved', currentHolder: { name: organizations[0].name }, verifiedAt: day }, tokenValid: true, custody: { events: [{ seq: 1, eventType: 'SUBMITTED', timestamp: day, actorRole: 'donor', actorName: 'Audit donor', hash: 'fixture-hash', prevHash: 'fixture-previous-hash', payload: {} }], chainValid: true } };
    else if (path.startsWith('/admin/analytics/')) {
      const series = rich ? Array.from({ length: 20 }, (_, i) => ({ label: `Dec ${i + 1}`, date: `2026-12-${String(i + 1).padStart(2, '0')}`, value: 4 + (i * 3) % 17, approved: 5 + i % 8, more_info_required: i % 3, rejected: i % 2 })) : [];
      const current = { donationsSubmitted: rich ? 84 : 0, medicinesSubmitted: rich ? 140 : 0, screeningPassRate: rich ? 92 : 0, pharmacistApprovalRate: rich ? 86 : 0, medicinesMatched: rich ? 48 : 0, handoversCompleted: rich ? 18 : 0, avgVerificationHours: rich ? 3.2 : 0, activeDonors: rich ? 84 : 0, verifiedOrganizations: rich ? 12 : 0, wastagePreventedUnits: rich ? 240 : 0 };
      data = ({ overview: { current, change: Object.fromEntries(Object.keys(current).map(k => [k,rich ? 8 : 0])) }, timeseries: { series }, funnel: { steps: rich ? ['Submitted', 'Screened', 'Approved', 'Matched', 'Received'].map((label, i) => ({ label, count: 84 - i * 12, stage: label })) : [] }, expiry: { distribution: { critical: rich ? 4 : 0, high: rich ? 6 : 0, medium: rich ? 3 : 0, normal: rich ? 7 : 0 }, timeline: series.map(s => ({ ...s, count: s.value })) }, rejections: { autoScreening: [], pharmacist: [], receipt: [] }, 'top-medicines': { mostDonated: rich ? names.slice(0, 5).map((name, i) => ({ name, count: 20 - i })) : [], mostRequested: [] }, organizations: { organizations: take(organizations) }, pharmacists: { pharmacists: [] }, geo: { donationCities: [], mapPoints: [] }, system: {} })[path.split('/').at(-1)] || {};
    }
    else if (path === '/admin/verification/summary' || path === '/admin/matching/summary') data = {};
    else if (path === '/admin/verification/log') data = { log: [], pagination };
    else if (path === '/admin/jobs/expiry') data = { runs: [], jobs: [], health: {} };
    else if (request.method() !== 'GET') {
      if (path.includes('/auth/forgot-password') || path.includes('/auth/reset-password/')) return route.fulfill({ json: { success: true, message: 'Audit fixture: request accepted', data: {} } });
      if (path.endsWith('/submit') && path.startsWith('/donations/')) data = { ...donations[0], status: state.rejectSubmission ? 'screening_rejected' : 'submitted' };
      else if (path === '/donations' || path === '/organizations') data = path === '/donations' ? donations[0] : { organization: organizations[0] };
      else return route.fulfill({ status: 400, json: { success: false, message: 'Audit fixture: mutation intentionally not implemented' } });
    }
    if (data !== undefined) return route.fulfill({ status: 200, json: { success: true, data } });
    return route.fallback();
  });
}
