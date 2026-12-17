# CHAPTER 2: LITERATURE REVIEW AND EXISTING SYSTEMS

This chapter examines household medicine donation practices, Indian pharmaceutical regulations, World Health Organization (WHO) donation principles, and existing software approaches to identify technical gaps bridged by MediBridge.

## 2.1 Medicine Donation Practices and Regulatory Context in India

Unused domestic medications are routinely accumulated when patients complete acute regimens early or switch therapies. Safely donating surplus sealed packs to charitable dispensaries is legally and clinically constrained in India by the **Drugs and Cosmetics Act, 1940** and **Drugs and Cosmetics Rules, 1945** [1], which govern licensing, storage conditions, prescription schedules (such as Schedule H and Schedule X narcotics), and authorized institutional dispensing. At the international policy level, WHO medicine-donation guidelines [2] emphasize that donated medicines should match declared recipient needs, remain well within remaining shelf life upon receipt, arrive unopened in original tamper-evident packaging, avoid unsuitable cold-chain risks where unbroken refrigeration cannot be proven, and never dump unusable medical waste onto under-resourced clinics. Complementary national pharmaceutical disposal guidance [3] further stresses segregating expired or damaged domestic strips for authorized municipal or biomedical take-back rather than flushing or informal landfilling. Together, these regulatory realities dictate that no automated software may certify safety autonomously; qualified human verification and conservative exclusions must govern every unit.

## 2.2 Existing Approaches

Current technical and community approaches fall into three broad patterns:
1. **Basic Civic Donation Drives & Portals:** Informal volunteer drives (messaging groups, spreadsheets, or simple CRUD classifieds) list donated items directly after self-declaration by the contributor. While fast to organize locally, they typically omit standardized expiry gates, expose personal phone numbers, and lack pharmacist audit trails or pickup coordination.
2. **Enterprise & Blockchain Supply-Chain Concepts:** Academic proposals frequently model pharmaceutical provenance on permissioned blockchains or commercial hospital Enterprise Resource Planning (ERP) suites utilizing serialized GS1 DataMatrix scans. Although strong for factory-to-wholesaler pallets, enterprise gas/node maintenance and wholesale barcode assumptions exceed zero-budget neighborhood clinic deployments.
3. **Pharmaceutical Take-Back & Disposal Maps:** Municipal waste locators focus exclusively on routing expired household chemicals for incineration rather than rescuing compliant, sealed unexpired strips or managing receiving clinic inventory after collection.

## 2.3 Gap Analysis

Across informal drives, generic portals, and heavy enterprise designs, four practical gaps remain open for community clinics in India: (a) lack of automated pre-queue triage paired with an asynchronous licensed pharmacist checklist; (b) absence of lightweight cryptographic tamper evidence (hash chaining without blockchain overhead) connecting inspection through patient dispensing; (c) lack of privacy-preserving geospatial matching incorporating clinic responsiveness without exposing raw internal performance metrics; and (d) dependence on manual typing or paid third-party cloud Vision APIs instead of free on-device multilingual Optical Character Recognition (OCR) supporting Hindi and Marathi strips.

## 2.4 How MediBridge Differs

MediBridge closes these gaps cleanly using commodity open-source components (**Table 2.1**). Mandatory two-tier human screening, **SHA-256 hash-chained** MongoDB custody (`CustodyEvent`), India-bounded `2dsphere` radius matching (`up to 500 km`), curated municipal take-back discovery, and an **11-part zero-cost AI Assist Pack** operate cohesively behind `19` fail-closed runtime flags without cloud LLM lock-in (`bibliography cited cleanly in Section 9.1` [1]–[9]).

[TABLE src="tables/table_04_system_comparison.csv" num="2.1" caption="Comparative Matrix: Existing Medicine Redistribution Approaches vs. MediBridge"]

In summary, regulatory and domain analysis confirmed that safe community medicine redistribution requires deterministic exclusions, licensed human inspection, lightweight hash-chain provenance, and privacy-preserving local assistance.
