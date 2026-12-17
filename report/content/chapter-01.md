# CHAPTER 1: INTRODUCTION

This chapter introduces the household-to-clinic medicine redistribution problem, defines our core engineering objectives and clinical boundaries, outlines the MediBridge platform, and documents exact team roles.

## 1.1 Background and Motivation

Across India, completed prescriptions routinely leave factory-sealed blister strips and unopened medicine packs idle inside household cabinets until expiry, while rural and peri-urban charitable dispensaries face recurring shortages of analgesics, oral hypoglycemics, antihypertensives, and first-line antibiotics. Informal peer-to-peer medicine sharing via messaging groups risks loose tablets, degraded cold-chain items, unreadable batch dates, and improper circulation of controlled drugs. MediBridge bridges this divide on the **MERN (MongoDB, Express.js, React, Node.js)** stack using a mandatory human **Pharmacist-First Safety Gate**, tamper-evident custody tracking, and assistive tools following *"AI assists, human decides."*

## 1.2 Problem Statement and Objectives

Unstructured drives fail across five fronts: missing clinical pre-gates, paper-register custody gaps, lack of local dispensary visibility, error-prone multilingual typing (or paid cloud OCR sending photos externally), and invisible cross-account duplicates. Our engineering team addressed these with six concrete objectives:
- Enforce deterministic `11`-rule automated screening plus licensed pharmacist 6-point checklist approval before any listing goes live.
- Track `17` canonical custody event types via linked **SHA-256 hashes** (`CustodyEvent`) and single-use **HMAC handover passes**.
- Enable privacy-preserving `2dsphere` clinic matching (up to `500 km`) with fair behaviour-aware ranking.
- Embed `11` zero-cost **AI Assist** helpers (on-device **Tesseract.js OCR**, `sharp`/canvas quality hints, fuzzy medicine matching, duplicate alerts, statistical anomaly checks, and a rule-based FAQ helper) without external LLM APIs.
- Provide pickup slot negotiation, **FEFO (First-Expired, First-Out)** clinic inventory, ratings, safe municipal disposal discovery, `en`/`hi`/`mr` localization, and Progressive Web App (PWA) caching audited continuously across backend, frontend, and Playwright suites.

## 1.3 Scope and Solution Overview

MediBridge comprises **31 backend route modules** (**231 mounted endpoints**), **28 Mongoose collections**, and **65 React routes**. Accepted items are limited strictly to sealed, room-temperature, non-injectable medicines (`>= 90` days shelf life default); injectables, Schedule H/X drugs, loose pills, and cold-chain biologics are automatically rejected. MediBridge functions as an academic software prototype; production deployment requires institutional clearances under India's **Drugs and Cosmetics Act, 1940** (**Section 8.2**). **Table 1.1** summarizes the five platform roles, and **Table 1.2** records verified team PRNs, roles, and engineering responsibilities under **[CFG:guideName]**.

[TABLE src="tables/table_01_stakeholders.csv" num="1.1" caption="Stakeholder Personas, Approval Gates, and Portal Capabilities"]

[TABLE src="tables/table_23_team_roles.csv" num="1.2" caption="Project Team Members, PRNs, Assigned Roles, and Engineering Responsibilities"]

## 1.4 Organization of the Report

Chapter 2 surveys regulatory frameworks and existing solutions; Chapter 3 analyzes feasibility, requirements, and methodology; Chapter 4 covers architecture, schemas, FSMs, DFDs, sequences, security, and UI/UX; Chapter 5 details implementation, code snippets, AI tool disclosure, and deployment; Chapter 6 presents demonstration screenshots; Chapter 7 evaluates automated tests; Chapter 8 concludes with limitations and future scope; and Chapter 9 houses IEEE references and appendices.

In summary, this chapter established the clinical safety problem, six verified engineering objectives, platform scope, and exact division of work across the team.
