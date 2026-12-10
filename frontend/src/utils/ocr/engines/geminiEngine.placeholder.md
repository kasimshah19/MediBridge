# Optional Future Gemini Engine Placeholder (NOT IMPLEMENTED)

This file is documentation only. No Gemini or Google Cloud AI code, SDK, route, or UI is implemented in the current release.

## Planned Contract

When implementing the optional server-side cloud upgrade later, a new engine registered in `src/utils/ocr/engines/index.js` must satisfy the same engine contract:

```js
export default {
  id: 'gemini',
  label: 'Cloud Vision Reader',
  requiresConsent: true,
  isAvailable: (config) => Boolean(config?.ocr?.geminiAvailable),
  run: async (imageFile, { signal, consent }) => {
    // 1. Verify consent === true (abort if unchecked).
    // 2. Send sanitized image in-memory to backend POST /api/ocr/gemini.
    // 3. Return structured result normalized through parseMedicineText rules.
  },
};
```

See `docs/GEMINI_FUTURE.md` for backend, security, privacy, EXIF stripping, and rate-limit requirements.
