"""Çizgili tablolardan oluşan PDF → görünümü korunan, düzenlenebilir DOCX.

Banka ekstresi, form, anket, fatura gibi belgeler içindir. Sayfa düzeni sinir ağıyla çözümlenmez;
tablolar pdfplumber ile bulunur ve PDF'teki ölçüleriyle GERÇEK Word tablosu olarak yazılır:
  * sütun genişliği, satır yüksekliği, birleşik hücre, kenarlık kalınlığı/rengi, hücre dolgusu,
  * yazı tipi, punto, kalın/italik, renk, hizalama, dikey yazı,
  * logo ve görseller (vektör çizimler dahil) kendi yerinde,
  * her sayfada yinelenen üst/alt bölüm Word üst/alt bilgisi olur; sayfa numarası alan olarak yazılır.
Tüm ölçüler nokta (pt), sayfanın sol üst köşesine göredir.
"""

from __future__ import annotations

import io
import os
import re
from bisect import bisect_right
from collections import defaultdict
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple
from xml.sax.saxutils import escape, quoteattr

from src.pdf_to_docx_digital import _clean_font_name

Box = Tuple[float, float, float, float]

_NS = (
    'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
)
_AYAR = {
    "vertical_strategy": "lines", "horizontal_strategy": "lines",
    "snap_tolerance": 4, "join_tolerance": 4, "intersection_tolerance": 6,
}
_XML_DISI = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff\ud800-\udfff]")
_EN_COK_SUTUN = 63  # Word sınırı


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

class _Harf:
    __slots__ = ("t", "x0", "x1", "taban", "boy", "stil")

    def __init__(self, t: str, x0: float, x1: float, taban: float, boy: float, stil: Tuple) -> None:
        self.t, self.x0, self.x1, self.taban, self.boy, self.stil = t, x0, x1, taban, boy, stil


class _Satir:
    __slots__ = ("parcalar", "x0", "x1", "taban", "boy", "bosluk", "ilk_kelime")

    def __init__(self, harfler: List[_Harf]) -> None:
        self.x0, self.x1 = harfler[0].x0, harfler[-1].x1
        self.boy = max(h.boy for h in harfler)
        self.taban = max(harfler, key=lambda h: h.boy).taban
        # parça: [metin, stil, sekme_x]; sekme_x → bu parçadan önce o konuma sekme
        self.parcalar: List[List[Any]] = []
        araliklar: List[float] = []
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
                if ara > 2.5 * max(h.boy, onceki.boy):
                    sekme = h.x0
                elif bosluk_var or ara > 0.18 * h.boy:
                    araliklar.append(ara / max(1.0, h.boy))
                    self.parcalar[-1][0] += " "
                if ilk_son is None and (sekme is not None or bosluk_var or ara > 0.18 * h.boy):
                    ilk_son = onceki.x1
            if sekme is None and self.parcalar and self.parcalar[-1][1] == h.stil:
                self.parcalar[-1][0] += h.t
            else:
                self.parcalar.append([h.t, h.stil, sekme])
            onceki, bosluk_var = h, False
        self.bosluk = sum(araliklar) / len(araliklar) if araliklar else 0.0
        self.ilk_kelime = (ilk_son if ilk_son is not None else self.x1) - self.x0

    @property
    def sekmeli(self) -> bool:
        return any(p[2] is not None for p in self.parcalar)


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


def _paragraflar(satirlar: List[_Satir], en: float, sayfa: bool = False) -> List[Dict[str, Any]]:
    """Satırları paragraflara toplar. Kendiliğinden alta kaymış satırlar tek paragrafta birleşir."""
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
            ayni = (
                abs(s.boy - o.boy) < 0.6 and 0.7 * s.boy < adim < 1.7 * s.boy
                and s.x0 < o.x1 and o.x0 < s.x1
                and (len(g) < 2 or abs(adim - (o.taban - g[-2].taban)) < 0.15 * s.boy)
                and s.parcalar[0][1] == o.parcalar[-1][1]
                and not s.sekmeli and not o.sekmeli
                and s.ilk_kelime + 0.3 * s.boy > sinir - o.x1
                and (not sayfa or o.x1 - o.x0 > 0.45 * en)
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
            lh = 1.2 * boy
            for komsu in (gi - 1, gi + 1):
                if 0 <= komsu < len(gruplar):
                    k = gruplar[komsu]
                    fark = g[0].taban - k[-1].taban if komsu < gi else k[0].taban - g[0].taban
                    if fark > 0.8 * boy:
                        lh = min(lh, fark)
        hiza, sol, sag, ilk = "left", x0, 0.0, 0.0
        # Hücreyi dolduran tek satır da tesadüfen ortada görünür → belirgin kenar payı aranır.
        ortali = all(abs((s.x0 + s.x1) / 2 - en / 2) < 2.0 for s in g) and (
            x0 > max(8.0, 0.1 * en) or any(s.x0 - x0 > 8.0 for s in g))
        if ortali and not any(s.sekmeli for s in g):
            hiza, sol = "center", 0.0
        elif not sayfa and len(g) == 1 and en - x1 < 0.35 * x0 and en - x1 < 12 and x0 > 12:
            hiza, sol, sag = "right", 0.0, max(0.0, en - x1)
        elif len(g) > 1:
            if len(g) > 2 or g[0].x0 < g[1].x0 - 1 or g[0].x0 > g[1].x0 + 1:
                devam = min(s.x0 for s in g[1:])
                sol, ilk = devam, g[0].x0 - devam
            son = g[-1].bosluk or 0.32
            if all(abs(s.x1 - x1) < 1.5 for s in g[:-1]) and min(s.bosluk for s in g[:-1]) > 1.12 * min(son, 0.36):
                hiza = "both"
            # Sağ sınır: sıradaki sözcüğün sığmayacağı en geniş yer (sıkıştırılmış satır erken kırılmasın).
            serbest = min(a.x1 + b.ilk_kelime for a, b in zip(g, g[1:], strict=False))
            sag = max(0.0, en - (x1 + 0.3 if hiza == "both" else max(x1 + 1.5, serbest)))
        parcalar: List[List[Any]] = []
        for s in g:
            if parcalar:
                parcalar[-1][0] += " "
            for m, st, sek in s.parcalar:
                if parcalar and sek is None and parcalar[-1][1] == st:
                    parcalar[-1][0] += m
                else:
                    parcalar.append([m, st, sek])
        out.append({
            "p": parcalar, "hiza": hiza, "sol": sol, "sag": sag, "ilk": ilk, "lh": lh,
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

    def bul(self, yon: str, konum: float, a: float, b: float) -> Optional[Tuple[float, str]]:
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
        return min(4.5, max(0.25, kalin)), max(genis, key=lambda s: s[2] - s[1])[4]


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

    def _yazisiz(self, i: int, w: float, h: float) -> Any:
        if self.yazisiz[0] != i:
            from src.pdfcore import PdfiumReader
            from src.pdfcore import content as _ct
            from src.pdfcore import pages as _pc

            self._yazisiz_kapat()
            with _pc.open_pdf(self.yol, self.sifre) as pdf:
                tek = _pc.new_pdf()
                tek.pages.append(pdf.pages[i])
                _ct.remove_in_rects(tek, tek.pages[0], [(-5.0, -5.0, w + 5.0, h + 5.0)],
                                    text=True, paths=False, images=False)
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
            print(f"[pdf_tables_to_docx] görsel alınamadı (sayfa {i + 1}): {e}")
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
    ox, oy = float(page.bbox[0]), float(page.bbox[1])
    W, H = float(page.width), float(page.height)
    sayfa_k: Box = (0.0, 0.0, W, H)

    # 1) Tablolar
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
        tablolar.append((b, hs))
    tablolar.sort(key=lambda t: t[0][1])
    gruplar: List[List[Any]] = []  # [ust, alt, hücreler]
    for b, hs in tablolar:
        if gruplar and b[1] < gruplar[-1][1] - 2.0:
            gruplar[-1][1] = max(gruplar[-1][1], b[3])
            gruplar[-1][2].extend(hs)
        else:
            gruplar.append([b[1], b[3], list(hs)])

    # 2) Harfler: tabloya düşenler ve düşmeyenler
    fontlar: Dict[str, Tuple[str, bool, bool]] = {}
    harfler: List[Tuple[Dict[str, Any], Box]] = []
    for ch in page.chars:
        k = _nesne_kutusu(ch, ox, oy)
        if ch.get("text") and _kesisir(k, sayfa_k):
            harfler.append((ch, k))
    yazi_kutulari = [k for ch, k in harfler if ch["text"].strip()]

    izgaralar: List[_Izgara] = []
    for ust, alt, hs in gruplar:
        sol, sag = min(h[0] for h in hs), max(h[2] for h in hs)
        # Tablonun YANINDAKİ yazı kaybolmasın: ızgara o yöne kenarlıksız sütunla genişler.
        yan = [k for k in yazi_kutulari if ust < (k[1] + k[3]) / 2 < alt]
        ek = []
        if any((k[0] + k[2]) / 2 < sol for k in yan):
            ek.append(max(0.0, min(k[0] for k in yan) - 2.0))
        if any((k[0] + k[2]) / 2 > sag for k in yan):
            ek.append(min(W, max(k[2] for k in yan) + 2.0))
        izgaralar.append(_Izgara(hs, ek))

    hucre_harf: Dict[Tuple[int, int], List[Tuple[Dict[str, Any], Box]]] = defaultdict(list)
    serbest: List[_Harf] = []
    ustler = [g.kutu[1] for g in izgaralar]
    for ch, k in harfler:
        ym = (k[1] + k[3]) / 2
        gi = bisect_right(ustler, ym) - 1
        if gi >= 0 and ym < izgaralar[gi].kutu[3]:
            hucre_harf[(gi, izgaralar[gi].bul((k[0] + k[2]) / 2, ym))].append((ch, k))
        else:
            serbest.append(_harf(ch, k, 0, (0.0, 0.0), oy, ox, fontlar))

    # 3) Çizimler: kenarlık mı, hücre dolgusu mu, yoksa resim mi (vektör logo, onay kutusu, şerit)
    kenar = _Kenarlar()
    dolgular: List[Tuple[Box, str]] = []
    cizim: List[Box] = []
    serit: List[Box] = []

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
        kalin = float(o.get("linewidth") or 0.5)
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
                serit.append((b[0] - 0.7, b[1] - 0.7, b[2] + 0.7, b[3] + 0.7))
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
        elif (dolu and dolu != "FFFFFF") or (cizgi and en < 40 and boy < 40):
            cizim.append(b)
        elif cizgi:  # içi boş çerçeve: yalnız dört kenarı
            serit += [(b[0] - 1, b[1] - 1, b[2] + 1, b[1] + 1), (b[0] - 1, b[3] - 1, b[2] + 1, b[3] + 1),
                      (b[0] - 1, b[1] - 1, b[0] + 1, b[3] + 1), (b[2] - 1, b[1] - 1, b[2] + 1, b[3] + 1)]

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
    if len(serit) > 60:  # çok sayıda serbest çizgi: tek tek resim yerine bölge
        serit = _kumele(serit, W, H)
    resimler: List[Dict[str, Any]] = []
    for b in bolgeler + serit:
        b = (max(0.0, b[0] - 0.5), max(0.0, b[1] - 0.5), min(W, b[2] + 0.5), min(H, b[3] + 0.5))
        if b[2] - b[0] < 0.8 or b[3] - b[1] < 0.8:
            continue
        dpi = max([d for k, d in gorsel_dpi if _kesisir(k, b)] or [220.0])
        if (b[2] - b[0]) * (b[3] - b[1]) > 0.5 * W * H:
            dpi = 150.0
        veri = resimci.al(no, b, W, H, dpi, any(_kesisir(k, b, 0.3) for k in yazi_kutulari))
        if veri:
            resimler.append({"k": b, "veri": veri, "on": False})

    # 4) Blokları kur
    bloklar: List[Dict[str, Any]] = []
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
                if _icinde(b, g.hucre_kutusu(hi), 1.5):
                    aday[hi].append(rs)
        for hi, rl in aday.items():
            if len(rl) == 1 and not hucreler[hi]["par"]:
                hucreler[hi]["resim"] = rl[0]
                resimler = [r for r in resimler if r is not rl[0]]
        bloklar.append({"tur": "tablo", "ust": g.kutu[1], "alt": g.kutu[3], "g": g, "h": hucreler})

    sinirlar = [g.kutu[1] for g in izgaralar]
    parca: Dict[int, List[_Satir]] = defaultdict(list)
    for s in _satirlar(serbest):
        parca[bisect_right(sinirlar, s.taban)].append(s)
    for sl in parca.values():
        for p in _paragraflar(sl, W, sayfa=True):
            bloklar.append({"tur": "yazi", "ust": p["ust"], "alt": p["alt"], "p": p})
    bloklar.sort(key=lambda b: b["ust"])
    return {"w": W, "h": H, "bloklar": bloklar, "resimler": resimler}


def _harf(ch: Dict[str, Any], k: Box, yon: int, kose: Tuple[float, float], oy: float, ox: float,
          fontlar: Dict[str, Tuple[str, bool, bool]]) -> _Harf:
    """yon: 0 düz, 1 aşağıdan yukarı, -1 yukarıdan aşağı. kose: yerel koordinatın başlangıcı."""
    m = ch.get("matrix") or (1, 0, 0, 1, 0, 0)
    t = _XML_DISI.sub("", "\ufffd" if ch["text"].startswith("(cid:") else ch["text"])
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
    return _Harf(t, x0, x1, taban, max(1.0, boy), _stil(ch, boy, fontlar))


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
        y = max(y, p["ust"]) + (p["alt"] - p["ust"])
    return {"par": par, "yon": yon, "dikey": dikey}


# ── Üst / alt bilgi ───────────────────────────────────────────────────────────

def _blok_parcalari(b: Dict[str, Any]) -> List[List[Any]]:
    if b["tur"] == "yazi":
        return b["p"]["p"]
    return [p for h in b["h"] for par in h["par"] for p in par["p"]]


def _imza(b: Dict[str, Any]) -> Tuple:
    sekil = (b["g"].nr, b["g"].nc) if b["tur"] == "tablo" else ()
    return (b["tur"], sekil, tuple(re.sub(r"\d+", "#", p[0]) for p in _blok_parcalari(b)))


def _yinelenen(sayfalar: List[Dict[str, Any]], sira: int) -> Optional[Dict[str, Any]]:
    """Her sayfanın baştan (sira≥0) ya da sondan (sira<0) aynı sıradaki bloğu ortaksa ilkini döndürür.

    Sayfadan sayfaya değişen sayılar yalnızca sayfa numarası olabilir; o yerler `no` kümesine yazılır.
    """
    try:
        bl = [s["bloklar"][sira] for s in sayfalar]
    except IndexError:
        return None
    ilk, imza = bl[0], _imza(bl[0])
    if any(abs(b["ust"] - ilk["ust"]) > 2 or abs(b["alt"] - ilk["alt"]) > 2 or _imza(b) != imza for b in bl):
        return None
    if not any(p[0].strip() for p in _blok_parcalari(ilk)):
        return None
    sayilar = [[re.findall(r"\d+", p[0]) for p in _blok_parcalari(b)] for b in bl]
    alanlar = set()
    basla = ilk.get("basla")
    for pi in range(len(sayilar[0])):
        for ni in range(len(sayilar[0][pi])):
            d = [s[pi][ni] for s in sayilar]
            if len(set(d)) == 1:
                continue
            ilk_no = int(d[0])
            if ilk_no > 100_000 or any(int(v) != ilk_no + i or v != str(int(v)) for i, v in enumerate(d)):
                return None
            if basla not in (None, ilk_no):
                return None
            basla = ilk_no
            alanlar.add((pi, ni))
    return {**ilk, "no": alanlar, "basla": basla}


def _ust_alt_ayir(sayfalar: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Ortak üst/alt blokları ve her sayfada aynı duran resimleri gövdeden çıkarır."""
    if len(sayfalar) < 2:
        return [], [], []
    W, H = sayfalar[0]["w"], sayfalar[0]["h"]
    if any(abs(s["w"] - W) > 2 or abs(s["h"] - H) > 2 for s in sayfalar):
        return [], [], []
    ust: List[Dict[str, Any]] = []
    while (b := _yinelenen(sayfalar, len(ust))) and b["alt"] < 0.3 * H:
        ust.append(b)
    for s in sayfalar:
        s["bloklar"] = s["bloklar"][len(ust):]
    alt: List[Dict[str, Any]] = []
    while (b := _yinelenen(sayfalar, -1 - len(alt))) and b["ust"] > 0.7 * H:
        alt.insert(0, b)
    if alt:
        for s in sayfalar:
            s["bloklar"] = s["bloklar"][:-len(alt)]
    # Sayfa numarası başlangıcı tek olmalı
    no = {b["basla"] for b in ust + alt if b["basla"] is not None}
    if len(no) > 1:
        for b in ust + alt:
            b["no"] = b["no"] if b["basla"] == min(no) else set()

    def anahtar(r: Dict[str, Any]) -> Tuple:
        return (tuple(round(v) for v in r["k"]), r["veri"])

    ortak = set.intersection(*[{anahtar(r) for r in s["resimler"]} for s in sayfalar])
    sabit = [r for r in sayfalar[0]["resimler"] if anahtar(r) in ortak]
    for s in sayfalar:
        s["resimler"] = [r for r in s["resimler"] if anahtar(r) not in ortak]
    return ust, alt, sabit


# ── Word yazımı ───────────────────────────────────────────────────────────────

class _Yazar:
    """Bir Word parçasına (gövde, üst bilgi, alt bilgi) XML üretir."""

    resim_no = 0  # belge genelinde tekil çizim kimliği

    def __init__(self, parca: Any, sol: float, sag: float) -> None:
        self.parca, self.sol, self.sag = parca, sol, sag  # sağ: metin alanının sağ ucu (x)
        self.xml: List[str] = []
        self.son_tablo = False

    def _rpr(self, stil: Tuple) -> str:
        font, kalin, italik, boy, renk = stil
        f = quoteattr(font)
        return (
            f"<w:rPr><w:rFonts w:ascii={f} w:hAnsi={f} w:eastAsia={f} w:cs={f}/>"
            + ("<w:b/><w:bCs/>" if kalin else "") + ("<w:i/><w:iCs/>" if italik else "")
            + (f'<w:color w:val="{renk}"/>' if renk != "000000" else "")
            + f'<w:sz w:val="{int(boy * 2)}"/><w:szCs w:val="{int(boy * 2)}"/></w:rPr>'
        )

    def _kosular(self, parcalar: List[List[Any]], sayac: List[int], alanlar: set) -> str:
        out = []
        for metin, stil, sekme in parcalar:
            rpr = self._rpr(stil)
            if sekme is not None:
                out.append(f"<w:r>{rpr}<w:tab/></w:r>")
            konum = ni = 0
            for m in re.finditer(r"\d+", metin):
                if (sayac[0], ni) in alanlar:
                    out.append(self._metin(metin[konum:m.start()], rpr))
                    out.append(f'<w:fldSimple w:instr=" PAGE ">{self._metin(m.group(), rpr)}</w:fldSimple>')
                    konum = m.end()
                ni += 1
            out.append(self._metin(metin[konum:], rpr))
            sayac[0] += 1
        return "".join(out)

    @staticmethod
    def _metin(t: str, rpr: str) -> str:
        return f'<w:r>{rpr}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>' if t else ""

    def _paragraf(self, p: Dict[str, Any], once: float, kayma: float, sag: float, sayac: List[int], alanlar: set) -> str:
        sekme = "".join(f'<w:tab w:val="left" w:pos="{_tw(x[2] - kayma)}"/>' for x in p["p"] if x[2] is not None)
        ilk = p["ilk"]
        girinti = f' w:{"firstLine" if ilk > 0 else "hanging"}="{_tw(abs(ilk))}"' if abs(ilk) > 0.5 else ""
        return (
            "<w:p><w:pPr>" + (f"<w:tabs>{sekme}</w:tabs>" if sekme else "")
            + f'<w:spacing w:before="{_tw(once)}" w:after="0" w:line="{max(20, _tw(p["lh"]))}" w:lineRule="exact"/>'
            + f'<w:ind w:left="{_tw(p["sol"] - kayma)}" w:right="{_tw(sag)}"{girinti}/>'
            + f'<w:jc w:val="{p["hiza"]}"/></w:pPr>{self._kosular(p["p"], sayac, alanlar)}</w:p>'
        )

    def _cizim(self, r: Dict[str, Any], capali: bool) -> str:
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
            ic = (
                f'<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="{n}" '
                f'behindDoc="{0 if r["on"] else 1}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>'
                f'<wp:positionH relativeFrom="page"><wp:posOffset>{int(k[0] * 12700)}</wp:posOffset></wp:positionH>'
                f'<wp:positionV relativeFrom="page"><wp:posOffset>{int(k[1] * 12700)}</wp:posOffset></wp:positionV>'
                f'<wp:extent cx="{cx}" cy="{cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>{govde}</wp:anchor>'
            )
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
        g, sayac, alanlar = b["g"], [0], b.get("no") or set()
        # Koşu sırası (sayfa numarası alanı için) hücre listesine göredir; satır satır yazmadan önce hazırlanır.
        icerik: List[str] = []
        for h in b["h"]:
            r0, c0, r1, c1 = h["yer"]
            hk = (g.xs[c0], g.ys[r0], g.xs[c1], g.ys[r1])
            if h["par"]:
                icerik.append("".join(self._paragraf(p, p["once"], 0.0, p["sag"], sayac, alanlar) for p in h["par"]))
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
        y = [_tw(v) for v in g.ys]
        out = [
            f'<w:tbl><w:tblPr><w:tblW w:w="{x[-1] - x[0]}" w:type="dxa"/><w:tblInd w:w="{x[0] - _tw(self.sol)}" w:type="dxa"/>'
            '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/>'
            '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'
            + "".join(f'<w:gridCol w:w="{x[i + 1] - x[i]}"/>' for i in range(g.nc)) + "</w:tblGrid>"
        ]
        # birleşik hücrenin devamı: satırı büyütmesin diye 1 punto
        bos = '<w:p><w:pPr><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>'
        for r in range(g.nr):
            out.append(f'<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="{int((y[r + 1] - y[r]) * self.oran)}" w:hRule="atLeast"/></w:trPr>')
            c = 0
            while c < g.nc:
                hi = g.harita[r][c]
                h = b["h"][hi]
                r0, c0, r1, c1 = h["yer"]
                kn = []
                for ad in ("top", "left", "bottom", "right"):
                    e = h["kenar"][ad]
                    kn.append(f'<w:{ad} w:val="single" w:sz="{max(2, round(e[0] * 8))}" w:space="0" w:color="{e[1]}"/>'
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
            ara = b["ust"] - y
            if b["tur"] == "tablo":
                if ara >= 1.0 or self.son_tablo:
                    # büyük boşluktan küçük bir pay: satır biraz uzarsa sayfa taşmasın
                    self.bosluk(ara - 4.0 if ara > 40 else ara)
                self._tablo(b)
            else:
                p = b["p"]
                self.xml.append(self._paragraf(p, max(0.0, ara), 0.0 if p["hiza"] == "center" else self.sol,
                                               max(0.0, p["sag"] - (self.sayfa_eni - self.sag)), [0], b.get("no") or set())
                                if p["hiza"] != "center" else self._ortali(p, max(0.0, ara), b.get("no") or set()))
                self.son_tablo = False
            y = max(y, b["alt"])
        return y

    def _ortali(self, p: Dict[str, Any], once: float, alanlar: set) -> str:
        # Sayfa ortasına göre ortalanır; kenar boşlukları eşit değilse girintiyle dengelenir.
        return self._paragraf({**p, "sol": -self.sol, "ilk": 0.0}, once, 0.0, self.sag - self.sayfa_eni, [0], alanlar)

    sayfa_eni = 595.0
    oran = 1.0  # satır yüksekliği çarpanı (yalnız ağzına kadar dolu sayfada 1'in biraz altı)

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


def tables_pdf_to_docx(
    pdf_path: str,
    docx_path: str,
    password: Optional[str] = None,
    progress_callback: Optional[Callable[[int, int, str], None]] = None,
) -> bool:
    """Tablolu PDF'i görünümünü koruyarak DOCX'e çevirir. Yazacak içerik yoksa False."""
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

    ust, alt, sabit = _ust_alt_ayir(sayfalar)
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
        e = [b["g"].xs[-1] for b in bl if b["tur"] == "tablo"]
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
        sol, sag = x_araligi([b for s in bolum for b in s["bloklar"]] + ust + alt, W)
        baslar = [s["bloklar"][0]["ust"] for s in bolum if s["bloklar"]]
        # ilk boşluk paragrafı en az 1 pt yer tutar
        tepe = max(0.0, min(baslar + [H / 4]) - 1.0)
        if ust:
            tepe = max(tepe, ust[-1]["alt"] + 1.0) if baslar else ust[-1]["alt"] + 1.0
        else:
            tepe = min(tepe, 56.0)
        sec.page_width, sec.page_height = Pt(W), Pt(H)
        sec.orientation = WD_ORIENT.LANDSCAPE if W > H else WD_ORIENT.PORTRAIT
        sec.left_margin, sec.right_margin, sec.top_margin = Pt(sol), Pt(W - sag), Pt(tepe)
        sec.bottom_margin = Pt(max(10.0, H - alt[0]["ust"])) if alt else Pt(10)
        sec.header_distance = Pt(max(0.0, ust[0]["ust"] - 1.0)) if ust else Pt(0)
        sec.footer_distance = Pt(max(0.0, H - alt[-1]["alt"] - 2.0)) if alt else Pt(0)

        if ust or alt or sabit:  # yalnız tek bölümlü belgede dolu olur
            for kisim, bl, resimler in ((sec.header, ust, sabit), (sec.footer, alt, [])):
                if not bl and not resimler:
                    continue
                kisim.is_linked_to_previous = False
                for p in list(kisim._element):
                    kisim._element.remove(p)
                y = _Yazar(kisim.part, sol, sag)
                y.sayfa_eni = W
                if resimler:
                    y.bosluk(1.0, resimler=resimler)
                y.bloklar(bl, bl[0]["ust"] if bl else 0.0)
                _doldur(kisim._element, y)
            no = next((b["basla"] for b in ust + alt if b["basla"] is not None), None)
            if no not in (None, 1):
                pg = OxmlElement("w:pgNumType")
                pg.set(qn("w:start"), str(no))
                sec._sectPr.find(qn("w:pgMar")).addnext(pg)

        y = _Yazar(dw.part, sol, sag)
        y.sayfa_eni = W
        for si, s in enumerate(bolum):
            ilk = s["bloklar"][0]["ust"] if s["bloklar"] else tepe + 1.0
            y.bosluk(max(1.0, ilk - tepe), sayfa_basi=si > 0, resimler=s["resimler"])
            # Sayfa tam doluysa yuvarlama farkı son satırı yeni sayfaya atar; satırlardan kıl payı kısılır.
            tablo_boyu = sum(b["alt"] - b["ust"] for b in s["bloklar"] if b["tur"] == "tablo")
            acik = H - sec.bottom_margin.pt - max([b["alt"] for b in s["bloklar"]] + [0.0])
            y.oran = max(0.97, 1.0 - max(0.0, 9.0 - acik) / tablo_boyu) if tablo_boyu else 1.0
            y.bloklar(s["bloklar"], max(ilk, tepe + 1.0))
        _doldur(govde, y, once=govde.find(qn("w:sectPr")))

    for w_el in govde.xpath("w:p[w:pPr/w:sectPr]"):  # bölüm sonu paragrafı yer kaplamasın
        ara = OxmlElement("w:spacing")
        for k, v in (("before", "0"), ("after", "0"), ("line", "20"), ("lineRule", "exact")):
            ara.set(qn(f"w:{k}"), v)
        w_el.find(qn("w:pPr")).insert(0, ara)
    dw.save(docx_path)
    return os.path.isfile(docx_path) and os.path.getsize(docx_path) > 0
