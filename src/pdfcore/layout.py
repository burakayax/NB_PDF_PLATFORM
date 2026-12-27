"""Harfleri satır / span / blok yapısına ayırır (PyMuPDF `get_text("dict")` karşılığı).

`pdfcore.content.Glyph` listesi (içerik akışı sırasıyla) → bloklar[satırlar[span glifleri]].
PDF Düzenle analizi ve PDF→Word dönüştürücü ortak kullanır.
"""

from __future__ import annotations

from typing import Any, List


def _same_font(a: Any, b: Any, by_name: bool) -> bool:
    if a is b:
        return True
    if not by_name or a is None or b is None:
        return False
    return _plain_name(a) == _plain_name(b) and bool(_plain_name(a))


def _plain_name(f: Any) -> str:
    n = str(getattr(f, "name", "") or "")
    if len(n) > 7 and n[6] == "+" and n[:6].isalpha() and n[:6].isupper():
        n = n[7:]
    return n


def build_blocks(glyphs: list[Any], *, merge_same_name_fonts: bool = False) -> list[list[list[Any]]]:
    """Harfleri blok → satır → span hiyerarşisine ayırır. Dönüş: bloklar[satırlar[span glifleri]].

    merge_same_name_fonts: Word/PDF üreticileri aynı yazı tipini her metin parçası için ayrı font
    nesnesi olarak yazar; görünüşü aynı olan bu parçalar tek span sayılır (PDF Düzenle)."""
    lines: list[list[Any]] = []
    cur: list[Any] = []
    for g in glyphs:
        if cur:
            p = cur[-1]
            sz = max(p.size, g.size, 1.0)
            same_base = abs(g.oy - p.oy) <= 0.35 * sz
            gap = g.ox - (p.ox + p.adv)
            if not same_base or gap < -0.6 * sz or gap > 2.5 * sz or abs(g.slope - p.slope) > 1.0:
                lines.append(cur)
                cur = []
        cur.append(g)
    if cur:
        lines.append(cur)
    # aynı satırda soldan sağa sıralı olmayan parçaları (nadir) olduğu gibi bırak.
    blocks: list[list[list[Any]]] = []
    prev_line: list[Any] | None = None
    for ln in lines:
        x0 = min(g.x0 for g in ln)
        x1 = max(g.x1 for g in ln)
        sz = max(g.size for g in ln)
        joined = False
        if prev_line is not None and blocks:
            py0 = min(g.y0 for g in prev_line)
            py1 = max(g.y1 for g in prev_line)
            y0 = min(g.y0 for g in ln)
            px0 = min(g.x0 for g in prev_line)
            px1 = max(g.x1 for g in prev_line)
            vgap = y0 - py1
            overlap = min(x1, px1) - max(x0, px0)
            if -0.2 * sz <= vgap <= 0.9 * sz and overlap > 0 and ln[0].oy > prev_line[0].oy:
                joined = True
        if joined:
            blocks[-1].append(ln)
        else:
            blocks.append([ln])
        prev_line = ln
    # satırları span'lere böl
    out: list[list[list[Any]]] = []
    for bl in blocks:
        lines_sp: list[list[Any]] = []
        for ln in bl:
            spans: list[list[Any]] = []
            for gi, g in enumerate(ln):
                if spans:
                    s0 = spans[-1][-1]

                    def _match(a: Any, b: Any) -> bool:
                        return (_same_font(a.font, b.font, merge_same_name_fonts) and abs(a.size - b.size) < 0.05
                                and a.color == b.color and (a.mode == 3) == (b.mode == 3))

                    if _match(g, s0):
                        spans[-1].append(g)
                        continue
                    # Başka yazı tipinde/boyutta TEK boşluk (Word'ün satır içi boşluk parçaları): iki yanındaki
                    # yazı aynı biçimdeyse boşluk komşusuna katılır → kelime/cümle ikiye bölünmez.
                    if merge_same_name_fonts and g.ch == " ":
                        nxt = next((h for h in ln[gi + 1:] if h.ch != " "), None)
                        if nxt is not None and _match(nxt, s0) and s0.ch:
                            import dataclasses

                            spans[-1].append(dataclasses.replace(g, font=s0.font, size=s0.size, color=s0.color, mode=s0.mode))
                            continue
                spans.append([g])
            lines_sp.append([with_spaces(sp) for sp in spans])  # type: ignore[arg-type]
        out.append(lines_sp)  # type: ignore[arg-type]
    return out


def with_spaces(sp: list[Any]) -> list[Any]:
    """Bazı üreticiler (tarayıcı/Skia) kelimeleri boşluk glifi KOYMADAN, konumla ayırır. Harfler arası
    boşluk yazı boyutunun ~%20'sinden büyükse yapay bir boşluk eklenir (PyMuPDF de böyle yapıyordu)."""
    import dataclasses

    out: list[Any] = []
    for i, g in enumerate(sp):
        if out:
            a = out[-1]
            gap = g.ox - (a.ox + a.adv)
            if gap > 0.2 * max(a.size, 1.0) and not a.ch.isspace() and not g.ch.isspace() and a.ch and g.ch:
                out.append(dataclasses.replace(a, ch=" ", code=32, ox=a.ox + a.adv, nat=gap, adv=gap,
                                               x0=a.ox + a.adv, x1=g.ox))
        out.append(g)
    return out
