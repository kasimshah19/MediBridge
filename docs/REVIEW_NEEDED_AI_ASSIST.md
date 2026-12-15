# Pharmacist & Reviewer Sign-Off Checklist: AI Assist Pack (`docs/REVIEW_NEEDED_AI_ASSIST.md`)

> **Action Required Before Relying on Any Clinical/Reference Mapping:**
> Have a licensed pharmacist verify every entry in MediBridge's conservative reference data files before production reliance. No automated mapping in the AI Assist Pack provides dosing, clinical indications, medical advice, or automated decisions.

## Reference Data Files to Review (Populated Across Parts 1–11)

- *Part 0 (Foundation):* Feature flag toggles (`FEATURE_NAME_NORMALIZATION`, `FEATURE_DUP_WARNING`, `FEATURE_PHARMACIST_ASSIST`, `FEATURE_IMAGE_QUALITY`, `FEATURE_MATCH_RANKING`, `FEATURE_ROUTING_SUGGESTIONS`, `FEATURE_ANOMALY_ALERTS`, `FEATURE_LABEL_LANG`, `FEATURE_CATEGORIES`, `FEATURE_HELP_ASSISTANT`, `FEATURE_PHOTO_COMPARE`) and fail-safe execution guardrails (`ASSIST_TIMEOUT_MS=300`).
- *Part 1 (`backend/src/data/brandGenericMap.json` + Admin `namealiases` collection):* Conservative starter list of 28 unambiguous single-ingredient brand-to-generic mappings (`dolo`/`crocin`/`calpol` -> `paracetamol`, `glycomet`/`glucophage` -> `metformin`, `atorva`/`lipitor` -> `atorvastatin`, `ecosprin`/`disprin` -> `aspirin`, `pantocid`/`pantop` -> `pantoprazole`, `omez` -> `omeprazole`, `azithral`/`azee` -> `azithromycin`, `ciplox` -> `ciprofloxacin`, `zifi` -> `cefixime`, `allegra` -> `fexofenadine`, `cetzine`/`okacet` -> `cetirizine`, `montair` -> `montelukast`, `amlovas` -> `amlodipine`, `telma` -> `telmisartan`, `thyronorm` -> `levothyroxine`, `lasix` -> `furosemide`). **Pharmacist review needed** before adding multi-ingredient brands or salt forms.
- *Part 8 (`frontend/src/data/devanagariLabelKeywords.json`):* Editable Hindi and Marathi packaging header keywords (`बैच नं.`, `बॅच नं.`, `समाप्ति तिथि`, `अंतिम तिथि`, `निर्माण तिथि`, `निर्माता`, dosage forms). All multi-language OCR outputs remain advisory (`"low/medium, please verify"`, confidence `<= 0.74`).
- *Part 9 (`backend/src/data/therapeuticClasses.json`, mirrored to `frontend/src/data/therapeuticClasses.json`):* Conservative static mapping from 28 single-ingredient `genericKey` identifiers to 8 fixed broad therapeutic classes (`analgesic_antipyretic`, `antibiotic`, `antacid_gastro`, `antihistamine_allergy`, `antidiabetic`, `antihypertensive`, `vitamin_supplement`, plus manual-only `other`), containing **zero clinical indications, doses, or medical advice**. Unmapped compounds return `null` (no suggestion). **Pharmacist review needed** before expanding entries or adding multi-ingredient combination mappings.

## Non-Negotiable Safety Policy
- Automated outputs are strictly labelled **"Suggestion"** or **"Hint"** and carry `"Automated hint. It can be wrong. A person always decides."`
- No assistive feature ever auto-approves, auto-rejects, auto-blocks, alters screening rules, modifies pharmacist checklists, or bypasses handover/custody checks.

AI assists, human decides.
