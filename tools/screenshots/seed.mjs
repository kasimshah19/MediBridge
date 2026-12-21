import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  assertSafeTestDbUri,
  apiJson,
  createSyntheticLabelPng,
  loadEnvTest,
  writeDemoState,
} from './common.mjs';

export const DEMO_PASSWORD = 'DemoUser@123';

export async function seedDemoFlows({
  apiUrl,
  cronSecret,
  adminCreds = { email: 'demo.admin@example.com', password: DEMO_PASSWORD },
  browser,
}) {
  const adminCtx = await browser.newContext();
  const donorCtx = await browser.newContext();
  const donor2Ctx = await browser.newContext();
  const pendingPharmCtx = await browser.newContext();
  const pharmCtx = await browser.newContext();
  const ngo1Ctx = await browser.newContext();
  const ngo2Ctx = await browser.newContext();
  const onboardNgoCtx = await browser.newContext();

  try {
    // 1. Authenticate admin & seed primary test personas via real REST APIs
    const adminAuth = await apiJson(adminCtx.request, apiUrl, 'POST', '/auth/login', {
      data: adminCreds,
    });

    const donorAuth = await apiJson(donorCtx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Demo Donor',
        email: 'demo.donor@example.com',
        phone: '9000000001',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'donor',
        city: 'Dhule',
        state: 'Maharashtra',
      },
    });

    const donor2Auth = await apiJson(donor2Ctx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Demo Donor Two',
        email: 'demo.donor2@example.com',
        phone: '9000000005',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'donor',
        city: 'Dondaicha',
        state: 'Maharashtra',
      },
    });

    // Pending pharmacist (left unapproved in its own context to capture /approval-pending cleanly)
    await apiJson(pendingPharmCtx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Pending Pharmacist',
        email: 'demo.pending.pharm@example.com',
        phone: '9000000006',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'pharmacist',
        city: 'Dondaicha',
        state: 'Maharashtra',
        licenseNumber: 'MH-PH-PEND02',
        pharmacyName: 'Dondaicha Verification Desk',
        registrationState: 'Maharashtra',
      },
    });

    // Approved Demo Pharmacist
    const pharmReg = await apiJson(pharmCtx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Demo Pharmacist',
        email: 'demo.pharmacist@example.com',
        phone: '9000000002',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'pharmacist',
        city: 'Dhule',
        state: 'Maharashtra',
        licenseNumber: 'MH-PH-DEMO01',
        pharmacyName: 'Demo Pharmacy',
        registrationState: 'Maharashtra',
      },
    });
    await apiJson(adminCtx.request, apiUrl, 'PATCH', `/admin/users/${pharmReg.user._id}/review`, {
      token: adminAuth.token,
      data: { decision: 'approved', note: 'Approved demo pharmacist license for UI capture' },
    });
    const pharmAuth = await apiJson(pharmCtx.request, apiUrl, 'POST', '/auth/login', {
      data: { email: 'demo.pharmacist@example.com', password: DEMO_PASSWORD },
    });

    // Verified NGO #1: Demo Care Clinic (Dhule)
    const ngo1Auth = await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Demo Clinic Coordinator',
        email: 'demo.clinic@example.com',
        phone: '9000000003',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'ngo',
        city: 'Dhule',
        state: 'Maharashtra',
        organizationName: 'Demo Care Clinic',
        designation: 'Medical Coordinator',
      },
    });
    const org1Res = await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/organizations', {
      token: ngo1Auth.token,
      data: {
        name: 'Demo Care Clinic',
        type: 'charitable_clinic',
        registrationNumber: 'NGO-DEMO-DH-01',
        contactPerson: 'Demo Coordinator',
        email: 'clinic.contact@example.com',
        phone: '9000000003',
        address: '12 Station Road, Deopur',
        city: 'Dhule',
        district: 'Dhule',
        state: 'Maharashtra',
        pincode: '424002',
        description: 'Community outpatient dispensary serving rural Dhule.',
        servicesOffered: ['general_medicine', 'chronic_care'],
        location: { lat: 20.9042, lng: 74.7749 },
      },
    });
    const org1Id = org1Res.organization?._id || org1Res._id;

    const labelPng = await createSyntheticLabelPng('PARACETAMOL 500 MG', 'BATCH DEMO2026A · EXP 10/2028');
    const amoxPng = await createSyntheticLabelPng('AMOXICILLIN 500 MG', 'BATCH AMX9901 · EXP 11/2028', '#0284C7');
    const atvPng = await createSyntheticLabelPng('ATORVASTATIN 10 MG', 'BATCH ATV2026Z · EXP 10/2028', '#0F766E');
    const docPng = await createSyntheticLabelPng('DEMO CLINIC CERTIFICATE', 'REG NGO-DEMO-DH-01', '#334155', 'ISSUED FOR DEMO TEST ENVIRONMENT');

    for (const docType of ['registration_certificate', 'id_proof', 'clinic_license']) {
      await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/organizations/me/documents', {
        token: ngo1Auth.token,
        multipart: {
          type: docType,
          file: { name: `${docType}.png`, mimeType: 'image/png', buffer: docPng },
        },
      });
    }
    await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/organizations/me/submit', { token: ngo1Auth.token });
    await apiJson(adminCtx.request, apiUrl, 'PATCH', `/admin/organizations/${org1Id}/review`, {
      token: adminAuth.token,
      data: { decision: 'verified', note: 'Verified demo charitable clinic' },
    });
    const ngo1Verified = await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/auth/login', {
      data: { email: 'demo.clinic@example.com', password: DEMO_PASSWORD },
    });
    ngo1Auth.token = ngo1Verified.token;

    // Verified NGO #2: Sahyog Health Trust (Dondaicha / Dhule corridor)
    const ngo2Auth = await apiJson(ngo2Ctx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Sahyog Lead',
        email: 'demo.sahyog@example.com',
        phone: '9000000004',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'ngo',
        city: 'Dondaicha',
        state: 'Maharashtra',
        organizationName: 'Sahyog Health Trust',
        designation: 'Program Lead',
      },
    });
    const org2Res = await apiJson(ngo2Ctx.request, apiUrl, 'POST', '/organizations', {
      token: ngo2Auth.token,
      data: {
        name: 'Sahyog Health Trust',
        type: 'ngo',
        registrationNumber: 'NGO-DEMO-DN-02',
        contactPerson: 'Sahyog Coordinator',
        email: 'sahyog.contact@example.com',
        phone: '9000000004',
        address: '45 Main Bazaar Road',
        city: 'Dondaicha',
        district: 'Dhule',
        state: 'Maharashtra',
        pincode: '425408',
        description: 'Charitable medical relief center in Dondaicha.',
        servicesOffered: ['general_medicine', 'chronic_care'],
        location: { lat: 21.3268, lng: 74.5664 },
      },
    });
    const org2Id = org2Res.organization?._id || org2Res._id;
    for (const docType of ['registration_certificate', 'id_proof', 'clinic_license']) {
      await apiJson(ngo2Ctx.request, apiUrl, 'POST', '/organizations/me/documents', {
        token: ngo2Auth.token,
        multipart: {
          type: docType,
          file: { name: `${docType}-2.png`, mimeType: 'image/png', buffer: docPng },
        },
      });
    }
    await apiJson(ngo2Ctx.request, apiUrl, 'POST', '/organizations/me/submit', { token: ngo2Auth.token });
    await apiJson(adminCtx.request, apiUrl, 'PATCH', `/admin/organizations/${org2Id}/review`, {
      token: adminAuth.token,
      data: { decision: 'verified', note: 'Verified second demo NGO' },
    });

    // Onboarding Draft NGO #3: Dondaicha Outreach Clinic (in its own context -> captures Steps 1-4 cleanly!)
    await apiJson(onboardNgoCtx.request, apiUrl, 'POST', '/auth/register', {
      data: {
        name: 'Onboarding Coordinator',
        email: 'demo.onboarding.ngo@example.com',
        phone: '9000000007',
        password: DEMO_PASSWORD,
        confirmPassword: DEMO_PASSWORD,
        role: 'ngo',
        city: 'Dondaicha',
        state: 'Maharashtra',
        organizationName: 'Dondaicha Outreach Trust',
        designation: 'Trustee',
      },
    });

    // Seed NGO #1 requirements
    await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/requirements', {
      token: ngo1Auth.token,
      data: {
        medicineName: 'Paracetamol 500mg',
        genericName: 'Paracetamol',
        quantityNeeded: 20,
        unit: 'strip',
        urgency: 'soon',
        description: 'Outpatient fever relief stock',
      },
    });
    await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/requirements', {
      token: ngo1Auth.token,
      data: {
        medicineName: 'Metformin 500mg',
        genericName: 'Metformin',
        quantityNeeded: 15,
        unit: 'strip',
        urgency: 'urgent',
        description: 'Chronic diabetes clinic supply',
      },
    });

    const expLong = new Date(Date.now() + 620 * 86400000).toISOString().slice(0, 7);
    const expShort = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 7);
    const expExpiringApproved = new Date(Date.now() + 105 * 86400000).toISOString().slice(0, 7); // >= 90d screening floor, high priority soon-expiring stock

    // 2. Donation #1 -> Complete Handover + NGO Receive + Inventory Dispense + 5-star Rating + Safety Report
    const don1 = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Paracetamol 500mg',
            genericName: 'Paracetamol',
            batchNumber: 'DEMO2026A',
            expiryDate: expLong,
            quantity: 5,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            manufacturer: 'Generic Demo Labs',
            category: 'analgesic_antipyretic',
            categorySource: 'suggested',
          },
          {
            name: 'Amoxicillin 500mg',
            genericName: 'Amoxicillin',
            batchNumber: 'AMX9901',
            expiryDate: expLong,
            quantity: 4,
            unit: 'strip',
            medicineType: 'capsule',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'antibiotic',
            categorySource: 'suggested',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
        preferredTimeSlot: 'evening',
      },
    });
    for (const [idx, med] of don1.items.entries()) {
      await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${don1._id}/items/${med._id}/photos`, {
        token: donorAuth.token,
        multipart: {
          photo: { name: `pack-${idx}.png`, mimeType: 'image/png', buffer: idx === 0 ? labelPng : amoxPng },
        },
      });
    }
    const don1Sub = await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${don1._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/donations/${don1._id}/claim`, { token: pharmAuth.token });
    for (const med of don1.items) {
      await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/items/${med._id}/decision`, {
        token: pharmAuth.token,
        data: {
          decision: 'approved',
          checklist: {
            packagingIntact: true,
            batchReadable: true,
            expiryValid: true,
            storageReliable: true,
            authenticityEstablished: true,
            policyEligible: true,
          },
        },
      });
    }
    const verifiedMedCode = don1Sub.items[0].medicineId;

    const claim1 = await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/claims', {
      token: ngo1Auth.token,
      data: { donationId: don1._id, medicineIds: [don1.items[1]._id], message: 'Clinic outpatient need' },
    });
    const claim1Id = claim1.claim?._id || claim1._id;
    const accepted1 = await apiJson(donorCtx.request, apiUrl, 'POST', `/claims/${claim1Id}/accept`, {
      token: donorAuth.token,
      data: {},
    });
    let transfer1Id = accepted1.transfer?._id || accepted1.transferId;
    if (!transfer1Id) {
      const trList = await apiJson(donorCtx.request, apiUrl, 'GET', '/transfers/my', { token: donorAuth.token });
      transfer1Id = trList.transfers?.[0]?._id;
    }

    const pass1 = await apiJson(donorCtx.request, apiUrl, 'POST', `/transfers/${transfer1Id}/handover-token`, {
      token: donorAuth.token,
    });
    await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/transfers/handover/lookup', {
      token: ngo1Auth.token,
      data: { token: pass1.token },
    });
    await apiJson(ngo1Ctx.request, apiUrl, 'POST', `/transfers/${transfer1Id}/receive`, {
      token: ngo1Auth.token,
      data: {
        token: pass1.token,
        items: [
          {
            medicineId: don1.items[1]._id,
            decision: 'received',
            receivedQuantity: 4,
            checklist: {
              packagingIntact: true,
              batchMatches: true,
              expiryMatches: true,
              quantityMatches: true,
            },
          },
        ],
      },
    });
    const lotsRes = await apiJson(ngo1Ctx.request, apiUrl, 'GET', '/inventory/lots', { token: ngo1Auth.token });
    if (lotsRes.lots?.[0]?._id) {
      await apiJson(ngo1Ctx.request, apiUrl, 'POST', `/inventory/lots/${lotsRes.lots[0]._id}/dispense`, {
        token: ngo1Auth.token,
        data: { quantity: 1, purpose: 'outpatient', ageBand: 'adult', practitionerConfirmed: true },
      });
    }
    await apiJson(donorCtx.request, apiUrl, 'POST', '/ratings', {
      token: donorAuth.token,
      data: {
        transferId: transfer1Id,
        stars: 5,
        tags: ['on_time', 'well_organized'],
        comment: 'Smooth clinic pickup handover.',
      },
    });
    // Safety report for Admin Safety Oversight
    await apiJson(donorCtx.request, apiUrl, 'POST', '/safety-reports', {
      token: donorAuth.token,
      data: {
        targetType: 'transfer',
        targetId: String(transfer1Id),
        category: 'other',
        description: 'Demo safety inquiry logged during automated screenshot walkthrough for moderation testing.',
      },
    });

    // 3. Donation #2 -> Expiring-soon approved Metformin + Screening-rejected Cetirizine (< 90d shelf life) + Scheduled QR handover
    const don2 = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Metformin 500mg',
            genericName: 'Metformin',
            batchNumber: 'MET2026B',
            expiryDate: expLong,
            quantity: 3,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'antidiabetic',
            categorySource: 'suggested',
          },
          {
            name: 'Cetirizine 10mg',
            genericName: 'Cetirizine',
            batchNumber: 'CTZSHORT',
            expiryDate: expShort,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${don2._id}/items/${don2.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'met.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${don2._id}/items/${don2.items[1]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'ctz.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${don2._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/donations/${don2._id}/claim`, { token: pharmAuth.token });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/items/${don2.items[0]._id}/decision`, {
      token: pharmAuth.token,
      data: {
        decision: 'approved',
        checklist: {
          packagingIntact: true,
          batchReadable: true,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
      },
    });
    const claim2 = await apiJson(ngo1Ctx.request, apiUrl, 'POST', '/claims', {
      token: ngo1Auth.token,
      data: { donationId: don2._id, medicineIds: [don2.items[0]._id], message: 'Clinic scheduled pickup' },
    });
    const claim2Id = claim2.claim?._id || claim2._id;
    const accepted2 = await apiJson(donorCtx.request, apiUrl, 'POST', `/claims/${claim2Id}/accept`, {
      token: donorAuth.token,
      data: {},
    });
    let transfer2Id = accepted2.transfer?._id || accepted2.transferId;
    if (!transfer2Id) {
      const trList2 = await apiJson(donorCtx.request, apiUrl, 'GET', '/transfers/my', { token: donorAuth.token });
      transfer2Id = trList2.transfers?.find((t) => String(t._id) !== String(transfer1Id))?._id || trList2.transfers?.[0]?._id;
    }
    const slotStart = new Date(Date.now() + 26 * 3600000);
    const slotEnd = new Date(slotStart.getTime() + 3600000);
    const proposed = await apiJson(donorCtx.request, apiUrl, 'POST', `/pickups/${transfer2Id}/propose`, {
      token: donorAuth.token,
      data: { slots: [{ startAt: slotStart.toISOString(), endAt: slotEnd.toISOString() }], note: 'Afternoon clinic handover' },
    });
    const slotId = proposed?.proposals?.[0]?._id;
    if (slotId) {
      await apiJson(ngo1Ctx.request, apiUrl, 'POST', `/pickups/${transfer2Id}/confirm`, {
        token: ngo1Auth.token,
        data: { slotId },
      });
    }
    await apiJson(donorCtx.request, apiUrl, 'POST', `/transfers/${transfer2Id}/handover-token`, {
      token: donorAuth.token,
    });

    // 4. Expiring-soon approved Donation #2b (unclaimed, ~40 days left -> shows on Expiring Soon routing + Admin Unmatched Expiring!)
    const donExpiring = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Omeprazole 20mg',
            genericName: 'Omeprazole',
            batchNumber: 'OMP40D',
            expiryDate: expExpiringApproved,
            quantity: 2,
            unit: 'strip',
            medicineType: 'capsule',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'antacid_gastro',
            categorySource: 'suggested',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donExpiring._id}/items/${donExpiring.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'omp.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donExpiring._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/donations/${donExpiring._id}/claim`, { token: pharmAuth.token });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/items/${donExpiring.items[0]._id}/decision`, {
      token: pharmAuth.token,
      data: {
        decision: 'approved',
        checklist: {
          packagingIntact: true,
          batchReadable: true,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
      },
    });

    // 5. Pending pharmacist verification Donation #3 (claimed by Demo Pharmacist for detail + Assist screenshots)
    const donQueue = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Atorvastatin 10mg',
            genericName: 'Atorvastatin',
            batchNumber: 'ATV2026Z',
            expiryDate: expLong,
            quantity: 3,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
            category: 'other',
            categorySource: 'manual',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donQueue._id}/items/${donQueue.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'atv.png', mimeType: 'image/png', buffer: atvPng } },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donQueue._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/donations/${donQueue._id}/claim`, { token: pharmAuth.token });

    // 6. Donation #4 -> Pharmacist Reject (populates History & Clarification workflow)
    const donDecisions = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Pantoprazole 40mg',
            genericName: 'Pantoprazole',
            batchNumber: 'PNT2026K',
            expiryDate: expLong,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donDecisions._id}/items/${donDecisions.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'azm.png', mimeType: 'image/png', buffer: labelPng } },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donDecisions._id}/submit`, {
      token: donorAuth.token,
      data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
    });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/donations/${donDecisions._id}/claim`, { token: pharmAuth.token });
    await apiJson(pharmCtx.request, apiUrl, 'POST', `/verification/items/${donDecisions.items[0]._id}/decision`, {
      token: pharmAuth.token,
      data: {
        decision: 'rejected',
        checklist: {
          packagingIntact: true,
          batchReadable: false,
          expiryValid: true,
          storageReliable: true,
          authenticityEstablished: true,
          policyEligible: true,
        },
        reasonCode: 'BATCH_UNVERIFIABLE',
        reason: 'Demo test rejection: batch print requires clearer strip photo.',
      },
    });

    // 7. Draft Donation #5 saved (never submitted -> /donor/donate/:id resume view)
    const donDraft = await apiJson(donorCtx.request, apiUrl, 'POST', '/donations', {
      token: donorAuth.token,
      data: {
        items: [
          {
            name: 'Losartan 50mg',
            genericName: 'Losartan',
            batchNumber: 'LOS2026D',
            expiryDate: expLong,
            quantity: 2,
            unit: 'strip',
            medicineType: 'tablet',
            packagingCondition: 'sealed',
            storageCondition: 'room_temperature',
          },
        ],
        pickupAddress: { line1: '24 Civil Lines', city: 'Dhule', state: 'Maharashtra', pincode: '424001' },
        location: { lat: 20.902, lng: 74.778 },
        contactPhone: '9000000001',
      },
    });
    await apiJson(donorCtx.request, apiUrl, 'POST', `/donations/${donDraft._id}/items/${donDraft.items[0]._id}/photos`, {
      token: donorAuth.token,
      multipart: { photo: { name: 'los.png', mimeType: 'image/png', buffer: labelPng } },
    });

    // 8. Cross-donor duplicate photo -> Risk Monitor & Side-by-side Similar Photos
    const dupPng = await createSyntheticLabelPng('IBUPROFEN 400 MG', 'BATCH DUP2026 · EXP 12/2028', '#B45309');
    const createDupDon = async (ctxActor, tok, batch) => {
      const d = await apiJson(ctxActor.request, apiUrl, 'POST', '/donations', {
        token: tok,
        data: {
          items: [
            {
              name: 'Ibuprofen 400mg',
              genericName: 'Ibuprofen',
              batchNumber: batch,
              expiryDate: expLong,
              quantity: 2,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
            },
          ],
          pickupAddress: { line1: '18 Ring Road', city: 'Dondaicha', state: 'Maharashtra', pincode: '425408' },
          location: { lat: 21.3268, lng: 74.5664 },
          contactPhone: '9000000005',
        },
      });
      await apiJson(ctxActor.request, apiUrl, 'POST', `/donations/${d._id}/items/${d.items[0]._id}/photos`, {
        token: tok,
        multipart: { photo: { name: 'dup.png', mimeType: 'image/png', buffer: dupPng } },
      });
      await apiJson(ctxActor.request, apiUrl, 'POST', `/donations/${d._id}/submit`, {
        token: tok,
        data: { declarations: { sealedAndUnused: true, storedProperly: true, notControlled: true, genuineInfo: true } },
      });
      return d;
    };
    await createDupDon(donorCtx, donorAuth.token, 'DUPB1');
    const donRiskFlagged = await createDupDon(donor2Ctx, donor2Auth.token, 'DUPB2');
    await apiJson(adminCtx.request, apiUrl, 'POST', `/admin/risk/donations/${donRiskFlagged._id}/recompute`, {
      token: adminAuth.token,
    });

    // 9. Admin curated disposal point + alias + hourly job execution
    await apiJson(adminCtx.request, apiUrl, 'POST', '/admin/disposal-points', {
      token: adminAuth.token,
      data: {
        name: 'Dondaicha Municipal Medicine Take-Back Center',
        type: 'municipal',
        address: 'Municipal Health Building, Station Road',
        city: 'Dondaicha',
        district: 'Dhule',
        state: 'Maharashtra',
        pincode: '425408',
        location: { lat: 21.3268, lng: 74.5664 },
        openingHours: 'Mon-Sat 10:00 AM - 5:00 PM',
        notes: 'Accepts expired domestic tablets, syrups, and unused strips for biomedical incineration.',
        contact: '02566-200000',
        status: 'active',
        verificationNotes: 'Demo municipal disposal entry for screenshots',
      },
    });
    await apiJson(adminCtx.request, apiUrl, 'POST', '/admin/name-aliases', {
      token: adminAuth.token,
      data: {
        aliasKey: 'democip',
        canonicalKey: 'ciprofloxacin',
        genericKey: 'ciprofloxacin',
        displayName: 'Ciprofloxacin',
        note: 'Demo curated brand alias entry',
      },
    });
    if (cronSecret) {
      await adminCtx.request.post(`${apiUrl}/internal/jobs/hourly`, {
        headers: { 'x-cron-secret': cronSecret },
        data: {},
      });
    }

    const demoState = {
      seededAt: new Date().toISOString(),
      apiUrl,
      verifiedMedCode,
      don1Id: String(don1._id),
      don2Id: String(don2._id),
      donExpiringId: String(donExpiring._id),
      donQueueId: String(donQueue._id),
      donDraftId: String(donDraft._id),
      donRiskFlaggedId: String(donRiskFlagged._id),
      transfer1Id: String(transfer1Id),
      transfer2Id: String(transfer2Id),
      accounts: {
        admin: adminCreds.email,
        donor: 'demo.donor@example.com',
        donor2: 'demo.donor2@example.com',
        pharmacist: 'demo.pharmacist@example.com',
        pendingPharmacist: 'demo.pending.pharm@example.com',
        ngo: 'demo.clinic@example.com',
        onboardingNgo: 'demo.onboarding.ngo@example.com',
      },
    };
    writeDemoState(demoState);
    return demoState;
  } finally {
    await Promise.all([
      adminCtx.close().catch(() => {}),
      donorCtx.close().catch(() => {}),
      donor2Ctx.close().catch(() => {}),
      pendingPharmCtx.close().catch(() => {}),
      pharmCtx.close().catch(() => {}),
      ngo1Ctx.close().catch(() => {}),
      ngo2Ctx.close().catch(() => {}),
      onboardNgoCtx.close().catch(() => {}),
    ]);
  }
}

async function runCli() {
  loadEnvTest();
  const uri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
  const dbName = assertSafeTestDbUri(uri);
  const apiUrl = process.env.API_URL || 'http://127.0.0.1:5000/api';
  const cronSecret = process.env.CRON_SECRET || '';
  const adminCreds = {
    email: process.env.DEMO_ADMIN_EMAIL || 'demo.admin@example.com',
    password: process.env.DEMO_ADMIN_PASSWORD || DEMO_PASSWORD,
  };

  console.log(`[shots:seed] Verified safe test DB "${dbName}" and API ${apiUrl}`);
  const { chromium } = await import(pathToFileURL(path.resolve('./tools/screenshots/common.mjs')).href);
  const browser = await chromium.launch();
  try {
    const state = await seedDemoFlows({ apiUrl, cronSecret, adminCreds, browser });
    console.log(`[shots:seed] Seeded demo flows cleanly -> ${JSON.stringify(state.accounts)}`);
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((err) => {
    console.error('[shots:seed] Failed:', err.message);
    process.exit(1);
  });
}
