"""Metin katmanlı PDF → görünümü korunan, düzenlenebilir DOCX (bütün belge türleri).

Sayfa düzeni sinir ağıyla çözümlenmez; pdfplumber'ın verdiği harf, çizgi ve görsellerden kurulur.
Tablolar PDF'teki ölçüleriyle GERÇEK Word tablosu, yan yana sütunlar kenarlıksız tablo, diğer
yazılar normal paragraf olur. Kural: PDF'in bir sayfası Word'de de tek sayfadır.
  * sütun genişliği, satır yüksekliği, birleşik hücre, kenarlık kalınlığı/rengi, hücre dolgusu,
  * yazı tipi, punto, kalın/italik, renk, hizalama, dikey yazı,
  * logo ve görseller (vektör çizimler dahil) kendi yerinde,
  * her sayfanın içeriği, yinelenen başlık/imza bölümleri dahil, normal sayfa içeriğidir; Word üst/alt
    bilgisi OLUŞTURULMAZ (kullanıcı kararı: o bölümler doğrudan seçilip düzenlenebilmeli).
Tüm ölçüler nokta (pt), sayfanın sol üst köşesine göredir.
"""

from __future__ import annotations

import io
import math
import os
import re
import tempfile
from bisect import bisect_right
from collections import defaultdict
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
from xml.sax.saxutils import escape, quoteattr

from src.pdf_to_docx_digital import _clean_font_name

Box = Tuple[float, float, float, float]
_HarfListesi = List[Tuple[Dict[str, Any], Box]]  # (pdfplumber harfi, görünen kutusu)

_NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
    'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
    'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
)
_AYAR = {
    "vertical_strategy": "lines", "horizontal_strategy": "lines",
    "snap_tolerance": 4, "join_tolerance": 4, "intersection_tolerance": 6,
}
_XML_DISI = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]")
_SAYFA_PAYI = 16.0  # sayfanın son yazısının altında Word'ün yerleşim farkı için bırakılan pay (pt)
_EN_COK_SUTUN = 63  # Word sınırı


# Simge yazı tiplerinin özel kodları → her bilgisayarda görünen karşılıkları
_SIMGE = {
    0xB7: "•", 0xA7: "▪", 0x6C: "●", 0x6E: "■", 0x6F: "□", 0x71: "❑", 0x75: "◆", 0x76: "❖", 0xD8: "➢",
    0xFC: "✓", 0xFB: "✗", 0xFE: "☑", 0xA8: "☐", 0xE0: "→", 0xF0: "⇨", 0x2D: "–",
}


def _karakter(t: str) -> str:
    if t.startswith("(cid:"):
        return "•" if t in ("(cid:127)", "(cid:149)", "(cid:183)") else "\ufffd"
    if len(t) == 1 and 0xF000 <= ord(t) <= 0xF0FF:
        return _SIMGE.get(ord(t) - 0xF000, "•")
    return _XML_DISI.sub("", t)


def _tw(pt: float) -> int:
    return int(round(pt * 20))


def _renk(c: Any, uzay: Any = None) -> Optional[str]:
    """pdfplumber rengi → "RRGGBB"; desen/bilinmeyen → None."""
    if isinstance(c, (int, float)):
        c = (c,)
    if not isinstance(c, (tuple, list)) or not c or not all(isinstance(v, (int, float)) for v in c):
        return None
    v = [min(1.0, max(0.0, float(x))) for x in c]
    if len(v) == 1:
        g = 1 - v[0] if str(uzay) in ("Separation", "DeviceN") else v[0]
        v = [g, g, g]
    elif len(v) == 4:
        v = [(1 - x) * (1 - v[3]) for x in v[:3]]
    elif len(v) != 3:
        return None
    return "".join(f"{int(round(255 * x)):02X}" for x in v)


def _grupla(degerler: Sequence[float], tol: float) -> List[float]:
    out: List[List[float]] = []
    for d in sorted(degerler):
        if out and d - out[-1][-1] <= tol:
            out[-1].append(d)
        else:
            out.append([d])
    return [sum(g) / len(g) for g in out]


# ── Yazı ──────────────────────────────────────────────────────────────────────

_MADDE = re.compile(r"[•▪●■□❑◆❖➢✓✗☑☐→⇨–\-*]|\(?(\d{1,3}|[a-zA-ZçÇğıİöÖşŞüÜ]|[ivxIVX]{1,5})[.)]")


class _Harf:
    __slots__ = ("t", "x0", "x1", "taban", "boy", "stil")

    def __init__(self, t: str, x0: float, x1: float, taban: float, boy: float, stil: Tuple) -> None:
        self.t, self.x0, self.x1, self.taban, self.boy, self.stil = t, x0, x1, taban, boy, stil


class _Satir:
    __slots__ = ("parcalar", "x0", "x1", "taban", "boy", "bosluk", "ilk_kelime", "esneme", "harf", "aralar")

    def __init__(self, harfler: List[_Harf]) -> None:
        self.x0, self.x1 = harfler[0].x0, harfler[-1].x1
        self.boy = max(h.boy for h in harfler)
        self.taban = max(harfler, key=lambda h: h.boy).taban
        # parça: [metin, stil, sekme_x]; sekme_x → bu parçadan önce o konuma sekme
        self.parcalar: List[List[Any]] = []
        araliklar: List[float] = []
        self.aralar: List[float] = []
        onceki: Optional[_Harf] = None
        bosluk_var = False
        ilk_son: Optional[float] = None
        for h in harfler:
            if not h.t.strip():
                bosluk_var = True
                continue
            sekme = None
            if onceki is not None:
                ara = h.x0 - onceki.x1
                isaret = len(self.parcalar) == 1 and _MADDE.fullmatch(self.parcalar[0][0]) and ara > 0.5 * h.boy
                if isaret or ara > 2.5 * max(h.boy, onceki.boy):
                    sekme = h.x0
                    self.aralar.append(ara)
                elif bosluk_var or ara > 0.18 * h.boy:
                    araliklar.append(ara / max(1.0, h.boy))
                    self.aralar.append(ara)
                    self.parcalar[-1][0] += " "
                if ilk_son is None and (sekme is not None or bosluk_var or ara > 0.18 * h.boy):
                    ilk_son = onceki.x1
            if sekme is None and self.parcalar and self.parcalar[-1][1] == h.stil:
                self.parcalar[-1][0] += h.t
            else:
                self.parcalar.append([h.t, h.stil, sekme])
            onceki, bosluk_var = h, False
        dogal = sorted(h.x1 - h.x0 for h in harfler if h.t == " " and h.x1 > h.x0)
        # esneme: satırın iki yana yaslanırken kazandığı en (pt); eksi/sıfıra yakınsa satır ağzına kadar doludur
        self.esneme = (sum(araliklar) * self.boy - len(araliklar) * (dogal[len(dogal) // 2] if dogal else 0.27 * self.boy))
        self.harf = sum(len(p[0]) for p in self.parcalar)
        self.bosluk = sum(araliklar) / len(araliklar) if araliklar else 0.0
        self.ilk_kelime = (ilk_son if ilk_son is not None else self.x1) - self.x0

    @property
    def sekmeli(self) -> bool:
        return any(p[2] is not None for p in self.parcalar)

    def sekmeyi_kaldir(self) -> None:
        """İki yana yaslandığı için açılmış satır: aralıklar sekme değil, esnemiş boşluktur."""
        yeni: List[List[Any]] = []
        for m, st, sek in self.parcalar:
            if sek is not None and yeni:
                yeni[-1][0] += " "
            if yeni and yeni[-1][1] == st:
                yeni[-1][0] += m
            else:
                yeni.append([m, st, None])
        self.parcalar = yeni
        self.bosluk = sum(self.aralar) / len(self.aralar) / self.boy
        self.esneme = sum(self.aralar) - 0.28 * self.boy * len(self.aralar)
        self.ilk_kelime = min(self.ilk_kelime, self.x1 - self.x0)

    @property
    def madde(self) -> bool:
        """Yalnızca baştaki madde işaretinden sonra sekme var."""
        return len(self.parcalar) > 1 and bool(_MADDE.fullmatch(self.parcalar[0][0])) \
            and [p[2] is not None for p in self.parcalar].count(True) == 1


def _satirlar(harfler: List[_Harf]) -> List[_Satir]:
    kumeler: List[List[_Harf]] = []
    for h in sorted(harfler, key=lambda h: h.taban):
        if kumeler and abs(h.taban - kumeler[-1][0].taban) <= 0.35 * max(h.boy, kumeler[-1][0].boy):
            kumeler[-1].append(h)
        else:
            kumeler.append([h])
    out = []
    for k in kumeler:
        k.sort(key=lambda h: h.x0)
        temiz: List[_Harf] = []
        for h in k:
            # sahte kalın: aynı harf kıl payı kaydırılıp ikinci kez basılmış
            if h.t.strip() and any(o.t == h.t and abs(o.x0 - h.x0) < 0.12 * h.boy for o in temiz[-2:]):
                continue
            temiz.append(h)
        while temiz and not temiz[0].t.strip():
            temiz.pop(0)
        while temiz and not temiz[-1].t.strip():
            temiz.pop()
        if temiz:
            out.append(_Satir(temiz))
    return out


def _paragraflar(satirlar: List[_Satir], en: float, sayfa: bool = False, kol: float = 0.0) -> List[Dict[str, Any]]:
    """Satırları paragraflara toplar. Kendiliğinden alta kaymış satırlar tek paragrafta birleşir.

    en: metin alanının eni (sayfada sayfa eni). kol: yazı dar bir sütundaysa sütunun eni.
    """
    if not satirlar:
        return []
    sag_uc = max(s.x1 for s in satirlar)
    sinir = sag_uc if sayfa else max(sag_uc, en - 6.0)
    gruplar: List[List[_Satir]] = []
    for s in satirlar:
        g = gruplar[-1] if gruplar else None
        if g:
            o = g[-1]
            adim = s.taban - o.taban
            if (s.sekmeli and not o.sekmeli and abs(s.x0 - o.x0) < 1 and abs(s.x1 - o.x1) < 1 and len(o.aralar) > 2
                    and max(s.aralar) - min(s.aralar) < 1.5 and adim < 1.7 * s.boy):
                s.sekmeyi_kaldir()
            ayni = (
                abs(s.boy - o.boy) < 0.6 and 0.7 * s.boy < adim < 1.7 * s.boy
                and s.x0 < o.x1 and o.x0 < s.x1
                and (len(g) < 2 or abs(adim - (o.taban - g[-2].taban)) < 0.15 * s.boy)
                and s.parcalar[0][1] == o.parcalar[-1][1]
                and not s.sekmeli
                and (not o.sekmeli or (o.madde and len(g) == 1 and abs(s.x0 - (o.parcalar[1][2] or 0)) < 3.0))
                and s.ilk_kelime + 0.3 * s.boy > sinir - o.x1
                and (not sayfa or o.x1 - o.x0 > 0.45 * (kol or en))
            )
            if ayni:
                g.append(s)
                continue
        gruplar.append([s])

    out: List[Dict[str, Any]] = []
    for gi, g in enumerate(gruplar):
        x0, x1 = min(s.x0 for s in g), max(s.x1 for s in g)
        boy = max(s.boy for s in g)
        if len(g) > 1:
            lh = (g[-1].taban - g[0].taban) / (len(g) - 1)
        else:
            # Satırın %80'i taban çizgisinin üstünde, %20'si altındadır. Yer yetmiyorsa kısılır ama
            # harf boyunun altına inmez: Word sabit satır yüksekliğini aşan harfi keser.
            lh = 1.2 * boy
            if gi > 0:
                onceki = gruplar[gi - 1][-1]
                lh = min(lh, (g[0].taban - onceki.taban - 0.24 * onceki.boy) / 0.8)
            if gi + 1 < len(gruplar):
                sonraki = gruplar[gi + 1][0]
                lh = min(lh, max(boy, (sonraki.taban - g[0].taban - 0.8 * sonraki.boy) / 0.2))
            lh = max(lh, boy)
        hiza, sol, sag, ilk = "left", x0, 0.0, 0.0
        # Hücreyi dolduran tek satır da tesadüfen ortada görünür → belirgin kenar payı aranır.
        ortali = all(abs((s.x0 + s.x1) / 2 - en / 2) < 2.0 for s in g) and (
            any(s.x0 - x0 > 8.0 for s in g) if len(g) > 1 else x0 > max(8.0, 0.1 * en))
        kendi_orta = len(g) > 1 and any(s.x0 - x0 > 8.0 for s in g) and all(
            abs((s.x0 + s.x1) - (x0 + x1)) < 2.5 for s in g)
        if kendi_orta and not ortali:
            hiza, sol, sag = "center", max(0.0, x0 - 2.0), max(0.0, en - x1 - 2.0)
        elif ortali and not any(s.sekmeli for s in g):
            hiza, sol = "center", 0.0
        elif not sayfa and len(g) == 1 and en - x1 < 0.35 * x0 and en - x1 < 12 and x0 > 12:
            hiza, sol, sag = "right", 0.0, max(0.0, en - x1)
        elif len(g) > 1:
            if len(g) > 2 or g[0].x0 < g[1].x0 - 1 or g[0].x0 > g[1].x0 + 1:
                devam = min(s.x0 for s in g[1:])
                sol, ilk = devam, g[0].x0 - devam
            if all(abs(s.x1 - x1) < 1.5 for s in g[:-1]) and (len(g) > 3 or max(s.esneme for s in g[:-1]) > 2.0):
                hiza = "both"
            # Sağ sınır: sıradaki sözcüğün sığmayacağı en geniş yer (sıkıştırılmış satır erken kırılmasın).
            serbest = min(a.x1 + b.ilk_kelime for a, b in zip(g, g[1:], strict=False))
            sag = max(0.0, en - (x1 + 0.3 if hiza == "both" else max(x1 + 1.5, serbest)))
        parcalar: List[List[Any]] = []
        for si, s in enumerate(g):
            sik = 0
            son_dolu = si == len(g) - 1 and s.x1 > x1 - 1.5
            if hiza == "both" and son_dolu and s.esneme > 2.0:
                # Paragraf sonraki sayfada/sütunda sürüyor: Word son satırı yaslamaz, harf arası açılarak doldurulur.
                sik = -min(20, int((s.esneme - 1.5) / (0.05 * max(1, s.harf))))
            elif (hiza == "both" and si < len(g) - 1 or son_dolu) and len(g) > 1 and s.esneme < 1.5:
                # Ağzına kadar dolu satırın son sözcüğü Word'de alta kaymasın: harf arası gözle
                # seçilmeyecek kadar (en çok 0,2 pt) kısılır.
                sik = min(4, math.ceil((1.5 - s.esneme) / (0.05 * max(1, s.harf))))
            if parcalar:
                parcalar[-1][0] += " "
            for m, st, sek in s.parcalar:
                st = (*st, sik)
                if parcalar and sek is None and parcalar[-1][1] == st:
                    parcalar[-1][0] += m
                else:
                    parcalar.append([m, st, sek])
        out.append({
            "p": parcalar, "x0": x0, "x1": x1, "tek": len(g) == 1, "hiza": hiza, "sayfa_orta": ortali, "sol": sol, "sag": sag, "ilk": ilk, "lh": lh,
            "ust": g[0].taban - 0.8 * lh, "alt": g[-1].taban + 0.2 * lh,
        })
    return out


# ── Sayfa çözümleme ───────────────────────────────────────────────────────────

class _Kenarlar:
    """Sayfadaki yatay/dikey çizgiler; bir hücre kenarının kalınlık ve rengini söyler."""

    def __init__(self) -> None:
        self.kova: Dict[Tuple[str, int], List[Tuple[float, float, float, float, str]]] = defaultdict(list)

    def ekle(self, yon: str, konum: float, a: float, b: float, kalin: float, renk: Optional[str]) -> None:
        if b - a > 0.5 and renk:
            self.kova[(yon, int(konum // 4))].append((konum, a, b, min(4.0, kalin or 0.5), renk))

    def bul(self, yon: str, konum: float, a: float, b: float) -> Optional[Tuple[float, str, bool]]:
        k = int(konum // 4)
        uygun = [
            s for i in (k - 1, k, k + 1) for s in self.kova.get((yon, i), ())
            if abs(s[0] - konum) <= 3.0 and min(b, s[2]) - max(a, s[1]) > 0
        ]
        ort, son = 0.0, a
        for s in sorted(uygun, key=lambda s: s[1]):
            bas, bit = max(son, s[1]), min(b, s[2])
            if bit > bas:
                ort += bit - bas
                son = bit
        if ort < 0.5 * (b - a):
            return None
        genis = [s for s in uygun if min(b, s[2]) - max(a, s[1]) > 0.5 * min(b - a, s[2] - s[1])] or uygun
        kalin = max(s[0] + s[3] / 2 for s in genis) - min(s[0] - s[3] / 2 for s in genis)
        # çift çizgi: arada boşluk bırakan iki ince çizgi
        uc = sorted((s[0] - s[3] / 2, s[0] + s[3] / 2) for s in genis)
        dolu_son, cift = uc[0][1], False
        for a, b2 in uc[1:]:
            cift = cift or a - dolu_son > 0.25
            dolu_son = max(dolu_son, b2)
        return min(4.5, max(0.25, kalin)), max(genis, key=lambda s: s[2] - s[1])[4], cift


def _nesne_kutusu(o: Dict[str, Any], ox: float, oy: float) -> Box:
    return (o["x0"] - ox, o["top"] - oy, o["x1"] - ox, o["bottom"] - oy)


def _icinde(ic: Box, dis: Box, tol: float = 0.0) -> bool:
    return ic[0] >= dis[0] - tol and ic[1] >= dis[1] - tol and ic[2] <= dis[2] + tol and ic[3] <= dis[3] + tol


def _kesisir(a: Box, b: Box, pay: float = 0.0) -> bool:
    return a[0] < b[2] - pay and a[2] > b[0] + pay and a[1] < b[3] - pay and a[3] > b[1] + pay


def _stil(ch: Dict[str, Any], boy: float, onbellek: Dict[str, Tuple[str, bool, bool]]) -> Tuple:
    ham = str(ch.get("fontname") or "")
    if ham not in onbellek:
        ad = ham.lower()
        onbellek[ham] = (
            _clean_font_name(ham),
            any(k in ad for k in ("bold", "black", "heavy")),
            "italic" in ad or "oblique" in ad,
        )
    return (*onbellek[ham], max(1.0, round(boy * 2) / 2), _renk(ch.get("non_stroking_color"), ch.get("ncs")) or "000000")


class _Izgara:
    """Dikeyde kesişen tablo(lar)ın ortak ızgarası → tek Word tablosu."""

    def __init__(self, hucreler: List[Box], ek_x: Sequence[float]) -> None:
        self.xs = _grupla([v for h in hucreler for v in (h[0], h[2])] + list(ek_x), 3.0)
        self.ys = _grupla([v for h in hucreler for v in (h[1], h[3])], 3.0)
        self.nc, self.nr = len(self.xs) - 1, len(self.ys) - 1
        if self.nc < 1 or self.nr < 1:
            raise ValueError("ızgara kurulamadı")
        if self.nc > _EN_COK_SUTUN:
            raise ValueError("Word tablosu için sütun sayısı fazla")
        self.harita: List[List[int]] = [[-1] * self.nc for _ in range(self.nr)]
        self.hucre: List[Tuple[int, int, int, int]] = []  # r0, c0, r1, c1 (bitiş hariç)

        def en_yakin(dizi: List[float], v: float) -> int:
            return min(range(len(dizi)), key=lambda i: abs(dizi[i] - v))

        for h in sorted(hucreler, key=lambda h: (h[2] - h[0]) * (h[3] - h[1])):
            c0, c1 = en_yakin(self.xs, h[0]), en_yakin(self.xs, h[2])
            r0, r1 = en_yakin(self.ys, h[1]), en_yakin(self.ys, h[3])
            if c1 <= c0 or r1 <= r0:
                continue
            if any(self.harita[r][c] >= 0 for r in range(r0, r1) for c in range(c0, c1)):
                continue  # içinde başka hücre olan dış çerçeve
            self._yerlestir(r0, c0, r1, c1)
        dolu_sayi = len(self.hucre)
        for c in range(self.nc):  # tablonun yanındaki sütun boydan boya tek hücredir
            if all(self.harita[r][c] < 0 for r in range(self.nr)):
                self._yerlestir(0, c, self.nr, c + 1)
        for r in range(self.nr):  # boşta kalan alan: satır içinde bitişik olanlar tek hücre
            c = 0
            while c < self.nc:
                if self.harita[r][c] >= 0:
                    c += 1
                    continue
                e = c
                while e < self.nc and self.harita[r][e] < 0:
                    e += 1
                self._yerlestir(r, c, r + 1, e)
                c = e
        # Okuma sırası: aynı tablo her sayfada aynı sırayla karşılaştırılabilsin (üst/alt bilgi).
        yeni = sorted(range(len(self.hucre)), key=lambda i: self.hucre[i])
        yer = {eski: i for i, eski in enumerate(yeni)}
        self.hucre = [self.hucre[i] for i in yeni]
        self.bos = {i for i, eski in enumerate(yeni) if eski >= dolu_sayi}  # tabloda karşılığı olmayan alanlar
        self.harita = [[yer[v] for v in satir] for satir in self.harita]

    def _yerlestir(self, r0: int, c0: int, r1: int, c1: int) -> None:
        for r in range(r0, r1):
            for c in range(c0, c1):
                self.harita[r][c] = len(self.hucre)
        self.hucre.append((r0, c0, r1, c1))

    @property
    def kutu(self) -> Box:
        return (self.xs[0], self.ys[0], self.xs[-1], self.ys[-1])

    def hucre_kutusu(self, i: int) -> Box:
        r0, c0, r1, c1 = self.hucre[i]
        return (self.xs[c0], self.ys[r0], self.xs[c1], self.ys[r1])

    def bul(self, x: float, y: float) -> int:
        c = min(self.nc - 1, max(0, bisect_right(self.xs, x) - 1))
        r = min(self.nr - 1, max(0, bisect_right(self.ys, y) - 1))
        return self.harita[r][c]


class _Resimci:
    """Sayfadan bölge görüntüsü alır; istenirse yazılar çıkarılmış hâlinden."""

    def __init__(self, pdf_path: str, password: Optional[str]) -> None:
        self.yol, self.sifre = pdf_path, password
        self.okur: Any = None
        self.yazisiz: Tuple[int, Any] = (-1, None)
        self.korunan: List[Box] = []

    def gorunmez_yazi(self, i: int) -> bool:
        """Sayfadaki yazı, tarama görüntüsünün altına gizlenmiş OCR katmanı mı?"""
        from src.pdfcore import content as _ct
        from src.pdfcore import pages as _pc

        try:
            with _pc.open_pdf(self.yol, self.sifre) as pdf:
                gl = _ct.scan_page(pdf, pdf.pages[i]).glyphs
            return bool(gl) and sum(g.mode == 3 for g in gl) > 0.9 * len(gl)
        except Exception:
            return False

    def _yazisiz(self, i: int, w: float, h: float) -> Any:
        if self.yazisiz[0] != i:
            from src.pdfcore import PdfiumReader
            from src.pdfcore import content as _ct
            from src.pdfcore import pages as _pc

            self._yazisiz_kapat()
            with _pc.open_pdf(self.yol, self.sifre) as pdf:
                tek = _pc.new_pdf()
                tek.pages.append(pdf.pages[i])
                koru = self.korunan

                def sil(gl: Any) -> bool:
                    x, y = (gl.x0 + gl.x1) / 2, (gl.y0 + gl.y1) / 2
                    return not any(k[0] - 0.5 <= x <= k[2] + 0.5 and k[1] - 0.5 <= y <= k[3] + 0.5 for k in koru) \
                        or abs(gl.slope) < 3.0

                _ct.remove_in_rects(tek, tek.pages[0], [(-5.0, -5.0, w + 5.0, h + 5.0)],
                                    text=True, paths=False, images=False, glyph_filter=sil)
                self.yazisiz = (i, PdfiumReader(_pc.pdf_to_bytes(tek)))
        return self.yazisiz[1]

    def al(self, i: int, kutu: Box, w: float, h: float, dpi: float, yazisiz: bool) -> Optional[bytes]:
        from src.pdfcore import PdfiumReader

        try:
            if yazisiz:
                okur, sayfa = self._yazisiz(i, w, h), 0
            else:
                if self.okur is None:
                    self.okur = PdfiumReader(self.yol, self.sifre)
                okur, sayfa = self.okur, i
            im = okur.render(sayfa, dpi=dpi, crop=kutu).convert("RGB")
            if all(a >= 253 for a, _ in im.getextrema()):
                return None  # bembeyaz: görünür bir şey yok
            buf = io.BytesIO()
            im.save(buf, "PNG", optimize=True)
            if buf.tell() > 150_000:
                j = io.BytesIO()
                im.save(j, "JPEG", quality=90)
                if j.tell() < buf.tell():
                    buf = j
            return buf.getvalue()
        except Exception as e:
            print(f"[pdf_layout_to_docx] görsel alınamadı (sayfa {i + 1}): {e}")
            return None

    def _yazisiz_kapat(self) -> None:
        if self.yazisiz[1] is not None:
            self.yazisiz[1].close()
        self.yazisiz = (-1, None)

    def kapat(self) -> None:
        self._yazisiz_kapat()
        if self.okur is not None:
            self.okur.close()


def _kumele(kutular: List[Box], w: float, h: float) -> List[Box]:
    """Birbirine değen/yakın çizimleri tek bölgede toplar (4 pt'lik ızgarada taşırma)."""
    adim = 4.0
    izgara: Dict[Tuple[int, int], List[int]] = defaultdict(list)
    for i, b in enumerate(kutular):
        for gx in range(int(max(0, b[0]) // adim), int(min(w, b[2]) // adim) + 1):
            for gy in range(int(max(0, b[1]) // adim), int(min(h, b[3]) // adim) + 1):
                izgara[(gx, gy)].append(i)
    out: List[Box] = []
    gorulen = set()
    for bas in izgara:
        if bas in gorulen:
            continue
        gorulen.add(bas)
        yigin, uyeler = [bas], set()
        while yigin:
            gx, gy = yigin.pop()
            uyeler.update(izgara[(gx, gy)])
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    k = (gx + dx, gy + dy)
                    if k in izgara and k not in gorulen:
                        gorulen.add(k)
                        yigin.append(k)
        out.append((min(kutular[i][0] for i in uyeler), min(kutular[i][1] for i in uyeler),
                    max(kutular[i][2] for i in uyeler), max(kutular[i][3] for i in uyeler)))
    return out


def _sayfa_modeli(page: Any, no: int, resimci: _Resimci) -> Dict[str, Any]:
    # Görünen alan kırpma kutusudur; pdfplumber koordinatları ise ortam kutusuna göredir.
    mk, kk = page.mediabox, page.cropbox
    gk = (max(mk[0], kk[0]), max(mk[1], kk[1]), min(mk[2], kk[2]), min(mk[3], kk[3]))
    if gk[2] - gk[0] < 1 or gk[3] - gk[1] < 1:
        gk = mk
    ox, oy, W, H = float(gk[0]), float(gk[1]), float(gk[2] - gk[0]), float(gk[3] - gk[1])
    sayfa_k: Box = (0.0, 0.0, W, H)

    # 0) Harfler
    fontlar: Dict[str, Tuple[str, bool, bool]] = {}
    harfler: List[Tuple[Dict[str, Any], Box]] = []
    egik: List[Box] = []  # eğik (filigran) ve tablo dışı dikey yazı: resim olarak yerinde kalır
    for ch in page.chars:
        k = _nesne_kutusu(ch, ox, oy)
        if ch.get("text") and _kesisir(k, sayfa_k):
            m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
            if min(abs(m[0]), abs(m[1])) > 0.05 * max(abs(m[0]), abs(m[1])):
                if ch["text"].strip():
                    egik.append(k)
            else:
                harfler.append((ch, k))
    buyuk_resim = any((im["x1"] - im["x0"]) * (im["bottom"] - im["top"]) > 0.6 * W * H for im in page.images)
    if harfler and buyuk_resim and resimci.gorunmez_yazi(no):
        harfler, egik = [], []
    yazi_kutulari = [k for ch, k in harfler if ch["text"].strip()]
    sekiller = [
        _nesne_kutusu(o, ox, oy) for o in list(page.rects) + list(page.curves)
        if (o.get("object_type") == "curve" and o.get("fill")) or
        (o.get("fill") and _renk(o.get("non_stroking_color")) not in (None, "FFFFFF")
         and min(o["x1"] - o["x0"], o["bottom"] - o["top"]) >= 3.0)
    ]

    # 1) Tablolar
    cizim: List[Box] = []
    ham: List[Tuple[Box, List[Box]]] = []
    for t in page.find_tables(table_settings=_AYAR):
        hs = [(c[0] - ox, c[1] - oy, c[2] - ox, c[3] - oy) for c in t.cells]
        ham.append(((t.bbox[0] - ox, t.bbox[1] - oy, t.bbox[2] - ox, t.bbox[3] - oy), hs))
    tablolar = []
    for i, (b, hs) in enumerate(ham):
        if len(hs) == 1:
            kucuk = b[2] - b[0] < 18 and b[3] - b[1] < 18  # onay kutusu
            kapsar = any(j != i and _icinde(o[0], b, 1.0) for j, o in enumerate(ham)
                         if o[0][2] - o[0][0] >= 18 or o[0][3] - o[0][1] >= 18)
            if kucuk or kapsar or (b[2] - b[0]) * (b[3] - b[1]) > 0.6 * W * H:
                continue
        # İçinde yazı olmayan, renkli şekilli ızgara tablo değil çizimdir (grafik, ilerleme çubuğu, şerit).
        if not any(_kesisir(k, b, 0.5) for k in yazi_kutulari):
            if b[3] - b[1] < 9 or any(_kesisir(x, b, 0.5) for x in sekiller):
                cizim.append(b)
                continue
        tablolar.append((b, hs))
    tablolar.sort(key=lambda t: t[0][1])

    # 2) Kaplar: sayfanın kendisi + yan yana sütunların her biri. Tablo ve yazı kendi kabında dizilir.
    kaplar, bant_listesi = _kaplara_ayir(harfler, tablolar, W)
    hucre_harf: Dict[Tuple[int, int], _HarfListesi] = defaultdict(list)
    izgaralar: List[_Izgara] = []
    for kap in kaplar:
        gruplar: List[List[Any]] = []  # [ust, alt, hücreler]
        for b, hs in kap["tablolar"]:
            if gruplar and b[1] < gruplar[-1][1] - 2.0:
                gruplar[-1][1] = max(gruplar[-1][1], b[3])
                gruplar[-1][2].extend(hs)
            else:
                gruplar.append([b[1], b[3], list(hs)])
        gor = [k for ch, k in kap["harfler"] if ch["text"].strip()]
        kap["izgara"] = []
        for ust, alt, hs in gruplar:
            sol, sag = min(h[0] for h in hs), max(h[2] for h in hs)
            # Tablonun YANINDAKİ yazı kaybolmasın: ızgara o yöne kenarlıksız sütunla genişler.
            yan = [k for k in gor if ust < (k[1] + k[3]) / 2 < alt]
            ek = []
            if any((k[0] + k[2]) / 2 < sol for k in yan):
                ek.append(max(0.0, min(k[0] for k in yan) - 2.0))
            if any((k[0] + k[2]) / 2 > sag for k in yan):
                ek.append(min(W, max(k[2] for k in yan) + 2.0))
            kap["izgara"].append(len(izgaralar))
            izgaralar.append(_Izgara(hs, ek))
        kap["serbest"] = defaultdict(list)
        ustler = [izgaralar[gi].kutu[1] for gi in kap["izgara"]]
        for ch, k in kap["harfler"]:
            ym = (k[1] + k[3]) / 2
            sira = bisect_right(ustler, ym) - 1
            gi = kap["izgara"][sira] if sira >= 0 else -1
            if gi >= 0 and ym < izgaralar[gi].kutu[3]:
                hucre_harf[(gi, izgaralar[gi].bul((k[0] + k[2]) / 2, ym))].append((ch, k))
                continue
            m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
            if abs(m[1]) > 0.05 * abs(m[0]):
                if ch["text"].strip():
                    egik.append(k)
            else:
                kap["serbest"][sira].append((ch, k))
    cizim += egik
    resimci.korunan = egik

    # 3) Çizimler: kenarlık mı, hücre dolgusu mu, yoksa resim mi (vektör logo, onay kutusu, şerit)
    kenar = _Kenarlar()
    dolgular: List[Tuple[Box, str]] = []
    serit: List[Dict[str, Any]] = []  # serbest çizgi ve boş çerçeveler: Word şekli olarak çizilir

    def tabloda(b: Box) -> Optional[_Izgara]:
        for g in izgaralar:
            if _icinde(b, g.kutu, 4.0):
                return g
        return None

    for o in list(page.lines) + list(page.rects) + list(page.curves):
        b = _nesne_kutusu(o, ox, oy)
        if not _kesisir((b[0] - 0.1, b[1] - 0.1, b[2] + 0.1, b[3] + 0.1), sayfa_k):
            continue
        en, boy = b[2] - b[0], b[3] - b[1]
        dolu = _renk(o.get("non_stroking_color")) if o.get("fill") else None
        cizgi = _renk(o.get("stroking_color")) if o.get("stroke") else None
        if max(en, boy) < 1.0 or not (dolu or cizgi or o.get("fill")):
            continue
        g = tabloda(b)
        kalin = float(o.get("linewidth") or 0.75)  # 0: PDF'te belirtilmemiş
        egri = o.get("object_type") == "curve"
        if min(en, boy) < 3.0 and not (egri and max(en, boy) < 12):
            renk = cizgi or dolu
            if boy <= en:
                kenar.ekle("h", (b[1] + b[3]) / 2, b[0], b[2], max(boy, kalin if cizgi else 0.25), renk)
            else:
                kenar.ekle("v", (b[0] + b[2]) / 2, b[1], b[3], max(en, kalin if cizgi else 0.25), renk)
            if g is not None:  # tablo aralığında ama hiçbir hücreye ait olmayan çizgi (yandaki kutu gibi)
                hi = g.bul((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)
                hk = g.hucre_kutusu(hi)
                uzak = min(abs(b[1] - hk[1]), abs(b[1] - hk[3])) if boy <= en else min(abs(b[0] - hk[0]), abs(b[0] - hk[2]))
                kisa = max(en, boy) < 0.5 * ((hk[2] - hk[0]) if boy <= en else (hk[3] - hk[1]))
                if hi in g.bos and (uzak > 3.0 or kisa):
                    g = None
            if g is None and renk != "FFFFFF":
                
                kal = max(0.25, kalin if cizgi else min(en, boy))
                if boy <= en:
                    yc = (b[1] + b[3]) / 2
                    kk2 = (b[0], yc - kal / 2, b[2], yc + kal / 2)
                else:
                    xc = (b[0] + b[2]) / 2
                    kk2 = (xc - kal / 2, b[1], xc + kal / 2, b[3])
                serit.append({"k": kk2, "renk": renk, "on": False})
            continue
        if egri:
            if (dolu and dolu != "FFFFFF") or cizgi:
                cizim.append(b)
            continue
        if cizgi:
            for y in (b[1], b[3]):
                kenar.ekle("h", y, b[0], b[2], kalin, cizgi)
            for x in (b[0], b[2]):
                kenar.ekle("v", x, b[1], b[3], kalin, cizgi)
        if g is not None:
            if en < 18 and boy < 18 and (cizgi or dolu not in (None, "FFFFFF")):
                h = g.hucre_kutusu(g.bul((b[0] + b[2]) / 2, (b[1] + b[3]) / 2))
                if en * boy < 0.5 * (h[2] - h[0]) * (h[3] - h[1]):
                    cizim.append(b)
                    continue
            if dolu:
                dolgular.append((b, dolu))
        elif dolu and dolu != "FFFFFF":
            cizim.append(b)
        elif cizgi:  # içi boş çerçeve: yalnız dört kenarı
            serit.append({"k": b, "renk": cizgi, "cerceve": kalin, "on": False})

    gorsel_dpi: List[Tuple[Box, float]] = []
    for im in page.images:
        b = _nesne_kutusu(im, ox, oy)
        b = (max(0.0, b[0]), max(0.0, b[1]), min(W, b[2]), min(H, b[3]))
        if b[2] - b[0] < 1 or b[3] - b[1] < 1:
            continue
        ppi = 72.0 * float((im.get("srcsize") or (0, 0))[0] or 0) / max(1.0, b[2] - b[0])
        gorsel_dpi.append((b, min(300.0, max(200.0, ppi))))
        cizim.append(b)

    bolgeler = _kumele(cizim, W, H)
    serit = [x for x in serit if not any(_icinde(x["k"], b, 2.0) for b in bolgeler)]  # çizimin kendi çizgileri
    if len(serit) > 300:  # teknik çizim gibi: tek tek şekil yerine resim
        bolgeler += _kumele([(k[0] - 1, k[1] - 1, k[2] + 1, k[3] + 1) for k in (x["k"] for x in serit)], W, H)
        serit = []
    resimler: List[Dict[str, Any]] = []
    for b in bolgeler:
        b = (max(0.0, b[0] - 0.5), max(0.0, b[1] - 0.5), min(W, b[2] + 0.5), min(H, b[3] + 0.5))
        if b[2] - b[0] < 0.8 or b[3] - b[1] < 0.8:
            continue
        dpi = max([d for k, d in gorsel_dpi if _kesisir(k, b)] or [220.0])
        if (b[2] - b[0]) * (b[3] - b[1]) > 0.5 * W * H:
            dpi = 150.0
        veri = resimci.al(no, b, W, H, dpi, any(_kesisir(k, b, 0.3) for k in yazi_kutulari))
        if veri:
            resimler.append({"k": b, "veri": veri, "on": False})
    resimler += serit

    # 4) Blokları kur
    tablo_blok: List[Dict[str, Any]] = []
    for gi, g in enumerate(izgaralar):
        ortu: Dict[int, Dict[str, float]] = defaultdict(dict)
        for b, renk in dolgular:
            if not _kesisir(b, g.kutu):
                continue
            r = max(0, bisect_right(g.ys, b[1] + 0.5) - 1)
            gorulen = set()
            while r < g.nr and g.ys[r] < b[3]:
                for hi in set(g.harita[r]) - gorulen:
                    gorulen.add(hi)
                    hk = g.hucre_kutusu(hi)
                    a = max(0.0, min(b[2], hk[2]) - max(b[0], hk[0])) * max(0.0, min(b[3], hk[3]) - max(b[1], hk[1]))
                    if a > 0:
                        d = ortu[hi]
                        d[renk] = d.pop(renk, 0.0) + a / ((hk[2] - hk[0]) * (hk[3] - hk[1]))
                r += 1
        hucreler = []
        for hi in range(len(g.hucre)):
            hk = g.hucre_kutusu(hi)
            dolgu = None
            for renk, oran in ortu.get(hi, {}).items():
                if oran >= 0.45:
                    dolgu = renk
            hucreler.append({
                "yer": g.hucre[hi], "dolgu": None if dolgu == "FFFFFF" else dolgu, "resim": None,
                "kenar": {
                    "top": kenar.bul("h", hk[1], hk[0], hk[2]), "left": kenar.bul("v", hk[0], hk[1], hk[3]),
                    "bottom": kenar.bul("h", hk[3], hk[0], hk[2]), "right": kenar.bul("v", hk[2], hk[1], hk[3]),
                },
                **_hucre_yazisi(hucre_harf.get((gi, hi), []), hk, ox, oy, fontlar),
            })
        aday: Dict[int, List[Dict[str, Any]]] = defaultdict(list)
        for rs in resimler:
            b = rs["k"]
            mx, my = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
            if g.kutu[0] <= mx <= g.kutu[2] and g.kutu[1] <= my <= g.kutu[3]:
                hi = g.bul(mx, my)
                rs["on"] = hucreler[hi]["dolgu"] is not None and not any(_kesisir(k, b, 0.3) for k in yazi_kutulari)
                if "veri" in rs and _icinde(b, g.hucre_kutusu(hi), 1.5):
                    aday[hi].append(rs)
        for hi, rl in aday.items():
            if len(rl) == 1 and not hucreler[hi]["par"] and not any(_kesisir(k, rl[0]["k"]) for k in egik):
                hucreler[hi]["resim"] = rl[0]
                resimler = [r for r in resimler if r is not rl[0]]
        tablo_blok.append({"tur": "tablo", "ust": g.kutu[1], "alt": g.kutu[3], "g": g, "h": hucreler})

    for kap in kaplar:
        bl = kap["bloklar"] = [tablo_blok[gi] for gi in kap["izgara"]]
        for hl in kap["serbest"].values():
            sl = _satirlar([_harf(ch, k, 0, (0.0, 0.0), oy, ox, fontlar) for ch, k in hl])
            for p in _paragraflar(sl, W, sayfa=True, kol=kap["en"]):
                bl.append({"tur": "yazi", "ust": p["ust"], "alt": p["alt"], "p": p})
        bl.sort(key=lambda b: b["ust"])
    bloklar = kaplar[0]["bloklar"]
    for xs, sutunlar in bant_listesi:
        ic = [kaplar[i]["bloklar"] for i in sutunlar]
        if any(ic):
            bloklar.append(_bant_blogu(xs, ic))
    bloklar.sort(key=lambda b: b["ust"])
    return {"w": W, "h": H, "bloklar": bloklar, "resimler": resimler}


def _bantlar(harfler: _HarfListesi) -> List[Tuple[_HarfListesi, Optional[List[float]]]]:
    """Serbest yazıyı yukarıdan aşağı parçalara ayırır: (harfler, sütun sınırları | None).

    Sütun: en az üç satır boyunca hiçbir yazının kesmediği dikey boşluk. Satırları karşılıklı
    hizalı kısa yazılar (form satırı, çizgisiz liste) sütun sayılmaz; onlar sekmeyle yazılır.
    """
    satirlar: List[List[Any]] = []  # [orta, yükseklik, harfler, dolu aralıklar]
    for ch, k in sorted(harfler, key=lambda h: (h[1][1] + h[1][3]) / 2):
        y, b = (k[1] + k[3]) / 2, k[3] - k[1]
        if satirlar and abs(y - satirlar[-1][0]) <= 0.35 * max(b, satirlar[-1][1]):
            satirlar[-1][2].append((ch, k))
        else:
            satirlar.append([y, b, [(ch, k)]])
    satirlar = [s for s in satirlar if any(ch["text"].strip() for ch, _ in s[2])]
    for s in satirlar:
        dolu: List[List[float]] = []
        for a, b in sorted((k[0], k[2]) for ch, k in s[2] if ch["text"].strip()):
            if dolu and a - dolu[-1][1] < 0.45 * s[1]:
                dolu[-1][1] = max(dolu[-1][1], b)
            else:
                dolu.append([a, b])
        s.append(dolu)

    def bosluklar(dolu: List[List[float]]) -> List[Tuple[float, float]]:
        u = [-1e6] + [v for d in dolu for v in d] + [1e6]
        return [(u[i], u[i + 1]) for i in range(0, len(u), 2)]

    def yan_yana(par: List[List[Any]], x: float) -> bool:
        sol = [(s[0], d) for s in par for d in s[3] if d[1] <= x]
        sag = [(s[0], d) for s in par for d in s[3] if d[0] >= x]
        ys, yg = {y for y, _ in sol}, {y for y, _ in sag}
        if len(ys) < 3 or len(yg) < 3:
            return False
        if min(max(ys), max(yg)) - max(min(ys), min(yg)) <= 0:
            return False  # alt alta duruyorlar, yan yana değil
        ortak = len(ys & yg) / min(len(ys), len(yg))

        def orta_en(l: List[Any], b: float) -> float:
            """Satır eninin ortancası; içinde tablo sütunu gibi büyük boşluk olan satır 0 sayılır."""
            ys2: Dict[float, List[List[float]]] = defaultdict(list)
            for y, d in l:
                ys2[y].append(d)
            enler = []
            for ds in ys2.values():
                ds.sort()
                acik = max([v[0] - u[1] for u, v in zip(ds, ds[1:], strict=False)] + [0.0])
                enler.append(0.0 if acik > 2.0 * b else ds[-1][1] - ds[0][0])
            return sorted(enler)[len(enler) // 2]

        sol_kenar, sag_kenar = min(d[0] for _, d in sol), max(d[1] for _, d in sag)
        toplam = max(1.0, sag_kenar - sol_kenar)
        return ortak < 0.5 or (min(len(ys), len(yg)) >= 4 and min(orta_en(sol, par[0][1]), orta_en(sag, par[0][1])) > 0.28 * toplam)

    out: List[Tuple[_HarfListesi, Optional[List[float]]]] = []
    duz: _HarfListesi = []
    i, n = 0, len(satirlar)
    while i < n:
        ortak = bosluklar(satirlar[i][3])
        j, en_iyi = i + 1, None
        while j < n:
            b2 = bosluklar(satirlar[j][3])
            yeni = [(max(a[0], b[0]), min(a[1], b[1])) for a in ortak for b in b2]
            ortak = [v for v in yeni if v[1] - v[0] >= 9.0]
            ic = [v for v in ortak if v[0] > -1e5 and v[1] < 1e5]
            if not ic and not any(v[0] > -1e5 or v[1] < 1e5 for v in ortak):
                break
            if ic:
                par = satirlar[i:j + 1]
                sinir = [(a + b) / 2 for a, b in ic if yan_yana(par, (a + b) / 2)]
                if sinir:
                    en_iyi = (j, sinir)
            j += 1
        # İlk satır sütunların üstündeki bir başlıksa (tek başına, yan tarafı boş) bant ondan sonra başlar.
        if en_iyi and len(satirlar[i][3]) == 1 and i + 1 < n:
            kalan = satirlar[i + 1:en_iyi[0] + 1]
            d = satirlar[i][3][0]
            if all(yan_yana(kalan, x) for x in en_iyi[1]) and satirlar[i + 1][0] - satirlar[i][0] > 2.2 * satirlar[i][1] \
                    and not any(k[3][0][0] > d[1] for k in kalan[:1]):
                en_iyi = None
        if en_iyi is None:
            duz += satirlar[i][2]
            i += 1
            continue
        if duz:
            out.append((duz, None))
            duz = []
        out.append(([h for s in satirlar[i:en_iyi[0] + 1] for h in s[2]], sorted(en_iyi[1])))
        i = en_iyi[0] + 1
    if duz:
        out.append((duz, None))
    return out


def _kaplara_ayir(harfler: _HarfListesi, tablolar: List[Any], W: float) -> Tuple[List[Dict[str, Any]], List[Any]]:
    """(kaplar, bantlar): kaplar[0] sayfadır; her bant (sütun sınırları, sütun kaplarının sıraları)."""
    def kap(hl: _HarfListesi, tl: List[Any], en: float) -> Dict[str, Any]:
        return {"harfler": hl, "tablolar": tl, "en": en}

    disarda: _HarfListesi = []
    for ch, k in harfler:
        m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
        x, y = (k[0] + k[2]) / 2, (k[1] + k[3]) / 2
        if abs(m[1]) <= 0.05 * abs(m[0]) and not any(b[0] <= x <= b[2] and b[1] <= y <= b[3] for b, _ in tablolar):
            disarda.append((ch, k))
    # Tablo satırları da yazı gibi yer kaplar; sütun boşluğu bir tabloyu kesemez.
    sahte: _HarfListesi = []
    for i, (b, hs) in enumerate(tablolar):
        for y in sorted({round(h[1], 1) for h in hs} | {round(b[3], 1)}):
            sahte.append(({"text": "▮", "_tablo": i}, (b[0], y - 3.0, b[2], y + 3.0)))
    kaplar = [kap([], [], W)]
    bantlar: List[Any] = []
    aralik: List[Tuple[float, float, List[float], List[int]]] = []
    alinan = set()
    for hl, sinir in _bantlar(disarda + sahte):
        if not sinir:
            continue
        kut = [k for ch, k in hl if ch["text"].strip()]
        ic = {ch["_tablo"] for ch, _ in hl if "_tablo" in ch}
        ust, alt = min(k[1] for k in kut) - 0.5, max(k[3] for k in kut) + 0.5
        if any(tablolar[i][0][1] < ust - 3 or tablolar[i][0][3] > alt + 3 for i in ic):
            continue
        xs = [max(0.0, min(k[0] for k in kut))] + sinir + [min(W, max(k[2] for k in kut) + 2.0)]
        sira = []
        for c in range(len(xs) - 1):
            tl = [tablolar[i] for i in sorted(ic) if xs[c] <= (tablolar[i][0][0] + tablolar[i][0][2]) / 2 < xs[c + 1]]
            sira.append(len(kaplar))
            kaplar.append(kap([], tl, xs[c + 1] - xs[c]))
        alinan |= ic
        bantlar.append((xs, sira))
        aralik.append((ust, alt, xs, sira))
    kaplar[0]["tablolar"] = [t for i, t in enumerate(tablolar) if i not in alinan]
    for h in harfler:
        x, y = (h[1][0] + h[1][2]) / 2, (h[1][1] + h[1][3]) / 2
        for ust, alt, xs, sira in aralik:
            if ust <= y <= alt:
                c = min(len(sira) - 1, max(0, bisect_right(xs, x) - 1))
                kaplar[sira[c]]["harfler"].append(h)
                break
        else:
            kaplar[0]["harfler"].append(h)
    return kaplar, bantlar


def _bant_blogu(xs: List[float], ic: List[List[Dict[str, Any]]]) -> Dict[str, Any]:
    """Yan yana sütunlar → tek satırlık, kenarlıksız tablo; her sütun kendi hücresinde düzenlenir."""
    ust, alt = min(b["ust"] for bl in ic for b in bl), max(b["alt"] for bl in ic for b in bl)
    g = _Izgara([(xs[i], ust, xs[i + 1], alt) for i in range(len(xs) - 1)], [])
    hucreler = [
        {"yer": y, "dolgu": None, "resim": None, "kenar": dict.fromkeys(("top", "left", "bottom", "right")),
         "par": [], "yon": 0, "dikey": "top", "ic": ic[y[1]]}
        for y in g.hucre
    ]
    return {"tur": "tablo", "ust": ust, "alt": alt, "g": g, "h": hucreler, "bant": True}


def _harf(ch: Dict[str, Any], k: Box, yon: int, kose: Tuple[float, float], oy: float, ox: float,
          fontlar: Dict[str, Tuple[str, bool, bool]]) -> _Harf:
    """yon: 0 düz, 1 aşağıdan yukarı, -1 yukarıdan aşağı. kose: yerel koordinatın başlangıcı."""
    m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
    t = _karakter(ch["text"])
    if yon == 1:
        boy = k[2] - k[0]
        x0, x1, taban = kose[1] - k[3], kose[1] - k[1], m[4] - ox - kose[0]
    elif yon == -1:
        boy = k[2] - k[0]
        x0, x1, taban = k[1] - kose[1], k[3] - kose[1], kose[0] - (m[4] - ox)
    else:
        boy = float(ch.get("size") or (k[3] - k[1]))
        x0, x1 = k[0] - kose[0], k[2] - kose[0]
        taban = k[1] - kose[1] + (float(ch["y1"]) - float(m[5]) if ch.get("upright") else 0.8 * boy)
    stil = _stil(ch, boy, fontlar)
    if t != ch["text"] and t:
        stil = ("Arial", *stil[1:])  # simge yazı tipi bu karakteri içermez
    return _Harf(t, x0, x1, taban, max(1.0, boy), stil)


def _hucre_yazisi(harfler: List[Tuple[Dict[str, Any], Box]], hk: Box, ox: float, oy: float,
                  fontlar: Dict[str, Tuple[str, bool, bool]]) -> Dict[str, Any]:
    gorunur = [ch for ch, _ in harfler if ch["text"].strip()]
    if not gorunur:
        return {"par": [], "yon": 0, "dikey": "top"}
    en, boy = hk[2] - hk[0], hk[3] - hk[1]

    def dikey_mi(ch: Dict[str, Any], isaret: int) -> bool:
        m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
        return abs(m[1]) > 5 * abs(m[0]) and m[1] * isaret > 0

    yon = 0
    for isaret in (1, -1):
        if sum(dikey_mi(ch, isaret) for ch in gorunur) > 0.6 * len(gorunur):
            yon = isaret
    kose = {0: (hk[0], hk[1]), 1: (hk[0], hk[3]), -1: (hk[2], hk[1])}[yon]
    if yon:
        en, boy = boy, en
    par = _paragraflar(_satirlar([_harf(ch, k, yon, kose, oy, ox, fontlar) for ch, k in harfler]), en)
    if not par:
        return {"par": [], "yon": 0, "dikey": "top"}
    ust, alt = par[0]["ust"], boy - par[-1]["alt"]
    dikey = "center" if abs(ust - alt) < 3.0 and ust > 0 else ("bottom" if ust > 12 and alt < 5 else "top")
    y = 0.0 if dikey == "top" else ust
    for p in par:
        p["once"] = max(0.0, p["ust"] - y)
        # dar: yazının iki yanında kalan boşluğun yarısı; en: yazının eni
        p["en"] = p["x1"] - p["x0"]
        p["dar"] = max(0.01, (en - p["x1"] if p["hiza"] == "left" else p["x0"] if p["hiza"] == "right" else en - p["en"]) / 2)
        y = max(y, p["ust"]) + (p["alt"] - p["ust"])
    return {"par": par, "yon": yon, "dikey": dikey}


# ── Word yazımı ───────────────────────────────────────────────────────────────

def _sigdir(par: List[Dict[str, Any]], boy: float) -> None:
    """Hücredeki yazı satırı büyütmesin: önce boşluklar, yetmezse satır aralığı kıl payı kısılır."""
    def toplam() -> float:
        return sum(p["once"] + (p["alt"] - p["ust"]) * p.get("kat", 1.0) for p in par)

    fazla = toplam() - (boy - 0.3)
    if fazla <= 0:
        return
    bosluk = sum(p["once"] for p in par)
    if bosluk > 0:
        oran = max(0.0, 1.0 - fazla / bosluk)
        for p in par:
            p["once"] *= oran
    fazla = toplam() - (boy - 0.3)
    if fazla > 0:
        satir = sum(p["alt"] - p["ust"] for p in par)
        kat = max(0.85, 1.0 - fazla / max(1.0, satir))
        for p in par:
            p["lh"] *= kat


class _Yazar:
    """Belge gövdesine XML üretir."""

    resim_no = 0  # belge genelinde tekil çizim kimliği

    def __init__(self, parca: Any, sol: float, sag: float) -> None:
        self.parca, self.sol, self.sag = parca, sol, sag  # sağ: metin alanının sağ ucu (x)
        self.xml: List[str] = []
        self.son_tablo = False

    def _rpr(self, stil: Tuple) -> str:
        font, kalin, italik, boy, renk, sik = stil
        f = quoteattr(font)
        return (
            f"<w:rPr><w:rFonts w:ascii={f} w:hAnsi={f} w:eastAsia={f} w:cs={f}/>"
            + ("<w:b/><w:bCs/>" if kalin else "") + ("<w:i/><w:iCs/>" if italik else "")
            + (f'<w:color w:val="{renk}"/>' if renk != "000000" else "")
            + (f'<w:spacing w:val="{-sik}"/>' if sik else "")
            + f'<w:sz w:val="{int(boy * 2)}"/><w:szCs w:val="{int(boy * 2)}"/></w:rPr>'
        )

    def _kosular(self, parcalar: List[List[Any]]) -> str:
        out = []
        for metin, stil, sekme in parcalar:
            rpr = self._rpr(stil)
            if sekme is not None:
                out.append(f"<w:r>{rpr}<w:tab/></w:r>")
            out.append(self._metin(metin, rpr))
        return "".join(out)

    @staticmethod
    def _metin(t: str, rpr: str) -> str:
        return f'<w:r>{rpr}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>' if t else ""

    def _paragraf(self, p: Dict[str, Any], once: float, kayma: float, sag: float) -> str:
        sekme = "".join(f'<w:tab w:val="left" w:pos="{_tw(x[2] - kayma)}"/>' for x in p["p"] if x[2] is not None)
        ilk, sol = p["ilk"], p["sol"] - kayma
        if p["tek"] and p.get("dar") and not any(x[2] is not None for x in p["p"]):
            # Tek satırlık yazı: bilgisayardaki yazı tipi biraz geniş olsa da alt satıra kaymasın.
            pay = 0.05 * p["en"]
            if p["hiza"] == "center":
                sol, sag = min(0.0, p["dar"] - pay), min(0.0, p["dar"] - pay)
            elif p["hiza"] == "right":
                sol = min(0.0, 2 * p["dar"] - pay)
            else:
                sag = min(0.0, 2 * p["dar"] - pay)
        girinti = f' w:{"firstLine" if ilk > 0 else "hanging"}="{_tw(abs(ilk))}"' if abs(ilk) > 0.5 else ""
        return (
            "<w:p><w:pPr>" + (f"<w:tabs>{sekme}</w:tabs>" if sekme else "")
            + f'<w:spacing w:before="{_tw(once)}" w:after="0" w:line="{max(20, _tw(p["lh"]))}" w:lineRule="exact"/>'
            + f'<w:ind w:left="{_tw(sol)}" w:right="{_tw(sag)}"{girinti}/>'
            + f'<w:jc w:val="{p["hiza"]}"/></w:pPr>{self._kosular(p["p"])}</w:p>'
        )

    def _sekil(self, r: Dict[str, Any]) -> str:
        """Çizgi ya da boş çerçeve → sayfadaki yerine sabit Word şekli."""
        _Yazar.resim_no += 1
        n, k = _Yazar.resim_no, r["k"]
        cx, cy = max(1, int((k[2] - k[0]) * 12700)), max(1, int((k[3] - k[1]) * 12700))
        renk = f'<a:solidFill><a:srgbClr val="{r["renk"]}"/></a:solidFill>'
        bicim = (f'<a:noFill/><a:ln w="{int(r["cerceve"] * 12700)}">{renk}<a:miter lim="800000"/></a:ln>'
                 if "cerceve" in r else f'{renk}<a:ln><a:noFill/></a:ln>')
        return (
            '<w:r><w:rPr><w:sz w:val="2"/></w:rPr><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>'
            + self._capa(k, n, cx, cy, r["on"])
            + f'<wp:docPr id="{n}" name="Çizgi {n}"/><wp:cNvGraphicFramePr/><a:graphic>'
            '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr/>'
            f'<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>{bicim}</wps:spPr><wps:bodyPr/></wps:wsp>'
            '</a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r>'
        )

    @staticmethod
    def _capa(k: Box, n: int, cx: int, cy: int, on: bool) -> str:
        return (
            f'<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="{n}" '
            f'behindDoc="{0 if on else 1}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>'
            f'<wp:positionH relativeFrom="page"><wp:posOffset>{int(k[0] * 12700)}</wp:posOffset></wp:positionH>'
            f'<wp:positionV relativeFrom="page"><wp:posOffset>{int(k[1] * 12700)}</wp:posOffset></wp:positionV>'
            f'<wp:extent cx="{cx}" cy="{cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>'
        )

    def _cizim(self, r: Dict[str, Any], capali: bool) -> str:
        if "veri" not in r:
            return self._sekil(r)
        rid, _ = self.parca.get_or_add_image(io.BytesIO(r["veri"]))
        _Yazar.resim_no += 1
        n, k = _Yazar.resim_no, r["k"]
        cx, cy = int((k[2] - k[0]) * 12700), int((k[3] - k[1]) * 12700)
        govde = (
            f'<wp:docPr id="{n}" name="Resim {n}"/><wp:cNvGraphicFramePr/>'
            '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>'
            f'<pic:nvPicPr><pic:cNvPr id="{n}" name="Resim {n}"/><pic:cNvPicPr/></pic:nvPicPr>'
            f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>'
        )
        if not capali:
            ic = f'<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/>{govde}</wp:inline>'
        else:
            ic = f'{self._capa(k, n, cx, cy, r["on"])}{govde}</wp:anchor>'
        return f'<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:drawing>{ic}</w:drawing></w:r>'

    def bosluk(self, yukseklik: float, sayfa_basi: bool = False, resimler: Sequence[Dict[str, Any]] = ()) -> None:
        self.xml.append(
            "<w:p><w:pPr>" + ("<w:pageBreakBefore/>" if sayfa_basi else "")
            + f'<w:spacing w:before="0" w:after="0" w:line="{max(20, _tw(yukseklik))}" w:lineRule="exact"/>'
            '<w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>'
            + "".join(self._cizim(r, True) for r in resimler) + "</w:p>"
        )
        self.son_tablo = False

    def _tablo(self, b: Dict[str, Any]) -> None:
        g = b["g"]
        # Word, satır yüksekliğine üstteki kenarlığın kalınlığını EKLER (ölçüldü: 1,5 pt çizgi → satır başına
        # +1,5 pt); LibreOffice eklemez. Düşülmezse uzun tablolar sayfadan taşar.
        cizgi = [0.0] * g.nr
        for h in b["h"]:
            r0, _, r1, _ = h["yer"]
            for sira, ad in ((r0, "top"), (r1, "bottom")):
                if sira < g.nr and h["kenar"][ad]:
                    cizgi[sira] = max(cizgi[sira], h["kenar"][ad][0])
        boylar = [max(1.0, (g.ys[i + 1] - g.ys[i]) * self.oran - cizgi[i]) for i in range(g.nr)]
        icerik: List[str] = []
        for h in b["h"]:
            r0, c0, r1, c1 = h["yer"]
            hk = (g.xs[c0], g.ys[r0], g.xs[c1], g.ys[r1])
            if h["par"] and not h["yon"]:
                _sigdir(h["par"], sum(boylar[r0:r1]) + sum(cizgi[r0 + 1:r1]))
            if h.get("ic"):
                alt_yazar = _Yazar(self.parca, hk[0], hk[2])
                alt_yazar.sayfa_eni, alt_yazar.oran, alt_yazar.kolon = self.sayfa_eni, self.oran, True
                alt_yazar.bloklar(h["ic"], hk[1])
                if alt_yazar.son_tablo:
                    alt_yazar.bosluk(1.0)
                icerik.append("".join(alt_yazar.xml))
            elif h["par"]:
                icerik.append("".join(self._paragraf(p, p["once"], 0.0, p["sag"]) for p in h["par"]))
            elif h["resim"]:
                k = h["resim"]["k"]
                icerik.append(
                    f'<w:p><w:pPr><w:spacing w:before="{_tw(max(0.0, k[1] - hk[1] - 1))}" w:after="0" w:line="240" w:lineRule="auto"/>'
                    f'<w:ind w:left="{_tw(max(0.0, k[0] - hk[0]))}"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>'
                    f'{self._cizim(h["resim"], False)}</w:p>'
                )
            else:
                boy = min(9.0, max(1.0, (hk[3] - hk[1]) * 0.6))
                icerik.append(
                    '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>'
                    f'<w:rPr><w:sz w:val="{int(boy * 2)}"/></w:rPr></w:pPr></w:p>'
                )
        x = [_tw(v) for v in g.xs]
        out = [
            f'<w:tbl><w:tblPr><w:tblW w:w="{x[-1] - x[0]}" w:type="dxa"/><w:tblInd w:w="{x[0] - _tw(self.sol)}" w:type="dxa"/>'
            '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/>'
            '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'
            + "".join(f'<w:gridCol w:w="{x[i + 1] - x[i]}"/>' for i in range(g.nc)) + "</w:tblGrid>"
        ]
        # birleşik hücrenin devamı: satırı büyütmesin diye 1 punto
        bos = '<w:p><w:pPr><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>'
        for r in range(g.nr):
            out.append(f'<w:tr><w:trPr>{"" if b.get("bant") else "<w:cantSplit/>"}<w:trHeight w:val="{_tw(boylar[r])}" w:hRule="atLeast"/></w:trPr>')
            c = 0
            while c < g.nc:
                hi = g.harita[r][c]
                h = b["h"][hi]
                r0, c0, r1, c1 = h["yer"]
                kn = []
                for ad in ("top", "left", "bottom", "right"):
                    e = h["kenar"][ad]
                    kn.append(f'<w:{ad} w:val="{"double" if e[2] else "single"}" w:sz="{max(2, round(e[0] * 8 / (3 if e[2] else 1)))}" '
                              f'w:space="0" w:color="{e[1]}"/>'
                              if e else f'<w:{ad} w:val="nil"/>')
                out.append(
                    f'<w:tc><w:tcPr><w:tcW w:w="{x[c1] - x[c0]}" w:type="dxa"/>'
                    + (f'<w:gridSpan w:val="{c1 - c0}"/>' if c1 - c0 > 1 else "")
                    + (('<w:vMerge w:val="restart"/>' if r == r0 else "<w:vMerge/>") if r1 - r0 > 1 else "")
                    + f'<w:tcBorders>{"".join(kn)}</w:tcBorders>'
                    + (f'<w:shd w:val="clear" w:color="auto" w:fill="{h["dolgu"]}"/>' if h["dolgu"] else "")
                    + ({1: '<w:textDirection w:val="btLr"/>', -1: '<w:textDirection w:val="tbRl"/>'}.get(h["yon"], ""))
                    + f'<w:vAlign w:val="{h["dikey"]}"/></w:tcPr>{icerik[hi] if r == r0 else bos}</w:tc>'
                )
                c = c1
            out.append("</w:tr>")
        out.append("</w:tbl>")
        self.xml.append("".join(out))
        self.son_tablo = True

    def bloklar(self, bl: List[Dict[str, Any]], y: float) -> float:
        """Blokları y konumundan başlayarak alt alta yazar; ulaşılan konumu döndürür."""
        for b in bl:
            ara = b["ust"] - y - (self.kisinti if b is self.kisilan else 0.0)
            if b["tur"] == "tablo":
                if ara >= 1.0 or self.son_tablo:
                    self.bosluk(ara)
                self._tablo(b)
            else:
                p = b["p"]
                if p["hiza"] == "center" and p["sayfa_orta"] and not self.kolon:
                    self.xml.append(self._ortali(p, max(0.0, ara)))
                else:
                    if not p["tek"]:
                        sag = p["sag"] - (self.sayfa_eni - self.sag)
                    elif self.kolon:
                        sag = min(0.0, self.sag - p["x1"] - 0.05 * (p["x1"] - p["x0"]))
                    else:
                        sag = min(0.0, self.sag - self.sayfa_eni)
                    if self.kolon and p["hiza"] == "center" and p["tek"]:
                        p = {**p, "hiza": "left", "sol": p["x0"]}
                    self.xml.append(self._paragraf(p, max(0.0, ara), self.sol, sag))
                self.son_tablo = False
            y = max(y, b["alt"])
        return y

    def _ortali(self, p: Dict[str, Any], once: float) -> str:
        # Sayfa ortasına göre ortalanır; kenar boşlukları eşit değilse girintiyle dengelenir.
        return self._paragraf({**p, "sol": -self.sol, "ilk": 0.0}, once, 0.0, self.sag - self.sayfa_eni)

    sayfa_eni = 595.0
    kolon = False  # sütun hücresi mi yazılıyor
    oran = 1.0  # satır yüksekliği çarpanı

    kisilan: Any = None  # önündeki boşluk kısılacak blok
    kisinti = 0.0

    def sayfayi_sigdir(self, bl: List[Dict[str, Any]], tepe: float, acik: float) -> None:
        """PDF sayfası tek Word sayfasına sığsın: altta yeterli pay yoksa en büyük boşluktan, o da
        yoksa tablo satırlarından kıl payı kısar. acik: son yazının altında kalan boş yer."""
        self.oran, self.kisinti, self.kisilan = 1.0, 0.0, None
        gerek = _SAYFA_PAYI + 0.3 * len(bl) - acik
        if gerek <= 0 or not bl:
            return
        y, enb = tepe, 0.0
        for b in bl:
            if b["ust"] - y > enb:
                enb, self.kisilan = b["ust"] - y, b
            y = max(y, b["alt"])
        self.kisinti = min(gerek, 0.5 * enb)
        kalan = gerek - self.kisinti
        tablo = sum(b["alt"] - b["ust"] for b in bl if b["tur"] == "tablo" and not b.get("bant"))
        if kalan > 0 and tablo:
            self.oran = max(0.96, 1.0 - kalan / tablo)

    def bitir(self) -> List[Any]:
        from docx.oxml import parse_xml

        if self.son_tablo or not self.xml:
            self.bosluk(1.0)
        return list(parse_xml(f"<w:body {_NS}>{''.join(self.xml)}</w:body>"))


def _doldur(hedef: Any, yazar: _Yazar, once: Any = None) -> None:
    for el in yazar.bitir():
        if once is not None:
            once.addprevious(el)
        else:
            hedef.append(el)


def _alanlari_isle(pdf_path: str, password: Optional[str], klasor: str) -> Optional[str]:
    """Doldurulmuş form alanı, damga ve notları sayfa içeriğine işleyen parolasız kopya; gerek yoksa None."""
    from src.pdfcore import pages as _pc

    try:
        with _pc.open_pdf(pdf_path, password) as pdf:
            if not any(
                str(a.get("/Subtype", "")) not in ("/Link", "/Popup")
                for p in pdf.pages for a in (p.obj.get("/Annots") or [])
            ):
                return None
            if "/AcroForm" in pdf.Root:
                pdf.generate_appearance_streams()
            pdf.flatten_annotations("screen")
            hedef = os.path.join(klasor, "islenmis.pdf")
            pdf.save(hedef)
            return hedef
    except Exception as e:
        print(f"[pdf_layout_to_docx] form alanları işlenemedi: {e}")
        return None


def layout_pdf_to_docx(
    pdf_path: str,
    docx_path: str,
    password: Optional[str] = None,
    progress_callback: Optional[Callable[[int, int, str], None]] = None,
) -> bool:
    """Tablolu PDF'i görünümünü koruyarak DOCX'e çevirir. Yazacak içerik yoksa False."""
    with tempfile.TemporaryDirectory() as klasor:
        islenmis = _alanlari_isle(pdf_path, password, klasor)
        if islenmis:
            return _cevir(islenmis, docx_path, None, progress_callback)
        return _cevir(pdf_path, docx_path, password, progress_callback)


def _cevir(
    pdf_path: str,
    docx_path: str,
    password: Optional[str],
    progress_callback: Optional[Callable[[int, int, str], None]],
) -> bool:
    import pdfplumber
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt

    sayfalar: List[Dict[str, Any]] = []
    resimci = _Resimci(pdf_path, password)
    try:
        with pdfplumber.open(pdf_path, password=password) as pdf:
            n = len(pdf.pages)
            for i, page in enumerate(pdf.pages):
                if progress_callback:
                    progress_callback(i + 1, n, f"Sayfa {i + 1}/{n} Word'e aktarılıyor")
                try:
                    sayfalar.append(_sayfa_modeli(page, i, resimci))
                finally:
                    try:  # bellek sayfa sayısıyla büyümesin
                        page.close()
                        page.get_textmap.cache_clear()
                    except Exception:
                        pass
    finally:
        resimci.kapat()
    if not any(s["bloklar"] for s in sayfalar):
        return False

    dw = Document()
    st = dw.styles["Normal"]
    st.paragraph_format.space_after = st.paragraph_format.space_before = Pt(0)
    st.font.size = Pt(10)
    govde = dw.element.body
    for p in list(govde.iterchildren(qn("w:p"))):
        govde.remove(p)
    _Yazar.resim_no = 0

    def x_araligi(bl: List[Dict[str, Any]], w: float) -> Tuple[float, float]:
        s = [b["g"].xs[0] if b["tur"] == "tablo" else b["p"]["sol"] or 0.12 * w for b in bl]
        e = [b["g"].xs[-1] if b["tur"] == "tablo" else b["p"]["x1"] + 1.0 for b in bl]
        sol = min(s + [0.2 * w])
        return max(0.0, sol), min(w, max(e + [w - sol]))

    # Aynı boyuttaki ardışık sayfalar tek Word bölümüdür.
    bolumler: List[List[Dict[str, Any]]] = []
    for s in sayfalar:
        if bolumler and abs(bolumler[-1][0]["w"] - s["w"]) <= 2 and abs(bolumler[-1][0]["h"] - s["h"]) <= 2:
            bolumler[-1].append(s)
        else:
            bolumler.append([s])

    for bi, bolum in enumerate(bolumler):
        W, H = bolum[0]["w"], bolum[0]["h"]
        sec = dw.sections[0] if bi == 0 else dw.add_section()
        sol, sag = x_araligi([b for s in bolum for b in s["bloklar"]], W)
        baslar = [s["bloklar"][0]["ust"] for s in bolum if s["bloklar"]]
        # ilk boşluk paragrafı en az 1 pt yer tutar
        tepe = max(0.0, min(baslar + [H / 4]) - 1.0)
        tepe = min(tepe, 56.0)
        dip = max([b["alt"] for s in bolum for b in s["bloklar"]] + [0.0])
        sec.page_width, sec.page_height = Pt(W), Pt(H)
        sec.orientation = WD_ORIENT.LANDSCAPE if W > H else WD_ORIENT.PORTRAIT
        sec.left_margin, sec.right_margin, sec.top_margin = Pt(sol), Pt(W - sag), Pt(tepe)
        # en alttaki yazının altında birkaç punto pay kalsın ki sayfa taşmasın
        sec.bottom_margin = Pt(min(10.0, max(0.0, H - dip - _SAYFA_PAYI)))
        sec.header_distance = sec.footer_distance = Pt(0)

        y = _Yazar(dw.part, sol, sag)
        y.sayfa_eni = W
        for si, s in enumerate(bolum):
            ilk = s["bloklar"][0]["ust"] if s["bloklar"] else tepe + 1.0
            y.bosluk(max(1.0, ilk - tepe), sayfa_basi=si > 0, resimler=s["resimler"])
            dip_s = max([b["alt"] for b in s["bloklar"]] + [0.0])
            y.sayfayi_sigdir(s["bloklar"], max(ilk, tepe + 1.0), H - sec.bottom_margin.pt - dip_s)
            y.bloklar(s["bloklar"], max(ilk, tepe + 1.0))
        _doldur(govde, y, once=govde.find(qn("w:sectPr")))

    for w_el in govde.xpath("w:p[w:pPr/w:sectPr]"):  # bölüm sonu paragrafı yer kaplamasın
        ara = OxmlElement("w:spacing")
        for k, v in (("before", "0"), ("after", "0"), ("line", "20"), ("lineRule", "exact")):
            ara.set(qn(f"w:{k}"), v)
        w_el.find(qn("w:pPr")).insert(0, ara)
    dw.save(docx_path)
    return os.path.isfile(docx_path) and os.path.getsize(docx_path) > 0
