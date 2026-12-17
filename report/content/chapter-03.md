# CHAPTER 3: SYSTEM ARCHITECTURE AND TECHNOLOGY STACK

## 3.1 Layered Software Architecture

MediBridge implements a four-tier modular architecture across `frontend/src/` (`353` files, `95,666` lines) and `backend/src/` (`214` files, `49,191` lines) (**Figure 3.1**):
- **Client & On-Device Edge Layer:** React 18 SPA bundled via Vite 6 with Tailwind CSS v4, Workbox PWA precaching, `i18next` (`en`, `hi`, `mr`), Leaflet / Google Maps support, `html5-qrcode` scanning, HTML5 canvas quality metrics, and local **Tesseract.js (`7.0.0`) WASM OCR**.
- **API Security & Middleware Layer:** Express `4.21.2` routing behind Helmet CSP, CORS, `express-mongo-sanitize`, HPP, rate limiters, Zod (`4.6.7`) validators, JWT + HttpOnly refresh authentication, role gates, `19` runtime feature flags, and `file-type` + `sharp` upload sanitization.
- **Domain Service & Cron Layer:** Dedicated services for screening, FIFO verification claiming, `2dsphere` matching, SHA-256 custody chaining, risk/anomaly computation, and scheduled maintenance (`hourly`, `expiry`, `daily-digest`).
- **Persistence Layer:** MongoDB (`mongoose 9.13.3`) across `28` indexed collections, TTL token revocation, atomic sequence counters, and spatial indexes.

[FIG src="diagrams/png/01-system-architecture.png" num="3.1" width="14.2" caption="MediBridge Layered System Architecture (React PWA, Express API, Services, and MongoDB)"]

## 3.2 Cloud Deployment Topology and Stack Justification

Static frontend bundles and self-hosted OCR assets deploy to **Vercel** (`vercel.json` long-lived OCR asset caching), connecting to a stateless **Render** Node.js API backed by **MongoDB Atlas** and **GitHub Actions** cron triggers secured by `CRON_SECRET` (**Figure 3.2**). **Table 3.1** lists verified dependency versions across all three packages (`OCR_GEMINI_ENABLED=false` remains a disabled configuration placeholder).

[FIG src="diagrams/png/02-deployment-diagram.png" num="3.2" width="14.2" caption="Decoupled Production Deployment Topology (Vercel SPA, Render API, MongoDB Atlas, GitHub Actions)"]

[TABLE src="tables/table_06_tech_stack.csv" num="3.1" caption="Verified Technology Stack and Package Versions Across Backend, Frontend, and E2E"]
