import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import RevokedToken from '../models/RevokedToken.js';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import toSafeUser from '../utils/toSafeUser.js';
import {
  generateToken,
  setAuthCookie,
  clearAuthCookie,
  maybeRenewRememberSession,
} from '../utils/token.js';
import { resolveAuthenticatedUser } from '../middleware/auth.middleware.js';
import { recordAuditLog } from '../services/audit.service.js';
import { sendPasswordResetEmail } from '../services/email.service.js';
import asyncHandler from '../middleware/asyncHandler.js';
import {
  ROLES,
  ACCOUNT_STATUS,
  APPROVAL_STATUS,
  AUDIT_ACTIONS,
} from '../config/constants.js';

/**
 * Register a new user (donor, pharmacist, or ngo).
 * Admin registration through public API is strictly rejected with 403.
 *
 * @route POST /api/auth/register
 */
export const register = asyncHandler(async (req, res, next) => {
  const {
    name,
    email,
    phone,
    password,
    role,
    city,
    state,
    address,
    preferredLanguage,
    licenseNumber,
    pharmacyName,
    registrationState,
    experienceYears,
    organizationName,
    designation,
  } = req.body;

  // 1. Strict guard: reject admin role registration
  if (role === ROLES.ADMIN || req.body.role === 'admin') {
    return next(new ApiError(403, 'Registration as administrator is strictly forbidden.'));
  }

  // 2. Check for duplicate email
  const existingUser = await User.findOne({ email: email.toLowerCase() });
  if (existingUser) {
    return next(new ApiError(409, 'An account with this email address already exists.'));
  }

  // 3. Hash password using bcryptjs (12 salt rounds)
  const passwordHash = await bcrypt.hash(password, 12);

  // 4. Construct user payload
  const userData = {
    name,
    email: email.toLowerCase(),
    phone,
    passwordHash,
    role,
    city,
    state: state || '',
    address: address || '',
    preferredLanguage: preferredLanguage || 'en',
    approvalStatus:
      role === ROLES.DONOR ? APPROVAL_STATUS.NOT_REQUIRED : APPROVAL_STATUS.PENDING,
  };

  if (role === ROLES.PHARMACIST) {
    userData.pharmacistProfile = {
      licenseNumber,
      pharmacyName,
      registrationState,
      experienceYears: experienceYears || 0,
    };
  }

  if (role === ROLES.NGO) {
    userData.ngoContact = {
      organizationName,
      designation,
    };
  }

  // 5. Create user in database
  const user = await User.create(userData);

  // 6. Record audit log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.REGISTER,
    req,
    meta: { role: user.role, email: user.email },
  });

  // 7. Generate JWT & set cookie for seamless onboarding
  const token = generateToken(user);
  setAuthCookie(res, token, false);

  res.status(201).json(
    new ApiResponse(
      201,
      {
        user: toSafeUser(user),
        token,
      },
      user.approvalStatus === APPROVAL_STATUS.PENDING
        ? 'Registration submitted. Account is pending verification by administration.'
        : 'Registration successful. Welcome to MediBridge!'
    )
  );
});

/**
 * Sign in existing user with email and password.
 * Implements 5-attempt lockout for 15 minutes, generic error messages, and httpOnly cookie.
 *
 * @route POST /api/auth/login
 */
export const login = asyncHandler(async (req, res, next) => {
  const { rememberMe = false } = req.body;
  const email = (req.body.email || '').trim().toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password.trim() : '';

  // 1. Fetch user including passwordHash for comparison
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await recordAuditLog({
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      req,
      meta: { email: email.toLowerCase(), reason: 'user_not_found' },
    });
    return next(new ApiError(401, 'Invalid email or password'));
  }

  // 2. Check if account is locked
  if (user.isLocked()) {
    const remainingMinutes = Math.ceil((user.lockUntil.getTime() - Date.now()) / (60 * 1000));
    return next(
      new ApiError(
        423,
        `Account is temporarily locked due to multiple failed login attempts. Please try again in ${remainingMinutes} minute(s).`
      )
    );
  }

  // 3. Verify password
  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

    // Lock after 5 consecutive failures
    if (user.failedLoginAttempts >= 5) {
      user.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 min lock
    }

    await user.save();

    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.LOGIN_FAILED,
      req,
      meta: { email: user.email, attempts: user.failedLoginAttempts },
    });

    return next(new ApiError(401, 'Invalid email or password'));
  }

  // 4. Check account status
  if (user.accountStatus === ACCOUNT_STATUS.BLOCKED) {
    return next(new ApiError(403, 'Your account has been blocked. Please contact MediBridge support.'));
  }

  if (user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
    return next(new ApiError(403, 'Your account is currently suspended. Please contact MediBridge support.'));
  }

  // 5. Successful login: reset lock counters and update lastLoginAt
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  // 6. Generate token and set HTTP cookie
  const isRemembered = Boolean(rememberMe);
  const token = generateToken(user, isRemembered);
  const decodedToken = jwt.decode(token);
  const sessionExpiresAt = decodedToken?.exp
    ? new Date(decodedToken.exp * 1000).toISOString()
    : null;
  res.set('Cache-Control', 'no-store');
  setAuthCookie(res, token, isRemembered);

  // 7. Audit log
  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.LOGIN_SUCCESS,
    req,
    meta: { role: user.role, rememberMe: isRemembered },
  });

  res.status(200).json(
    new ApiResponse(
      200,
      {
        user: toSafeUser(user),
        token,
        rememberMe: isRemembered,
        sessionExpiresAt,
      },
      'Sign in successful. Welcome back!'
    )
  );
});

/**
 * Sign out user, revoke current JWT `jti` if valid, and clear auth cookies unconditionally.
 * Always returns 200 even if the token is missing, expired, or invalid.
 *
 * @route POST /api/auth/logout
 */
export const logout = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');

  let rawToken = null;
  if (req.cookies?.mb_token) {
    rawToken = req.cookies.mb_token;
  } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    rawToken = req.headers.authorization.split(' ')[1];
  }

  let decoded = null;
  if (rawToken && typeof rawToken === 'string') {
    try {
      decoded = jwt.verify(rawToken, env.JWT_SECRET);
    } catch {
      decoded = null;
    }
  }

  if (decoded?.jti && mongoose.connection.readyState === 1) {
    const expireAt = decoded.exp
      ? new Date(decoded.exp * 1000)
      : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await RevokedToken.updateOne(
      { jti: decoded.jti },
      { $setOnInsert: { jti: decoded.jti, userId: decoded.id || null, expireAt } },
      { upsert: true }
    ).catch(() => {});
  }

  if (decoded?.id) {
    await recordAuditLog({
      userId: decoded.id,
      action: AUDIT_ACTIONS.LOGOUT,
      req,
    });
  }

  clearAuthCookie(res);

  // Remove THIS browser's push subscription on logout so shared-device next users never receive prior alerts
  const pushEndpoint = req.body?.pushEndpoint || req.get('x-push-endpoint') || '';
  const pushEndpointHash = req.body?.pushEndpointHash || req.get('x-push-endpoint-hash') || '';
  if ((pushEndpoint || pushEndpointHash) && mongoose.connection.readyState === 1) {
    try {
      const { unsubscribeDevice } = await import('../services/push.service.js');
      await unsubscribeDevice({ endpoint: pushEndpoint, endpointHash: pushEndpointHash });
    } catch {
      // Never block logout on push cleanup
    }
  }

  res.status(200).json(new ApiResponse(200, null, 'Successfully signed out'));
});

/**
 * Get currently authenticated user profile.
 *
 * @route GET /api/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json(
    new ApiResponse(
      200,
      {
        user: toSafeUser(req.user),
        rememberMe: Boolean(req.authSession?.rememberMe),
        sessionExpiresAt: req.authSession?.sessionExpiresAt || null,
      },
      'User profile loaded'
    )
  );
});

/**
 * Check current session state without emitting 401 for unauthenticated visitors.
 * Used on initial frontend app mount to prevent spurious browser 401 console errors.
 *
 * @route GET /api/auth/session
 */
export const getSession = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { user, error, decoded, rememberMe, sessionExpiresAt } =
    await resolveAuthenticatedUser(req);

  if (error || !user) {
    if (req.cookies?.mb_token) {
      clearAuthCookie(res);
    }
    return res.status(200).json(
      new ApiResponse(
        200,
        {
          authenticated: false,
          user: null,
          rememberMe: false,
          sessionExpiresAt: null,
        },
        'No active session'
      )
    );
  }

  const renewal = maybeRenewRememberSession(res, decoded, user, req);

  return res.status(200).json(
    new ApiResponse(
      200,
      {
        authenticated: true,
        user: toSafeUser(user),
        rememberMe: renewal.rememberMe ?? rememberMe,
        sessionExpiresAt: renewal.sessionExpiresAt ?? sessionExpiresAt,
      },
      'Session active'
    )
  );
});

/**
 * Request password reset email.
 * ALWAYS returns identical generic success message to prevent user enumeration.
 *
 * @route POST /api/auth/forgot-password
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const user = await User.findOne({ email: email.toLowerCase() });

  if (user && user.accountStatus === ACCOUNT_STATUS.ACTIVE) {
    const resetToken = user.createPasswordResetToken();
    await user.save();

    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetToken,
      lang: user.preferredLanguage || 'en',
    });

    await recordAuditLog({
      userId: user._id,
      action: AUDIT_ACTIONS.PASSWORD_RESET_REQUESTED,
      req,
      meta: { email: user.email },
    });
  }

  // Always return the exact same generic success message
  res.status(200).json(
    new ApiResponse(
      200,
      null,
      'If an account exists with that email address, a password reset link has been sent.'
    )
  );
});

/**
 * Reset password using valid, unexpired token.
 *
 * @route POST /api/auth/reset-password/:token
 */
export const resetPassword = asyncHandler(async (req, res, next) => {
  const { token } = req.params;
  const { password } = req.body;

  // Hash incoming token with SHA-256 to compare with stored hash
  const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() },
  });

  if (!user) {
    return next(new ApiError(400, 'Password reset link is invalid or has expired. Please request a new one.'));
  }

  // Update password and clear reset tokens
  user.passwordHash = await bcrypt.hash(password, 12);
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.passwordChangedAt = new Date();
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();

  await recordAuditLog({
    userId: user._id,
    action: AUDIT_ACTIONS.PASSWORD_RESET_DONE,
    req,
  });

  res.status(200).json(
    new ApiResponse(
      200,
      null,
      'Your password has been successfully reset. Please sign in with your new password.'
    )
  );
});
