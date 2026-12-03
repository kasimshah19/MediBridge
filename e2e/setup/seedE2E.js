import bcrypt from '../../backend/node_modules/bcryptjs/index.js';
import mongoose from '../../backend/node_modules/mongoose/index.js';

const uri = process.env.E2E_MONGODB_URI;
if (!uri) {
  console.error('❌ E2E_MONGODB_URI is required. Refusing to wipe default or production database.');
  process.exit(1);
}

const adminEmail = (process.env.E2E_ADMIN_EMAIL || 'admin@medibridge.local').toLowerCase();
const adminPassword = process.env.E2E_ADMIN_PASSWORD || 'Admin@12345';

async function seedE2E() {
  console.log('🧹 Connecting to dedicated E2E test database...');
  await mongoose.connect(uri);

  if (mongoose.connection.db.databaseName && !/e2e|test/i.test(mongoose.connection.db.databaseName)) {
    throw new Error(
      `Refusing to drop database "${mongoose.connection.db.databaseName}" because its name does not contain "e2e" or "test".`
    );
  }

  const collections = await mongoose.connection.db.listCollections().toArray();
  for (const col of collections) {
    if (col.name.startsWith('system.')) continue;
    await mongoose.connection.db.collection(col.name).deleteMany({});
  }
  console.log(`✅ Cleared ${collections.length} collections in isolated E2E database.`);

  const { default: User } = await import('../../backend/src/models/User.js');
  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await User.create({
    name: 'E2E Administrator',
    email: adminEmail,
    phone: '9999999999',
    passwordHash,
    role: 'admin',
    city: 'Mumbai',
    accountStatus: 'active',
    approvalStatus: 'approved',
  });

  console.log(`✅ Seeded clean E2E admin account: ${adminEmail}`);
  await mongoose.disconnect();
}

seedE2E().catch((err) => {
  console.error('❌ E2E seed failed:', err);
  process.exit(1);
});
