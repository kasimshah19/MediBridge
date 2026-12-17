# CHAPTER 3: SYSTEM ANALYSIS AND REQUIREMENTS

This chapter evaluates four-dimensional feasibility, defines role-mapped functional and non-functional requirements, illustrates system use cases, specifies hardware/software constraints, and summarizes our phased iterative methodology.

## 3.1 Feasibility Study and Requirements

Pre-implementation analysis (**Table 3.1**) confirmed technical and economic viability at **zero recurring software license cost** by combining Vercel static SPA hosting, Render Node.js API hosting, MongoDB Atlas, GitHub Actions, OpenStreetMap/Nominatim, and self-hosted browser **Tesseract.js (`eng/hin/mar`, `6.16 MB`)** WASM models alongside pure JavaScript matching, blur, and z-score helpers. Legal feasibility restricts prototype handling strictly to room-temperature sealed packs with Drugs and Cosmetics Act disclaimers.

[TABLE src="tables/table_05_feasibility_summary.csv" num="3.1" caption="Technical, Operational, Economic, and Legal Feasibility Summary"]

Functional behavior maps across eight verified domains (**FR-01**–**FR-08**, **Table 3.2**) governing auth, screening, verification, geo-matching, claims/pickups, custody, inventory/disposal, and fail-closed AI Assist flags (`HTTP 404` when disabled), alongside six non-functional quality guarantees (**Table 3.3**).

[TABLE src="tables/table_02_functional_requirements.csv" num="3.2" caption="Functional Requirements Specification Mapped Across Roles and Enforcing Layers"]

[TABLE src="tables/table_03_nonfunctional_requirements.csv" num="3.3" caption="Non-Functional Quality Attributes and Verified Repository Mechanisms"]

## 3.2 Use Cases, Environment, and Methodology

**Figure 3.1** isolates unverified public verification (`MED-*`), donor intake, FIFO pharmacist verification, clinic claims/FEFO dispensing, and admin risk inspection. Runtime hosts require **Node.js `>= 20`** (`verified v24.19.0`), `8+ GB RAM` during Chromium/Firefox/WebKit Playwright runs (`MongoMemoryReplSet`), and WebAssembly/camera-capable browsers targeting `Render 512 MB` + `MongoDB Atlas` (`2dsphere` indexed). Development followed four Git waves (`2026-11-11`–`2026-12-15`, `93` app commits): Phases `0–8`, QA & Map/OCR/Risk/Forecast fixes, the 8-part Tier-2 operational pack, and the 11-part AI Assist Pack.

[FIG src="diagrams/png/03-use-case-diagram.png" num="3.1" width="13.8" caption="System Use-Case Diagram Across Public, Donor, Pharmacist, NGO, and Admin Roles"]

In summary, feasibility evaluation, itemized role requirements, and phased Git milestones framed the structural blueprint detailed in Chapter 4.
