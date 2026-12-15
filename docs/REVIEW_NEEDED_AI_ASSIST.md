# Pharmacist & Reviewer Sign-Off Checklist: AI Assist Pack (`docs/REVIEW_NEEDED_AI_ASSIST.md`)

> **Action Required Before Relying on Any Clinical/Reference Mapping:**
> Have a licensed pharmacist verify every entry in MediBridge's conservative reference data files before production reliance. No automated mapping in the AI Assist Pack provides dosing, clinical indications, medical advice, or automated decisions.

## Reference Data Files to Review (Populated Across Parts 1–11)

- *Part 0 (Foundation):* Feature flag toggles (`FEATURE_NAME_NORMALIZATION`, `FEATURE_DUP_WARNING`, `FEATURE_PHARMACIST_ASSIST`, `FEATURE_IMAGE_QUALITY`, `FEATURE_MATCH_RANKING`, `FEATURE_ROUTING_SUGGESTIONS`, `FEATURE_ANOMALY_ALERTS`, `FEATURE_LABEL_LANG`, `FEATURE_CATEGORIES`, `FEATURE_HELP_ASSISTANT`, `FEATURE_PHOTO_COMPARE`) and fail-safe execution guardrails (`ASSIST_TIMEOUT_MS=300`).
- *Part 1 (`backend/src/data/brandGenericMap.json` + Admin `namealiases` collection):* Conservative starter list of 28 unambiguous single-ingredient brand-to-generic mappings (`dolo`/`crocin`/`calpol` -> `paracetamol`, `glycomet`/`glucophage` -> `metformin`, `atorva`/`lipitor` -> `atorvastatin`, `ecosprin`/`disprin` -> `aspirin`, `pantocid`/`pantop` -> `pantoprazole`, `omez` -> `omeprazole`, `azithral`/`azee` -> `azithromycin`, `ciplox` -> `ciprofloxacin`, `zifi` -> `cefixime`, `allegra` -> `fexofenadine`, `cetzine`/`okacet` -> `cetirizine`, `montair` -> `montelukast`, `amlovas` -> `amlodipine`, `telma` -> `telmisartan`, `thyronorm` -> `levothyroxine`, `lasix` -> `furosemide`). **Pharmacist review needed** before adding multi-ingredient brands or salt forms.
- Subsequent parts introducing therapeutic category tags or multilingual phrasing will append their exact file paths and entry review notes here.

## Non-Negotiable Safety Policy
- Automated outputs are strictly labelled **"Suggestion"** or **"Hint"** and carry `"Automated hint. It can be wrong. A person always decides."`
- No assistive feature ever auto-approves, auto-rejects, auto-blocks, alters screening rules, modifies pharmacist checklists, or bypasses handover/custody checks.

AI assists, human decides.
