"""Build polished assignment PDFs from the verified source materials."""

from __future__ import annotations

import html
import json
import os
import re
import sys
import tempfile
from pathlib import Path

PDF_LIBS = Path(tempfile.gettempdir()) / "datepe_pdf_libs"
if PDF_LIBS.exists():
    sys.path.insert(0, str(PDF_LIBS))

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Flowable,
    Frame,
    KeepTogether,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parent.parent
SUBMISSION = ROOT / "submission"
OUT = ROOT / "final-submission"
OUT.mkdir(parents=True, exist_ok=True)

INK = colors.HexColor("#20352D")
GREEN = colors.HexColor("#2F6B53")
MID_GREEN = colors.HexColor("#5B806D")
MINT = colors.HexColor("#EDF4EF")
CREAM = colors.HexColor("#FBFAF6")
TEXT = colors.HexColor("#33443C")
MUTED = colors.HexColor("#6C7A73")
BORDER = colors.HexColor("#DCE5DF")
SOFT_GOLD = colors.HexColor("#F5F0DF")

TITLE = "DatePe \u2013 Profile Photo Analyzer"
DEVELOPER = "Deepak Patel"


def register_fonts() -> tuple[str, str]:
    font_dir = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"
    regular = font_dir / "arial.ttf"
    bold = font_dir / "arialbd.ttf"
    if regular.exists() and bold.exists():
        pdfmetrics.registerFont(TTFont("DatePeSans", str(regular)))
        pdfmetrics.registerFont(TTFont("DatePeSans-Bold", str(bold)))
        pdfmetrics.registerFontFamily("DatePeSans", normal="DatePeSans", bold="DatePeSans-Bold")
        return "DatePeSans", "DatePeSans-Bold"
    return "Helvetica", "Helvetica-Bold"


FONT, FONT_BOLD = register_fonts()


class NumberedCanvas:
    """Canvas factory that adds accurate page counts after all pages are built."""

    def __new__(cls, *args, **kwargs):
        from reportlab.pdfgen.canvas import Canvas

        class _Canvas(Canvas):
            def __init__(self, *canvas_args, **canvas_kwargs):
                Canvas.__init__(self, *canvas_args, **canvas_kwargs)
                self._saved_page_states = []

            def showPage(self):
                self._saved_page_states.append(dict(self.__dict__))
                self._startPage()

            def save(self):
                total = len(self._saved_page_states)
                for state in self._saved_page_states:
                    self.__dict__.update(state)
                    draw_page_footer(self, self._pageNumber, total)
                    Canvas.showPage(self)
                Canvas.save(self)

        return _Canvas(*args, **kwargs)


def draw_page_footer(canvas, page_num: int, page_total: int):
    width, _height = canvas._pagesize
    left_margin = 48
    right_edge = width - 48
    canvas.saveState()
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.6)
    canvas.line(left_margin, 38, right_edge, 38)
    canvas.setFont(FONT, 7.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(left_margin, 25, f"{DEVELOPER}  |  DatePe - Profile Photo Analyzer")
    canvas.drawRightString(right_edge, 25, f"Page {page_num} of {page_total}")
    canvas.restoreState()


def on_page(canvas, doc):
    width, height = doc.pagesize
    canvas.saveState()
    canvas.setFillColor(GREEN)
    canvas.rect(0, height - 5, width, 5, fill=1, stroke=0)
    canvas.restoreState()


class PDFDoc(BaseDocTemplate):
    def __init__(self, filename: Path, title: str, page_size=letter, margins=(48, 48, 54, 49)):
        left, right, top, bottom = margins
        super().__init__(
            str(filename),
            pagesize=page_size,
            leftMargin=left,
            rightMargin=right,
            topMargin=top,
            bottomMargin=bottom,
            title=title,
            author=DEVELOPER,
            subject="DatePe Profile Photo Analyzer assignment material",
            creator="DatePe assignment PDF builder",
        )
        frame = Frame(left, bottom, page_size[0] - left - right, page_size[1] - top - bottom, id="main")
        self.addPageTemplates([PageTemplate(id="main", frames=[frame], onPage=on_page)])


def make_styles():
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="DocTitle", fontName=FONT_BOLD, fontSize=20, leading=24,
        textColor=INK, spaceAfter=3, keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="DocSubtitle", fontName=FONT_BOLD, fontSize=8, leading=10,
        textColor=GREEN, tracking=1.1, spaceAfter=6, keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="Byline", fontName=FONT, fontSize=8.5, leading=11,
        textColor=MUTED, spaceAfter=12,
    ))
    styles.add(ParagraphStyle(
        name="SectionTitle", fontName=FONT_BOLD, fontSize=12.4, leading=15,
        textColor=GREEN, spaceBefore=8, spaceAfter=4, keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="SubsectionTitle", fontName=FONT_BOLD, fontSize=9.5, leading=12,
        textColor=INK, spaceBefore=5, spaceAfter=2.5, keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="BodyTextCustom", fontName=FONT, fontSize=8.7, leading=11.25,
        textColor=TEXT, spaceAfter=5.0,
    ))
    styles.add(ParagraphStyle(
        name="SmallText", fontName=FONT, fontSize=7.6, leading=9.6,
        textColor=MUTED, spaceAfter=3,
    ))
    styles.add(ParagraphStyle(
        name="BulletText", fontName=FONT, fontSize=8.5, leading=10.8,
        textColor=TEXT, leftIndent=11, firstLineIndent=-7, bulletIndent=0,
        spaceAfter=2.6,
    ))
    styles.add(ParagraphStyle(
        name="TableHeader", fontName=FONT_BOLD, fontSize=7.3, leading=9,
        textColor=colors.white,
    ))
    styles.add(ParagraphStyle(
        name="TableCell", fontName=FONT, fontSize=7.1, leading=9.1,
        textColor=TEXT,
    ))
    styles.add(ParagraphStyle(
        name="TableCellBold", fontName=FONT_BOLD, fontSize=7.1, leading=9.1,
        textColor=INK,
    ))
    styles.add(ParagraphStyle(
        name="TableNum", fontName=FONT, fontSize=7.3, leading=9,
        textColor=TEXT, alignment=TA_RIGHT,
    ))
    styles.add(ParagraphStyle(
        name="Score", fontName=FONT_BOLD, fontSize=34, leading=36,
        textColor=GREEN, alignment=TA_CENTER,
    ))
    styles.add(ParagraphStyle(
        name="Verdict", fontName=FONT_BOLD, fontSize=12, leading=15,
        textColor=INK,
    ))
    styles.add(ParagraphStyle(
        name="CardLabel", fontName=FONT_BOLD, fontSize=7.2, leading=9,
        textColor=MID_GREEN, tracking=0.6,
    ))
    styles.add(ParagraphStyle(
        name="CardBody", fontName=FONT, fontSize=8.1, leading=10.2,
        textColor=TEXT,
    ))
    styles.add(ParagraphStyle(
        name="Formula", fontName=FONT_BOLD, fontSize=8, leading=11,
        textColor=INK, alignment=TA_CENTER,
    ))
    return styles


STYLES = make_styles()

CATEGORY_LABELS = {
    "faceVisibility": "Face visibility",
    "lighting": "Lighting",
    "expression": "Expression",
    "framing": "Framing",
    "background": "Background",
    "resolution": "Resolution",
}


def P(text: str, style="BodyTextCustom"):
    return Paragraph(text, STYLES[style])


def safe(value) -> str:
    return html.escape(str(value), quote=False)


def add_header(story, label: str):
    story.append(P(safe(TITLE), "DocTitle"))
    story.append(P(safe(label.upper()), "DocSubtitle"))
    story.append(P(f"Prepared by <b>{DEVELOPER}</b>  |  Assignment submission  |  December 17, 2026", "Byline"))


def score_sample_report():
    data = json.loads((SUBMISSION / "sample-report-data.json").read_text(encoding="utf-8"))
    result = data["singlePhotoResult"]
    categories = result["categories"]
    story: list[Flowable] = []
    add_header(story, "Verified sample analysis report")

    story.append(P("RESULT AT A GLANCE", "SectionTitle"))
    score_meta = Table([
        [P(safe(result["verdict"]), "Verdict")],
        [P("Generated fictional adult portrait", "CardBody")],
        [P(f"{data['dimensions']['width']} x {data['dimensions']['height']} pixels", "CardBody")],
        [P(f"Model: {safe(data['model'])}", "CardBody")],
    ], colWidths=[340])
    score_meta.setStyle(TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 1),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1),
    ]))
    score_card = Table([
        [P(f"{result['score']:.1f}<font size='14'> / 10</font>", "Score"), score_meta],
    ], colWidths=[142, 340])
    score_card.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), MINT),
        ("BOX", (0, 0), (-1, -1), 0.7, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("ALIGN", (0, 0), (0, 0), "CENTER"),
        ("LEFTPADDING", (0, 0), (-1, -1), 13),
        ("RIGHTPADDING", (0, 0), (-1, -1), 13),
        ("TOPPADDING", (0, 0), (-1, -1), 11),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 11),
    ]))
    story.extend([score_card, Spacer(1, 6)])
    story.append(P(
        "This result is an actual structured Gemini response from a live image request. The photo was generated for testing; it is not a real user's image. The original image is not included in this report.",
        "SmallText",
    ))

    story.append(P("CATEGORY BREAKDOWN", "SectionTitle"))
    header = [P(text, "TableHeader") for text in ["Category", "Rating", "Weight", "Points", "Observation"]]
    rows = [header]
    for key in ["faceVisibility", "lighting", "expression", "framing", "background", "resolution"]:
        item = categories[key]
        rating = f"{item['score']:.1f}"
        weight = f"{item['weight'] * 100:.0f}%"
        points = f"{item['weightedPoints']:.2f}"
        obs = item["observation"].replace("Ã—", "x")
        if key == "resolution":
            obs = f"Sharp detail with no visible pixelation. Actual decoded dimensions: {data['dimensions']['width']} x {data['dimensions']['height']} pixels."
        rows.append([
            P(safe(CATEGORY_LABELS[key]), "TableCellBold"),
            P(rating, "TableNum"),
            P(weight, "TableNum"),
            P(points, "TableNum"),
            P(safe(obs), "TableCell"),
        ])
    rows.append([
        P("TOTAL", "TableCellBold"), P("", "TableNum"), P("100%", "TableNum"),
        P(f"{result['score']:.2f}", "TableCellBold"), P("Rounded final score: 9.4 / 10", "TableCellBold"),
    ])
    category_table = Table(rows, colWidths=[83, 43, 43, 47, 266], repeatRows=1, hAlign="LEFT")
    category_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), GREEN),
        ("BACKGROUND", (0, -1), (-1, -1), MINT),
        ("ROWBACKGROUNDS", (0, 1), (-1, -2), [colors.white, CREAM]),
        ("GRID", (0, 0), (-1, -1), 0.35, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("ALIGN", (1, 1), (3, -1), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.extend([category_table, Spacer(1, 8)])
    story.append(P("HOW THE SCORE IS CALCULATED", "SectionTitle"))
    story.append(P(
        "Face visibility 25%, lighting 20%, expression 20%, framing 15%, background 10%, and resolution 10%. The Express server applies these weights in JavaScript; Gemini does not set the total. Resolution is derived from decoded pixel dimensions. The total is rounded to one decimal place.",
        "BodyTextCustom",
    ))
    story.append(P(
        "10 x 0.25 + 9 x 0.20 + 9.5 x 0.20 + 9 x 0.15 + 8.5 x 0.10 + 10 x 0.10 = 9.4",
        "Formula",
    ))
    story.append(Spacer(1, 3))
    story.append(P(
        "Verdict bands: 8.5 and above = Excellent; 7 and above = Strong; 5 and above = Promising; below 5 = Consider a new photo.",
        "SmallText",
    ))

    story.append(PageBreak())
    story.append(P("FEEDBACK FROM THE TESTED RESPONSE", "SectionTitle"))
    strengths = result["strengths"]
    weaknesses = result["weaknesses"]
    suggestions = result["suggestions"]

    def list_cell(label, items, background):
        content = [P(label, "CardLabel"), Spacer(1, 3)]
        content.extend(P("&#8226; " + safe(item), "CardBody") for item in items)
        cell = Table([[content]], colWidths=[150])
        cell.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), background),
            ("BOX", (0, 0), (-1, -1), 0.5, BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 9),
            ("RIGHTPADDING", (0, 0), (-1, -1), 9),
            ("TOPPADDING", (0, 0), (-1, -1), 8),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ]))
        return cell

    cards = Table([[
        list_cell("STRENGTHS", strengths, MINT),
        list_cell("POSSIBLE IMPROVEMENTS", weaknesses, CREAM),
        list_cell("SUGGESTIONS", suggestions, SOFT_GOLD),
    ]], colWidths=[160, 160, 162])
    cards.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]))
    story.append(cards)
    story.append(Spacer(1, 10))
    story.append(P("THREE-PHOTO COMPARISON", "SectionTitle"))
    comparison = data["threePhotoComparison"]
    story.append(P(
        "A separate live Gemini request compared original, medium-size, and reduced/darkened quality variants of the same synthetic portrait. The API returned one structured result for each image; the server calculated the scores and sorted them from highest to lowest.",
        "BodyTextCustom",
    ))
    comparison_rows = [[P(text, "TableHeader") for text in ["Rank", "Photo", "Dimensions", "Score", "Verdict"]]]
    for item in comparison["ranking"]:
        comparison_rows.append([
            P(str(item["rank"]), "TableNum"),
            P(f"Photo {item['photoIndex']}", "TableCellBold"),
            P(safe(item["dimensions"]), "TableCell"),
            P(f"{item['score']:.1f}", "TableNum"),
            P(safe(item["verdict"]), "TableCell"),
        ])
    compare_table = Table(comparison_rows, colWidths=[45, 73, 100, 50, 214], repeatRows=1)
    compare_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), GREEN),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, CREAM]),
        ("GRID", (0, 0), (-1, -1), 0.35, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    story.append(compare_table)
    story.append(Spacer(1, 8))
    story.append(P(
        "The single-photo request scored 9.4. Separate requests on similar source material can return slightly different category ratings, so the comparison's original image scored 9.6. The backend formula and ranking rule are deterministic for each provider response.",
        "SmallText",
    ))
    story.append(P("SCOPE AND LIMITATIONS", "SectionTitle"))
    story.append(P(
        "The analysis covers photo presentation only and does not score attractiveness or demographic traits. The model's category ratings can vary between requests. The weights and verdict bands are project choices, not a validated measure of dating success. No real user's photo was used for this report. The app processes uploads in memory and does not persist them, but transmits them to Gemini for analysis; provider-side handling is outside the claims of this report.",
        "BodyTextCustom",
    ))

    doc = PDFDoc(OUT / "DatePe_Sample_Analysis_Report.pdf", TITLE + " - Sample Analysis Report")
    doc.build(story, canvasmaker=NumberedCanvas)


def inline_markup(text: str) -> str:
    result = html.escape(text, quote=False)
    result = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r'<link href="\2" color="#2F6B53"><u>\1</u></link>', result)
    result = re.sub(r"`([^`]+)`", r'<font name="Courier">\1</font>', result)
    result = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", result)
    result = re.sub(r"\*(.+?)\*", r"<i>\1</i>", result)
    return result


def assignment_writeup():
    source = (SUBMISSION / "assignment-write-up.md").read_text(encoding="utf-8")
    lines = source.splitlines()
    # Use the requested cover title and developer byline, not the markdown's shorter working title.
    while lines and (not lines[0].strip() or lines[0].startswith("# ")):
        lines.pop(0)

    story: list[Flowable] = []
    add_header(story, "Assignment write-up")
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("## "):
            if stripped[3:].strip().lower() == "testing and results":
                story.append(PageBreak())
            story.append(Paragraph(inline_markup(stripped[3:]), STYLES["SectionTitle"]))
        elif stripped.startswith("### "):
            story.append(Paragraph(inline_markup(stripped[4:]), STYLES["SubsectionTitle"]))
        elif stripped.startswith("- "):
            story.append(Paragraph("&#8226; " + inline_markup(stripped[2:]), STYLES["BulletText"]))
        elif stripped.startswith("`score =") or stripped.startswith("`final ="):
            formula = inline_markup(stripped.strip("`"))
            story.append(P(formula, "Formula"))
            story.append(Spacer(1, 3))
        else:
            story.append(Paragraph(inline_markup(stripped), STYLES["BodyTextCustom"]))

    doc = PDFDoc(
        OUT / "DatePe_Assignment_Writeup.pdf",
        TITLE + " - Assignment Write-up",
        margins=(48, 48, 55, 47),
    )
    doc.build(story, canvasmaker=NumberedCanvas)


if __name__ == "__main__":
    score_sample_report()
    assignment_writeup()
    print(json.dumps({
        "created": [
            str(OUT / "DatePe_Sample_Analysis_Report.pdf"),
            str(OUT / "DatePe_Assignment_Writeup.pdf"),
        ]
    }, indent=2))
