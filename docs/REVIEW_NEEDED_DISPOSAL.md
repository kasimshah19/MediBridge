# Review Required: Safe Medicine Disposal Guidance Copy

> **Action Needed Before Production Launch:** Have a licensed pharmacist, regulatory guide, or municipal biomedical waste specialist review and approve all disposal guidance text before exposing this page to end users.

## Scope to Review

1. **Public & Donor Disposal Guidance Keys (`disposal.guidance.*` in `en`, `hi`, `mr`):**
   - Localized UI guidance is stored in `frontend/src/locales/{en,hi,mr}/common.json` under `disposal.guidance`.
   - Translations in Hindi (`hi`) and Marathi (`mr`) should be proofread by a fluent healthcare reviewer so instructions remain non-prescriptive and free of ambiguity.

2. **Statements Currently Displayed:**
   - *"General guidance only. Follow your local authorities' rules."*
   - *"Do not share, sell, or reuse medicines that were rejected or expired."*
   - *"Keep unused or rejected medicines in their original packaging, clearly separated, and away from children and pets until disposal."*
   - *"Remove or black out personal information on pharmacy labels before disposing."*
   - *"Prefer an authorized pharmacy, hospital, clinic, or municipal take-back point when available. If none is listed in your area, follow your local municipal or biomedical waste rules."*
   - *"Do not flush medicines down a sink or toilet unless the product label explicitly instructs you to do so."*
   - *"Sharps, needles, lancets, and injectable vials require special puncture-proof handling at an authorized healthcare or municipal facility."*

3. **No Clinical / Statutory Authority Cited:**
   - Per project policy, no unverified guideline names or statutory citations were invented. Reviewers may optionally append verified local regulatory links or helpline numbers if desired.

4. **Self-Declared Record Policy:**
   - Donor and NGO disposal records (`DisposalRecord`) always display `"self-declared"` and never `"verified"` or `"certified"`.
