# CHAPTER 4: SYSTEM DESIGN

This chapter details MediBridge's four-layer MERN architecture, dependency stack, 28-collection MongoDB schema, core state machines, Data Flow Diagrams, runtime interaction sequences, defense-in-depth security controls, and accessible healthcare UI/UX design.

## 4.1 System Architecture

MediBridge separates client-side processing from stateless REST APIs and background workers (**Figure 4.1**). Static React assets, Workbox PWA precaching, canvas quality checks, and **Tesseract.js (`7.0.0`) OCR** execute in the browser behind a Vercel proxy; Express `4.21.2` mounts `31` route modules behind Helmet, CORS, sanitization, rate limiters, Zod validation, JWT guards, and `19` feature flags over MongoDB Atlas and `sharp` JPEG storage.

[FIG src="diagrams/png/01-system-architecture.png" num="4.1" width="14.2" caption="MediBridge Layered System Architecture (React PWA, Express API, Services, and MongoDB)"]

## 4.2 Technology Stack

**Table 4.1** inventories verified open-source packages extracted directly from `backend/package.json`, `frontend/package.json`, and `e2e/package.json`.

[TABLE src="tables/table_06_tech_stack.csv" num="4.1" caption="Verified Technology Stack and Package Versions Across Backend, Frontend, and E2E"]

## 4.3 Data Model

Persistent state spans **28 Mongoose schemas** (**Figure 4.2**), keeping workflow collections separate from append-only audit logs (`CustodyEvent`, `AuditLog`) and precomputed telemetry (`OrgStats`, `AnomalyAlert`). **`Medicine`** carries `23` index hints, **`Organization`** and **`DisposalPoint`** maintain `2dsphere` GeoJSON indexes, and **`RevokedToken`** / **`AnomalyAlert`** enforce TTL cleanup (**Table 4.2**).

[FIG src="diagrams/png/04-er-diagram.png" num="4.2" width="13.8" caption="Entity-Relationship Diagram Across Core Workflows and Telemetry Collections"]

[TABLE src="tables/table_07_collections_summary.csv" num="4.2" caption="Complete Inventory of All 28 MongoDB Collections and Responsibilities"]

## 4.4 Finite State Machines

Deterministic state lifecycles prevent invalid jumps across **Donation (`11` states)**, **Medicine (`8` states)**, **Claim (`8` states)**, and **Handover Token (`5` states)** workflows (**Figure 4.3** and **Figure 4.4**). An item cannot enter NGO matching unless a human pharmacist explicitly transitions it to `approved`, and handover tokens consume atomically via `usedAt: null`.

[FIG_PAIR src1="diagrams/png/08-donation-status-fsm.png" src2="diagrams/png/09-medicine-status-fsm.png" num="4.3" caption="Core Workflow Finite State Machines: (a) Donation Status FSM; (b) Medicine Item FSM"]

[FIG_PAIR src1="diagrams/png/10-claim-lifecycle-fsm.png" src2="diagrams/png/11-handover-token-fsm.png" num="4.4" caption="Matching & Transfer State Machines: (a) Claim Lifecycle FSM; (b) Handover Token FSM"]

## 4.5 Data Flow and Sequence Diagrams

**Figure 4.5** contrasts the Level-0 context trust boundary against the Level-1 seven-subsystem data flow (`P1` Auth through `P7` Hourly Jobs & Governance), while **Figure 4.6** pairs the runtime submission-to-verification sequence with the QR handover, partial receipt checklist, and custody hash-linking sequence. No raw pack photograph leaves for external AI clouds.

[FIG_PAIR src1="diagrams/png/05-dfd-level-0.png" src2="diagrams/png/06-dfd-level-1.png" num="4.5" caption="Data Flow Diagrams: (a) Level-0 Context Boundary; (b) Level-1 Subsystem Stores & Flows"]

[FIG_PAIR src1="diagrams/png/12-sequence-submit-verify.png" src2="diagrams/png/13-sequence-handover-custody.png" num="4.6" caption="Runtime Sequences: (a) Submission to Pharmacist Approval; (b) NGO QR Scan, Receipt & Custody"]

## 4.6 Security Design

Cross-role authorization (**Figure 4.7**) enforces JWT Cookie (`mb_token`) + Bearer checks, `tokenVersion` revocation, `RevokedToken` TTL rotation, Remember-Me (`30d`), login lockouts, `12` limiters, `originCheck` CSRF defense, CSV prefixing, `file-type` + `sharp` EXIF stripping, `HMAC-SHA256` QR checks, immutable `CustodyEvent` guards, and `select:false` risk shielding (**Table 4.3**).

[FIG src="diagrams/png/19-rbac-matrix.png" num="4.7" width="13.8" caption="Role-Based Access Control (RBAC) Security Enforcement Matrix"]

[TABLE src="tables/table_18_security_audit_checks.csv" num="4.3" caption="Threat Mitigation Controls and Automated Verification Modules"]

## 4.7 UI/UX Design

Crafted by **[CFG:shortName2]**, MediBridge adopts a light clinical palette (`#0D9488` teal, `#0EA5E9` sky, amber warnings) on `Tailwind CSS v4`, role-scoped layouts, WCAG `<label>`/`aria-label` checks (`@axe-core/playwright`), `360px`/`390px` mobile drawers, and `en`/`hi`/`mr` localization (`4,636` keys/lang with Noto Sans Devanagari).

In summary, MediBridge's architecture unites 28 collections, deterministic FSMs, defense-in-depth security, and accessible multilingual UX.
