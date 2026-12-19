"""PDF Düzenle — yan / baş aşağı yazı ve sayfa yardımcıları.

İki durum:
  * SAYFANIN yazısı ağırlıklı olarak 90/180/270° ise sayfa analizden önce düz çevrilir
    («turn»); editör düz gösterir, çıktıda özgün yön geri verilir.
  * Düz sayfadaki tek tük dönük yazı kendi «yerel» düzleminde işlenir: sayfa merkezi etrafında
    -açı döndürülmüş koordinatlar (yazı orada yataydır). Açı ekranda saat yönündedir.
"""

from __future__ import annotations

import dataclasses
import math
from collections import Counter
from typing import Any

Rect = tuple[float, float, float, float]

_MIN_GLYPHS = 12  # bundan az harfli sayfada çevirme kararı verilmez
_MIN_SHARE = 0.6


def norm_angle(deg: float) -> float:
    """(-180, 180] aralığında, 0.5° adımlı açı; yataya ≤3° yakın olan 0 sayılır."""
    a = (float(deg) + 180.0) % 360.0 - 180.0
    a = round(a * 2) / 2
    if abs(a) <= 3:
        return 0.0
    return 180.0 if a == -180.0 else a


def dominant_turn(glyphs: list[Any]) -> int:
    """Sayfadaki harflerin çoğu yan/ters ise düz okunması için eklenecek /Rotate (90/180/270), yoksa 0."""
    votes: Counter = Counter()
    for g in glyphs:
        if not (g.ch or "").strip():
            continue
        q = round(g.slope / 90.0) * 90
        if abs(g.slope - q) <= 10:
            votes[q % 360] += 1
        else:
            votes["diag"] += 1
    total = sum(votes.values())
    if total < _MIN_GLYPHS:
        return 0
    way, n = votes.most_common(1)[0]
    if way in (0, "diag") or n < total * _MIN_SHARE:
        return 0
    return (360 - int(way)) % 360


def rotate_point(x: float, y: float, deg: float, cx: float, cy: float) -> tuple[float, float]:
    """Ekran koordinatında (y aşağı) saat yönünde `deg` döndürür."""
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    dx, dy = x - cx, y - cy
    return cx + dx * c - dy * s, cy + dx * s + dy * c


def rotate_rect(rect: Rect, deg: float, cx: float, cy: float) -> Rect:
    x0, y0, x1, y1 = rect
    pts = [rotate_point(x, y, deg, cx, cy) for x in (x0, x1) for y in (y0, y1)]
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return (min(xs), min(ys), max(xs), max(ys))


def local_glyph(g: Any, angle: float, cx: float, cy: float) -> Any:
    """Harfi yerel düzleme taşır: köken döndürülür, kutu yatay yazı gibi yeniden kurulur."""
    ox, oy = rotate_point(g.ox, g.oy, -angle, cx, cy)
    asc = float(getattr(g.font, "ascent", 0.8))
    desc = float(getattr(g.font, "descent", -0.2))
    return dataclasses.replace(
        g, ox=ox, oy=oy, x0=ox, x1=ox + g.nat, y0=oy - asc * g.size, y1=oy - desc * g.size, slope=0.0,
    )


def split_by_angle(glyphs: list[Any], cx: float, cy: float) -> list[tuple[float, list[Any]]]:
    """Harfleri yazı açısına göre ayırır: [(0, yataylar), (90, yerel harfler), …]."""
    groups: dict[float, list[Any]] = {}
    for g in glyphs:
        groups.setdefault(norm_angle(g.slope), []).append(g)
    return [(a, gl if a == 0 else [local_glyph(g, a, cx, cy) for g in gl]) for a, gl in sorted(groups.items(), key=lambda kv: abs(kv[0]))]


def turn_pages(pdf: Any, turns: dict[int, int]) -> None:
    """`turns` = {sayfa dizini: eklenecek /Rotate}."""
    from src.pdfcore import pages as _pc

    for i, deg in turns.items():
        if 0 <= i < len(pdf.pages) and deg % 90 == 0 and deg % 360:
            page = pdf.pages[i]
            page.obj["/Rotate"] = (_pc.page_rotation(page) + deg) % 360


def parse_turns(raw: str | None) -> dict[int, int]:
    """Form alanından gelen {"sayfa": derece} JSON'u; geçersiz girdiler atlanır."""
    import json

    try:
        data = json.loads(raw or "{}")
        return {int(k): int(v) % 360 for k, v in data.items() if int(v) % 90 == 0}
    except Exception:
        return {}
