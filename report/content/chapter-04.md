# CHAPTER 4: DATABASE, SECURITY, AND API DESIGN

## 4.1 Entity-Relationship Model and Collections

Persistent state spans **28 Mongoose schemas** (`backend/src/models/*.js`), decoupling mutable workflow state from immutable audit logs (`CustodyEvent`, `AuditLog`) and precomputed ranking/alert caches (`OrgStats`, `AnomalyAlert`) (**Figure 4.1**). Each medicine unit tracks normalized keys (`canonicalKey`, `genericKey`), therapeutic `category`, `expiryDate`, quality flags, and perceptual hashes (`phash`, `phashChunks`) via `23` index hints on `Medicine`. **Table 4.1** inventories all `28` collections.

[FIG src="diagrams/png/04-er-diagram.png" num="4.1" width="13.8" caption="MediBridge Entity-Relationship Diagram Across Core Workflows and Telemetry Collections"]

[TABLE src="tables/table_07_collections_summary.csv" num="4.1" caption="Complete Inventory of 28 MongoDB Collections and Domain Responsibilities"]

## 4.2 Data Flow Diagrams (Levels 0 and 1)

**Figure 4.2** (Context Level 0) and **Figure 4.3** (Subsystem Level 1) trace information boundaries across external actors and seven internal processes (`P1` Auth & Gatekeeping through `P7` Hourly Jobs & Governance). Image buffers remain on device for OCR or undergo `sharp` sanitization inside MediBridge's backend rather than leaving for external AI services.

[FIG src="diagrams/png/05-dfd-level-0.png" num="4.2" width="13.8" caption="Data Flow Diagram Level 0: External Actors and Trust Boundaries"]

[FIG src="diagrams/png/06-dfd-level-1.png" num="4.3" width="14.2" caption="Data Flow Diagram Level 1: Internal Processing Stages and MongoDB Data Stores"]

## 4.3 RBAC, Routes, and Security Controls

Backend routing organizes **215 route handlers** across **31 modules** mapped onto **231 mounted endpoints** (accounting for dual alias mounts on `/safety-reports`, `/requirements`, `/verifications`; `request.routes.js` has `0` active handlers), paired with **65 lazy-split React routes** (`60` pages, `130` components). **Figure 4.4** defines cross-role permissions, itemized in **Table 4.2** and **Table 4.3**. Security controls (**Table 4.4**) mitigate JWT replay (`RevokedToken` TTL rotation), polyglot uploads (`file-type` + `sharp` EXIF removal), NoSQL injection, pre-match donor PII exposure, and small-cell (`<3`) analytics leakage.

[FIG src="diagrams/png/19-rbac-matrix.png" num="4.4" width="13.8" caption="Role-Based Access Control (RBAC) Matrix Across MediBridge Subsystems"]

[TABLE src="tables/table_08_rbac_endpoints.csv" num="4.2" caption="Backend API Route Modules, Mounted URL Prefixes, and Handler Counts"]

[TABLE src="tables/table_09_frontend_routes.csv" num="4.3" caption="Frontend Role-Segregated Route Distribution Across 65 Routes"]

[TABLE src="tables/table_18_security_audit_checks.csv" num="4.4" caption="Security Controls Matrix and Verification Modules"]
