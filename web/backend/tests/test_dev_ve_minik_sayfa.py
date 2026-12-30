"""Çok büyük sayfalı PDF belleği şişirmez; çok küçük sayfalı PDF sunuma çevrilirken çökmez."""

import zipfile

import pikepdf
import pytest
from PIL import Image
from pptx import Presentation
from pptx.util import Pt

import app.main  # noqa: F401  (proje kökünü import yoluna ekler)
from app.core.preview_thumbnail import _PREVIEW_MAX_PIXELS
from src.pdfcore import pdfium_io
from src.pdfcore.pdfium_io import PdfCoreError, PdfiumReader
from src.pdf_toolkit_extra import pdf_to_images_zip, pdf_to_pptx


def _pdf(path, w, h):
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(w, h))
    pdf.save(path)
    return str(path)


def test_render_scales_down_to_max_pixels(tmp_path):
    with PdfiumReader(_pdf(tmp_path / "b.pdf", 8000, 8000)) as r:
        img = r.render(0, dpi=150, max_pixels=_PREVIEW_MAX_PIXELS)
    assert img.width * img.height <= _PREVIEW_MAX_PIXELS * 1.01
    assert 0 < img.info["nb_dpi"] < 150


def test_render_refuses_above_hard_limit(tmp_path):
    with PdfiumReader(_pdf(tmp_path / "b.pdf", 8000, 8000)) as r:
        with pytest.raises(PdfCoreError, match="çok büyük"):
            r.render(0, dpi=300)


def test_normal_page_is_unchanged_by_limit(tmp_path):
    with PdfiumReader(_pdf(tmp_path / "a4.pdf", 595, 842)) as r:
        a = r.render(0, dpi=150)
        b = r.render(0, dpi=150, max_pixels=pdfium_io.OUTPUT_MAX_PIXELS)
    assert a.size == b.size
    assert round(a.info["nb_dpi"]) == 150


def test_tiny_page_to_pptx(tmp_path):
    out = tmp_path / "o.pptx"
    assert pdf_to_pptx(_pdf(tmp_path / "t.pdf", 10, 10), str(out))
    deck = Presentation(str(out))
    assert deck.slide_width >= Pt(72) and deck.slide_height >= Pt(72)


def test_huge_page_to_images(tmp_path):
    pdf_to_images_zip(_pdf(tmp_path / "b.pdf", 8000, 8000), str(tmp_path))
    with zipfile.ZipFile(tmp_path / "sayfalar.zip") as z, z.open(z.namelist()[0]) as f, Image.open(f) as im:
        assert im.width * im.height <= pdfium_io.OUTPUT_MAX_PIXELS * 1.01
