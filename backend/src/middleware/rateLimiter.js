import { globalLimiter, authLimiter } from '../config/rateLimits.js';

export const apiLimiter = globalLimiter;
export { globalLimiter, authLimiter };
export default apiLimiter;
