"""PDF Düzenle: aynı görünümlü ama ayrı font nesneli parçalar tek metin öğesi olur."""
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))

from src.pdfcore import layout  # noqa: E402
from src.pdfcore.content import Glyph  # noqa: E402


def _g(ch, x, font, size=12.0, color=(0.0, 0.0, 0.0)):
    return Glyph(code=ord(ch), ch=ch, font=font, x0=x, y0=0, x1=x + 6, y1=12, ox=x, oy=10, size=size, tfs=size,
                 th=1.0, tc=0, tw=0, adv=6.0, color=color, mode=0, nat=6.0)


def _line(text, fonts):
    return [_g(c, i * 6.0, fonts[i]) for i, c in enumerate(text)]


def test_ayni_adli_ayri_font_nesneleri_birlesir():
    f1, f2 = SimpleNamespace(name="ABCDEF+Times-Bold"), SimpleNamespace(name="GHIJKL+Times-Bold")
    gl = _line("duzenlemeleri", [f1] * 9 + [f2] * 4)
    kapali = layout.build_blocks(gl)
    acik = layout.build_blocks(gl, merge_same_name_fonts=True)
    assert len(kapali[0][0]) == 2
    assert len(acik[0][0]) == 1


def test_farkli_font_ayri_kalir():
    f1, f2 = SimpleNamespace(name="Times-Bold"), SimpleNamespace(name="Times-Regular")
    gl = _line("abcdef", [f1] * 3 + [f2] * 3)
    assert len(layout.build_blocks(gl, merge_same_name_fonts=True)[0][0]) == 2


def test_arada_tek_bosluk_farkli_fontta_bolmez():
    f1, f2 = SimpleNamespace(name="Times"), SimpleNamespace(name="TwCen")
    gl = _line("ab cd", [f1, f1, f2, f1, f1])
    assert len(layout.build_blocks(gl, merge_same_name_fonts=True)[0][0]) == 1
