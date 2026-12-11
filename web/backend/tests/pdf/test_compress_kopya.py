"""PDF Sıkıştır: birleştirilmiş belgelerdeki yazı tipi kopyaları kayıpsız teke iner."""

from __future__ import annotations

import io
from pathlib import Path

import numpy as np
import pikepdf
import reportlab
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

from src.pdf_engine import compress_pdf
from src.pdfcore.pdfium_io import PdfiumReader

METINLER = ["Odeme dekontu 123", "Odeme dekontu 123", "Odeme dekontu 123", "Ärger Éè ñ ü 789"]


def _belge(yol: Path) -> None:
    pdfmetrics.registerFont(TTFont("KopyaVera", str(Path(reportlab.__file__).parent / "fonts" / "Vera.ttf")))
    cikti = pikepdf.new()
    kaynaklar = []
    for i in range(12):
        b = io.BytesIO()
        c = canvas.Canvas(b)
        c.setFont("KopyaVera", 11)
        c.drawString(60, 700, METINLER[i % 4])
        c.save()
        kaynaklar.append(pikepdf.open(io.BytesIO(b.getvalue())))
        cikti.pages.extend(kaynaklar[-1].pages)
    cikti.save(yol)


def _yazi_dosyalari(yol: Path) -> list[bytes]:
    with pikepdf.open(yol) as p:
        return [bytes(o.FontFile2.read_bytes()) for o in p.objects
                if isinstance(o, pikepdf.Dictionary) and "/FontFile2" in o]


def test_ayni_kopyalar_birlesir_farkli_alt_kume_korunur(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src)
    assert len(_yazi_dosyalari(src)) == 12
    compress_pdf(str(src), str(out))
    kalan = _yazi_dosyalari(out)
    assert len(kalan) == len(set(kalan)) == 2
    assert out.stat().st_size < src.stat().st_size / 3
    with PdfiumReader(str(src)) as a, PdfiumReader(str(out)) as b:
        assert b.page_count == 12
        for i in range(12):
            assert b.text(i) == a.text(i)
            assert np.array_equal(np.asarray(a.render(i, 1.0)), np.asarray(b.render(i, 1.0)))
