import json
import re
import sys
import zipfile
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

    docx_mb = DOCX_PATH.stat().st_size / (1024 * 1024)
    if docx_mb > 25.0:
        errors.append(f"DOCX size {docx_mb:.2f} MB exceeds 25 MB limit.")

    # 1. Open DOCX cleanly & scan XML (including alt-text / descr)
    d = docx.Document(str(DOCX_PATH))
    para_texts = [p.text for p in d.paragraphs]
    all_docx_text = "\n".join(para_texts)
    for t in d.tables:
        for row in t.rows:
            for cell in row.cells:
                all_docx_text += "\n" + cell.text

    alt_texts = []
    with zipfile.ZipFile(str(DOCX_PATH), "r") as zf:
        if "word/document.xml" in zf.namelist():
            xml_str = zf.read("word/document.xml").decode("utf-8", errors="ignore")
            alt_texts = re.findall(r'descr="([^"]+)"', xml_str)

    fig_captions = [p.text for p in d.paragraphs if p.style and p.style.name == "FigureCaption"]
    tbl_captions = [p.text for p in d.paragraphs if p.style and p.style.name == "TableCaption"]

    print(f"DOCX size: {docx_mb:.2f} MB | paragraphs: {len(para_texts)}, tables: {len(d.tables)}")
    print(f"Figure captions: {len(fig_captions)}, Table captions: {len(tbl_captions)}")

    if not (24 <= len(fig_captions) <= 34):
        errors.append(f"Figure count {len(fig_captions)} outside required [24, 34] range.")
    if len(tbl_captions) < 20:
        errors.append(f"Table count {len(tbl_captions)} is below required minimum 20.")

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

    # 2. Open PDF & inspect pages, fonts, chapter-start-top-of-page, TOC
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
    chapter_start_pages = {}
    short_hdr = cfg["shortTitle"]

    for idx, page in enumerate(pdf):
        txt = page.get_text("text")
        full_pdf_text += f"\n--- PAGE {idx + 1} ---\n" + txt
        for f in page.get_fonts(full=True):
            fonts_seen.add(f[3])

        lines = [
            ln.strip()
            for ln in txt.splitlines()
            if ln.strip()
            and short_hdr not in ln
            and cfg["collegeName"] not in ln
            and not re.match(r"^Page\s+[ivxlcdm0-9]+\b", ln.strip(), flags=re.IGNORECASE)
        ]
        first_line = lines[0] if lines else ""

        if "TABLE OF CONTENTS" in first_line.upper() and toc_page_idx is None:
            toc_page_idx = idx
        if "LIST OF FIGURES" in first_line.upper() and lof_page_idx is None:
            lof_page_idx = idx
        if "LIST OF TABLES" in first_line.upper() and lot_page_idx is None:
            lot_page_idx = idx

        cm = re.match(r"^CHAPTER\s+(\d+)\s*:", first_line, flags=re.IGNORECASE)
        if cm:
            ch_num = int(cm.group(1))
            if ch_num not in chapter_start_pages:
                chapter_start_pages[ch_num] = idx + 1  # 1-based physical PDF page

    print(f"Embedded/referenced PDF fonts ({len(fonts_seen)}): {sorted(fonts_seen)[:10]}")
    print(f"Chapters verified at top of fresh pages: {chapter_start_pages}")

    for ch in range(1, 10):
        if ch not in chapter_start_pages:
            errors.append(f"CHAPTER {ch} does NOT start cleanly at the top of a new page!")

    # Verify strict ascending distinct pages
    if len(set(chapter_start_pages.values())) != len(chapter_start_pages):
        errors.append("Two chapters started on the same physical page!")

    if toc_page_idx is None:
        errors.append("TABLE OF CONTENTS heading not found at top of page.")
    else:
        toc_txt = pdf[toc_page_idx].get_text("text")
        if "update index" in toc_txt.lower() or "press f9" in toc_txt.lower():
            errors.append("Table of Contents field was NOT updated by Word before PDF export!")
        else:
            for ch in range(1, 10):
                if f"CHAPTER {ch}" not in toc_txt.upper():
                    errors.append(f"Updated TOC missing CHAPTER {ch} entry.")

    if lof_page_idx is not None:
        lof_txt = pdf[lof_page_idx].get_text("text")
        if "update index" in lof_txt.lower() or "press f9" in lof_txt.lower():
            errors.append("List of Figures field was NOT updated before PDF export!")

    if lot_page_idx is not None:
        lot_txt = pdf[lot_page_idx].get_text("text")
        if "update index" in lot_txt.lower() or "press f9" in lot_txt.lower():
            errors.append("List of Tables field was NOT updated before PDF export!")

    for m in cfg.get("teamMembers", []):
        fn = m["fullName"]
        prn = m["prn"]
        for page_label, page_idx in [("Title page", 0), ("Certificate page", 1), ("Declaration page", 2)]:
            if page_idx >= page_count:
                errors.append(f"Missing {page_label} in PDF.")
                continue
            ptxt = re.sub(r"\s+", " ", pdf[page_idx].get_text("text"))
            if fn not in ptxt:
                errors.append(f"Full name '{fn}' missing on PDF {page_label} (page {page_idx + 1}).")
            if prn not in ptxt:
                errors.append(f"PRN '{prn}' missing on PDF {page_label} (page {page_idx + 1}).")
        if page_count > 3:
            ack_txt = re.sub(r"\s+", " ", pdf[3].get_text("text"))
            if fn not in ack_txt:
                errors.append(f"Full name '{fn}' missing on PDF Acknowledgement page (page 4).")

    if cfg.get("academicYear", "") not in full_pdf_text:
        errors.append(f"Academic year '{cfg.get('academicYear')}' missing from PDF.")
    if cfg.get("academicYear", "") not in all_docx_text:
        errors.append(f"Academic year '{cfg.get('academicYear')}' missing from DOCX.")

    combined_alt = "\n".join(alt_texts)

    # Confirm no leftover 'enrollment' wording in PDF, DOCX, alt-text, markdown content, or tables
    for label, text in [("PDF", full_pdf_text), ("DOCX", all_docx_text), ("ALT_TEXT", combined_alt)]:
        if re.search(r"enrollment", text, flags=re.IGNORECASE):
            errors.append(f"Old 'enrollment' wording found in {label}.")
    for p in list((REPORT_DIR / "content").glob("*.md")) + list((REPORT_DIR / "tables").glob("*.csv")):
        if re.search(r"enrollment", p.read_text(encoding="utf-8", errors="ignore"), flags=re.IGNORECASE):
            errors.append(f"Old 'enrollment' wording found in {p.name}.")

    # 3. Placeholder, Secret & PII Hygiene Scan across PDF, DOCX, and Alt-Texts
    for bad_pat, msg in [
        (r"\[TODO[^\]]*\]", "Forbidden [TODO] placeholder found"),
        (r"\[TBD[^\]]*\]", "Forbidden [TBD] placeholder found"),
        (r"lorem\s+ipsum", "Lorem ipsum placeholder found"),
        (r"\[verify\]", "Leftover [verify] tag found inside report text (keep only in README)"),
        (r"`(?![^`]*\$\{)[^`\n]{1,60}`", "Unrendered markdown backtick span found"),
        (r"/verify/undefined", "Broken /verify/undefined route captured"),
        (r"mongodb\+srv://", "Real MongoDB SRV URI pattern detected"),
        (r"AIza[0-9A-Za-z_-]{20,}", "Google API key pattern detected"),
        (r"ghp_[0-9A-Za-z]{20,}", "GitHub token pattern detected"),
        (r"JWT_SECRET\s*=\s*['\"]?[A-Za-z0-9_!@#$%^&*-]{12,}", "Non-dummy JWT_SECRET value detected"),
    ]:
        for target_name, content in [("PDF", full_pdf_text), ("DOCX", all_docx_text), ("ALT_TEXT", combined_alt)]:
            if re.search(bad_pat, content, flags=re.IGNORECASE):
                errors.append(f"{msg} in {target_name}")

    norm_pdf_text = re.sub(r"\s+", " ", full_pdf_text)
    for m in re.finditer(r"\[TO BE FILLED[^\]]*\]", norm_pdf_text):
        tok = m.group(0)
        if tok not in allowed_placeholders:
            errors.append(f"Unexpected placeholder found in PDF: {tok}")

    # 4. Render thumbnails of Title, Cert, Ack, TOC, every Chapter start, Diagrams, Tables, Ch6 & Refs
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    for old_png in THUMBS_DIR.glob("*.png"):
        old_png.unlink()

    sample_pages = sorted(
        {
            0,  # Title
            1,  # Certificate
            2,  # Declaration
            3,  # Acknowledgement
            toc_page_idx if toc_page_idx is not None else 5,
            *[p - 1 for p in chapter_start_pages.values()],
            chapter_start_pages.get(1, 10),  # Chapter 1 p.2 (Table 1.2)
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

    print(f"\nALL REPORT CHECKS PASSED ({page_count} pages, {len(chapter_start_pages)}/9 chapter page breaks, {len(fig_captions)} figures, {len(tbl_captions)} tables).")


if __name__ == "__main__":
    check()
