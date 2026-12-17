import json
import re
import sys
from pathlib import Path
import docx
import pymupdf as fitz

REPORT_DIR = Path(__file__).resolve().parent.parent
DOCX_PATH = REPORT_DIR / "MediBridge_Final_Report.docx"
PDF_PATH = REPORT_DIR / "MediBridge_Final_Report.pdf"
CONFIG_PATH = REPORT_DIR / "config" / "report.config.json"
THUMBS_DIR = REPORT_DIR / "build" / "thumbs"


def check():
    errors = []
    warnings = []

    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    allowed_placeholders = set(cfg.get("allowedPlaceholders", []))

    if not DOCX_PATH.exists():
        print(f"FAIL: Missing {DOCX_PATH}")
        sys.exit(1)
    if not PDF_PATH.exists():
        print(f"FAIL: Missing {PDF_PATH}")
        sys.exit(1)

    # 1. Open DOCX cleanly
    d = docx.Document(str(DOCX_PATH))
    para_texts = [p.text for p in d.paragraphs]
    all_docx_text = "\n".join(para_texts)
    for t in d.tables:
        for row in t.rows:
            for cell in row.cells:
                all_docx_text += "\n" + cell.text

    fig_captions = [p.text for p in d.paragraphs if p.style and p.style.name == "FigureCaption"]
    tbl_captions = [p.text for p in d.paragraphs if p.style and p.style.name == "TableCaption"]

    print(f"DOCX paragraphs: {len(para_texts)}, tables: {len(d.tables)}")
    print(f"Figure captions: {len(fig_captions)}, Table captions: {len(tbl_captions)}")

    if not (24 <= len(fig_captions) <= 34):
        errors.append(f"Figure count {len(fig_captions)} outside required [24, 34] range.")
    if len(tbl_captions) < 20:
        errors.append(f"Table count {len(tbl_captions)} is below required minimum 20.")

    # Verify every Figure X.Y & Table X.Y caption has a prose citation elsewhere
    prose_text = "\n".join(
        p.text
        for p in d.paragraphs
        if not (p.style and p.style.name in ("FigureCaption", "TableCaption"))
    )
    for cap in fig_captions:
        m = re.match(r"^(Figure\s+[A-Z0-9]+\.\d+)\b", cap)
        if not m:
            errors.append(f"Malformed figure caption: {cap}")
        elif m.group(1) not in prose_text:
            warnings.append(f"Prose reference missing for {m.group(1)}")

    for cap in tbl_captions:
        m = re.match(r"^(Table\s+[A-Z0-9]+\.\d+)\b", cap)
        if not m:
            errors.append(f"Malformed table caption: {cap}")
        elif m.group(1) not in prose_text:
            warnings.append(f"Prose reference missing for {m.group(1)}")

    # 2. Open PDF cleanly & inspect pages, fonts, TOC, hygiene
    pdf = fitz.open(str(PDF_PATH))
    page_count = len(pdf)
    print(f"PDF page count: {page_count}")
    if not (30 <= page_count <= 35):
        errors.append(f"PDF page count {page_count} is outside mandatory [30, 35] range!")

    full_pdf_text = ""
    fonts_seen = set()
    toc_page_idx = None
    lof_page_idx = None
    lot_page_idx = None

    for idx, page in enumerate(pdf):
        txt = page.get_text("text")
        full_pdf_text += f"\n--- PAGE {idx + 1} ---\n" + txt
        for f in page.get_fonts(full=True):
            fonts_seen.add(f[3])
        if "TABLE OF CONTENTS" in txt and toc_page_idx is None:
            toc_page_idx = idx
        if "LIST OF FIGURES" in txt and lof_page_idx is None:
            lof_page_idx = idx
        if "LIST OF TABLES" in txt and lot_page_idx is None:
            lot_page_idx = idx

    print(f"Embedded/referenced PDF fonts ({len(fonts_seen)}): {sorted(fonts_seen)[:10]}")
    if toc_page_idx is None:
        errors.append("TABLE OF CONTENTS heading not found in PDF.")
    else:
        toc_txt = pdf[toc_page_idx].get_text("text")
        if "update index" in toc_txt.lower() or "press f9" in toc_txt.lower():
            errors.append("Table of Contents field was NOT updated by Word/LibreOffice before PDF export!")
        elif "CHAPTER 1" not in toc_txt.upper():
            errors.append("Updated Table of Contents appears missing Chapter 1 entry.")

    if lof_page_idx is not None:
        lof_txt = pdf[lof_page_idx].get_text("text")
        if "update index" in lof_txt.lower() or "press f9" in lof_txt.lower():
            errors.append("List of Figures field was NOT updated before PDF export!")

    if lot_page_idx is not None:
        lot_txt = pdf[lot_page_idx].get_text("text")
        if "update index" in lot_txt.lower() or "press f9" in lot_txt.lower():
            errors.append("List of Tables field was NOT updated before PDF export!")

    # 3. Placeholder & Hygiene Scan
    for bad_pat, msg in [
        (r"\[TODO[^\]]*\]", "Forbidden [TODO] placeholder found"),
        (r"\[TBD[^\]]*\]", "Forbidden [TBD] placeholder found"),
        (r"lorem\s+ipsum", "Lorem ipsum placeholder found"),
        (r"\[verify\]", "Leftover [verify] tag found inside report text (move only to README)"),
        (r"/verify/undefined", "Broken /verify/undefined route captured in text"),
        (r"mongodb\+srv://", "Real MongoDB SRV URI pattern detected"),
        (r"AIza[0-9A-Za-z_-]{20,}", "Google API key pattern detected"),
        (r"ghp_[0-9A-Za-z]{20,}", "GitHub token pattern detected"),
    ]:
        if re.search(bad_pat, full_pdf_text, flags=re.IGNORECASE) or re.search(bad_pat, all_docx_text, flags=re.IGNORECASE):
            errors.append(msg)

    # Check any [...] bracketed tokens matching "TO BE FILLED" (normalize wrapped whitespace)
    norm_pdf_text = re.sub(r"\s+", " ", full_pdf_text)
    for m in re.finditer(r"\[TO BE FILLED[^\]]*\]", norm_pdf_text):
        tok = m.group(0)
        if tok not in allowed_placeholders:
            errors.append(f"Unexpected placeholder found in PDF: {tok}")

    # 4. Render crisp inspection thumbnails for visual check
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    for old_png in THUMBS_DIR.glob("*.png"):
        old_png.unlink()

    sample_pages = sorted(
        {
            0,
            1,
            toc_page_idx if toc_page_idx is not None else 5,
            lof_page_idx if lof_page_idx is not None else 6,
            lot_page_idx if lot_page_idx is not None else 7,
            9,
            13,
            17,
            21,
            25,
            max(0, page_count - 4),
            max(0, page_count - 1),
        }
    )
    for p_idx in sample_pages:
        if 0 <= p_idx < page_count:
            pix = pdf[p_idx].get_pixmap(dpi=135)
            pix.save(str(THUMBS_DIR / f"page-{p_idx + 1:02d}.png"))

    pdf.close()

    if warnings:
        print("\nWarnings:")
        for w in warnings:
            print(f"  - {w}")

    if errors:
        print("\nFAILURES:")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)

    print(f"\nALL REPORT CHECKS PASSED ({page_count} pages, {len(fig_captions)} figures, {len(tbl_captions)} tables).")


if __name__ == "__main__":
    check()
