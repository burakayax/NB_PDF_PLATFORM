"""Tablolu PDF → Word: logo, renk, yazı tipi, ölçü, birleşik hücre, dikey yazı ve üst/alt bilgi korunur."""
from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest
from docx import Document
from docx.oxml.ns import qn
from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

_ROOT = Path(__file__).resolve().parents[4]
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from src.pdf_engine import pdf_to_word  # noqa: E402


def _logo() -> ImageReader:
    buf = io.BytesIO()
    Image.new("RGB", (120, 40), (0, 150, 120)).save(buf, "PNG")
    buf.seek(0)
    return ImageReader(buf)


def _form(yol: Path, sayfa: int = 3) -> None:
    c = canvas.Canvas(str(yol), pagesize=(595, 842))
    logo = _logo()
    for s in range(1, sayfa + 1):
        # üst bilgi tablosu: logo | başlık | sayfa no
        for x in (50, 160, 400, 550):
            c.line(x, 780, x, 820)
        c.line(50, 780, 550, 780)
        c.line(50, 820, 550, 820)
        c.drawImage(logo, 60, 788, 72, 24)
        c.setFont("Helvetica-Bold", 11)
        c.drawCentredString(280, 796, "MEMNUNIYET ANKETI")
        c.setFont("Helvetica", 8)
        c.drawString(406, 796, f"Sayfa {s} / {sayfa}")
        # gövde: dar + geniş sütun, dolgulu başlık, birleşik hücre, dikey yazı
        c.setFillColorRGB(0.8, 0.8, 0.8)
        c.rect(50, 670, 500, 30, fill=1, stroke=0)
        c.setFillColorRGB(0, 0, 0)
        for y in (700, 670, 600):
            c.line(50, y, 550, y)
        c.line(150, 635, 550, 635)
        for x in (50, 150, 550):
            c.line(x, 600, x, 700)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(56, 681, "Grup")
        c.drawString(156, 681, f"Govde {s * 7}")
        c.setFillColorRGB(1, 0, 0)
        c.drawString(156, 648, "Kirmizi")
        c.setFillColorRGB(0, 0, 0)
        c.drawString(156, 613, "Alt satir")
        c.saveState()
        c.translate(100, 610)
        c.rotate(90)
        c.drawString(0, 0, "Dikey")
        c.restoreState()
        c.setFont("Helvetica", 9)
        c.drawString(50, 30, "KONTROLSUZ KOPYA")
        c.showPage()
    c.save()


@pytest.fixture()
def belge(tmp_path):
    src, dst = tmp_path / "form.pdf", tmp_path / "form.docx"
    _form(src)
    assert pdf_to_word(str(src), str(dst))
    return Document(str(dst))


def test_logo_ve_sayfa_no_ust_bilgide(belge):
    ust = belge.sections[0].header
    assert len(belge.sections) == 1
    assert ust._element.xpath(".//w:tbl//a:blip"), "logo üst bilgi tablosunda olmalı"
    assert any(r.reltype.endswith("/image") for r in ust.part.rels.values())
    alan = ust._element.xpath(".//w:fldSimple")
    assert len(alan) == 1 and "PAGE" in alan[0].get(qn("w:instr"))
    assert "/ 3" in "".join(t.text or "" for t in ust._element.iter(qn("w:t")))
    assert "KONTROLSUZ KOPYA" in "".join(p.text for p in belge.sections[0].footer.paragraphs)


def test_govde_tablosu_olcu_renk_ve_yazi(belge):
    assert len(belge.tables) == 3, "her sayfanın gövde tablosu bir kez yazılmalı"
    t = belge.tables[0]
    en = [int(g.get(qn("w:w"))) / 20 for g in t._tbl.tblGrid.findall(qn("w:gridCol"))]
    assert en == pytest.approx([100, 400], abs=2)
    x = t._tbl.xml
    assert 'w:fill="CCCCCC"' in x
    assert x.count("<w:vMerge") == 2
    assert 'w:val="btLr"' in x and "Dikey" in x, "dikey yazı ters çevrilmemeli"
    kosu = {r.text: r for h in t._cells for p in h.paragraphs for r in p.runs}
    assert kosu["Grup"].bold and kosu["Grup"].font.size.pt == 10
    assert str(kosu["Kirmizi"].font.color.rgb) == "FF0000"
    assert [d.tables[0].cell(0, 1).text for d in [belge]] == ["Govde 7"]


def test_tablonun_yanindaki_yazi_ve_vektor_logo(tmp_path):
    src, dst = tmp_path / "f.pdf", tmp_path / "f.docx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.setFillColorRGB(0.9, 0.3, 0.1)
    c.circle(500, 780, 20, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 0)
    c.drawString(50, 650, "Yandaki not")
    for y in (600, 630, 660):
        c.line(300, y, 500, y)
    for x in (300, 400, 500):
        c.line(x, 600, x, 660)
    c.drawString(305, 640, "GENEL TOPLAM")
    c.drawString(405, 640, "6480")
    c.save()
    assert pdf_to_word(str(src), str(dst))
    d = Document(str(dst))
    metin = " ".join(h.text for t in d.tables for h in t._cells)
    for parca in ("Yandaki not", "GENEL TOPLAM", "6480"):
        assert parca in metin
    assert d.element.body.xpath(".//wp:anchor//a:blip"), "vektör logo resim olarak gelmeli"


def test_degisen_sayi_sayfa_numarasi_degilse_govdede_kalir(tmp_path):
    src, dst = tmp_path / "e.pdf", tmp_path / "e.docx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    for toplam in ("150", "980"):
        for y in (780, 810):
            c.line(50, y, 550, y)
        for x in (50, 300, 550):
            c.line(x, 780, x, 810)
        c.drawString(60, 790, "Sayfa toplami")
        c.drawString(310, 790, toplam)
        c.showPage()
    c.save()
    assert pdf_to_word(str(src), str(dst))
    d = Document(str(dst))
    assert [t.cell(0, 1).text for t in d.tables] == ["150", "980"]
