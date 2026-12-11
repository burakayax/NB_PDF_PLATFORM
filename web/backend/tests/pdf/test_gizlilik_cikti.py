"""GİZLİLİK: sunucuda çıkarılan sayfaların içeriği çıktı dosyasında kalmamalı.

Okuyucunun göstermemesi yetmez; çıktının bütün ham nesneleri açılarak taranır.
"""

from __future__ import annotations

from pathlib import Path

import pikepdf
import pytest
from pikepdf import Array, Dictionary, Name, String

from src import pdf_engine as engine
from src import pdf_toolkit_extra as ptx
from src.pdfcore import PdfiumReader

SAYFA = 4


def _sirlar(sayfa: int) -> list[str]:
    return [f"{tur}-{sayfa}-SIRRI" for tur in ("METIN", "GORSEL", "DAMGA", "DESEN", "ALAN", "NOT")]


def _ornek(yol: Path) -> str:
    """Bütün sayfalar TEK ortak kaynak sözlüğünü kullanır. Her sayfada: kendi görseli (ortak
    sözlüğü paylaşan bir form içinden), damga görünümü, deseni, ortak üst alana bağlı form
    kutusu ve yorum; 1. sayfadan öteki sayfalara bağlantı ve onların yorumlarına yanıt."""
    p = pikepdf.new()
    yazi = p.make_indirect(Dictionary(Type=Name.Font, Subtype=Name.Type1, BaseFont=Name.Helvetica))
    xo, desenler = Dictionary(), Dictionary()
    ortak = p.make_indirect(Dictionary(XObject=xo, Pattern=desenler, Font=Dictionary(F1=yazi)))

    def form(icerik: str, **ek):
        return p.make_stream(icerik.encode(), Type=Name.XObject, Subtype=Name.Form,
                             BBox=[0, 0, 300, 400], **ek)

    for i in range(1, SAYFA + 1):
        xo[f"/G{i}"] = form(f"% GORSEL-{i}-SIRRI\n0 0 5 5 re f")
        xo[f"/K{i}"] = form(f"/G{i} Do", Resources=ortak)
        desenler[f"/P{i}"] = p.make_stream(f"% DESEN-{i}-SIRRI\n".encode(), Type=Name.Pattern,
                                           PatternType=1, PaintType=1, TilingType=1,
                                           BBox=[0, 0, 5, 5], XStep=5, YStep=5, Resources=Dictionary())
        p.add_blank_page(page_size=(300, 400))
        sayfa = p.pages[-1].obj
        sayfa.Resources = ortak
        sayfa.Contents = p.make_stream(
            f"q /K{i} Do Q /Pattern cs /P{i} scn 50 50 20 20 re f "
            f"BT /F1 12 Tf 0 g 20 200 Td (METIN-{i}-SIRRI) Tj ET".encode())

    sayfalar = [s.obj for s in p.pages]
    ust = p.make_indirect(Dictionary(T=String("kisi")))
    kutular, ilk_sayfa_notlari = [], []
    for i, sayfa in enumerate(sayfalar, start=1):
        kutu = p.make_indirect(Dictionary(
            Type=Name.Annot, Subtype=Name.Widget, FT=Name.Tx, T=String(f"alan{i}"),
            V=String(f"ALAN-{i}-SIRRI"), Parent=ust, Rect=[1, 1, 9, 9]))
        yorum = p.make_indirect(Dictionary(
            Type=Name.Annot, Subtype=Name.Text, Rect=[1, 1, 9, 9], Contents=String(f"NOT-{i}-SIRRI")))
        damga = p.make_indirect(Dictionary(
            Type=Name.Annot, Subtype=Name.Stamp, Rect=[1, 1, 9, 9],
            AP=Dictionary(N=form(f"% DAMGA-{i}-SIRRI\n/G{i} Do", Resources=ortak))))
        kutular.append(kutu)
        sayfa.Annots = Array([kutu, yorum, damga])
        if i > 1:
            ilk_sayfa_notlari.append(p.make_indirect(Dictionary(
                Type=Name.Annot, Subtype=Name.Link, Rect=[0, 0, 9, 9], Dest=Array([sayfa, Name.Fit]))))
            ilk_sayfa_notlari.append(p.make_indirect(Dictionary(
                Type=Name.Annot, Subtype=Name.Text, Rect=[0, 0, 9, 9], Contents=String("yanit"), IRT=yorum)))
    for not_ in ilk_sayfa_notlari:
        sayfalar[0].Annots.append(not_)
    ust.Kids = Array(kutular)
    p.Root.AcroForm = p.make_indirect(Dictionary(Fields=Array([ust])))
    p.save(yol)
    return str(yol)


def _ham_metin(yol: str) -> str:
    parcalar = []
    with pikepdf.open(yol) as p:
        for o in p.objects:
            if isinstance(o, pikepdf.Stream):
                parcalar.append(o.read_bytes().decode("latin1"))
                parcalar.append(repr(o.stream_dict))
            elif isinstance(o, pikepdf.Object):
                parcalar.append(o.unparse(resolved=True).decode("latin1"))
    return "\n".join(parcalar)


def _dogrula(yol: str, kalan: list[int]) -> None:
    metin = _ham_metin(yol)
    for i in range(1, SAYFA + 1):
        for sir in _sirlar(i):
            assert (sir in metin) == (i in kalan), f"{sir} (kalan sayfalar: {kalan})"
    with pikepdf.open(yol) as p:
        assert len(p.pages) == len(kalan)
    okuyucu = PdfiumReader(yol, None)
    try:
        for k, i in enumerate(kalan):
            assert f"METIN-{i}-SIRRI" in okuyucu.text(k)
    finally:
        okuyucu.close()


@pytest.fixture()
def kaynak(tmp_path: Path) -> str:
    yol = _ornek(tmp_path / "kaynak.pdf")
    _dogrula(yol, [1, 2, 3, 4])  # tarama sırları gerçekten görüyor
    return yol


def test_sayfa_sil(kaynak: str, tmp_path: Path):
    for silinen in ([2, 3, 4], [1], [2, 4]):
        out = str(tmp_path / "o.pdf")
        ptx.delete_pages_pdf(kaynak, out, silinen)
        _dogrula(out, [i for i in range(1, SAYFA + 1) if i not in silinen])


def test_sayfa_ayikla(kaynak: str, tmp_path: Path):
    out = str(tmp_path / "o.pdf")
    engine.extract_pages(kaynak, [3, 1], out)
    _dogrula(out, [3, 1])
    for i, yol in enumerate(engine.extract_pages_separate(kaynak, [1, 2, 3, 4], str(tmp_path)), start=1):
        _dogrula(yol, [i])


def test_bol(kaynak: str, tmp_path: Path):
    sonuc = ptx.split_pdf_advanced(kaynak, str(tmp_path / "her"), "every", every_n=2)
    for yol, kalan in zip(sonuc["dosyalar"], ([1, 2], [3, 4]), strict=True):
        _dogrula(yol, kalan)


def test_kalan_sayfa_ayni_gorunur(kaynak: str, tmp_path: Path):
    out = str(tmp_path / "o.pdf")
    ptx.delete_pages_pdf(kaynak, out, [1, 3, 4])
    once, sonra = PdfiumReader(kaynak, None), PdfiumReader(out, None)
    try:
        assert once.render(1, dpi=72).tobytes() == sonra.render(0, dpi=72).tobytes()
    finally:
        once.close()
        sonra.close()
