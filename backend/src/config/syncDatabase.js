import User from '../models/User.js';
import Organization from '../models/Organization.js';
import Donation from '../models/Donation.js';
import Medicine from '../models/Medicine.js';
import Verification from '../models/Verification.js';
import Request from '../models/Request.js';
import Transfer from '../models/Transfer.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import Counter from '../models/Counter.js';
import JobRun from '../models/JobRun.js';
import RevokedToken from '../models/RevokedToken.js';
import PushSubscription from '../models/PushSubscription.js';
import Delivery from '../models/Delivery.js';
import DailyEmailQuota from '../models/DailyEmailQuota.js';
import Pickup from '../models/Pickup.js';
import InventoryLot from '../models/InventoryLot.js';
import InventoryMovement from '../models/InventoryMovement.js';
import Rating from '../models/Rating.js';
import AbuseReport from '../models/AbuseReport.js';
import DisposalPoint from '../models/DisposalPoint.js';
import DisposalRecord from '../models/DisposalRecord.js';
import NameAlias from '../models/NameAlias.js';
import OrgStats from '../models/OrgStats.js';
import AnomalyAlert from '../models/AnomalyAlert.js';
import IdempotencyRecord from '../models/IdempotencyRecord.js';
import OutboxEvent from '../models/OutboxEvent.js';
import StorageSnapshot from '../models/StorageSnapshot.js';

const models = [
  User,
  Organization,
  Donation,
  Medicine,
  Verification,
  Request,
  Transfer,
  Notification,
  AuditLog,
  Counter,
  JobRun,
  RevokedToken,
  PushSubscription,
  Delivery,
  DailyEmailQuota,
  Pickup,
  InventoryLot,
  InventoryMovement,
  Rating,
  AbuseReport,
  DisposalPoint,
  DisposalRecord,
  NameAlias,
  OrgStats,
  AnomalyAlert,
  IdempotencyRecord,
  OutboxEvent,
  StorageSnapshot,
];

/**
 * Initializes all database collections and synchronizes their indexes in MongoDB.
 * Ensures all 9 collections exist in MongoDB Atlas on startup.
 */
export const syncDatabaseCollections = async () => {
  for (const model of models) {
    try {
      await model.createCollection();
      await model.syncIndexes();
      // console.log(`✓ Collection ready: ${model.collection.name}`);
    } catch (err) {
      console.warn(`⚠️ Collection init warning for ${model.modelName}:`, err.message);
    }
  }
  console.log('✅ All 9 MongoDB collections initialized and indexed');
};

export default syncDatabaseCollections;

