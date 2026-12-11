"""Taranmış PDF → Word: çizgili tablo Word tablosu olur; tek haneli sayılar ve ₺ kaybolmaz."""
import os
import shutil

import pytest
from PIL import Image, ImageDraw, ImageFont

from src import pdf_engine as engine

FONT_ADAYLARI = [r"C:\Windows\Fonts\arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
FONT = next((f for f in FONT_ADAYLARI if os.path.exists(f)), None)

pytestmark = pytest.mark.skipif(
    FONT is None or not (shutil.which("tesseract") or os.path.exists(r"C:\Program Files\Tesseract-OCR\tesseract.exe")),
    reason="tesseract ya da ₺ içeren yazı tipi yok",
)

SATIRLAR = [["Urun", "Miktar", "Tutar (₺)"], ["Kalem", "3", "45,00"], ["Defter", "7", "120,00"],
            ["Silgi", "9", "18,50"], ["Cetvel", "4", "22,00"]]


def _taranmis_pdf(path):
    img = Image.new("RGB", (2480, 3508), "white")
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, 46)
    d.text((250, 300), "Siparis listesi asagidadir.", font=font, fill="black")
    d.text((250, 400), "Kargo bedeli 45 ₺ olarak alinir.", font=font, fill="black")
    xs, top, h = [250, 1000, 1500, 2100], 600, 90
    for r, satir in enumerate(SATIRLAR):
        for c, metin in enumerate(satir):
            d.text((xs[c] + 20, top + r * h + 18), metin, font=font, fill="black")
    for r in range(len(SATIRLAR) + 1):
        d.line([xs[0], top + r * h, xs[-1], top + r * h], fill="black", width=4)
    for x in xs:
        d.line([x, top, x, top + len(SATIRLAR) * h], fill="black", width=4)
    img.rotate(0.8, resample=Image.Resampling.BICUBIC, fillcolor=(255, 255, 255)).save(path, "PDF", resolution=300)


def test_tarama_tablo_ve_lira(tmp_path):
    from docx import Document

    src, out = str(tmp_path / "tarama.pdf"), str(tmp_path / "cikti.docx")
    _taranmis_pdf(src)
    engine.pdf_to_word(src, out)
    doc = Document(out)
    assert [[c.text for c in row.cells] for row in doc.tables[0].rows] == SATIRLAR
    metin = " ".join(p.text for p in doc.paragraphs)
    assert "45 ₺" in metin
