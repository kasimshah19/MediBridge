import ApiError from '../utils/ApiError.js';

/**
 * Generic Zod validation middleware.
 * Validates req.body, req.query, or req.params against a Zod schema.
 *
 * @param {import('zod').ZodSchema} schema - Zod schema to validate against
 * @param {'body' | 'query' | 'params'} source - Request property to validate
 */
const validate = (schema, source = 'body', errorStatusCode = 400) => (req, _res, next) => {
  const result = schema.safeParse(req[source]);

  if (!result.success) {
    const errors = (result.error.issues || result.error.errors || []).map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    const first = errors[0];
    const detail = first
      ? `Validation failed: ${first.field ? `${first.field} — ` : ''}${first.message}`
      : 'Validation failed';
    const hasRadiusError = errors.some((e) => e.field === 'radiusKm');

    return next(
      new ApiError(
        hasRadiusError ? 422 : errorStatusCode,
        detail,
        errors.map((e) => ({ ...e, code: 'VALIDATION_ERROR' })),
        '',
        null,
        'VALIDATION_ERROR'
      )
    );
  }

  // Replace the source data with parsed (and transformed) data.
  // Guard read-only req.query getters in Express 5+.
  if (source === 'query') {
    req.validatedQuery = result.data;
    try {
      req.query = result.data;
    } catch {
      Object.defineProperty(req, 'query', {
        value: result.data,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  } else {
    req[source] = result.data;
  }
  next();
};

export { validate };
export default validate;

