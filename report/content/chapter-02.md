# CHAPTER 2: LITERATURE REVIEW AND SYSTEM ANALYSIS

## 2.1 Existing Workflows and Comparative Evaluation

Existing medicine redistribution channels operate primarily via (a) **ad-hoc messaging/spreadsheet drives**, which lack persistent batch records and expose donor contact numbers; (b) **generic donation listings**, which permit loose pills or expired syrups without clinical triage; or (c) **enterprise reverse-logistics ERPs**, reliant on wholesale GS1 infrastructure and recurring commercial SaaS billing. **Table 2.1** contrasts these baselines against MediBridge's clinical gates, immutable provenance, and zero-cost on-device OCR design.

[TABLE src="tables/table_04_system_comparison.csv" num="2.1" caption="Comparative Analysis of MediBridge Against Existing Workflows"]

## 2.2 Requirements Specification

Functional requirements span eight subsystems (**FR-01** to **FR-08**, **Table 2.2**), complemented by six verifiable non-functional quality attributes (**Table 2.3**). Across every intelligent helper, MediBridge enforces strict non-autonomy: fuzzy matches (`0.80–0.88`), Laplacian blur hints, OCR field comparisons, urgency routing hints, and anomaly flags strictly surface explainable evidence while leaving every state transition under human or deterministic safety control.

[TABLE src="tables/table_02_functional_requirements.csv" num="2.2" caption="Functional Requirements Specification and Enforcing Repository Layers"]

[TABLE src="tables/table_03_nonfunctional_requirements.csv" num="2.3" caption="Non-Functional Quality Attributes and Implemented Controls"]

## 2.3 Feasibility Analysis

Multi-dimensional feasibility (**Table 2.4**) confirms immediate viability on commodity open-source infrastructure (`Node.js 24`, `MongoDB`, `React 18`). Browser WebAssembly (`tesseract.js 7.0.0`) paired with self-hosted `.traineddata.gz` assets (`6.16 MB` across `en`, `hi`, `mr`) eliminates per-call OCR API costs, while deterministic pure-JavaScript string/statistical utilities avoid heavyweight ML dependencies. Clinical scope mitigates risk via hard screening exclusions and prominent Drugs and Cosmetics Act, 1940 prototype disclaimers.

[TABLE src="tables/table_05_feasibility_summary.csv" num="2.4" caption="Multi-Dimensional Feasibility Assessment Summary"]
