[TITLE_PAGE]
[PAGE_BREAK]

# CERTIFICATE

This is to certify that the project work entitled **"[CFG:projectTitle]"** has been satisfactorily carried out by the following students under our guidance and supervision in partial fulfillment of the requirements for the award of the degree of **[CFG:degree]** in **[CFG:department]**, affiliated to **[CFG:university]**, during the academic year **[CFG:academicYear]**.

[TEAM_TABLE]

The work embodied in this report is original to the extent documented and has not been submitted in part or full for any other degree or diploma of any university or institution.

[SIGNATURES_CERT]
[PAGE_BREAK]

# DECLARATION

We hereby declare that the project report titled **"[CFG:projectTitle]"** submitted to the **[CFG:department]**, **[CFG:collegeName]**, is an authentic record of work carried out by us under the supervision of **[CFG:guideName]**.

All implementation artifacts, schemas, test results, architectural diagrams, and demonstration screenshots documented herein reflect verified source code and execution traces from the `MediBridge` repository (head commit verified at report build time). Wherever external open-source packages, Indian regulatory frameworks, or software development assistance tools were utilized, explicit attribution and scope disclosures have been provided in Chapter 8 and the References section.

[SIGNATURES_DECL]

Place: [CFG:collegeName]
Date: [CFG:submissionDate]
[PAGE_BREAK]

# ACKNOWLEDGEMENT

We express our sincere gratitude to **[CFG:guideName]**, Project Guide, **[CFG:department]**, for consistent technical guidance, constructive design reviews, and emphasis on clinical safety, data integrity, and transparent engineering throughout the development of **MediBridge**.

We extend our respectful thanks to **[CFG:hodName]**, Head of the Department, and **[CFG:principalName]**, Principal of **[CFG:collegeName]**, for providing institutional facilities, laboratory infrastructure, and academic encouragement.

We also acknowledge the open-source communities behind MongoDB, Express.js, React, Vite, Tesseract.js, sharp, Leaflet, Workbox, Playwright, Jest, and Vitest, whose permissive tooling enabled the construction and multi-browser verification of a zero-cost assistive architecture. Finally, we thank our families and peers for their steady support.
[PAGE_BREAK]

# ABSTRACT

Household surpluses of unexpired, factory-sealed medicines coexist alongside acute stock shortages at charitable clinics and non-governmental relief dispensaries across semi-urban and rural India. Direct peer-to-peer medicine sharing is clinically unsafe without cold-chain/controlled-drug exclusions, licensed human inspection, and auditable batch custody. **MediBridge** addresses this gap as an end-to-end MERN (MongoDB, Express 4.21, React 18, Node.js) web application featuring a mandatory **Pharmacist-First Safety Gate**, tamper-evident custody tracking, geospatial clinic matching, and an **11-part zero-cost Assistive Intelligence pack** built without paid external LLM APIs.

The implemented repository comprises **31 backend route modules** (**231 mounted HTTP endpoints**), **28 Mongoose collections**, **65 role-guarded frontend routes** across Public, Donor, Pharmacist, NGO, and Admin portals, and **4,636 localization keys** per language across English (`en`), Hindi (`hi`), and Marathi (`mr`). Safety enforcement combines deterministic pre-queue screening (`11` hard disqualifying rules blocking expired, short-shelf-life, loose, injected, cold-chain, and controlled substances) with a human **6-point pharmacist checklist**. Every approved batch receives a public QR passport backed by a **SHA-256 hash-chained ledger** spanning **17 custody event types**, alongside single-use **HMAC-signed handover passes**, clinic **FEFO inventory tracking**, scheduled **pickup slot negotiation**, **safe municipal disposal routing**, and **client-side Tesseract.js OCR** (`eng`, `hin`, `mar` fast models) paired with calibrated `sharp`/canvas image quality diagnostics.

Verification across the repository demonstrates **53/53 backend Jest suites** (**354/354 tests**), **41/41 frontend Vitest suites** (**268/268 tests**), static lint (`0` errors), i18n key parity checks, security audit checks, hash-chain verification, and **31 Playwright end-to-end specs**. MediBridge functions as an academic technical prototype establishing safe engineering primitives; full commercial deployment remains subject to statutory licensing under India's Drugs and Cosmetics Act, 1940 and Rules, 1945.

**Keywords:** Medicine Redistribution, Pharmacist Verification, Hash-Chained Custody Ledger, On-Device OCR, Geospatial Matching, Assistive Intelligence, MERN Stack.
[PAGE_BREAK]

# TABLE OF CONTENTS

[TOC]
[PAGE_BREAK]

# LIST OF FIGURES

[LOF]
[PAGE_BREAK]

# LIST OF TABLES

[LOT]
[PAGE_BREAK]

# LIST OF ABBREVIATIONS

[ABBREV_TABLE]
[SECTION_ARABIC]
