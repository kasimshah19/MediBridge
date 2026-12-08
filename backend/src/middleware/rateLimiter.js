import { globalLimiter, authLimiter, passwordResetLimiter } from '../config/rateLimits.js';

export const apiLimiter = globalLimiter;
export { globalLimiter, authLimiter, passwordResetLimiter };
export default apiLimiter;
