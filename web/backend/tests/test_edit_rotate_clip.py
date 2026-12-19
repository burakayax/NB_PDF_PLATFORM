"""PDF Düzenle: yan/ters yazı ve sayfa, kırpılmış (görünmeyen) yazı."""

from __future__ import annotations

import io

from reportlab.pdfgen import canvas

from app.core import edit_analyze as an
from app.core import edit_apply as ap
from app.core import edit_rotate as er
from src.pdfcore import content as ct
from src.pdfcore import pages as pc


def _pdf(draw) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(400, 500))
    draw(c)
    c.showPage()
    c.save()
    return buf.getvalue()


def _rotated(c, angle, x, y, text):
    c.saveState()
    c.translate(x, y)
    c.rotate(angle)
    c.drawString(0, 0, text)
    c.restoreState()


def _texts(data: bytes) -> list[dict]:
    return [e for e in an.analyze_pdf(pc.open_pdf(data))["pages"][0]["elements"] if e["type"] == "text"]


def test_rotated_lines_are_single_elements() -> None:
    def draw(c):
        c.drawString(60, 450, "Normal yatay satir burada uzun bir cumle")
        _rotated(c, 90, 30, 120, "Dikey not satiri")
        _rotated(c, 180, 330, 200, "Ters duran cumle")

    got = {e["text"]: e.get("angle", 0) for e in _texts(_pdf(draw))}
    assert got == {"Normal yatay satir burada uzun bir cumle": 0, "Dikey not satiri": -90, "Ters duran cumle": 180}


def test_sideways_page_is_turned_and_restored() -> None:
    def draw(c):
        for i in range(3):
            _rotated(c, 90, 100 + 30 * i, 40, f"Yan sayfa satiri numara {i}")

    data = _pdf(draw)
    page = an.analyze_pdf(pc.open_pdf(data))["pages"][0]
    assert page["turn"] == 90 and (page["width"], page["height"]) == (500, 400)
    assert all(not e.get("angle") for e in page["elements"])

    doc = pc.open_pdf(data)
    ap.apply_edit_ops(doc, [], edit_fonts={}, font_family_names={}, orig_paths={}, turns={0: 90})
    assert int(doc.pages[0].obj["/Rotate"]) == 270


def test_rotated_line_removal_keeps_other_text() -> None:
    def draw(c):
        c.drawString(60, 450, "Kalacak yatay satir burada duruyor")
        _rotated(c, 90, 30, 120, "Silinecek dikey satir")

    data = _pdf(draw)
    el = next(e for e in _texts(data) if e.get("angle"))
    doc = pc.open_pdf(data)
    op = {"page": 0, "bbox": el["bbox"], "by": el["by"], "size": el["size"], "osz": el["size"],
          "vt": True, "angle": el["angle"], "text": ""}
    ap.apply_edit_ops(doc, [op], edit_fonts={}, font_family_names={}, orig_paths={})
    left = "".join(g.ch for g in ct.scan_page(doc, doc.pages[0]).glyphs)
    assert left.strip() == "Kalacak yatay satir burada duruyor"


def test_clipped_text_is_not_listed() -> None:
    def draw(c):
        c.drawString(60, 450, "Gorunen satir")
        c.saveState()
        p = c.beginPath()
        p.rect(0, 0, 400, 100)
        c.clipPath(p, stroke=0, fill=0)
        c.drawString(60, 300, "Kirpilmis gorunmeyen satir")
        c.restoreState()
        c.drawString(60, 700, "Sayfa disinda kalan satir")

    assert [e["text"] for e in _texts(_pdf(draw))] == ["Gorunen satir"]


def test_parse_turns_ignores_bad_input() -> None:
    assert er.parse_turns('{"0": 90, "1": 45}') == {0: 90}
    assert er.parse_turns("bozuk") == {}
