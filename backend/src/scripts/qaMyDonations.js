import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import { DONATION_STATUS } from '../config/constants.js';

/**
 * Queries a donor's donations directly from the connected MongoDB instance.
 * Never selects or returns password hashes, auth tokens, or reset tokens.
 *
 * @param {string} donorEmail
 */
export async function getDonorDonationsReport(donorEmail) {
  const email = String(donorEmail || '').trim().toLowerCase();
  if (!email) {
    throw new Error('Usage: npm run qa:my-donations -- <donorEmail>');
  }

  const donor = await User.findOne({ email })
    .select('_id name role city isActive approvalStatus')
    .lean();

  if (!donor) {
    return { found: false, email, donations: [], medicineCount: 0 };
  }

  const [donations, medicineCount] = await Promise.all([
    Donation.find({ donorId: donor._id })
      .select('_id donationCode status items createdAt submittedAt')
      .sort({ createdAt: -1 })
      .lean(),
    Medicine.countDocuments({ donorId: donor._id }),
  ]);

  const rows = donations.map((d) => ({
    _id: String(d._id),
    code: d.donationCode || 'DRAFT',
    status: d.status,
    itemCount: Array.isArray(d.items) ? d.items.length : 0,
    createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : null,
  }));

  const underVerificationCount = rows.filter(
    (r) => r.status === DONATION_STATUS.UNDER_VERIFICATION
  ).length;

  return {
    found: true,
    email,
    donor: {
      id: String(donor._id),
      name: donor.name,
      role: donor.role,
      city: donor.city || null,
    },
    donationCount: rows.length,
    medicineCount,
    underVerificationCount,
    donations: rows,
  };
}

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  (async () => {
    try {
      const donorEmail = process.argv[2];
      if (!donorEmail) {
        console.error('Error: Donor email is required.');
        console.error('Usage: npm run qa:my-donations -- <donorEmail>');
        process.exit(1);
      }

      // Dynamically load env only when invoked as a standalone CLI script
      await import('../config/env.js');
      const uri = process.env.TEST_MONGODB_URI || process.env.MONGODB_URI;
      if (!uri) {
        console.error('Error: MONGODB_URI (or TEST_MONGODB_URI) is not configured.');
        process.exit(1);
      }

      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      const report = await getDonorDonationsReport(donorEmail);

      if (!report.found) {
        console.log(`No donor account found for email: ${report.email}`);
      } else {
        console.log(
          `Donor: ${report.donor.name} (${report.donor.id}) | role=${report.donor.role} | donations=${report.donationCount} | medicines=${report.medicineCount} | under_verification=${report.underVerificationCount}`
        );
        if (report.donations.length === 0) {
          console.log('  (no donations found)');
        } else {
          for (const d of report.donations) {
            console.log(
              `  - code=${d.code} | status=${d.status} | itemCount=${d.itemCount} | createdAt=${d.createdAt}`
            );
          }
        }
      }
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error('qa:my-donations failed:', err.message);
      try {
        await mongoose.disconnect();
      } catch {}
      process.exit(1);
    }
  })();
}
