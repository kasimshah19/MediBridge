import mongoose from 'mongoose';
import DisposalPoint from '../models/DisposalPoint.js';
import DisposalRecord from '../models/DisposalRecord.js';
import Medicine from '../models/Medicine.js';
import Organization from '../models/Organization.js';
import ApiError from '../utils/ApiError.js';
import env from '../config/env.js';
import {
  AUDIT_ACTIONS,
  CUSTODY_EVENT_TYPES,
  DISPOSAL_ACTOR_TYPES,
  DISPOSAL_METHODS,
  DISPOSAL_POINT_STALE_DAYS,
  DISPOSAL_POINT_STATUSES,
  DISPOSAL_REMINDER_AFTER_DAYS,
  MEDICINE_STATUS,
  NOTIFICATION_TYPES,
  ORG_STATUS,
  ROLES,
} from '../config/constants.js';
import { assertNoPiiInText } from '../utils/piiFilter.js';
import { generateDisposalRecordCode } from '../utils/generateId.js';
import { recordEvent } from './custody.service.js';
import { notify, notifyMany } from './notification.service.js';
import recordAuditLog from './audit.service.js';
import { withTransaction, createDoc } from '../utils/withTransaction.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function normalizeGeoJsonLocation(loc) {
  if (!loc) return null;
  if (Array.isArray(loc.coordinates) && loc.coordinates.length === 2) {
    return {
      type: 'Point',
      coordinates: [Number(loc.coordinates[0]), Number(loc.coordinates[1])],
    };
  }
  if (loc.lat !== undefined && loc.lng !== undefined) {
    return {
      type: 'Point',
      coordinates: [Number(loc.lng), Number(loc.lat)],
    };
  }
  return null;
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializePublicDisposalPoint(point, distanceKm = null) {
  const coords = point.location?.coordinates || [];
  return {
    _id: point._id,
    name: point.name,
    type: point.type,
    address: point.address,
    city: point.city,
    district: point.district || '',
    state: point.state,
    pincode: point.pincode,
    location: {
      type: 'Point',
      coordinates: coords,
      lat: coords[1] ?? null,
      lng: coords[0] ?? null,
    },
    openingHours: point.openingHours || '',
    notes: point.notes || '',
    contact: point.contact || '',
    status: point.status,
    optedInOrganization: point.optedInOrganizationId?.name
      ? {
          _id: point.optedInOrganizationId._id,
          name: point.optedInOrganizationId.name,
        }
      : null,
    lastVerifiedAt: point.lastVerifiedAt,
    distanceKm: distanceKm !== null ? distanceKm : point.distanceKm ?? null,
  };
}

function decorateAdminPoint(point, now = new Date()) {
  const staleDays = env.DISPOSAL_POINT_STALE_DAYS || DISPOSAL_POINT_STALE_DAYS;
  const lastVerifiedMs = point.lastVerifiedAt
    ? new Date(point.lastVerifiedAt).getTime()
    : new Date(point.createdAt || now).getTime();
  const daysSinceVerified = Math.max(0, Math.floor((now.getTime() - lastVerifiedMs) / MS_PER_DAY));
  const coords = point.location?.coordinates || [];

  return {
    _id: point._id,
    name: point.name,
    type: point.type,
    address: point.address,
    city: point.city,
    district: point.district || '',
    state: point.state,
    pincode: point.pincode,
    location: {
      type: 'Point',
      coordinates: coords,
      lat: coords[1] ?? null,
      lng: coords[0] ?? null,
    },
    openingHours: point.openingHours || '',
    notes: point.notes || '',
    contact: point.contact || '',
    status: point.status,
    verificationNotes: point.verificationNotes || '',
    optedInOrganization: point.optedInOrganizationId?.name
      ? {
          _id: point.optedInOrganizationId._id,
          name: point.optedInOrganizationId.name,
          city: point.optedInOrganizationId.city || '',
        }
      : null,
    optedInOrganizationId: point.optedInOrganizationId?._id || point.optedInOrganizationId || null,
    lastVerifiedAt: point.lastVerifiedAt,
    daysSinceVerified,
    needsReverification: daysSinceVerified >= staleDays,
    createdAt: point.createdAt,
    updatedAt: point.updatedAt,
  };
}

/**
 * Public / logged-in search for admin-curated active disposal points.
 * Uses $geoNear as the first pipeline stage when coordinates are given, caps results at 50,
 * and omits all internal verification/admin metadata.
 */
export async function searchPublicDisposalPoints(query = {}) {
  const {
    lat,
    lng,
    radiusKm = env.DEFAULT_RADIUS_KM || 10,
    type,
    state,
    city,
    page = 1,
    limit = 50,
  } = query;

  const safeLimit = Math.min(Number(limit) || 50, 50);
  const skip = (Math.max(1, Number(page) || 1) - 1) * safeLimit;

  const baseFilter = { status: DISPOSAL_POINT_STATUSES.ACTIVE };
  if (type) baseFilter.type = type;
  if (state) baseFilter.state = new RegExp(`^${escapeRegex(state)}$`, 'i');
  if (city) baseFilter.city = new RegExp(`^${escapeRegex(city)}$`, 'i');

  if (lat !== undefined && lng !== undefined) {
    const pipeline = [
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
          distanceField: 'distanceMeters',
          maxDistance: Number(radiusKm) * 1000,
          spherical: true,
          query: baseFilter,
        },
      },
      {
        $project: {
          verificationNotes: 0,
          createdBy: 0,
          updatedBy: 0,
          __v: 0,
        },
      },
      {
        $facet: {
          items: [{ $skip: skip }, { $limit: safeLimit }],
          totalCount: [{ $count: 'count' }],
        },
      },
    ];

    const aggResult = await DisposalPoint.aggregate(pipeline);
    const facet = aggResult[0] || { items: [], totalCount: [] };
    const total = facet.totalCount[0]?.count || 0;

    await DisposalPoint.populate(facet.items, {
      path: 'optedInOrganizationId',
      select: 'name',
    });

    const points = facet.items.map((item) =>
      serializePublicDisposalPoint(
        item,
        Math.round(((item.distanceMeters || 0) / 1000) * 10) / 10
      )
    );

    return {
      points,
      pagination: {
        total,
        page: Math.max(1, Number(page) || 1),
        limit: safeLimit,
        totalPages: Math.max(1, Math.ceil(total / safeLimit)),
      },
    };
  }

  const [total, docs] = await Promise.all([
    DisposalPoint.countDocuments(baseFilter),
    DisposalPoint.find(baseFilter)
      .sort({ lastVerifiedAt: -1, name: 1 })
      .skip(skip)
      .limit(safeLimit)
      .select('-verificationNotes -createdBy -updatedBy -__v')
      .populate('optedInOrganizationId', 'name')
      .lean(),
  ]);

  return {
    points: docs.map((d) => serializePublicDisposalPoint(d, null)),
    pagination: {
      total,
      page: Math.max(1, Number(page) || 1),
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

/**
 * Admin CRUD: list curated disposal points with 180-day verification reminder flag.
 */
export async function listAdminDisposalPoints(query = {}, now = new Date()) {
  const { status, type, staleOnly = false, page = 1, limit = 20 } = query;
  const staleDays = env.DISPOSAL_POINT_STALE_DAYS || DISPOSAL_POINT_STALE_DAYS;
  const staleCutoff = new Date(now.getTime() - staleDays * MS_PER_DAY);

  const filter = {};
  if (status) filter.status = status;
  if (type) filter.type = type;
  if (staleOnly) {
    filter.lastVerifiedAt = { $lte: staleCutoff };
  }

  const [total, totalAll, activeCount, staleCount, docs] = await Promise.all([
    DisposalPoint.countDocuments(filter),
    DisposalPoint.countDocuments({}),
    DisposalPoint.countDocuments({ status: DISPOSAL_POINT_STATUSES.ACTIVE }),
    DisposalPoint.countDocuments({ lastVerifiedAt: { $lte: staleCutoff } }),
    DisposalPoint.find(filter)
      .select('+verificationNotes')
      .sort({ lastVerifiedAt: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('optedInOrganizationId', 'name city')
      .lean(),
  ]);

  return {
    stats: {
      totalAll,
      activeCount,
      inactiveCount: Math.max(0, totalAll - activeCount),
      staleCount,
      staleDays,
    },
    points: docs.map((d) => decorateAdminPoint(d, now)),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function createAdminDisposalPoint({ adminUser, payload, req = null, now = new Date() }) {
  const normalizedLocation = normalizeGeoJsonLocation(payload.location);
  if (!normalizedLocation) {
    throw new ApiError(422, 'Valid location coordinates are required.');
  }

  let optedInOrgId = null;
  if (payload.optedInOrganizationId) {
    const org = await Organization.findById(payload.optedInOrganizationId)
      .select('_id verificationStatus')
      .lean();
    if (!org || org.verificationStatus !== ORG_STATUS.VERIFIED) {
      throw new ApiError(422, 'Opted-in organization must be a verified MediBridge organization.');
    }
    optedInOrgId = org._id;
  }

  const point = await DisposalPoint.create({
    name: payload.name,
    type: payload.type,
    address: payload.address,
    city: payload.city,
    district: payload.district || '',
    state: payload.state,
    pincode: payload.pincode,
    location: normalizedLocation,
    openingHours: payload.openingHours || '',
    notes: payload.notes || '',
    contact: payload.contact || '',
    status: payload.status || DISPOSAL_POINT_STATUSES.ACTIVE,
    verificationNotes: payload.verificationNotes,
    optedInOrganizationId: optedInOrgId,
    lastVerifiedAt: payload.lastVerifiedAt ? new Date(payload.lastVerifiedAt) : now,
    createdBy: adminUser._id,
    updatedBy: adminUser._id,
  });

  await recordAuditLog({
    userId: adminUser._id,
    action: AUDIT_ACTIONS.DISPOSAL_POINT_CREATED,
    req,
    meta: {
      disposalPointId: String(point._id),
      type: point.type,
      city: point.city,
      status: point.status,
    },
  });

  const populated = await DisposalPoint.findById(point._id)
    .select('+verificationNotes')
    .populate('optedInOrganizationId', 'name city')
    .lean();

  return { point: decorateAdminPoint(populated, now) };
}

export async function updateAdminDisposalPoint({
  pointId,
  adminUser,
  payload,
  req = null,
  now = new Date(),
}) {
  if (!mongoose.Types.ObjectId.isValid(pointId)) {
    throw new ApiError(404, 'Disposal point not found.');
  }

  const point = await DisposalPoint.findById(pointId).select('+verificationNotes');
  if (!point) {
    throw new ApiError(404, 'Disposal point not found.');
  }

  if (payload.location !== undefined) {
    const normalizedLocation = normalizeGeoJsonLocation(payload.location);
    if (!normalizedLocation) {
      throw new ApiError(422, 'Valid location coordinates are required.');
    }
    point.location = normalizedLocation;
  }

  if (payload.optedInOrganizationId !== undefined) {
    if (!payload.optedInOrganizationId) {
      point.optedInOrganizationId = null;
    } else {
      const org = await Organization.findById(payload.optedInOrganizationId)
        .select('_id verificationStatus')
        .lean();
      if (!org || org.verificationStatus !== ORG_STATUS.VERIFIED) {
        throw new ApiError(422, 'Opted-in organization must be a verified MediBridge organization.');
      }
      point.optedInOrganizationId = org._id;
    }
  }

  const scalarFields = [
    'name',
    'type',
    'address',
    'city',
    'district',
    'state',
    'pincode',
    'openingHours',
    'notes',
    'contact',
    'status',
    'verificationNotes',
  ];
  for (const field of scalarFields) {
    if (payload[field] !== undefined) {
      point[field] = payload[field];
    }
  }
  if (payload.lastVerifiedAt !== undefined) {
    point.lastVerifiedAt = new Date(payload.lastVerifiedAt);
  }
  point.updatedBy = adminUser._id;

  await point.save();

  await recordAuditLog({
    userId: adminUser._id,
    action: AUDIT_ACTIONS.DISPOSAL_POINT_UPDATED,
    req,
    meta: {
      disposalPointId: String(point._id),
      status: point.status,
      city: point.city,
    },
  });

  const populated = await DisposalPoint.findById(point._id)
    .select('+verificationNotes')
    .populate('optedInOrganizationId', 'name city')
    .lean();

  return { point: decorateAdminPoint(populated, now) };
}

export async function deleteAdminDisposalPoint({ pointId, adminUser, req = null }) {
  if (!mongoose.Types.ObjectId.isValid(pointId)) {
    throw new ApiError(404, 'Disposal point not found.');
  }

  const deleted = await DisposalPoint.findByIdAndDelete(pointId).lean();
  if (!deleted) {
    throw new ApiError(404, 'Disposal point not found.');
  }

  await recordAuditLog({
    userId: adminUser._id,
    action: AUDIT_ACTIONS.DISPOSAL_POINT_DELETED,
    req,
    meta: {
      disposalPointId: String(deleted._id),
      name: deleted.name,
      city: deleted.city,
    },
  });

  return { deletedId: String(deleted._id) };
}

/**
 * Returns donor's items currently eligible for safe disposal (status rejected or expired).
 */
export async function getEligibleDonorDisposalItems({ donorId }) {
  const items = await Medicine.find({
    donorId,
    status: { $in: [MEDICINE_STATUS.REJECTED, MEDICINE_STATUS.EXPIRED] },
  })
    .sort({ updatedAt: -1 })
    .populate('donationId', 'donationCode status location pickupAddress createdAt')
    .lean();

  return {
    items: items.map((m) => ({
      _id: m._id,
      medicineId: m.medicineId,
      name: m.name,
      genericName: m.genericName || '',
      batchNumber: m.batchNumber,
      expiryDate: m.expiryDate,
      quantity: m.quantity,
      unit: m.unit,
      medicineType: m.medicineType,
      status: m.status,
      rejectionSource: m.rejectionSource || null,
      rejectionReasonText: m.rejectionReasonText || null,
      donation: m.donationId
        ? {
            _id: m.donationId._id,
            donationCode: m.donationId.donationCode,
            status: m.donationId.status,
            city: m.donationId.pickupAddress?.city || '',
            lat: m.donationId.location?.coordinates?.[1] ?? null,
            lng: m.donationId.location?.coordinates?.[0] ?? null,
          }
        : null,
      updatedAt: m.updatedAt,
    })),
  };
}

/**
 * Records a self-declared donor disposal.
 * Strictly permits rejected or expired donor-owned items (409 otherwise).
 */
export async function createDonorDisposalRecord({ user, payload, req = null, now = new Date() }) {
  if (payload.confirmed === false) {
    throw new ApiError(422, 'Please confirm that you have completed safe disposal.');
  }

  const cleanNote = String(payload.note || '').trim();
  if (cleanNote) {
    assertNoPiiInText(cleanNote, 'Disposal note', {
      allowCodes: true,
      checkProfanity: false,
    });
  }

  const uniqueIds = Array.from(new Set((payload.medicineIds || []).map(String)));
  const medicines = await Medicine.find({ _id: { $in: uniqueIds } });
  if (medicines.length !== uniqueIds.length) {
    throw new ApiError(404, 'One or more medicine records were not found.');
  }

  for (const med of medicines) {
    if (String(med.donorId) !== String(user._id)) {
      throw new ApiError(403, 'You can only declare disposal for your own donated medicines.');
    }
    if (![MEDICINE_STATUS.REJECTED, MEDICINE_STATUS.EXPIRED].includes(med.status)) {
      throw new ApiError(
        409,
        `Medicine "${med.name}" (${med.status}) is not eligible for disposal. Only rejected or expired items can be marked disposed.`
      );
    }
  }

  let disposalPoint = null;
  if (payload.disposalPointId) {
    disposalPoint = await DisposalPoint.findOne({
      _id: payload.disposalPointId,
      status: DISPOSAL_POINT_STATUSES.ACTIVE,
    })
      .select('_id name')
      .lean();
    if (!disposalPoint) {
      throw new ApiError(404, 'Selected active disposal point was not found.');
    }
  }

  const primaryDonationId = medicines[0]?.donationId || null;

  const record = await withTransaction(
    async (session) => {
      // Atomic conditional status transition to prevent concurrent disposal races
      const updateResult = await Medicine.updateMany(
        {
          _id: { $in: uniqueIds },
          donorId: user._id,
          status: { $in: [MEDICINE_STATUS.REJECTED, MEDICINE_STATUS.EXPIRED] },
        },
        {
          $set: {
            status: MEDICINE_STATUS.DISPOSED,
            disposedAt: now,
          },
          $push: {
            statusHistory: {
              status: MEDICINE_STATUS.DISPOSED,
              note: `Self-declared disposal (${payload.method})`,
              at: now,
              by: user._id,
            },
          },
        },
        session ? { session } : {}
      );

      if (updateResult.modifiedCount !== uniqueIds.length) {
        throw new ApiError(
          409,
          'One or more selected medicines changed status concurrently and could not be marked disposed.'
        );
      }

      const recordCode = await generateDisposalRecordCode(session);

      const createdRecord = await createDoc(
        DisposalRecord,
        {
          recordCode,
          actorType: DISPOSAL_ACTOR_TYPES.DONOR,
          actorUserId: user._id,
          donorId: user._id,
          donationId: primaryDonationId,
          medicineIds: medicines.map((m) => m._id),
          medicineCodes: medicines.map((m) => m.medicineId).filter(Boolean),
          quantitySummary: medicines.reduce((acc, m) => acc + Number(m.quantity || 0), 0),
          method: payload.method,
          disposalPointId: disposalPoint?._id || null,
          disposalPointName: disposalPoint?.name || null,
          note: cleanNote,
          declaredAt: now,
          selfDeclared: true,
        },
        session
      );

      // Record tamper-evident custody events (method only in meta)
      for (const med of medicines) {
        await recordEvent({
          medicine: med,
          eventType: CUSTODY_EVENT_TYPES.DISPOSED,
          actor: { _id: user._id, role: user.role },
          meta: { method: payload.method },
          timestamp: now,
          session,
        });
      }

      return createdRecord;
    },
    { conflictMessage: 'Conflict marking medicines disposed concurrently. Please retry.' }
  );

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.DISPOSAL_RECORD_CREATED,
    req,
    meta: {
      recordId: String(record._id),
      recordCode: record.recordCode,
      actorType: DISPOSAL_ACTOR_TYPES.DONOR,
      method: payload.method,
      itemCount: medicines.length,
    },
  });

  await notify(user._id, {
    type: NOTIFICATION_TYPES.DISPOSAL_RECORDED,
    i18nKey: 'notifications.disposalRecorded',
    params: { recordCode: record.recordCode },
    link: primaryDonationId ? `/donor/donations/${primaryDonationId}` : '/disposal',
    push: false,
  });

  return { record };
}

/**
 * Helper called by NGO inventory write-off flow (Part 5 integration) to link an append-only
 * self-declared disposal record and DISPOSED custody event.
 */
export async function createOrgWriteOffDisposalRecord({
  organizationId,
  user,
  lot,
  quantity,
  method = DISPOSAL_METHODS.OTHER,
  disposalPointId = null,
  note = '',
  declaredAt = new Date(),
  session = null,
}) {
  let disposalPoint = null;
  if (disposalPointId) {
    const dpQuery = DisposalPoint.findOne({
      _id: disposalPointId,
      status: DISPOSAL_POINT_STATUSES.ACTIVE,
    })
      .select('_id name')
      .lean();
    if (session) dpQuery.session(session);
    disposalPoint = await dpQuery;
    if (!disposalPoint) {
      throw new ApiError(404, 'Selected active disposal point was not found.');
    }
  }

  const cleanNote = String(note || '').trim();
  if (cleanNote) {
    assertNoPiiInText(cleanNote, 'Disposal note', {
      allowCodes: true,
      checkProfanity: false,
    });
  }

  const recordCode = await generateDisposalRecordCode(session);
  const record = await createDoc(
    DisposalRecord,
    {
      recordCode,
      actorType: DISPOSAL_ACTOR_TYPES.ORGANIZATION,
      actorUserId: user._id,
      organizationId,
      inventoryLotId: lot._id,
      medicineIds: lot.medicineId ? [lot.medicineId] : [],
      medicineCodes: lot.medicineCode ? [lot.medicineCode] : [],
      quantitySummary: Number(quantity || 0),
      method: method || DISPOSAL_METHODS.OTHER,
      disposalPointId: disposalPoint?._id || null,
      disposalPointName: disposalPoint?.name || null,
      note: cleanNote,
      declaredAt,
      selfDeclared: true,
    },
    session
  );

  if (lot.medicineId) {
    await recordEvent({
      medicineId: lot.medicineId,
      eventType: CUSTODY_EVENT_TYPES.DISPOSED,
      actor: { _id: user._id, role: user.role, organizationId },
      meta: { method: record.method },
      timestamp: declaredAt,
      session,
    });
  }

  if (!session) {
    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.DISPOSAL_RECORD_CREATED,
      meta: {
        recordId: String(record._id),
        recordCode: record.recordCode,
        actorType: DISPOSAL_ACTOR_TYPES.ORGANIZATION,
        method: record.method,
        medicineCode: lot.medicineCode,
        quantity,
      },
    });
  }

  return record;
}

/**
 * Lists self-declared disposal records for the authenticated Donor or verified NGO.
 */
export async function listMyDisposalRecords({ user, query = {} }) {
  const { page = 1, limit = 20 } = query;
  const filter = {};

  if (user.role === ROLES.DONOR) {
    filter.donorId = user._id;
  } else if (user.role === ROLES.NGO) {
    let orgId = user.organizationId?._id || user.organizationId || null;
    if (!orgId) {
      const org = await Organization.findOne({ ownerId: user._id }).select('_id').lean();
      orgId = org?._id || null;
    }
    if (!orgId) {
      return {
        records: [],
        pagination: { total: 0, page, limit, totalPages: 1 },
      };
    }
    filter.organizationId = orgId;
  } else {
    return {
      records: [],
      pagination: { total: 0, page, limit, totalPages: 1 },
    };
  }

  const [total, docs] = await Promise.all([
    DisposalRecord.countDocuments(filter),
    DisposalRecord.find(filter)
      .sort({ declaredAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('medicineIds', 'name batchNumber quantity unit medicineId')
      .lean(),
  ]);

  return {
    records: docs,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Admin summary + list of self-declared disposal records (strictly anonymized: donor first name + city only).
 */
export async function getAdminDisposalSummary(query = {}, now = new Date()) {
  const { actorType, page = 1, limit = 20 } = query;
  const staleDays = env.DISPOSAL_POINT_STALE_DAYS || DISPOSAL_POINT_STALE_DAYS;
  const staleCutoff = new Date(now.getTime() - staleDays * MS_PER_DAY);

  const filter = {};
  if (actorType) filter.actorType = actorType;

  const [
    totalPoints,
    activePoints,
    stalePointsCount,
    totalRecords,
    donorRecordsCount,
    orgRecordsCount,
    pendingEligibleCount,
    filteredTotal,
    rows,
  ] = await Promise.all([
    DisposalPoint.countDocuments({}),
    DisposalPoint.countDocuments({ status: DISPOSAL_POINT_STATUSES.ACTIVE }),
    DisposalPoint.countDocuments({ lastVerifiedAt: { $lte: staleCutoff } }),
    DisposalRecord.countDocuments({}),
    DisposalRecord.countDocuments({ actorType: DISPOSAL_ACTOR_TYPES.DONOR }),
    DisposalRecord.countDocuments({ actorType: DISPOSAL_ACTOR_TYPES.ORGANIZATION }),
    Medicine.countDocuments({ status: { $in: [MEDICINE_STATUS.REJECTED, MEDICINE_STATUS.EXPIRED] } }),
    DisposalRecord.countDocuments(filter),
    DisposalRecord.find(filter)
      .sort({ declaredAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('donorId', 'name city')
      .populate('organizationId', 'name city')
      .lean(),
  ]);

  const records = rows.map((r) => {
    const donorFirstName = r.donorId?.name ? String(r.donorId.name).trim().split(/\s+/)[0] : null;
    const actorSummary =
      r.actorType === DISPOSAL_ACTOR_TYPES.ORGANIZATION
        ? {
            label: r.organizationId?.name || 'Verified organization',
            city: r.organizationId?.city || '',
          }
        : {
            label: donorFirstName || 'Donor',
            city: r.donorId?.city || '',
          };

    return {
      _id: r._id,
      recordCode: r.recordCode,
      actorType: r.actorType,
      actorSummary,
      method: r.method,
      disposalPointId: r.disposalPointId || null,
      disposalPointName: r.disposalPointName || null,
      medicineCodes: r.medicineCodes || [],
      itemCount: (r.medicineIds || []).length || (r.medicineCodes || []).length,
      quantitySummary: r.quantitySummary ?? null,
      note: r.note || '',
      declaredAt: r.declaredAt,
      selfDeclared: true,
    };
  });

  return {
    counts: {
      totalPoints,
      activePoints,
      stalePointsCount,
      totalRecords,
      donorRecordsCount,
      orgRecordsCount,
      pendingEligibleCount,
    },
    records,
    pagination: {
      total: filteredTotal,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(filteredTotal / limit)),
    },
  };
}

/**
 * Gentle hourly maintenance task: reminds donors once (no penalty) if rejected or expired items
 * have stayed undisposed beyond DISPOSAL_REMINDER_AFTER_DAYS (default 14 days).
 */
export async function processDisposalReminders({ now = new Date(), dryRun = false } = {}) {
  const reminderDays = env.DISPOSAL_REMINDER_AFTER_DAYS || DISPOSAL_REMINDER_AFTER_DAYS;
  const cutoff = new Date(now.getTime() - reminderDays * MS_PER_DAY);

  const candidates = await Medicine.find({
    status: { $in: [MEDICINE_STATUS.REJECTED, MEDICINE_STATUS.EXPIRED] },
    disposalReminderSentAt: null,
    updatedAt: { $lte: cutoff },
  })
    .select('_id donorId donationId status')
    .limit(200)
    .lean();

  if (candidates.length === 0) {
    return { scanned: 0, notifiedDonors: 0, markedMedicines: 0 };
  }

  const candidateIds = candidates.map((c) => c._id);
  const alreadyRecorded = await DisposalRecord.find({
    medicineIds: { $in: candidateIds },
  })
    .select('medicineIds')
    .lean();
  const recordedSet = new Set();
  for (const r of alreadyRecorded) {
    for (const id of r.medicineIds || []) {
      recordedSet.add(String(id));
    }
  }

  const eligible = candidates.filter((c) => !recordedSet.has(String(c._id)));
  if (eligible.length === 0) {
    return { scanned: candidates.length, notifiedDonors: 0, markedMedicines: 0 };
  }

  const eligibleIds = eligible.map((e) => e._id);
  if (!dryRun) {
    await Medicine.updateMany(
      { _id: { $in: eligibleIds }, disposalReminderSentAt: null },
      { $set: { disposalReminderSentAt: now } }
    );

    const byDonor = new Map();
    for (const item of eligible) {
      const key = String(item.donorId);
      if (!byDonor.has(key)) byDonor.set(key, []);
      byDonor.get(key).push(item);
    }

    for (const [donorId, items] of byDonor.entries()) {
      const firstDonation = items[0]?.donationId;
      await notify(donorId, {
        type: NOTIFICATION_TYPES.DISPOSAL_REMINDER,
        i18nKey: 'notifications.disposalReminder',
        params: { count: items.length, days: reminderDays },
        link: firstDonation ? `/donor/donations/${firstDonation}` : '/disposal',
        push: false,
      });
    }

    return {
      scanned: candidates.length,
      notifiedDonors: byDonor.size,
      markedMedicines: eligible.length,
    };
  }

  const uniqueDonors = new Set(eligible.map((e) => String(e.donorId)));
  return {
    scanned: candidates.length,
    notifiedDonors: uniqueDonors.size,
    markedMedicines: eligible.length,
  };
}
