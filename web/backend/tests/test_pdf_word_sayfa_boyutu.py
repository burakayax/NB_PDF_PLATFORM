"""PDF'ten Word'e: A4 belge Letter'a dönmemeli, yatay sayfa ayrı bölüm olarak kalmalı."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

A4 = (595.28, 841.89)
YATAY = (841.89, 595.28)


def _tablolu_pdf(path: Path, sizes) -> None:
    from reportlab.pdfgen import canvas

    c = canvas.Canvas(str(path))
    for no, (w, h) in enumerate(sizes, start=1):
        c.setPageSize((w, h))
        c.drawString(60, h - 60, f"Sayfa {no} basligi")
        for y in range(4):
            c.line(60, h - 100 - y * 30, 360, h - 100 - y * 30)
        for x in (60, 210, 360):
            c.line(x, h - 100, x, h - 190)
        for y in range(3):
            c.drawString(70, h - 120 - y * 30, f"hucre {no}-{y}")
            c.drawString(220, h - 120 - y * 30, str(y * 10))
        c.showPage()
    c.save()


def _boyutlar(docx_path: Path):
    from docx import Document

    return [(round(s.page_width.pt), round(s.page_height.pt)) for s in Document(str(docx_path)).sections]


@pytest.mark.parametrize(
    "sayfalar,beklenen",
    [
        ([A4, A4], [(595, 842)]),
        ([A4, YATAY, A4], [(595, 842), (842, 595), (595, 842)]),
    ],
)
def test_sayfa_boyutu_ve_bolumler_korunur(tmp_path: Path, sayfalar, beklenen) -> None:
    from src.pdf_engine import pdf_to_word

    kaynak, hedef = tmp_path / "k.pdf", tmp_path / "h.docx"
    _tablolu_pdf(kaynak, sayfalar)
    assert pdf_to_word(str(kaynak), str(hedef))
    assert _boyutlar(hedef) == beklenen


def test_tablosuz_a4_belge_a4_kalir(tmp_path: Path) -> None:
    from reportlab.pdfgen import canvas
    from src.pdf_engine import pdf_to_word

    kaynak, hedef = tmp_path / "k.pdf", tmp_path / "h.docx"
    c = canvas.Canvas(str(kaynak), pagesize=A4)
    for y in range(20):
        c.drawString(60, 780 - y * 20, "Bu satir secilebilir metin icerir ve duz paragraf olarak aktarilir.")
    c.save()
    assert pdf_to_word(str(kaynak), str(hedef))
    assert _boyutlar(hedef) == [(595, 842)]
