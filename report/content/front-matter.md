[TITLE_PAGE]
[PAGE_BREAK]

# CERTIFICATE

This is to certify that the project work entitled **"[CFG:projectTitle]"** has been satisfactorily carried out by **Kasim Shah**, **Mohammad Sohel**, **Ammar Shaikh**, and **Faizan Khatib** under the guidance of **[CFG:guideName]**, in partial fulfilment of the requirements for the award of the degree of **[CFG:degree]** in **[CFG:department]** at **[CFG:collegeName]**, affiliated to **[CFG:university]**, during the academic year **[CFG:academicYear]**.

[TEAM_TABLE]

Place: Dondaicha
Date: [CFG:submissionDate]

[SIGNATURES_CERT]
[PAGE_BREAK]

# DECLARATION

We hereby declare that the project report entitled **"[CFG:projectTitle]"** submitted to the **[CFG:department]**, **[CFG:collegeName]**, affiliated to **[CFG:university]**, is an authentic record of our original engineering work carried out under the supervision of **[CFG:guideName]**.

All external standards, regulatory publications, open-source libraries, and public datasets referenced herein are duly acknowledged in Chapter 9. In accordance with academic transparency norms, the team further declares that **AI coding assistants** were utilized selectively during development as documented in Section 5.3 of Chapter 5, and all code, architecture, security controls, and tests were reviewed and verified directly by the team. This work has not been submitted elsewhere for any degree or diploma.

[SIGNATURES_DECL]

Place: Dondaicha
Date: [CFG:submissionDate]
[PAGE_BREAK]

# ACKNOWLEDGEMENT

We express our heartfelt gratitude to our Project Guide, **[CFG:guideName]**, for her steady guidance, patient technical mentoring, constructive design reviews, and continuous encouragement throughout the conceptualization, implementation, and verification of **MediBridge**. Her emphasis on clinical safety, data integrity, and rigorous validation shaped the platform from its earliest phase.

We are deeply grateful to our Principal, **[CFG:principalName]**, for providing the academic environment, computing infrastructure, and institutional encouragement required to complete this project at **[CFG:collegeName]**. We sincerely thank the Head of Department (**[CFG:hodName]**) and all faculty members of the **[CFG:department]** for their timely feedback, subject expertise, and academic support during project reviews. We also thank the non-teaching staff, laboratory assistants, and library staff for keeping institutional computing resources and reference materials reliably accessible throughout our work, and **Dr. Babasaheb Ambedkar Technological University (DBATU), Lonere** for framing a curriculum that encourages applied full-stack software engineering.

Our work builds directly on open-source technologies and free-tier developer platforms, notably **MongoDB Atlas**, **Vercel**, **Render**, **GitHub** (CI/CD and scheduled workflows), **OpenStreetMap / Nominatim**, **Tesseract.js**, **React**, **Express.js**, **sharp**, and **Playwright**. We also acknowledge honestly the use of AI coding assistants (**Google Antigravity** and related developer tooling) for accelerated code scaffolding, test drafting, and documentation checks under continuous team review.

We gratefully recognize the collaborative teamwork within our group: **Kasim Shah** led backend architecture, Node.js/Express APIs, MongoDB modelling, security hardening, cron jobs, and backend deployment; **Mohammad Sohel** built the React frontend modules, client state management, role-based routing, and API integration; **Ammar Shaikh** crafted the healthcare design system, component layouts, user workflows, WCAG accessibility, and multilingual responsive UI; and **Faizan Khatib** prepared test plans, executed unit/integration/E2E verification, documented bug reports, and compiled technical documentation including this report.

Finally, we extend sincere thanks to our parents, families, and classmates for their constant moral support and patience during late-evening debugging and testing sessions.

*With sincere thanks,*
**Kasim Shah, Mohammad Sohel, Ammar Shaikh, and Faizan Khatib**
[PAGE_BREAK]

# ABSTRACT

Household medication surpluses routinely coexist with essential supply shortages at charitable clinics and non-governmental dispensaries, yet informal peer-to-peer medicine sharing risks deteriorated formulations, missing batch provenance, and unsafe circulation of controlled or cold-chain products. **MediBridge** is an open-source MERN (**MongoDB, Express 4.21, React 18, Node.js**) web platform implementing a mandatory human **Pharmacist-First Safety Gate**, tamper-evident **SHA-256 hash-chained custody**, privacy-preserving geospatial matching, and a **11-part zero-cost Assistive Intelligence pack** without paid external LLM APIs.

The repository encompasses **31 backend route modules** (**231 mounted endpoints** across **215 route handlers**), **28 Mongoose collections**, **65 lazy-split React routes**, and **4,636 localization keys** per language across English (`en`), Hindi (`hi`), and Marathi (`mr`). Incoming donations undergo deterministic pre-queue triage across **11 hard disqualifying rules** followed by licensed human verification using a **6-point checklist**. Approved packs receive signed QR verification passports tracked across **17 canonical custody event types**, single-use HMAC handover passes, clinic **FEFO inventory lots**, pickup slot negotiation, safe municipal disposal discovery, and browser **Tesseract.js OCR** paired with calibrated `sharp`/canvas quality diagnostics (*"AI assists, human decides"*). Verification on the repository demonstrates **53/53 backend Jest suites** (**354/354 tests**), **41/41 frontend Vitest suites** (**268/268 tests**), `0` ESLint errors, and `31` Playwright end-to-end specs. MediBridge serves as an academic engineering prototype; commercial deployment remains subject to Drugs and Cosmetics Act, 1940 licensing.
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
