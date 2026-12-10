# Optional Future Gemini Vision Integration Guide (**NOT IMPLEMENTED / NOT ACTIVE**)

> **Important:** Gemini / Google AI vision extraction is **NOT implemented and NOT active** in the current MediBridge release. All OCR currently runs **100% free and offline-capable in the browser** via self-hosted `Tesseract.js`. No `@google/genai` SDK, `/api/ocr/*` backend route, or cloud UI exists today. `GET /api/public/config` returns `{ ocr: { engines: ["device"], geminiAvailable: false } }`.

This document specifies how an optional server-side Gemini fallback engine could be wired cleanly in the future using the existing extension points.

---

## 1. Obtaining an API Key & Terms Verification
- You can obtain a developer key from **Google AI Studio** (`https://aistudio.google.com`).
- **Verify current terms first:** Free-tier Gemini API offerings have evolving rate limits and terms of service that may allow Google to use submitted content to improve products unless a paid billing tier applies. Do **not** enable any cloud image endpoint in healthcare workflows until you verify the current terms and obtain explicit user consent per scan.

---

## 2. Architecture Requirements for a Future Implementation
If implemented later, the integration must follow these rules:
1. **Server-Side Only:** Never bundle API keys or call Gemini from the browser.
2. **Explicit Per-Scan Consent:** Require an unchecked-by-default consent checkbox per scan (`consent: true`, returning HTTP `422` if missing).
3. **In-Memory EXIF Stripping:** Inspect magic bytes with Multer (5 MB limit), strip EXIF/GPS metadata and resize (`<= 1600px`) in memory using `sharp` before calling Gemini; never persist the image, raw model output, or confidence in MongoDB or GridFS.
4. **Strict JSON + Plausibility Validation:** Instruct the model (`temperature: 0`) to return strict JSON (`expiry`, `manufacturing`, `batch`, `confidence`, `notes`), treat model text as untrusted data (prompt-injection defense), validate with Zod, and re-run the same `parseMedicineText` / plausibility window checks before returning suggestions.
5. **Quota & Secret Hygiene:** Enforce daily per-user and global caps in MongoDB (TTL `ocrusage` collection), redact keys in Pino logs, and fall back to `"device"` on any error.

---

## 3. Exact Files to Touch Later
- `backend/src/config/constants.js` — add `SCAN_GEMINI: 'scan_gemini'` to `FIELD_SOURCES`.
- `backend/src/models/OcrUsage.js` — create TTL daily quota counter model.
- `backend/src/services/ocr.service.js`, `backend/src/controllers/ocr.controller.js`, `backend/src/routes/ocr.routes.js`, `backend/src/routes/index.js` — mount donor-only `POST /api/ocr/gemini`.
- `backend/src/controllers/public.controller.js` — compute `geminiAvailable` from env flags instead of hardcoding `false`.
- `frontend/src/utils/ocr/engines/geminiEngine.js` & `frontend/src/utils/ocr/engines/index.js` — implement and register the `{ id: 'gemini', requiresConsent: true, ... }` engine adapter.
- `frontend/src/components/ocr/OcrScanPanel.jsx` & `frontend/src/pages/public/Privacy.jsx` — add explicit per-scan consent checkbox UI and update cloud disclosure text.
