# MediBridge motion illustrations

Original pharmacy editorial cutouts generated with the session's built-in image-generation tool, then cropped, padded, and optimized into transparent WebP files in `frontend/src/assets/illustrations/`. Six 384 × 384 layers total approximately 175 KB. No remote embeds, text, identifying information, or scannable codes are present in the artwork.

## Screens and timing

| Screen | Artwork | One-shot motion |
| --- | --- | --- |
| `/` landing hero | `donor.webp`, `inspection.webp`, `clinic.webp` | Three illustrated stages arrive in 480 ms with 240 ms offsets. A fine teal route draws over 960 ms. Existing journey instructions remain HTML. |
| `/donor/donate/:draftId` submission result | `parcel.webp`, `seal.webp` | Parcel settles over 600 ms; seal appears after 480 ms over 360 ms. Mounted only by the existing submit-result branch, excluding `screening_rejected`. No celebratory art on request failures or on drafts. |
| `/donor/donations`, empty All tab | `record.webp`, `parcel.webp` | Ledger reveals over 480 ms; parcel settles over 560 ms after a 120 ms delay. Explanation and Submit donation link sit together beneath it. Filtered/search empty states retain their original icon. |

Sequences use the app's existing `--ease-ui` curve and settle within one second. Controls stay still. Reduced motion disables every illustration animation immediately and shows the final composition. Decorative images have empty alternative text; complete illustrations do not replace instructions, confirmations, or status text. Dimensions are reserved in CSS and on images. Empty-state layers lazy-load.

## Direction and scope

Product: medicine donations coordinated through pharmacist review and NGO handover. Character: careful, reassuring, warm. World: pharmacy cartons, paper records, inspection tools. Moments: the three-step journey, confirmation parcel, and open donation record. Signature: teal sealing bands and a fine route line.

The existing restrained teal design needed a focused visual pass: the hero had an icon list, success had a small check icon, and history had a generic empty icon. Existing spacing, color, icons outside these moments, typography, layouts, validation, API contracts, permissions, and routes are retained. Empty All-tab copy now introduces the donation record and gives a Submit donation action. Visuals and motion are the only substantial changes.

Unslop workflow credit: Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), [unslop](https://heydamir.design/unslop), CC BY 4.0. Artwork was newly generated for MediBridge.

## Verification

- `cd frontend; npm run lint`: passed, zero errors, 275 pre-existing warnings.
- `cd frontend; npm test`: 18 tests passed across three files. Existing error-path and network mocks emit stderr.
- `cd frontend; npm run build`: passed after final artwork and CSS changes.
- `node e2e/motion-artwork.mjs`: 12 screen/viewport/motion checks passed at 1440 × 1000 and 360 × 1000, with normal and reduced motion. Checks image loading, final opacity/transforms, single animation iterations, zero animations under reduced motion, no horizontal page overflow, and no uncaught browser errors.
- Wizard checks resume a fixture draft, click through all four steps and declarations, and submit through the real handler. Both rejected and failed responses were checked to exclude success art.
- Desktop and mobile screenshots visually inspected for all three screens. Fixed the parcel crop contamination and narrow empty-state artwork sizing found during inspection.
- `git diff --check`: passed.

The local backend was unavailable. Browser verification intercepts only backend requests with isolated fixtures; the actual app, router, permission guard, components, form navigation, and submit handler run in Chromium. No live donation was created. This does not establish backend or live service availability.

Evidence: [browser results](browser-results.json), [screenshots](screenshots/), and [desktop recording](recordings/motion-desktop.webm). The recording captures the real app route transitions and submission flow, with normal motion. Screenshots include reduced-motion variants.

## Generation prompt

Built-in image generation, transparent landscape 1536 × 1024 asset sheet:

> Use case: illustration-story. Generate an original pharmacy editorial illustration ASSET SHEET on true transparent background, landscape 1536x1024. Six completely separate isolated objects in an exact 3-column by 2-row grid, each wholly within its cell with ample transparent padding, no overlap between cells. Consistent sophisticated hand-painted gouache and precise ink contours, warm ivory paper #eee5d5, kraft tan #bd9574, restrained dark teal #0f766e and charcoal outlines. Matte tactile shading, no grain/checker texture. Top left: donor's gently cupped hand holding a closed ivory medicine carton with teal tamper seal (no loose medicine). Top middle: pharmacist inspection vignette, sealed medicine carton alongside a magnifying glass and inspection clipboard, NO checkmark. Top right: small charitable clinic building with teal awning and simple medical cross, no signage. Bottom left: one closed medicine donation parcel with broad teal sealing band, three quarter view, no other objects. Bottom middle: open blank paper record ledger, elegant curved pages, subtle plain horizontal rules, no writing, no checkmarks, no parcel. Bottom right: one round dark teal seal with an ivory confirmation checkmark. Recognizable silhouettes at small sizes, objects use most of each cell with generous separation. No text, letters, digits, logos, watermark, personal data, barcodes or QR codes anywhere. These are production cutout layers to crop and animate independently in a React healthcare application.

`prepare-assets.py` preserves alpha and creates the production layers from the generated sheet using Pillow. The six finished WebP files are saved project assets; runtime does not depend on the original sheet or generation tool.
