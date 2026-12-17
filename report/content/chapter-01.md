# CHAPTER 1: INTRODUCTION

## 1.1 Background and Motivation

Household medication surpluses—sealed blister strips and unopened packs left unused after completed prescriptions—routinely coexist with chronic stock shortages at rural and peri-urban charitable dispensaries across India. However, informal peer-to-peer medicine sharing risks thermal degradation, damaged packaging, unverified batch expiry, counterfeit substitution, and unlawful diversion of controlled drugs. **MediBridge** resolves this gap on the MERN stack (**MongoDB, Express.js, React, Node.js**) by enforcing a mandatory human **Pharmacist-First Safety Gate**, immutable **SHA-256 hash-chained custody**, privacy-preserving geospatial matching, and **11 zero-cost assistive modules** grounded strictly in the principle *"AI assists, human decides."*

## 1.2 Problem Statement

Unstructured community medicine drives suffer from five critical gaps:
1. **Unverified Listings:** Informal portals expose unscreened, loose, cold-chain, or Schedule X/H drugs directly to recipients.
2. **Broken Custody Provenance:** Paper registers cannot prove batch approval history, physical receipt quantities, or expiry state.
3. **Geography Friction:** Households lack visibility into verified charitable clinics within practical handover distance.
4. **Manual Typing Errors & Privacy Risk:** Multilingual (`English`, `Hindi`, `Marathi`) label entry induces typos, whereas paid cloud Vision/LLM APIs incur recurring cost and export donor photographs externally.
5. **Cross-Account Abuse & Delayed Alerts:** Absence of duplicate-image hashing and baseline anomaly telemetry degrades trust.

## 1.3 Project Objectives and Stakeholders

MediBridge delivers six verified engineering objectives across five stakeholder personas (**Table 1.1**):
- **Two-Tier Safety Gate:** Deterministic pre-queue screening (`11` hard exclusion rules) followed by mandatory licensed pharmacist inspection (`6-point checklist`).
- **Tamper-Evident Custody:** Append-only **SHA-256 hash chain** across `17` event types, ephemeral HMAC handover QR tokens, and public `/verify/:code` passports.
- **Geo-Matching & Operations:** MongoDB `2dsphere` radius discovery (up to `500 km`), bilateral pickup scheduling, clinic FEFO lot tracking, and municipal safe disposal routing.
- **Zero-Cost Assistive Intelligence:** On-device Tesseract.js OCR (`eng/hin/mar`), `sharp`/canvas quality diagnostics, pure JS fuzzy matching, precomputed clinic responsiveness weights, and rolling statistical alerts—with zero paid APIs or automated status overrides.

[TABLE src="tables/table_01_stakeholders.csv" num="1.1" caption="Stakeholder Personas, Approval Gates, and Portal Capabilities"]

## 1.4 Scope and Document Organization

The repository comprises **31 backend route modules** (**231 mounted API endpoints**), **28 Mongoose collections**, and **65 React routes** across role portals (**Figure 1.1**). Scope restricts accepted packs to sealed, room-temperature non-injectables meeting remaining shelf-life minimums. Subsequent chapters cover literature/requirements analysis (**Ch. 2**), architecture/stack (**Ch. 3**), database/security design (**Ch. 4**), workflows and AI Assist (**Ch. 5**), UI walkthrough (**Ch. 6**), testing/performance (**Ch. 7**), regulatory caveats and AI-tool disclosure (**Ch. 8**), conclusions (**Ch. 9**), references, and appendices.

[FIG src="diagrams/png/03-use-case-diagram.png" num="1.1" width="14.2" caption="System Use-Case Diagram across Public, Donor, Pharmacist, NGO, and Admin Actors"]
