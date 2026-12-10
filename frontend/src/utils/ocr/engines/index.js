import deviceEngine from './deviceEngine';

/**
 * Registered OCR engines implementing:
 * { id, label, run(image, options) -> Promise<object>, requiresConsent: boolean, isAvailable(config) -> boolean }
 *
 * Only the free on-device engine is implemented and registered in this release.
 */
export const OCR_ENGINES = [deviceEngine];

/**
 * Return OCR engines enabled for the current deployment configuration.
 */
export function getAvailableEngines(config) {
  return OCR_ENGINES.filter((engine) => engine.isAvailable(config));
}

/**
 * Look up a registered OCR engine by ID (falls back to default device engine).
 */
export function getEngineById(engineId) {
  return OCR_ENGINES.find((engine) => engine.id === engineId) || deviceEngine;
}

export default {
  OCR_ENGINES,
  getAvailableEngines,
  getEngineById,
};
