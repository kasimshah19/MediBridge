import {
  globalLimiter,
  authLimiter,
  passwordResetLimiter,
  tokenLimiter,
  lookupLimiter,
  transferPollLimiter,
} from '../config/rateLimits.js';

export const apiLimiter = globalLimiter;
export {
  globalLimiter,
  authLimiter,
  passwordResetLimiter,
  tokenLimiter,
  lookupLimiter,
  transferPollLimiter,
};
export default apiLimiter;
