import csv
import json
import os
import re
from pathlib import Path
from PIL import Image
import docx
from docx import Document
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Inches, Pt, RGBColor

REPORT_DIR = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPORT_DIR / "config" / "report.config.json"
FACTS_PATH = REPORT_DIR / "build" / "facts.json"
CONTENT_DIR = REPORT_DIR / "content"
OUT_DOCX = REPORT_DIR / "MediBridge_Final_Report.docx"

TEAL_HEX = "0F766E"
TEAL_LIGHT_HEX = "CCFBF1"
ZEBRA_HEX = "F8FAFC"
CODE_BG_HEX = "F1F5F9"
BORDER_HEX = "CBD5E1"
MUTED_RGB = RGBColor(100, 116, 139)
INK_RGB = RGBColor(17, 24, 39)
TEAL_RGB = RGBColor(15, 118, 110)

ABBREVIATIONS = [
    ("API", "Application Programming Interface"),
    ("BSON", "Binary JavaScript Object Notation"),
    ("CDSCO", "Central Drugs Standard Control Organisation"),
    ("CLS", "Cumulative Layout Shift"),
    ("CRUD", "Create, Read, Update, Delete"),
    ("CSP", "Content Security Policy"),
    ("DFD", "Data Flow Diagram"),
    ("DOM", "Document Object Model"),
    ("E2E", "End-to-End"),
    ("ER", "Entity-Relationship"),
    ("FEFO", "First-Expired, First-Out"),
    ("FIFO", "First-In, First-Out"),
    ("FSM", "Finite State Machine"),
    ("HMAC", "Hash-based Message Authentication Code"),
    ("HPP", "HTTP Parameter Pollution"),
    ("i18n", "Internationalization"),
    ("ICS", "iCalendar Scheduling File Format"),
    ("JWT", "JSON Web Token"),
    ("KPI", "Key Performance Indicator"),
    ("LCP", "Largest Contentful Paint"),
    ("LOF / LOT", "List of Figures / List of Tables"),
    ("MAD", "Median Absolute Deviation"),
    ("MERN", "MongoDB, Express.js, React, Node.js"),
    ("MIME", "Multipurpose Internet Mail Extensions"),
    ("NGO", "Non-Governmental Organization"),
    ("OCR", "Optical Character Recognition"),
    ("OWASP", "Open Worldwide Application Security Project"),
    ("PDF", "Portable Document Format"),
    ("pHash", "Perceptual Image Hash"),
    ("PII", "Personally Identifiable Information"),
    ("PWA", "Progressive Web App"),
    ("QR", "Quick Response Code"),
    ("RBAC", "Role-Based Access Control"),
    ("REST", "Representational State Transfer"),
    ("SHA-256", "Secure Hash Algorithm 256-bit"),
    ("SPA", "Single-Page Application"),
    ("TOC", "Table of Contents"),
    ("TTL", "Time-To-Live"),
    ("UI / UX", "User Interface / User Experience"),
    ("VAPID", "Voluntary Application Server Identification"),
    ("WASM", "WebAssembly"),
    ("WCAG", "Web Content Accessibility Guidelines"),
]


def load_json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def add_field(paragraph, instr_text: str, placeholder_text: str = "", font_name="Times New Roman", font_pt=10, color=None, bold=False):
    run_begin = paragraph.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    fld_begin.set(qn("w:dirty"), "true")
    run_begin._r.append(fld_begin)

    run_instr = paragraph.add_run()
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {instr_text} "
    run_instr._r.append(instr)

    run_sep = paragraph.add_run()
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    run_sep._r.append(fld_sep)

    run_val = paragraph.add_run(placeholder_text)
    run_val.font.name = font_name
    run_val.font.size = Pt(font_pt)
    run_val.bold = bold
    if color:
        run_val.font.color.rgb = color

    run_end = paragraph.add_run()
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run_end._r.append(fld_end)


def set_cell_shading(cell, fill_hex: str):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    tcPr.append(shd)


def set_cell_margins(cell, top=55, bottom=55, left=95, right=95):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = parse_xml(
        f'<w:tcMar {nsdecls("w")}>'
        f'<w:top w:w="{top}" w:type="dxa"/>'
        f'<w:bottom w:w="{bottom}" w:type="dxa"/>'
        f'<w:left w:w="{left}" w:type="dxa"/>'
        f'<w:right w:w="{right}" w:type="dxa"/>'
        f"</w:tcMar>"
    )
    tcPr.append(tcMar)


def set_table_borders(table, border_hex=BORDER_HEX, no_borders=False):
    tblPr = table._tbl.tblPr
    val = "none" if no_borders else "single"
    sz = "0" if no_borders else "4"
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="{val}" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:bottom w:val="{val}" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:left w:val="none" w:sz="0" w:space="0" w:color="{border_hex}"/>'
        f'<w:right w:val="none" w:sz="0" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideH w:val="{val}" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideV w:val="{val}" w:sz="{sz}" w:space="0" w:color="{border_hex}"/>'
        f"</w:tblBorders>"
    )
    tblPr.append(borders)


def prevent_row_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def add_p_border_bottom(paragraph, color_hex=TEAL_HEX, sz="8"):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'<w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color_hex}"/>'
        f"</w:pBdr>"
    )
    pPr.append(pBdr)


def configure_styles(doc: Document):
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12)
    normal.font.color.rgb = INK_RGB
    pf = normal.paragraph_format
    pf.line_spacing = 1.15
    pf.space_before = Pt(0)
    pf.space_after = Pt(3)
    pf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    for lvl, sz, color, before, after, al in [
        ("Heading 1", 16, INK_RGB, 2, 8, WD_ALIGN_PARAGRAPH.CENTER),
        ("Heading 2", 14, TEAL_RGB, 7, 3, WD_ALIGN_PARAGRAPH.LEFT),
        ("Heading 3", 12, INK_RGB, 4, 2, WD_ALIGN_PARAGRAPH.LEFT),
    ]:
        st = doc.styles[lvl]
        st.font.name = "Times New Roman"
        st.font.size = Pt(sz)
        st.font.bold = True
        st.font.color.rgb = color
        spf = st.paragraph_format
        spf.keep_with_next = True
        spf.space_before = Pt(before)
        spf.space_after = Pt(after)
        spf.alignment = al

    for cname in ("FigureCaption", "TableCaption"):
        st = doc.styles.add_style(cname, docx.enum.style.WD_STYLE_TYPE.PARAGRAPH)
        st.base_style = doc.styles["Normal"]
        st.font.name = "Times New Roman"
        st.font.size = Pt(10)
        st.font.bold = False
        st.font.italic = True
        st.font.color.rgb = INK_RGB
        st.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
        st.paragraph_format.space_before = Pt(1.5)
        st.paragraph_format.space_after = Pt(2.5)
        st.paragraph_format.line_spacing = 1.02

    for toc_style_name in ("TOC 1", "TOC 2", "TOC 3", "Table of Figures"):
        try:
            tst = doc.styles[toc_style_name]
        except KeyError:
            tst = doc.styles.add_style(toc_style_name, docx.enum.style.WD_STYLE_TYPE.PARAGRAPH)
        tst.font.name = "Times New Roman"
        tst.font.size = Pt(9.5 if toc_style_name != "TOC 1" else 10.0)
        tst.font.bold = toc_style_name == "TOC 1"
        tst.paragraph_format.line_spacing = 1.02
        tst.paragraph_format.space_before = Pt(0)
        tst.paragraph_format.space_after = Pt(1.0)

    if "List Bullet" in doc.styles:
        lb = doc.styles["List Bullet"]
        lb.font.name = "Times New Roman"
        lb.font.size = Pt(12)
        lb.font.color.rgb = INK_RGB
        lb.paragraph_format.line_spacing = 1.15
        lb.paragraph_format.space_after = Pt(2)
        lb.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY


def apply_a4_margins(section):
    section.orientation = WD_ORIENT.PORTRAIT
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.left_margin = Cm(3.0)
    section.right_margin = Cm(2.5)
    section.top_margin = Cm(2.5)
    section.bottom_margin = Cm(2.5)
    section.header_distance = Cm(1.2)
    section.footer_distance = Cm(1.2)


def set_section_page_num(section, fmt="lowerRoman", start=None):
    sectPr = section._sectPr
    for old in sectPr.findall(qn("w:pgNumType")):
        sectPr.remove(old)
    attrs = f' w:fmt="{fmt}"'
    if start is not None:
        attrs += f' w:start="{start}"'
    pgNum = parse_xml(f'<w:pgNumType {nsdecls("w")}{attrs}/>')
    sectPr.append(pgNum)


def configure_header_footer(section, cfg, facts, is_front=False):
    section.different_first_page_header_footer = is_front
    if not is_front:
        section.header.is_linked_to_previous = False
        section.footer.is_linked_to_previous = False
    hp = section.header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hp.paragraph_format.space_after = Pt(2)
    hrun = hp.add_run(cfg["shortTitle"])
    hrun.font.name = "Times New Roman"
    hrun.font.size = Pt(9)
    hrun.font.color.rgb = MUTED_RGB
    add_p_border_bottom(hp, BORDER_HEX, sz="4")

    fp = section.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fp.paragraph_format.space_before = Pt(2)
    r_p = fp.add_run("Page ")
    r_p.font.name = "Times New Roman"
    r_p.font.size = Pt(9)
    r_p.font.color.rgb = MUTED_RGB
    add_field(fp, "PAGE", "i" if is_front else "1", font_pt=9, color=MUTED_RGB)
    r_col = fp.add_run(f"   |   {cfg['collegeName']}")
    r_col.font.name = "Times New Roman"
    r_col.font.size = Pt(8.5)
    r_col.font.color.rgb = MUTED_RGB


def build_computed_cfg(cfg: dict) -> dict:
    computed = dict(cfg)
    members = cfg.get("teamMembers", [])
    parts_full_prn = []
    parts_short = []
    for idx, m in enumerate(members):
        computed[f"fullName{idx}"] = m["fullName"]
        computed[f"shortName{idx}"] = m["shortName"]
        computed[f"prn{idx}"] = m["prn"]
        computed[f"role{idx}"] = m["role"]
        parts_full_prn.append(f"**{m['fullName']}** (PRN: `{m['prn']}`)")
        parts_short.append(f"**{m['shortName']}**")

    def join_oxford(items):
        if len(items) <= 1:
            return "".join(items)
        if len(items) == 2:
            return f"{items[0]} and {items[1]}"
        return ", ".join(items[:-1]) + f", and {items[-1]}"

    computed["teamFullWithPrn"] = join_oxford(parts_full_prn)
    computed["teamShortList"] = join_oxford(parts_short)
    return computed


def substitute_config(text: str, cfg: dict) -> str:
    computed = build_computed_cfg(cfg)

    def repl(m):
        key = m.group(1)
        return str(computed.get(key, m.group(0)))

    return re.sub(r"\[CFG:(\w+)\]", repl, text)


def add_inline_formatted(paragraph, text: str, base_pt=12, base_color=INK_RGB, base_bold=False):
    # Parse **bold**, *italic*, `code` inline runs cleanly
    pattern = re.compile(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)")
    pos = 0
    for m in pattern.finditer(text):
        if m.start() > pos:
            r = paragraph.add_run(text[pos : m.start()])
            r.font.name = "Times New Roman"
            r.font.size = Pt(base_pt)
            r.font.color.rgb = base_color
            r.bold = base_bold
        tok = m.group(0)
        if tok.startswith("**"):
            inner = tok[2:-2]
            if "`" in inner or "*" in inner:
                add_inline_formatted(paragraph, inner, base_pt=base_pt, base_color=base_color, base_bold=True)
            else:
                r = paragraph.add_run(inner)
                r.font.name = "Times New Roman"
                r.font.size = Pt(base_pt)
                r.font.color.rgb = base_color
                r.bold = True
        elif tok.startswith("*"):
            r = paragraph.add_run(tok[1:-1])
            r.font.name = "Times New Roman"
            r.font.size = Pt(base_pt)
            r.font.color.rgb = base_color
            r.italic = True
            r.bold = base_bold
        elif tok.startswith("`"):
            r = paragraph.add_run(tok[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(max(9, base_pt - 2))
            r.font.color.rgb = TEAL_RGB
            r.bold = base_bold
        pos = m.end()
    if pos < len(text):
        r = paragraph.add_run(text[pos:])
        r.font.name = "Times New Roman"
        r.font.size = Pt(base_pt)
        r.font.color.rgb = base_color
        r.bold = base_bold


def build_title_page(doc: Document, cfg: dict, facts: dict):
    logo_path = REPORT_DIR / "build" / "logo.png"
    if logo_path.exists():
        pl = doc.add_paragraph()
        pl.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pl.paragraph_format.space_before = Pt(6)
        pl.paragraph_format.space_after = Pt(6)
        pl.add_run().add_picture(str(logo_path), width=Cm(1.8), height=Cm(1.8))

    p0 = doc.add_paragraph()
    p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p0.paragraph_format.space_before = Pt(4)
    p0.paragraph_format.space_after = Pt(6)
    r = p0.add_run("A FINAL YEAR PROJECT REPORT ON")
    r.font.size = Pt(12)
    r.bold = True
    r.font.color.rgb = MUTED_RGB

    pt = doc.add_paragraph()
    pt.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pt.paragraph_format.space_before = Pt(6)
    pt.paragraph_format.space_after = Pt(10)
    rt = pt.add_run(cfg["projectTitle"])
    rt.font.size = Pt(18.5)
    rt.bold = True
    rt.font.color.rgb = TEAL_RGB

    psub = doc.add_paragraph()
    psub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    psub.paragraph_format.space_after = Pt(6)
    rsub = psub.add_run(
        "A project report submitted in partial fulfilment of the requirements for the degree of"
    )
    rsub.font.size = Pt(11.5)
    rsub.italic = True

    pdeg = doc.add_paragraph()
    pdeg.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pdeg.paragraph_format.space_after = Pt(3)
    rdeg = pdeg.add_run(cfg["degree"])
    rdeg.font.size = Pt(12)
    rdeg.bold = True

    pdept = doc.add_paragraph()
    pdept.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pdept.paragraph_format.space_after = Pt(3)
    rdept = pdept.add_run(cfg["department"])
    rdept.font.size = Pt(11.5)
    rdept.bold = True

    puniv = doc.add_paragraph()
    puniv.alignment = WD_ALIGN_PARAGRAPH.CENTER
    puniv.paragraph_format.space_after = Pt(12)
    runiv = puniv.add_run(f"Affiliated to {cfg['university']}")
    runiv.font.size = Pt(11.5)
    runiv.italic = True

    pb = doc.add_paragraph()
    pb.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pb.paragraph_format.space_after = Pt(4)
    rb = pb.add_run("SUBMITTED BY")
    rb.font.size = Pt(11)
    rb.bold = True
    rb.font.color.rgb = TEAL_RGB

    add_styled_table(
        doc,
        ["Sr.", "Student Name", "PRN", "Project Role"],
        [
            [str(i + 1), m["fullName"], m["prn"], m["role"]]
            for i, m in enumerate(cfg["teamMembers"])
        ],
        col_widths_cm=[0.9, 6.2, 3.6, 4.5],
        align_center_cols={0, 2},
    )

    pg = doc.add_paragraph()
    pg.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pg.paragraph_format.space_before = Pt(8)
    pg.paragraph_format.space_after = Pt(10)
    rg1 = pg.add_run("UNDER THE GUIDANCE OF\n")
    rg1.font.size = Pt(10.5)
    rg1.bold = True
    rg1.font.color.rgb = MUTED_RGB
    rg2 = pg.add_run(f"{cfg['guideName']} (Project Guide)\n")
    rg2.font.size = Pt(12)
    rg2.bold = True
    rg2.font.color.rgb = INK_RGB
    rg3 = pg.add_run(f"Principal: {cfg['principalName']}")
    rg3.font.size = Pt(11)
    rg3.font.color.rgb = INK_RGB

    pcol = doc.add_paragraph()
    pcol.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pcol.paragraph_format.space_before = Pt(8)
    pcol.paragraph_format.space_after = Pt(4)
    rcol = pcol.add_run(cfg["collegeName"].upper())
    rcol.font.size = Pt(13)
    rcol.bold = True
    rcol.font.color.rgb = TEAL_RGB

    pyr = doc.add_paragraph()
    pyr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    ryr = pyr.add_run(
        f"Academic Year: {cfg['academicYear']}   |   Submission: {cfg['submissionDate']}\n"
        f"Verified Repository Snapshot: branch {facts['git']['branch']} ({facts['git']['latestAppCommit']})"
    )
    ryr.font.size = Pt(9.5)
    ryr.font.color.rgb = MUTED_RGB


def add_styled_table(doc: Document, headers: list, rows: list, col_widths_cm=None, align_center_cols=None):
    align_center_cols = align_center_cols or set()
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)

    total_w = 15.2  # 21.0 - 3.0 - 2.5 = 15.5cm printable width
    if not col_widths_cm:
        # Proportional widths weighing average length and longest unbroken token
        col_scores = []
        for ci, h in enumerate(headers):
            vals = [str(h)] + [str(r[ci]) for r in rows[:25] if ci < len(r)]
            avg_l = sum(min(60, len(v)) for v in vals) / max(1, len(vals))
            max_tok = max((len(t) for v in vals for t in v.split()), default=6)
            min_prn_score = 22 if str(h).strip().upper() == "PRN" else 6
            col_scores.append(max(min_prn_score, avg_l, min(36, max_tok * 1.35)))
        s = sum(col_scores)
        col_widths_cm = [max(1.4, round(total_w * sc / s, 2)) for sc in col_scores]
        diff = total_w - sum(col_widths_cm)
        col_widths_cm[-1] = round(col_widths_cm[-1] + diff, 2)

    hdr_row = table.rows[0]
    repeat_header_row(hdr_row)
    prevent_row_split(hdr_row)
    for ci, h in enumerate(headers):
        cell = hdr_row.cells[ci]
        cell.width = Cm(col_widths_cm[ci])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, TEAL_HEX)
        set_cell_margins(cell, top=34, bottom=34, left=65, right=65)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER if ci in align_center_cols else WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.02
        run = p.add_run(str(h))
        run.font.name = "Times New Roman"
        run.font.size = Pt(8.8)
        run.font.bold = True
        run.font.color.rgb = RGBColor(255, 255, 255)

    for ri, r in enumerate(rows):
        row = table.rows[ri + 1]
        prevent_row_split(row)
        bg = ZEBRA_HEX if ri % 2 == 1 else "FFFFFF"
        for ci, val in enumerate(r):
            cell = row.cells[ci]
            cell.width = Cm(col_widths_cm[ci])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            if bg != "FFFFFF":
                set_cell_shading(cell, bg)
            set_cell_margins(cell, top=18, bottom=18, left=65, right=65)
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if ci in align_center_cols else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.02
            text = str(val)
            is_code = (
                " " not in text
                and len(text) < 34
                and ("_" in text or text.startswith("/") or (text.isupper() and len(text) <= 20))
            )
            run = p.add_run(text)
            run.font.name = "Consolas" if is_code else "Times New Roman"
            run.font.size = Pt((7.1 if len(text) >= 18 else 7.7) if is_code else 8.2)
            run.font.color.rgb = INK_RGB

    pass


def add_signatures_block(doc: Document, cfg: dict, mode="cert"):
    if mode == "cert":
        rows = [
            [
                f"Project Guide\n{cfg['guideName']}\n\n______________________\nSignature & Date",
                f"Head of Department\n{cfg['hodName']}\n\n______________________\nSignature & Date",
            ],
            [
                f"Principal\n{cfg['principalName']}\n\n______________________\nSignature & Date",
                "External Examiner\n[University Examiner]\n\n______________________\nSignature & Date",
            ],
        ]
        t = doc.add_table(rows=2, cols=2)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        set_table_borders(t, no_borders=True)
        for ri, rdata in enumerate(rows):
            prevent_row_split(t.rows[ri])
            for ci, txt in enumerate(rdata):
                c = t.rows[ri].cells[ci]
                c.width = Cm(7.6)
                set_cell_margins(c, top=100, bottom=55, left=80, right=80)
                p = c.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_before = Pt(2)
                p.paragraph_format.space_after = Pt(2)
                run = p.add_run(txt)
                run.font.name = "Times New Roman"
                run.font.size = Pt(10.5)
    else:
        rows = [
            [
                f"{m['fullName']}\nPRN: {m['prn']}\n\n_______________________\nSignature"
                for m in cfg["teamMembers"][:2]
            ],
            [
                f"{m['fullName']}\nPRN: {m['prn']}\n\n_______________________\nSignature"
                for m in cfg["teamMembers"][2:4]
            ],
        ]
        t = doc.add_table(rows=2, cols=2)
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        set_table_borders(t, no_borders=True)
        for ri, rdata in enumerate(rows):
            prevent_row_split(t.rows[ri])
            for ci, txt in enumerate(rdata):
                c = t.rows[ri].cells[ci]
                c.width = Cm(7.6)
                set_cell_margins(c, top=125, bottom=60, left=60, right=60)
                p = c.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                run = p.add_run(txt)
                run.font.name = "Times New Roman"
                run.font.size = Pt(10.0)


def add_code_box(doc: Document, lines: list):
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    prevent_row_split(t.rows[0])
    cell = t.rows[0].cells[0]
    cell.width = Cm(15.2)
    set_cell_shading(cell, CODE_BG_HEX)
    set_cell_margins(cell, top=80, bottom=80, left=140, right=100)
    tcPr = cell._tc.get_or_add_tcPr()
    borders = parse_xml(
        f'<w:tcBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="4" w:color="{BORDER_HEX}"/>'
        f'<w:bottom w:val="single" w:sz="4" w:color="{BORDER_HEX}"/>'
        f'<w:right w:val="single" w:sz="4" w:color="{BORDER_HEX}"/>'
        f'<w:left w:val="single" w:sz="18" w:color="{TEAL_HEX}"/>'
        f"</w:tcBorders>"
    )
    tcPr.append(borders)
    p = cell.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.05
    run = p.add_run("\n".join(lines))
    run.font.name = "Consolas"
    run.font.size = Pt(8.8)
    run.font.color.rgb = INK_RGB
    pass


def add_fitted_image(paragraph, img_path: Path, max_w_cm: float, max_h_cm: float):
    with Image.open(img_path) as im:
        w_px, h_px = im.size
    aspect = h_px / max(1, w_px)
    w_cm = max_w_cm
    h_cm = w_cm * aspect
    if h_cm > max_h_cm:
        h_cm = max_h_cm
        w_cm = h_cm / max(0.05, aspect)
    run = paragraph.add_run()
    run.add_picture(str(img_path), width=Cm(round(w_cm, 2)), height=Cm(round(h_cm, 2)))


def insert_figure(doc: Document, src: str, num: str, caption: str, width_cm: float = 14.5):
    img_path = REPORT_DIR / src
    if not img_path.exists():
        raise FileNotFoundError(f"Missing figure asset: {img_path}")
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(1)
    with Image.open(img_path) as im:
        w_px, h_px = im.size
    max_h = 5.5 if (h_px / max(1, w_px)) > 1.15 else 4.9
    add_fitted_image(p, img_path, max_w_cm=min(13.0, width_cm), max_h_cm=max_h)

    cp = doc.add_paragraph(style="FigureCaption")
    cp.add_run(f"Figure {num}: {caption}")


def insert_figure_pair(doc: Document, src1: str, src2: str, num: str, caption: str):
    p1 = REPORT_DIR / src1
    p2 = REPORT_DIR / src2
    if not p1.exists() or not p2.exists():
        raise FileNotFoundError(f"Missing paired image asset: {p1} or {p2}")

    t = doc.add_table(rows=1, cols=2)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    set_table_borders(t, no_borders=True)
    prevent_row_split(t.rows[0])

    for ci, imgp in enumerate((p1, p2)):
        cell = t.rows[0].cells[ci]
        cell.width = Cm(7.55)
        set_cell_margins(cell, top=15, bottom=10, left=35, right=35)
        p = cell.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        add_fitted_image(p, imgp, max_w_cm=5.95, max_h_cm=3.35)

    # Keep table attached cleanly to caption below
    for row in t.rows:
        for cell in row.cells:
            for p in cell.paragraphs:
                p.paragraph_format.keep_with_next = True

    cp = doc.add_paragraph(style="FigureCaption")
    cp.add_run(f"Figure {num}: {caption}")


def parse_attr(tag_text: str, key: str, default=None):
    m = re.search(rf'{key}="([^"]*)"', tag_text)
    return m.group(1) if m else default


def render_markdown_file(doc: Document, md_path: Path, cfg: dict, facts: dict, is_chapter_file=False):
    lines = md_path.read_text(encoding="utf-8").splitlines()
    i = 0
    first_h1_seen = False

    while i < len(lines):
        raw = substitute_config(lines[i], cfg)
        stripped = raw.strip()

        if not stripped:
            i += 1
            continue

        if stripped == "[PAGE_BREAK]":
            doc.add_page_break()
            i += 1
            continue

        if stripped == "[SECTION_ARABIC]":
            new_sec = doc.add_section(WD_SECTION.NEW_PAGE)
            apply_a4_margins(new_sec)
            set_section_page_num(new_sec, fmt="decimal", start=1)
            configure_header_footer(new_sec, cfg, facts, is_front=False)
            i += 1
            continue

        if stripped == "[TITLE_PAGE]":
            build_title_page(doc, cfg, facts)
            i += 1
            continue

        if stripped == "[TEAM_TABLE]":
            add_styled_table(
                doc,
                ["Sr.", "Student Name", "PRN", "Project Role"],
                [
                    [str(idx + 1), m["fullName"], m["prn"], m["role"]]
                    for idx, m in enumerate(cfg["teamMembers"])
                ],
                col_widths_cm=[0.9, 6.2, 3.6, 4.5],
                align_center_cols={0, 2},
            )
            i += 1
            continue

        if stripped == "[SIGNATURES_CERT]":
            add_signatures_block(doc, cfg, mode="cert")
            i += 1
            continue

        if stripped == "[SIGNATURES_DECL]":
            add_signatures_block(doc, cfg, mode="decl")
            i += 1
            continue

        if stripped == "[ACK_SIGNATURES]":
            p_ack = doc.add_paragraph()
            p_ack.alignment = WD_ALIGN_PARAGRAPH.RIGHT
            p_ack.paragraph_format.space_before = Pt(6)
            p_ack.paragraph_format.space_after = Pt(2)
            p_ack.paragraph_format.line_spacing = 1.15
            r_intro = p_ack.add_run("With sincere thanks,\n")
            r_intro.font.name = "Times New Roman"
            r_intro.font.size = Pt(11.5)
            r_intro.italic = True
            for idx_m, m in enumerate(cfg["teamMembers"]):
                suffix = "\n" if idx_m < len(cfg["teamMembers"]) - 1 else ""
                rm = p_ack.add_run(f"{m['fullName']}{suffix}")
                rm.font.name = "Times New Roman"
                rm.font.size = Pt(11.5)
                rm.bold = True
            i += 1
            continue

        if stripped == "[ABBREV_TABLE]":
            mid = (len(ABBREVIATIONS) + 1) // 2
            rows = []
            for r in range(mid):
                a1, d1 = ABBREVIATIONS[r]
                if r + mid < len(ABBREVIATIONS):
                    a2, d2 = ABBREVIATIONS[r + mid]
                else:
                    a2, d2 = "", ""
                rows.append([a1, d1, a2, d2])
            add_styled_table(
                doc,
                ["Acronym", "Full Form", "Acronym", "Full Form"],
                rows,
                col_widths_cm=[2.3, 5.3, 2.3, 5.3],
            )
            i += 1
            continue

        if stripped in ("[TOC]", "[LOF]", "[LOT]"):
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            instr = (
                'TOC \\o "1-3" \\h \\z \\u'
                if stripped == "[TOC]"
                else 'TOC \\h \\z \\t "FigureCaption,1"'
                if stripped == "[LOF]"
                else 'TOC \\h \\z \\t "TableCaption,1"'
            )
            add_field(p, instr, "Right-click or press F9 in Word to update index.", font_pt=11, color=MUTED_RGB)
            i += 1
            continue

        if stripped.startswith("[TABLE "):
            src = parse_attr(stripped, "src")
            num = parse_attr(stripped, "num")
            caption = parse_attr(stripped, "caption")
            csv_path = REPORT_DIR / src
            with csv_path.open("r", encoding="utf-8", newline="") as f:
                data = list(csv.reader(f))
            headers, body = data[0], data[1:]
            cp = doc.add_paragraph(style="TableCaption")
            cp.paragraph_format.keep_with_next = True
            cp.add_run(f"Table {num}: {caption}")
            add_styled_table(doc, headers, body)
            i += 1
            continue

        if stripped.startswith("[FIG "):
            src = parse_attr(stripped, "src")
            num = parse_attr(stripped, "num")
            caption = parse_attr(stripped, "caption")
            width = float(parse_attr(stripped, "width", "14.5"))
            insert_figure(doc, src, num, caption, width_cm=width)
            i += 1
            continue

        if stripped.startswith("[FIG_PAIR "):
            src1 = parse_attr(stripped, "src1")
            src2 = parse_attr(stripped, "src2")
            num = parse_attr(stripped, "num")
            caption = parse_attr(stripped, "caption")
            insert_figure_pair(doc, src1, src2, num, caption)
            i += 1
            continue

        if stripped.startswith("```"):
            code_lines = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i].rstrip())
                i += 1
            add_code_box(doc, code_lines)
            i += 1
            continue

        if stripped.startswith("# "):
            title = stripped[2:].strip().upper()
            h = doc.add_heading(title, level=1)
            if is_chapter_file:
                h.paragraph_format.page_break_before = True
            add_p_border_bottom(h, TEAL_HEX, sz="8")
            i += 1
            continue

        if stripped.startswith("## "):
            doc.add_heading(stripped[3:].strip(), level=2)
            i += 1
            continue

        if stripped.startswith("### "):
            doc.add_heading(stripped[4:].strip(), level=3)
            i += 1
            continue

        if stripped.startswith("- ") or re.match(r"^\d+\.\s+", stripped):
            text = re.sub(r"^(-\s+|\d+\.\s+)", "", stripped)
            if stripped.startswith("- "):
                p = doc.add_paragraph(style="List Bullet")
            else:
                p = doc.add_paragraph()
                num_prefix = re.match(r"^(\d+\.\s+)", stripped).group(1)
                r0 = p.add_run(num_prefix)
                r0.font.name = "Times New Roman"
                r0.font.size = Pt(12)
                r0.bold = True
            add_inline_formatted(p, text)
            i += 1
            continue

        # Multi-line paragraph accumulation
        para_lines = [stripped]
        i += 1
        while i < len(lines):
            nxt = substitute_config(lines[i], cfg).strip()
            if (
                not nxt
                or nxt.startswith("#")
                or nxt.startswith("[")
                or nxt.startswith("```")
                or nxt.startswith("- ")
                or re.match(r"^\d+\.\s+", nxt)
            ):
                break
            para_lines.append(nxt)
            i += 1
        p = doc.add_paragraph()
        add_inline_formatted(p, " ".join(para_lines))


def main():
    cfg = load_json(CONFIG_PATH)
    facts = load_json(FACTS_PATH)

    doc = Document()
    configure_styles(doc)

    # Set updateFields so Word prompts/updates fields automatically on open
    settings = doc.settings.element
    if settings.find(qn("w:updateFields")) is None:
        uf = OxmlElement("w:updateFields")
        uf.set(qn("w:val"), "true")
        settings.append(uf)

    sec0 = doc.sections[0]
    apply_a4_margins(sec0)
    set_section_page_num(sec0, fmt="lowerRoman", start=1)
    configure_header_footer(sec0, cfg, facts, is_front=True)

    render_markdown_file(doc, CONTENT_DIR / "front-matter.md", cfg, facts, is_chapter_file=False)

    chapter_files = [
        "chapter-01.md",
        "chapter-02.md",
        "chapter-03.md",
        "chapter-04.md",
        "chapter-05.md",
        "chapter-06.md",
        "chapter-07.md",
        "chapter-08.md",
        "chapter-09.md",
    ]
    for cf in chapter_files:
        render_markdown_file(doc, CONTENT_DIR / cf, cfg, facts, is_chapter_file=True)

    doc.save(str(OUT_DOCX))
    print(f"Built DOCX cleanly -> {OUT_DOCX}")


if __name__ == "__main__":
    main()
