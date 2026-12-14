import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import AuditLog from '../models/AuditLog.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import toSafeUser from '../utils/toSafeUser.js';
import { recordAuditLog } from '../services/audit.service.js';
import asyncHandler from '../middleware/asyncHandler.js';
import { AUDIT_ACTIONS, NOTIFICATION_CATEGORIES_ARRAY } from '../config/constants.js';

const normalizeNotificationPrefs = (prefs) => ({
  push: {
    enabled: Boolean(prefs?.push?.enabled),
    categories:
      Array.isArray(prefs?.push?.categories) && prefs.push.categories.length > 0
        ? prefs.push.categories
        : [...NOTIFICATION_CATEGORIES_ARRAY],
  },
  emailDigest: {
    enabled: Boolean(prefs?.emailDigest?.enabled),
    frequency: prefs?.emailDigest?.frequency || 'daily',
  },
  transactionalEmail: true,
  quietHours: {
    enabled: prefs?.quietHours?.enabled !== false,
    startHour:
      Number.isInteger(prefs?.quietHours?.startHour) ? prefs.quietHours.startHour : 22,
    endHour: Number.isInteger(prefs?.quietHours?.endHour) ? prefs.quietHours.endHour : 7,
  },
});

/**
 * Update authenticated user's profile details.
 * Prevents modifications to critical security fields (email, role, accountStatus, approvalStatus).
 *
 * @route PATCH /api/users/me
 */
export const updateMe = asyncHandler(async (req, res, next) => {
  const allowedUpdates = [
    'name',
    'phone',
    'area',
    'city',
    'district',
    'state',
    'pincode',
    'address',
    'avatarUrl',
    'preferredLanguage',
    'pharmacistProfile',
    'ngoContact',
  ];

  const user = req.user;

  // Apply allowed updates (convert Mongoose subdocuments cleanly via .toObject())
  allowedUpdates.forEach((field) => {
    if (req.body[field] !== undefined) {
      if (typeof req.body[field] === 'object' && !Array.isArray(req.body[field]) && req.body[field] !== null) {
        const existing =
          user[field] && typeof user[field].toObject === 'function'
            ? user[field].toObject()
            : user[field] || {};
        user[field] = { ...existing, ...req.body[field] };
      } else {
        user[field] = req.body[field];
      }
    }
  });

  await user.save();

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PROFILE_UPDATED,
    req,
    meta: { updatedFields: Object.keys(req.body) },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        user: toSafeUser(user),
      },
      'Profile updated successfully'
    )
  );
});

/**
 * Change authenticated user's password.
 *
 * @route PATCH /api/users/me/password
 */
export const changePassword = asyncHandler(async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;

  // Fetch full user with passwordHash
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!user) {
    return next(new ApiError(404, 'User account not found'));
  }

  // Verify current password
  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    return next(new ApiError(400, 'Current password is incorrect'));
  }

  // Update password with 12 rounds bcrypt hash
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PASSWORD_CHANGED,
    req,
  });

  res.status(200).json(
    new ApiResponse(200, null, 'Password changed successfully')
  );
});

/**
 * Retrieve the last 20 audit log entries for the authenticated user.
 *
 * @route GET /api/users/me/audit
 */
export const getMyAuditLogs = asyncHandler(async (req, res) => {
  const auditLogs = await AuditLog.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  res.status(200).json(
    new ApiResponse(
      200,
      {
        logs: auditLogs,
      },
      'Audit logs retrieved'
    )
  );
});

/**
 * Retrieve authenticated user's notification preferences.
 *
 * @route GET /api/users/me/notification-preferences
 */
export const getMyNotificationPreferences = asyncHandler(async (req, res) => {
  res.status(200).json(
    new ApiResponse(
      200,
      {
        notificationPrefs: normalizeNotificationPrefs(req.user.notificationPrefs),
      },
      'Notification preferences retrieved'
    )
  );
});

/**
 * Update authenticated user's push & daily email digest preferences.
 * Security & account transactional emails always stay enabled.
 *
 * @route PATCH /api/users/me/notification-preferences
 */
export const updateMyNotificationPreferences = asyncHandler(async (req, res) => {
  const user = req.user;
  const current = normalizeNotificationPrefs(user.notificationPrefs);
  const incoming = req.body || {};

  const nextPrefs = {
    push: {
      enabled:
        typeof incoming.push?.enabled === 'boolean'
          ? incoming.push.enabled
          : current.push.enabled,
      categories: Array.isArray(incoming.push?.categories)
        ? incoming.push.categories
        : current.push.categories,
    },
    emailDigest: {
      enabled:
        typeof incoming.emailDigest?.enabled === 'boolean'
          ? incoming.emailDigest.enabled
          : current.emailDigest.enabled,
      frequency: incoming.emailDigest?.frequency || current.emailDigest.frequency || 'daily',
    },
    transactionalEmail: true,
    quietHours: {
      enabled:
        typeof incoming.quietHours?.enabled === 'boolean'
          ? incoming.quietHours.enabled
          : current.quietHours.enabled,
      startHour:
        typeof incoming.quietHours?.startHour === 'number'
          ? incoming.quietHours.startHour
          : current.quietHours.startHour,
      endHour:
        typeof incoming.quietHours?.endHour === 'number'
          ? incoming.quietHours.endHour
          : current.quietHours.endHour,
    },
  };

  user.notificationPrefs = nextPrefs;
  await user.save();

  res.status(200).json(
    new ApiResponse(
      200,
      {
        notificationPrefs: normalizeNotificationPrefs(user.notificationPrefs),
        user: toSafeUser(user),
      },
      'Notification preferences updated'
    )
  );
});
