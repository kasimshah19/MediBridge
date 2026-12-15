import env from '../config/env.js';

/**
 * Runs an assistive computation inside a defensive try/catch and timeout guard.
 * Never alters core flows or leaks sensitive content (photos, OCR text, chat body);
 * logs only non-sensitive { label, reason } on failure and returns `fallback`.
 *
 * @template T
 * @param {() => T | Promise<T>} fn
 * @param {{ timeoutMs?: number, fallback?: any, label?: string, logger?: any }} [options]
 * @returns {Promise<T|any>}
 */
export async function runAssistiveHint(
  fn,
  { timeoutMs = env.ASSIST_TIMEOUT_MS || 300, fallback = null, label = 'assist', logger = null } = {}
) {
  let timer = null;
  const maxMs = Math.max(10, Number(timeoutMs) || 300);

  try {
    const workPromise = Promise.resolve().then(() => fn());
    // Prevent unhandled rejection if workPromise rejects after timeout wins
    workPromise.catch(() => {});

    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => {
        if (logger?.warn) {
          logger.warn({ assistLabel: label, timeoutMs: maxMs }, 'Assistive hint timed out');
        }
        resolve(fallback);
      }, maxMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    });

    const result = await Promise.race([workPromise, timeoutPromise]);
    return result === undefined ? fallback : result;
  } catch (err) {
    if (logger?.warn) {
      logger.warn(
        { assistLabel: label, reason: err?.name || 'AssistError' },
        'Assistive hint skipped on error'
      );
    }
    return fallback;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export default runAssistiveHint;
