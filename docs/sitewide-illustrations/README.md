# MediBridge: site-wide illustration and motion pass

This pass extends the existing medicine-donation artwork. The teal identity, IBM Plex typography, navigation, validation, permissions, API contracts, and operating workflows stay in place. Four original transparent assets were generated with the session's built-in image tool, using the existing donor and inspection artwork as style references. Finished WebP assets total **170,902 bytes** (about 167 KiB); no remote image dependency is used.

## Audit and direction

The route inventory contains **50 routes**, including parameterized and fallback routes. The initial browser audit captured **92 views**: the 42 non-parameterized routes at desktop and mobile sizes, plus populated donor history/dashboard, pharmacist queue, and admin user directory views at both sizes. Isolated API fixtures supplied local data because the backend on port 5000 was unavailable. See [route inventory](route-inventory.json) and [baseline audit](baseline-audit.json).

The existing design was already restrained. Specific opportunities:

- Auth: a large editorial panel carried only text and icons; mobile retained an unnecessary 32 px bottom gap in that panel.
- Landing: the animated journey worked well; the lower page explained operations entirely through cards and needed one distinct clinic-receipt moment.
- Public NGO guide: facility registration and documents were abstract, with no visual connection to a real clinic.
- About: custody steps were clear but lacked a concrete package-and-record composition.
- Pending approval: small generic clock icons did little to explain document review.
- Pharmacist queue: its empty message equated filtered results with a cleared queue; its `actionText` prop was unsupported, so Refresh was invisible and setting page 1 could not actually refresh page 1.
- Matching: incoming empty states had no next action, and the initial loading flag allowed an empty-state flash. Failed loads could also fall through to the empty state.
- Dense tables, dashboards, maps, uploads, and QR controls benefit from legibility and task focus, not added artwork. Existing operational layouts were retained.

Direction:

- **Product:** sealed medicine donations coordinated through pharmacist review and NGO handover.
- **Character:** careful, reassuring, warm.
- **World:** pharmacy paper, sealed cartons, dispensary counters, and inspection tools.
- **Moments:** returning to a familiar workspace, joining a community network, clinic receipt, and the first useful step in a quiet workflow.
- **Signature:** deep teal sealing bands and a fine route line, used only within explanatory artwork.

The spacing pass removes the unused mobile auth-panel gap and top-aligns tablet/mobile forms to keep their headings near the start. Color, icons, type, and chrome remain established. Copy now distinguishes queue filters, failure, and waiting; empty matches gain a real next action. Layout changes accommodate the public compositions beside their explanations. Sign-in labels and errors are associated with their inputs, preserving keyboard focus and validation. Visuals and motion are implemented as reusable React compositions.

## Screen-by-screen decisions

| Screen/state | Why it belongs | Assets and motion |
| --- | --- | --- |
| `/` | The existing donor → pharmacist → NGO hero stays dominant. A separate composition after How it works shows the final physical receipt, before the audience section. | New `clinic-intake.webp`, one 560 ms reveal on first visibility. All instructional copy and the About link are HTML. |
| `/login` | A closed ledger, sealed carton, and key make the return to a familiar pharmacy workspace quiet and recognizable. | New `pharmacy-shelf.webp`, 560 ms entrance in the shared editorial panel. |
| `/register` | The clinic, donor, and inspection tools represent the network the chosen role joins. | New `community-network.webp`, 560 ms entrance with a short teal route draw. |
| `/for-ngos` | A clinic and open record connect the facility and document requirements. The registration action stays first in reading order. | Existing `clinic.webp` and `record.webp`, independent reveals with a 160 ms offset. |
| `/about` | A physical parcel beside an open record makes documented custody tangible. | Existing `parcel.webp` and `record.webp`, separate reveals and a fine route draw. The four custody stages stay HTML. |
| `/donor/dashboard`, genuine first-use state | The donation record has the same meaning as history's established empty artwork and sits beside the Create donation action. | Existing DonationRecordArtwork, shown only when the fetched summary confirms zero donations. |
| `/donor/matches`, empty Incoming tab | A donor and clinic explain a possible connection; Find nearby clinics is the next step. | Existing `donor.webp` and `clinic.webp`, separate arrivals and route draw. No success seal. |
| `/ngo/matches`, empty Incoming tab | The same connection is explained from the receiving side, with Find medicines as the next step. | Same matching composition; populated/accepted/closed states do not gain decorative art. |
| `/ngo/onboarding`, first step | A compact clinic/record supports organization setup without competing with form entry. | Existing clinic and record layers; compact desktop/tablet header version, hidden below 640 px. Later map, upload, and review steps remain focused on their controls. |
| `/ngo/onboarding`, pending | Folder and stationary hourglass indicate documents waiting for review, without implying approval or a countdown. | New `review-folder.webp`, one 560 ms reveal. Rejected applications retain their warning and feedback. |
| `/approval-pending` | The same document-review language replaces the generic clock while preserving the actual approval badge and Check status action. | New `review-folder.webp`; rejected accounts do not show it. |
| `/pharmacist/verification`, empty default Awaiting tab | Inspection tools fit a quiet queue without suggesting that any batch has passed. | Existing `inspection.webp`, 560 ms reveal. Search/filter empty states use a plain icon and Reset filters; error state has Try again; populated queue has no artwork. |

Auth scenes are hidden below 1024 px and use responsive picture sources so mobile/tablet browsers do not download the desktop image. The heading, role selector, and forms stay in view. Password recovery screens retain the shared layout without new art.

## Motion, accessibility, and performance

- New compositions use the installed Framer Motion `useInView` observer with `once: true`. Artwork waits until it is first visible. The existing `--ease-ui` curve is reused.
- Individual layers reveal over 560 ms with an optional 160 ms offset. Routes draw over 800 ms after a 120 ms delay. Nothing loops. Task controls and live status text are separate from decorative motion.
- `prefers-reduced-motion` disables illustration animations immediately and renders complete compositions. A missing IntersectionObserver does not break rendering.
- Decorative images have empty alt text and an `aria-hidden` container. Instructions, actual application status, actions, and validation remain accessible HTML.
- Fixed image dimensions and CSS composition dimensions reserve space. Below-the-fold artwork lazy-loads and decodes asynchronously where appropriate.
- Transparency was visually checked against warm white `#F7F6F2` and evergreen `#14201E`. All four generated assets have genuine alpha, with no opaque image rectangle or haze.
- New assets are 768 × 512 except the compact review folder at 384 × 384. Existing assets are reused instead of generating redundant icons or state pictures.

## Validation and evidence

- Frontend lint: **passed, 0 errors, 259 existing warnings**.
- Frontend unit/integration tests: **39 tests passed across 6 files** after adding the observer fallback. Tests cover auth validation, protected routes, maps, donor steps, NGO onboarding, and handover controls. Existing error-path/network-mock warnings remain in test output.
- Production build: passed.
- `git diff --check`: passed.
- [Responsive browser script](../../e2e/illustration-sitewide.mjs): **72 checks passed** at **360, 768, and 1440 px**, under normal and reduced motion: images load; art settles; sequences have one iteration; reduced motion has no animation; art does not overlap controls; pages do not overflow; and no uncaught browser errors occur. Mobile auth is checked for hidden art, an early heading, and no desktop artwork image requests.
- Browser guards exercise actual queue refresh, filtered results, queue failure/retry, populated queue, matching failure/retry, populated donor/NGO claims, accepted empty tabs, rejected account approval, and rejected organization applications. Fixtures intercept the backend only; the real React app, guards, components, and controls run in Chromium.
- Analytics' initial fixture lacked the expiry distribution field and produced an error boundary. The fixture was corrected and analytics was rechecked at desktop/mobile with no errors or overflow; no product analytics changes were needed. See [operational results](operational-results.json).

See [browser results](browser-results.json), [53 screenshots](screenshots/), the [17-second motion tour](recordings/illustration-tour.webm), and the [full desktop verification recording](recordings/sitewide-desktop.webm). Recordings show the actual app using local fixtures. [Final checks](final-checks.json) also verify immediate finished artwork under reduced motion, sign-in label/focus behavior, and the missing-observer fallback. Scripts are reproducible from the repository root with Vite at `http://127.0.0.1:5173`.

### Limits of inspection

No live backend/database or real test accounts were available. Fixtures establish frontend rendering and interaction, not live delivery, permissions enforced by the server, email notifications, real pharmacist decisions, or actual custody completion. The camera-dependent portion of `/ngo/handover/scan` could not be exercised with a physical device/valid token; its input surface was inspected and existing tests cover manual entry.

Parameterized `/verify/:medicineId`, `/reset-password/:token`, `/donor/donate/:id`, `/donor/donations/:id`, `/donor/handovers/:id`, `/pharmacist/verification/:donationId`, and `/ngo/handovers/:id` were inventoried but were not exhaustively visually audited for every valid live state. Valid reset tokens, signed verification payloads, and populated transfer/review records require backend fixtures beyond this illustration pass. The existing automated suite covers donor draft navigation, verification validation, and manual handover errors. No new art was added to these dense detail and security-sensitive flows. The original donation success/history/hero pass remains intact.

## Asset generation and provenance

The session's built-in image-generation tool was used for four separate original images. References were the local `donor.webp` and `inspection.webp` assets (inspection only for the review folder). All prompts requested true transparency, matte gouache and fine ink contours, warm ivory `#EEE5D5`, kraft tan `#BD9574`, restrained teal `#0F766E`, soft upper-left light, recognizable objects, no text/digits/logos/watermarks, no personal data, and no scannable codes.

1. **Pharmacy shelf:** a closed ivory ledger with teal cloth spine and bookmark, sealed medicine carton with teal tamper band, simple brass key, short warm wooden shelf; quiet return to a familiar workspace; 1536 × 1024 source.
2. **Community network:** an ivory clinic with teal awning and medical cross, donor hand presenting a sealed carton on the left, inspection clipboard/magnifier and sealed carton on the right; three clear groups with no baked-in route; 1536 × 1024 source.
3. **Clinic intake:** a pharmacist in an ivory coat with teal cuffs receiving a sealed carton above a dispensary counter, plain sealed stock on a shelf and an open blank ledger; no patient or procedure; 1536 × 1024 source.
4. **Review folder:** partly open kraft folder, blank ivory sheets, teal tab, and a stationary brass/glass hourglass; no checkmark, approval badge, lock, or countdown; square source.

The generator supplied genuine transparent RGBA sources. [optimize-assets.py](optimize-assets.py) preserves alpha and produces the finished local WebPs; [assets.json](assets.json) records sizes and generated source identifiers. No generated illustration contains actionable text or a workflow status.

Unslop workflow credit: Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), [unslop](https://heydamir.design/unslop), CC BY 4.0. New MediBridge artwork was generated for this project; the guide's example illustrations were not copied.
