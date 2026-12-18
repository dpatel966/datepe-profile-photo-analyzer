"""Open, inspect, extract, and render final submission PDFs for QA."""

import json
import re
import sys
import tempfile
from pathlib import Path

LIBS = Path(tempfile.gettempdir()) / "datepe_pdf_libs"
sys.path.insert(0, str(LIBS))

import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
PDF_DIR = ROOT / "final-submission"
RENDER_DIR = ROOT / "tmp" / "pdfs"
RENDER_DIR.mkdir(parents=True, exist_ok=True)

expected = {
    "DatePe_Sample_Analysis_Report.pdf": {
        "pages": (2, 3),
        "phrases": ["DatePe", "Profile Photo Analyzer", "Deepak Patel", "9.4", "9.6", "9.0", "7.2", "Gemini"],
    },
    "DatePe_Assignment_Writeup.pdf": {
        "pages": (1, 2),
        "phrases": ["DatePe", "Profile Photo Analyzer", "Deepak Patel", "Research", "Architecture", "Scoring", "Testing", "fairness"],
    },
}

results = []
for filename, checks in expected.items():
    path = PDF_DIR / filename
    reader = PdfReader(str(path), strict=True)
    page_count = len(reader.pages)
    assert checks["pages"][0] <= page_count <= checks["pages"][1], f"Unexpected page count for {filename}: {page_count}"
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    for phrase in checks["phrases"]:
        assert phrase.lower() in text.lower(), f"Missing expected text in {filename}: {phrase}"
    assert re.search(r"AIza[0-9A-Za-z_-]{20,}", text) is None, f"Key-like string found in {filename}"
    assert re.search(r"(?m)^\s*GEMINI_API_KEY\s*=\s*[^\s#]{12,}", text) is None, f"Configured key assignment found in {filename}"
    opened = pdfium.PdfDocument(str(path))
    assert len(opened) == page_count
    rendered = []
    for index, page in enumerate(opened):
        bitmap = page.render(scale=1.5)
        image_path = RENDER_DIR / f"{path.stem}-page-{index + 1}.png"
        bitmap.to_pil().save(image_path)
        rendered.append(str(image_path))
    results.append({
        "file": filename,
        "pages": page_count,
        "bytes": path.stat().st_size,
        "title": reader.metadata.title if reader.metadata else None,
        "author": reader.metadata.author if reader.metadata else None,
        "renderedPages": rendered,
        "textChars": len(text),
    })

print(json.dumps(results, indent=2, ensure_ascii=False))
