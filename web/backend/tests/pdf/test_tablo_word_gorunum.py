"""Tablolu PDF → Word: logo, renk, yazı tipi, ölçü, birleşik hücre ve dikey yazı korunur."""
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


def test_yinelenen_bolumler_sayfa_iceriginde_kalir(belge):
    assert len(belge.sections) == 1
    for kisim in (belge.sections[0].header, belge.sections[0].footer):
        assert kisim.is_linked_to_previous, "üst/alt bilgi oluşturulmamalı"
    basliklar = belge.tables[::2]
    assert len(belge.tables) == 6 and len(basliklar) == 3
    for no, t in enumerate(basliklar, 1):
        assert t._tbl.xpath(".//a:blip"), "logo başlık tablosunda olmalı"
        assert [h.text for h in t.rows[0].cells][1:] == ["MEMNUNIYET ANKETI", f"Sayfa {no} / 3"]
    assert [p.text for p in belge.paragraphs].count("KONTROLSUZ KOPYA") == 3


def test_govde_tablosu_olcu_renk_ve_yazi(belge):
    t = belge.tables[1]
    en = [int(g.get(qn("w:w"))) / 20 for g in t._tbl.tblGrid.findall(qn("w:gridCol"))]
    assert en == pytest.approx([100, 400], abs=2)
    x = t._tbl.xml
    assert 'w:fill="CCCCCC"' in x
    assert x.count("<w:vMerge") == 2
    assert 'w:val="btLr"' in x and "Dikey" in x, "dikey yazı ters çevrilmemeli"
    kosu = {r.text: r for h in t._cells for p in h.paragraphs for r in p.runs}
    assert kosu["Grup"].bold and kosu["Grup"].font.size.pt == 10
    assert str(kosu["Kirmizi"].font.color.rgb) == "FF0000"
    assert [x.cell(0, 1).text for x in belge.tables[1::2]] == ["Govde 7", "Govde 14", "Govde 21"]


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


def test_kalin_cizgili_tablo_wordde_uzamaz(tmp_path):
    """Word satır yüksekliğine kenarlık kalınlığını ekler; eklenen pay yükseklikten düşülmüş olmalı."""
    src, dst = tmp_path / "k.pdf", tmp_path / "k.docx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.setLineWidth(1.5)
    for i in range(21):
        c.line(50, 800 - i * 30, 550, 800 - i * 30)
    for x in (50, 300, 550):
        c.line(x, 200, x, 800)
    for i in range(20):
        c.drawString(56, 780 - i * 30, f"Satir {i}")
    c.drawString(300, 14, "EN ALT YAZI")
    c.save()
    assert pdf_to_word(str(src), str(dst))
    d = Document(str(dst))
    boylar = [int(v) / 20 for v in d.tables[0]._tbl.xpath(".//w:trHeight/@w:val")]
    kalin = [int(v) / 8 for v in d.tables[0]._tbl.xpath(".//w:tcBorders/w:top/@w:sz")]
    assert len(boylar) == 20 and min(kalin) >= 1.4
    assert sum(boylar) + 21 * max(kalin) <= 603


@pytest.mark.parametrize("ad", [
    "mektup", "cizgisiz", "zebra", "sutun", "rapor", "cv", "yatay", "grafik", "karma", "sutuntablo", "brosur", "form",
])
def test_her_tur_belgede_sayfa_sayisi_ve_metin_ayni(ad, ornekler, tmp_path):
    import pdfplumber

    src, dst = ornekler / f"{ad}.pdf", tmp_path / "c.docx"
    assert pdf_to_word(str(src), str(dst))
    d = Document(str(dst))
    gov = d.element.body
    with pdfplumber.open(src) as pdf:
        sayfa = len(pdf.pages)
        beklenen = sorted(
            ch["text"] for p in pdf.pages for ch in p.chars
            if abs(ch["matrix"][1]) < 0.01 and len(ch["text"]) == 1 and ch["text"].strip()
        )
    assert len(d.sections) + len(gov.xpath(".//w:pageBreakBefore")) == sayfa
    for par in gov.iter(qn("w:p")):  # sabit satır yüksekliği harften küçükse Word harfin üstünü keser
        boy = [int(v) / 2 for v in par.xpath("./w:r[w:t]/w:rPr/w:sz/@w:val")]
        satir = par.xpath("./w:pPr/w:spacing/@w:line")
        if boy and satir:
            assert int(satir[0]) / 20 >= 0.99 * max(boy), par.xpath("string(.)")[:40]
    metin = sorted(c for t in gov.iter(qn("w:t")) for c in (t.text or "") if c.strip() and c != "•")
    assert metin == beklenen


@pytest.fixture(scope="module")
def ornekler(tmp_path_factory):
    from .ornek_belgeler import uret

    k = tmp_path_factory.mktemp("ornek")
    try:
        uret(k)
    except FileNotFoundError as e:
        pytest.skip(str(e))
    return k


def test_doldurulmus_form_alani_worde_gecer(tmp_path):
    src, dst = tmp_path / "af.pdf", tmp_path / "af.docx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.drawString(50, 700, "Ad:")
    c.acroForm.textfield(name="ad", x=100, y=690, width=200, height=20, value="AYSE ORNEK")
    c.save()
    assert pdf_to_word(str(src), str(dst))
    assert "AYSE ORNEK" in "".join(t.text or "" for t in Document(str(dst)).element.body.iter(qn("w:t")))
