/**
 * Deterministic failure-injection helper strictly restricted to NODE_ENV === 'test'.
 * Completely inert (zero-cost no-op) in development and production environments.
 */
const activeHooks = new Map();

export function setFailureHook(stepKey, handler = null) {
  if (process.env.NODE_ENV !== 'test') return;
  if (!stepKey) return;
  activeHooks.set(
    String(stepKey),
    typeof handler === 'function' ? handler : () => {
      throw new Error(`INJECTED_FAILURE:${stepKey}`);
    }
  );
}

export function clearFailureHook(stepKey) {
  if (stepKey) {
    activeHooks.delete(String(stepKey));
  }
}

export function clearAllFailureHooks() {
  activeHooks.clear();
}

export async function maybeInjectFailure(stepKey, context = {}) {
  if (process.env.NODE_ENV !== 'test') return;
  const hook = activeHooks.get(String(stepKey));
  if (!hook) return;
  await hook(context);
}

export default {
  setFailureHook,
  clearFailureHook,
  clearAllFailureHooks,
  maybeInjectFailure,
};
