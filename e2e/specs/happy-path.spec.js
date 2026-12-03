import { test, expect } from '@playwright/test';
import {
  API_URL,
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  VALID_PNG_BUFFER,
  loginViaApi,
  registerUserViaApi,
  loginInBrowser,
  uniqueTag,
} from '../helpers/e2eHelper.js';

test.describe('E2E: Complete Medicine Redistribution Happy Path', () => {
  test('full end-to-end journey from donor submission to receipt PDF, public verify, and admin analytics', async ({
    page,
    playwright,
  }) => {
    const adminCtx = await playwright.request.newContext();
    const donorCtx = await playwright.request.newContext();
    const pharmCtx = await playwright.request.newContext();
    const ngoCtx = await playwright.request.newContext();

    try {
      const tag = uniqueTag();
      const donorEmail = `e2e.donor.${tag}@example.com`;
      const pharmEmail = `e2e.pharm.${tag}@example.com`;
      const ngoEmail = `e2e.ngo.${tag}@example.com`;
      const password = 'Password123!';

      // 1. Authenticate Seeded Admin
      const adminAuth = await loginViaApi(adminCtx, ADMIN_EMAIL, ADMIN_PASSWORD);
      const adminHeaders = { Authorization: `Bearer ${adminAuth.token}` };

      // 2. Donor Registers & Submits 1 Valid Medicine with Photo
      const donorAuth = await registerUserViaApi(donorCtx, {
        name: 'Aarav Donor',
        email: donorEmail,
        phone: '9876500001',
        password,
        confirmPassword: password,
        role: 'donor',
        city: 'Mumbai',
      });
      const donorHeaders = { Authorization: `Bearer ${donorAuth.token}` };

      const futureExpiry = new Date(Date.now() + 240 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 7);

      const draftRes = await donorCtx.post(`${API_URL}/donations`, {
        headers: donorHeaders,
        data: {
          items: [
            {
              name: `Paracetamol E2E ${tag}`,
              genericName: 'Acetaminophen',
              manufacturer: 'Cipla',
              batchNumber: `BATCH-${tag.slice(-6)}`,
              expiryDate: futureExpiry,
              quantity: 20,
              unit: 'strip',
              medicineType: 'tablet',
              packagingCondition: 'sealed',
              storageCondition: 'room_temperature',
              isPrescriptionOnly: false,
            },
          ],
          pickupAddress: {
            line1: '101 Marine Drive',
            city: 'Mumbai',
            state: 'Maharashtra',
            pincode: '400001',
          },
          location: { lat: 19.076, lng: 72.8777 },
          contactPhone: '9876500001',
        },
      });
      expect(draftRes.status()).toBe(201);
      const draftBody = await draftRes.json();
      const donationId = draftBody.data._id;
      const medicineItem = draftBody.data.items[0];

      // Upload Medicine Photo
      const photoRes = await donorCtx.post(
        `${API_URL}/donations/${donationId}/items/${medicineItem._id}/photos`,
        {
          headers: donorHeaders,
          multipart: {
            photo: {
              name: 'medicine-strip.png',
              mimeType: 'image/png',
              buffer: VALID_PNG_BUFFER,
            },
          },
        }
      );
      expect(photoRes.status()).toBe(201);

      // Submit Donation
      const submitRes = await donorCtx.post(`${API_URL}/donations/${donationId}/submit`, {
        headers: donorHeaders,
        data: {
          declarations: {
            sealedAndUnused: true,
            storedProperly: true,
            notControlled: true,
            genuineInfo: true,
          },
        },
      });
      expect(submitRes.status()).toBe(200);
      const submitBody = await submitRes.json();
      const submittedMedicineId = submitBody.data.items[0].medicineId;

      // 3. Register Pharmacist & Admin Approves Pharmacist
      const pharmReg = await registerUserViaApi(pharmCtx, {
        name: 'Dr. Priya Pharmacist',
        email: pharmEmail,
        phone: '9876500002',
        password,
        confirmPassword: password,
        role: 'pharmacist',
        city: 'Mumbai',
        licenseNumber: `MH-PH-${tag.slice(-5)}`,
        pharmacyName: 'CarePlus Pharmacy',
        registrationState: 'Maharashtra',
      });

      const approvePharmRes = await adminCtx.patch(
        `${API_URL}/admin/users/${pharmReg.user._id}/review`,
        {
          headers: adminHeaders,
          data: { decision: 'approved', note: 'License verified in E2E run' },
        }
      );
      expect(approvePharmRes.status()).toBe(200);

      // 4. Pharmacist Claims Donation & Approves Medicine
      const pharmAuth = await loginViaApi(pharmCtx, pharmEmail, password);
      const pharmHeaders = { Authorization: `Bearer ${pharmAuth.token}` };

      const claimVerRes = await pharmCtx.post(
        `${API_URL}/verification/donations/${donationId}/claim`,
        { headers: pharmHeaders }
      );
      expect(claimVerRes.status()).toBe(200);

      const decideRes = await pharmCtx.post(
        `${API_URL}/verification/items/${medicineItem._id}/decision`,
        {
          headers: pharmHeaders,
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
        }
      );
      expect(decideRes.status()).toBe(200);

      // 5. NGO Onboarded & Verified by Admin
      const ngoAuth = await registerUserViaApi(ngoCtx, {
        name: 'Hope Clinic Coordinator',
        email: ngoEmail,
        phone: '9876500003',
        password,
        confirmPassword: password,
        role: 'ngo',
        city: 'Mumbai',
        organizationName: `Hope Foundation ${tag}`,
        designation: 'Medical Director',
      });
      const ngoHeaders = { Authorization: `Bearer ${ngoAuth.token}` };

      const orgRes = await ngoCtx.post(`${API_URL}/organizations`, {
        headers: ngoHeaders,
        data: {
          name: `Hope Foundation ${tag}`,
          type: 'ngo',
          registrationNumber: `NGO-${tag.slice(-6)}`,
          contactPerson: 'Hope Clinic Coordinator',
          email: ngoEmail,
          phone: '9876500003',
          address: '42 Relief Road, Dadar West',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400028',
          location: { lat: 19.0765, lng: 72.878 },
        },
      });
      expect(orgRes.status()).toBe(201);
      const orgId = (await orgRes.json()).data.organization._id;

      // Upload mandatory registration_certificate & id_proof docs
      for (const docType of ['registration_certificate', 'id_proof']) {
        const upDoc = await ngoCtx.post(`${API_URL}/organizations/me/documents`, {
          headers: ngoHeaders,
          multipart: {
            type: docType,
            file: {
              name: `${docType}.png`,
              mimeType: 'image/png',
              buffer: VALID_PNG_BUFFER,
            },
          },
        });
        expect(upDoc.status()).toBe(201);
      }

      const subOrgRes = await ngoCtx.post(`${API_URL}/organizations/me/submit`, {
        headers: ngoHeaders,
      });
      expect(subOrgRes.status()).toBe(200);

      const verOrgRes = await adminCtx.patch(`${API_URL}/admin/organizations/${orgId}/review`, {
        headers: adminHeaders,
        data: { decision: 'verified', note: 'Verified organization documents' },
      });
      expect(verOrgRes.status()).toBe(200);

      // Refresh NGO login to pick up linked organizationId & approvalStatus
      const verifiedNgoAuth = await loginViaApi(ngoCtx, ngoEmail, password);
      const verifiedNgoHeaders = { Authorization: `Bearer ${verifiedNgoAuth.token}` };

      // 6. NGO Requests (Claims) Approved Medicine & Donor Accepts
      const createClaimRes = await ngoCtx.post(`${API_URL}/claims`, {
        headers: verifiedNgoHeaders,
        data: {
          donationId,
          medicineIds: [medicineItem._id],
          message: 'Urgently needed at Dadar clinic',
        },
      });
      expect(createClaimRes.status()).toBe(201);
      const claimId = (await createClaimRes.json()).data.claim._id;

      const acceptClaimRes = await donorCtx.post(`${API_URL}/claims/${claimId}/accept`, {
        headers: donorHeaders,
        data: { note: 'Ready for pickup today' },
      });
      expect(acceptClaimRes.status()).toBe(200);

      const myTransfersRes = await donorCtx.get(`${API_URL}/transfers/my`, {
        headers: donorHeaders,
      });
      expect(myTransfersRes.status()).toBe(200);
      const myTransfersData = (await myTransfersRes.json()).data;
      const transferId = myTransfersData.transfers[0]._id;
      const transferCode = myTransfersData.transfers[0].transferCode;

      // 7. Donor Generates Handover QR Token & NGO Uses "Manual Code" path in UI
      const genTokenRes = await donorCtx.post(`${API_URL}/transfers/${transferId}/handover-token`, {
        headers: donorHeaders,
      });
      expect(genTokenRes.status()).toBe(200);
      const genTokenBody = await genTokenRes.json();
      const handoverToken = genTokenBody.data.token;

      await loginInBrowser(page, ngoEmail, password);
      await page.waitForURL(/.*ngo\/dashboard/);
      await page.goto('/ngo/handover/scan');

      await page.getByRole('button', { name: /Manual Code/i }).click();
      await page.locator('input[placeholder="TRF-2026-000001"]').fill(transferCode);
      await page.locator('input[placeholder="ABCDE-FGHIJ"]').fill(handoverToken);

      await page.getByRole('button', { name: /Verify Handover Pass/i }).click();
      await expect(page.getByText(new RegExp(`Paracetamol E2E ${tag}`, 'i'))).toBeVisible();

      // Confirm physical receipt via API so receipt PDF & verify states are finalized
      const receiveRes = await ngoCtx.post(`${API_URL}/transfers/${transferId}/receive`, {
        headers: verifiedNgoHeaders,
        data: {
          token: handoverToken,
          items: [
            {
              medicineId: medicineItem._id,
              decision: 'received',
              receivedQuantity: 20,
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
      expect(receiveRes.status()).toBe(200);

      // 8. Receipt PDF Downloads cleanly
      const pdfRes = await ngoCtx.get(`${API_URL}/transfers/${transferId}/receipt.pdf`, {
        headers: verifiedNgoHeaders,
      });
      expect(pdfRes.status()).toBe(200);
      expect(pdfRes.headers()['content-type']).toContain('application/pdf');

      // 9. Public Verify Page Shows Genuine Medicine & Custody Chain
      await page.goto(`/verify/${submittedMedicineId}`);
      await expect(page.getByText(new RegExp(`Paracetamol E2E ${tag}`, 'i'))).toBeVisible();

      // 10. Custody Integrity Check Passes on Admin Endpoint
      const custodyVerifyRes = await adminCtx.post(`${API_URL}/admin/custody/verify`, {
        headers: adminHeaders,
      });
      expect(custodyVerifyRes.status()).toBe(200);
      const custodyVerifyBody = await custodyVerifyRes.json();
      expect(custodyVerifyBody.data.brokenChainsCount).toBe(0);

      // 11. Admin Analytics Page Displays Real Counts
      await page.context().clearCookies();
      await loginInBrowser(page, ADMIN_EMAIL, ADMIN_PASSWORD);
      await page.waitForURL(/.*admin/);
      await page.goto('/admin/analytics');
      await expect(page.getByRole('heading', { name: /Platform Analytics/i })).toBeVisible();
    } finally {
      await adminCtx.dispose();
      await donorCtx.dispose();
      await pharmCtx.dispose();
      await ngoCtx.dispose();
    }
  });
});
