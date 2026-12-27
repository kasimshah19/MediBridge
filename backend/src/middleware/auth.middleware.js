import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import RevokedToken from '../models/RevokedToken.js';
import env from '../config/env.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from './asyncHandler.js';
import { ACCOUNT_STATUS } from '../config/constants.js';
import { maybeRenewRememberSession } from '../utils/token.js';

/**
 * Extract bearer/cookie JWT from request and validate signature, user existence,
 * tokenVersion, account status, and password change timestamp.
 *
 * @param {import('express').Request} req
 * @returns {Promise<{ user?: import('../models/User.js').default, error?: ApiError, hadToken: boolean }>}
 */
export const resolveAuthenticatedUser = async (req) => {
  let token = null;

  // 1. Read token from cookie or Authorization header
  if (req.cookies && req.cookies.mb_token) {
    token = req.cookies.mb_token;
  } else if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer ')
  ) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return { hadToken: false, error: new ApiError(401, 'Authentication required. Please sign in.') };
  }

  // 2. Verify token (explicit HS256 algorithm pinning)
  let decoded;
  try {
    decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return { hadToken: true, error: new ApiError(401, 'Your session has expired. Please sign in again.') };
    }
    return { hadToken: true, error: new ApiError(401, 'Invalid authentication token.') };
  }

  // 2b. Check per-session JTI revocation if present and DB is connected
  if (decoded?.jti && mongoose.connection.readyState === 1) {
    const isRevoked = await RevokedToken.exists({ jti: decoded.jti });
    if (isRevoked) {
      return {
        hadToken: true,
        error: new ApiError(401, 'Your session has been signed out. Please sign in again.'),
      };
    }
  }

  // 3. Find user
  const user = await User.findById(decoded.id);
  if (!user) {
    return {
      hadToken: true,
      error: new ApiError(401, 'The account belonging to this session no longer exists.'),
    };
  }

  // 4. Check token version (immediate revocation on suspend/block or password change)
  if (
    decoded.tokenVersion !== undefined &&
    user.tokenVersion !== undefined &&
    decoded.tokenVersion !== user.tokenVersion
  ) {
    return {
      hadToken: true,
      error: new ApiError(401, 'Your session has been terminated or expired. Please sign in again.'),
    };
  }

  // 5. Check account status
  if (user.accountStatus === ACCOUNT_STATUS.BLOCKED) {
    return {
      hadToken: true,
      error: new ApiError(403, 'Your account has been blocked. Please contact support.'),
    };
  }

  if (user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
    return {
      hadToken: true,
      error: new ApiError(403, 'Your account is currently suspended. Please contact support.'),
    };
  }

  // 6. Check if password changed after token was issued
  if (user.passwordChangedAt) {
    const changedTimestamp = parseInt(user.passwordChangedAt.getTime() / 1000, 10);
    if (decoded.iat < changedTimestamp) {
      return {
        hadToken: true,
        error: new ApiError(401, 'Password was recently changed. Please sign in again.'),
      };
    }
  }

  const rememberMe = Boolean(decoded?.rm);
  const sessionExpiresAt = decoded?.exp
    ? new Date(decoded.exp * 1000).toISOString()
    : null;

  return {
    hadToken: true,
    user,
    decoded,
    rememberMe,
    sessionExpiresAt,
  };
};

/**
 * Protect middleware:
 * - Reads JWT from httpOnly cookie "mb_token" or "Authorization: Bearer <token>"
 * - Rejects unauthenticated, expired, revoked, blocked, or suspended sessions
 * - Performs sliding renewal for active `rm: true` remember-me sessions when < threshold remains
 */
export const protect = asyncHandler(async (req, res, next) => {
  const { user, error, decoded, rememberMe, sessionExpiresAt } =
    await resolveAuthenticatedUser(req);
  if (error || !user) {
    return next(error || new ApiError(401, 'Authentication required. Please sign in.'));
  }

  const renewal = maybeRenewRememberSession(res, decoded, user, req);

  req.user = user;
  req.authSession = {
    rememberMe: renewal.rememberMe ?? rememberMe,
    sessionExpiresAt: renewal.sessionExpiresAt ?? sessionExpiresAt,
    renewed: renewal.renewed,
  };
  next();
});

export const authenticate = protect;

export default protect;
