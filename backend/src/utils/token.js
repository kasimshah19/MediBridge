import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import {
  REMEMBER_ME_DAYS,
  SESSION_TOKEN_HOURS,
  REMEMBER_RENEW_THRESHOLD_DAYS,
} from '../config/constants.js';

export const getRememberMeDays = () => Number(env.REMEMBER_ME_DAYS) || REMEMBER_ME_DAYS;
export const getSessionTokenHours = () => Number(env.SESSION_TOKEN_HOURS) || SESSION_TOKEN_HOURS;
export const getRenewThresholdDays = () =>
  Number(env.REMEMBER_RENEW_THRESHOLD_DAYS) || REMEMBER_RENEW_THRESHOLD_DAYS;

/**
 * Shared cookie attributes used identically by login, sliding renewal, and logout.
 * Never sets a Domain attribute so reverse proxies (such as Vercel /api rewrites) bind cleanly to first-party host.
 */
export const getCookieBaseOptions = () => {
  const isProduction = env.NODE_ENV === 'production';
  const secure = isProduction ? true : Boolean(env.COOKIE_SECURE);

  return {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  };
};

/**
 * Sign JWT token for user ID or user object.
 * - rememberMe = true: expires in REMEMBER_ME_DAYS (30d) with claim `rm: true`
 * - rememberMe = false: expires in SESSION_TOKEN_HOURS (24h / 1d) with claim `rm: false`
 * Note: env.JWT_EXPIRES_IN never overrides these session rules.
 *
 * @param {string|object} userOrId
 * @param {boolean} [rememberMe=false]
 * @param {number} [tokenVersionOverride]
 * @returns {string} Signed JWT token
 */
export const generateToken = (userOrId, rememberMe = false, tokenVersionOverride) => {
  let userId = userOrId;
  let tokenVersion = tokenVersionOverride !== undefined ? tokenVersionOverride : 0;

  if (userOrId && typeof userOrId === 'object') {
    userId = userOrId._id || userOrId.id;
    if (userOrId.tokenVersion !== undefined) {
      tokenVersion = userOrId.tokenVersion;
    }
  }

  const rm = Boolean(rememberMe);
  const expiresIn = rm ? `${getRememberMeDays()}d` : `${getSessionTokenHours()}h`;
  return jwt.sign({ id: userId, tokenVersion, rm }, env.JWT_SECRET, { expiresIn });
};

/**
 * Set HTTP-only auth cookie.
 * - rememberMe = true: persistent cookie with Max-Age & Expires = REMEMBER_ME_DAYS (30 days)
 * - rememberMe = false: browser session cookie (no Max-Age or Expires)
 *
 * @param {import('express').Response} res
 * @param {string} token
 * @param {boolean} [rememberMe=false]
 */
export const setAuthCookie = (res, token, rememberMe = false) => {
  const base = getCookieBaseOptions();

  if (Boolean(rememberMe)) {
    const maxAge = getRememberMeDays() * 24 * 60 * 60 * 1000;
    const expires = new Date(Date.now() + maxAge);
    res.cookie('mb_token', token, {
      ...base,
      maxAge,
      expires,
    });
    return;
  }

  res.cookie('mb_token', token, base);
};

/**
 * Clear the auth cookie on logout or failed session cleanup using identical base attributes.
 *
 * @param {import('express').Response} res
 */
export const clearAuthCookie = (res) => {
  res.clearCookie('mb_token', getCookieBaseOptions());
};

/**
 * Check whether an active `rm: true` token is inside the sliding renewal window
 * and issue a fresh 30-day token + persistent cookie if so.
 *
 * @param {import('express').Response} res
 * @param {object} decoded
 * @param {object} user
 * @returns {{ renewed: boolean, rememberMe: boolean, sessionExpiresAt: string|null }}
 */
export const maybeRenewRememberSession = (res, decoded, user) => {
  const rememberMe = Boolean(decoded?.rm);
  let sessionExpiresAt = decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : null;

  if (!rememberMe || !decoded?.exp || !user) {
    return { renewed: false, rememberMe, sessionExpiresAt };
  }

  const remainingMs = decoded.exp * 1000 - Date.now();
  const thresholdMs = getRenewThresholdDays() * 24 * 60 * 60 * 1000;

  if (remainingMs > 0 && remainingMs < thresholdMs) {
    const freshToken = generateToken(user, true, user.tokenVersion);
    setAuthCookie(res, freshToken, true);
    const decodedFresh = jwt.decode(freshToken);
    sessionExpiresAt = decodedFresh?.exp
      ? new Date(decodedFresh.exp * 1000).toISOString()
      : new Date(Date.now() + getRememberMeDays() * 24 * 60 * 60 * 1000).toISOString();
    return { renewed: true, rememberMe: true, sessionExpiresAt };
  }

  return { renewed: false, rememberMe: true, sessionExpiresAt };
};
