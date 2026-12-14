"""
PDF Tablo Büyüt: küçük yazılı tabloyu sayfaya büyütür, satırları sırayla yeni sayfalara dizer.
(Yalnız izinli kütüphaneler: pikepdf [MPL], pypdfium2 [Apache/BSD], numpy.)

Yazı YENİDEN YAZILMAZ: kaynak sayfa dilimlere ayrılır, her dilimde yalnız o dilime ait harfler
bırakılır (diğerleri içerik akışından GERÇEKTEN silinir, aramada gizli kopya çıkmaz) ve dilim
büyütülerek yeni sayfaya yerleştirilir.

1. Sayfa çizilir; tablo genişliğini kaplayan yatay çizgiler satır sınırıdır (satır bölünmez).
2. İki çizgi arası, tablonun dış kenarlıkları varsa "satır", yoksa "serbest blok"tur
   (tablo dışı not vb. kaybolmaz).
3. Tüm tablolarda aynı dikey çizgiler varsa ve birleştirilmiş hücre yoksa sütunlardaki
   boşluklar daraltılabilir.
4. Her tablonun sütun başlığı yerinde kalır; tablo yeni çıktı sayfasına taşarsa üstte
   tekrarlanır. Kaynak sayfa başındaki tekrarlar ve eski sayfa numaraları alınmaz. Belge
   başlığı her çıktı sayfasında tekrarlanır.
5. Yan ya da ters görünen sayfalar yazı yönüne göre önce düzeltilir.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from collections import Counter
from dataclasses import dataclass, field
from typing import Any, NamedTuple, Optional

import numpy as np
import pikepdf

from src.pdfcore import content as _c
from src.pdfcore import pages as _pc
from src.pdfcore.pdfium_io import PdfiumReader

_A4 = (595.28, 841.89)
_KENAR = 18.0          # çıktı sayfası kenar boşluğu
_ALT_PAY = 14.0        # sayfa numarası şeridi
_BASLIK_ARASI = 6.0
_RENDER = 3.0
_KOYU = 200            # bu değerin altı çizgi / mürekkep
_HUCRE_PAYI = 2.0      # daraltılan sütunda yazının iki yanında kalan boşluk (kaynak pt)
# Güvenlik / kaynak sınırları (kötü niyetli ya da aşırı büyük dosya sunucuyu yormasın)
_EN_COK_SAYFA = 40                  # ölçüm: 40 yoğun sayfa ≈ 25 sn
_EN_BUYUK_KENAR = 2500.0            # pt; 3x çizimde bellek patlamasın
_EN_COK_AKIS_BAYTI = 15 * 1024 * 1024
_EN_COK_KOMUT = 400_000             # sayfa başına, iç içe formlar AÇILMIŞ hâliyle
_EN_COK_HARF_SAYFA = 40_000
_EN_COK_HARF_BELGE = 350_000
_EN_COK_SATIR_SAYFA = 600
_EN_COK_SUTUN = 60
_COK_AGIR = "Bu belge güvenli işleme sınırlarını aşıyor (çok büyük ya da çok karmaşık sayfa)."
_EN_COK_OLCEK = 4.0
_TASMA = 0.4
_SAYI = re.compile(r"^[₺$€]?-?\d[\d.,:/%]*(TL|₺|%)?$", re.IGNORECASE)
_SAYFA_NO = re.compile(r"^(sayfa|page|s\.)?[:.]?\d{1,4}([/\-]|of)?\d{0,4}$", re.IGNORECASE)


class TabloBuyutHatasi(Exception):
    pass


class _Harf(NamedTuple):
    """Yorumlayıcının harf kaydının hafif hâli (bellek: yalnız gereken alanlar)."""
    ch: str
    x0: float
    y0: float
    x1: float
    y1: float
    ox: float
    oy: float


@dataclass
class _Bant:
    """Sayfada üstten alta bir yatay şerit."""
    sayfa: int
    ust: float
    alt: float
    tur: str                      # "satir" | "serbest"
    x0: float = 0.0
    x1: float = 0.0
    metin: str = ""


@dataclass
class _Sayfa:
    no: int
    gri: np.ndarray
    genislik: float
    yukseklik: float
    glifler: list
    sol: float = 0.0
    sag: float = 0.0
    dikey: list = field(default_factory=list)
    birlesik: bool = False
    bantlar: list = field(default_factory=list)
    tablolu: bool = False


def _kumele(dizi: np.ndarray) -> list[tuple[int, int]]:
    """Ardışık tamsayıları [baş, son] kümelerine ayırır."""
    if dizi.size == 0:
        return []
    kes = np.flatnonzero(np.diff(dizi) > 1) + 1
    return [(int(p[0]), int(p[-1])) for p in np.split(dizi, kes)]


def _en_uzun(satir: np.ndarray) -> tuple[int, int, int]:
    d = np.flatnonzero(np.diff(np.r_[0, satir.view(np.int8), 0]))
    if d.size == 0:
        return 0, 0, 0
    bas, son = d[0::2], d[1::2]
    i = int(np.argmax(son - bas))
    return int(son[i] - bas[i]), int(bas[i]), int(son[i])


def _metin(glifler: list) -> str:
    sirali = sorted(glifler, key=lambda g: (round(g.oy / 3), g.ox))
    return "".join(g.ch for g in sirali if not g.ch.isspace())


def _icinde(g, x0: float, y0: float, x1: float, y1: float) -> bool:
    cx, cy = (g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2
    return x0 <= cx < x1 and y0 <= cy < y1


def _satirlara_dagit(araliklar: list[tuple[float, float]], glifler: list) -> list[list]:
    """Her harfi (merkez yüksekliğine göre) ait olduğu aralığa koyar; aralıklar üstten alta sıralı."""
    ustler = [a for a, _ in araliklar]
    kovalar: list[list] = [[] for _ in araliklar]
    for g in glifler:
        cy = (g.y0 + g.y1) / 2
        i = bisect_right(ustler, cy) - 1
        if i >= 0 and cy < araliklar[i][1]:
            kovalar[i].append(g)
    return kovalar


def _yatay_cizgiler(koyu: np.ndarray) -> tuple[list[float], int, int]:
    """Tablonun satır sınırları (piksel) ile sol/sağ ucu."""
    w = koyu.shape[1]
    adaylar = {}
    for y in np.flatnonzero(koyu.sum(axis=1) > w * 0.3):
        n, a, b = _en_uzun(koyu[y])
        if n > w * 0.3:
            adaylar[int(y)] = (a, b)
    if len(adaylar) < 2:
        return [], 0, 0
    # En geniş çizgiler tablo genişliğini verir.
    genislik = max(b - a for a, b in adaylar.values())
    tam = {y: ab for y, ab in adaylar.items() if ab[1] - ab[0] >= genislik * 0.97}
    sol = int(np.median([a for a, _ in tam.values()]))
    sag = int(np.median([b for _, b in tam.values()]))
    ys: list[float] = []
    for a, b in _kumele(np.array(sorted(tam))):
        if b - a > 3 * _RENDER:          # kalın = dolgulu şerit; iki kenarı da sınırdır
            ys += [a + 0.5, b + 0.5]
        else:
            ys.append((a + b + 1) / 2)
    return ys, sol, sag


def _sayfa_analiz(no: int, gri: np.ndarray, glifler: list) -> _Sayfa:
    h, w = gri.shape
    s = _Sayfa(no, gri, w / _RENDER, h / _RENDER, glifler)
    koyu = gri < _KOYU
    ys, sol, sag = _yatay_cizgiler(koyu)
    if len(ys) < 2:
        return s
    if len(ys) > _EN_COK_SATIR_SAYFA:
        raise TabloBuyutHatasi(_COK_AGIR)
    s.sol, s.sag = sol / _RENDER, sag / _RENDER
    pay = int(_RENDER)

    def ic(a: float, b: float) -> np.ndarray:
        y0, y1 = int(a) + pay, int(b) - pay
        return koyu[y0:y1] if y1 > y0 else koyu[int((a + b) / 2): int((a + b) / 2) + 1]

    def kenar_var(dilim: np.ndarray, x: int) -> bool:
        parca = dilim[:, max(0, x - pay): x + pay + 1]
        return bool(parca.size) and bool(parca.any(axis=1).mean() > 0.9)

    araliklar = list(zip(ys, ys[1:]))
    kenarli = [kenar_var(ic(a, b), sol) and kenar_var(ic(a, b), sag - 1) for a, b in araliklar]
    # Dış kenarlığı olmayan (yalnız yatay çizgili) tablolarda her aralık satırdır.
    kenarsiz_tablo = not any(kenarli)
    if kenarsiz_tablo and len(araliklar) < 2:
        return s

    satirlar = [(a, b) for (a, b), k in zip(araliklar, kenarli) if k or kenarsiz_tablo]
    s.tablolu = bool(satirlar)

    if not kenarsiz_tablo:
        toplam = np.concatenate([ic(a, b)[:, sol - pay: sag + pay] for a, b in satirlar], axis=0)
        xs = np.flatnonzero(toplam.mean(axis=0) > 0.97) + sol - pay
        s.dikey = [(a + b + 1) / 2 / _RENDER for a, b in _kumele(xs) if b - a <= 4 * _RENDER]
        if len(s.dikey) > _EN_COK_SUTUN:
            raise TabloBuyutHatasi(_COK_AGIR)
        # Birleştirilmiş hücre / koyu dolgu: bir satırda iç çizgi yoksa sütun daraltılamaz.
        for a, b in satirlar:
            dilim = ic(a, b)
            if dilim[:, sol:sag].mean() > 0.5:
                s.birlesik = True
            for x in s.dikey[1:-1]:
                if not kenar_var(dilim, int(x * _RENDER)):
                    s.birlesik = True

    sirali = [(a / _RENDER, b / _RENDER) for a, b in satirlar]
    kovalar = _satirlara_dagit(sirali, [g for g in glifler if s.sol - 1 <= (g.x0 + g.x1) / 2 < s.sag + 1])
    for (ust, alt), icindekiler in zip(sirali, kovalar):
        s.bantlar.append(_Bant(no, ust, alt, "satir", s.sol, s.sag, _metin(icindekiler)))

    # Tablo satırlarının dışında kalan her mürekkep "serbest blok"tur.
    dolu = (gri < 235).copy()
    for bant in s.bantlar:
        dolu[max(0, int(bant.ust * _RENDER) - pay): int(bant.alt * _RENDER) + pay + 1] = False
    kumeler: list[list[int]] = []
    for a, b in _kumele(np.flatnonzero(dolu.any(axis=1))):
        if kumeler and a - kumeler[-1][1] <= 6 * _RENDER:
            kumeler[-1][1] = b
        else:
            kumeler.append([a, b])
    for a, b in kumeler:
        xler = np.flatnonzero(dolu[a: b + 1].any(axis=0))
        x0, x1 = xler[0] / _RENDER, (xler[-1] + 1) / _RENDER
        ust, alt = a / _RENDER, (b + 1) / _RENDER
        icindekiler = [g for g in glifler if _icinde(g, x0 - 1, ust - 1, x1 + 1, alt + 1)]
        if alt - ust < 1.5 and not icindekiler:
            continue
        s.bantlar.append(_Bant(no, max(0.0, ust - 1.5), min(s.yukseklik, alt + 1.5), "serbest",
                               max(0.0, x0 - 2), min(s.genislik, x1 + 2), _metin(icindekiler)))
    s.bantlar.sort(key=lambda t: t.ust)
    return s


def _guvenlik_kontrolu(sayfa: pikepdf.Page) -> None:
    """İçerik yorumlanmadan ÖNCE: aşırı büyük sayfa, şişirilmiş akış ve katlanarak büyüyen
    iç içe form ("form bombası") reddedilir. Her form bir kez ayrıştırılır (doğrusal maliyet)."""
    g, y = _pc.page_visual_size(sayfa)
    if not (10 <= g <= _EN_BUYUK_KENAR and 10 <= y <= _EN_BUYUK_KENAR):
        raise TabloBuyutHatasi(_COK_AGIR)
    bellek: dict = {}
    toplam_bayt = [0]

    def ac(akis: Any, kaynaklar: Any, derinlik: int, gorulen: frozenset) -> int:
        n = 0
        for ins in pikepdf.parse_content_stream(akis):
            n += 1
            if isinstance(ins, pikepdf.ContentStreamInlineImage) or str(ins.operator) != "Do" or not ins.operands:
                continue
            try:
                xo = kaynaklar.XObject[str(ins.operands[0])]
                if str(xo.get("/Subtype", "")) != "/Form" or derinlik >= 12 or xo.objgen in gorulen:
                    continue
            except Exception:
                continue
            if xo.objgen not in bellek:
                toplam_bayt[0] += len(xo.read_bytes())
                if toplam_bayt[0] > _EN_COK_AKIS_BAYTI:
                    raise TabloBuyutHatasi(_COK_AGIR)
                bellek[xo.objgen] = ac(xo, xo.get("/Resources", kaynaklar), derinlik + 1, gorulen | {xo.objgen})
            n += bellek[xo.objgen]
            if n > _EN_COK_KOMUT:
                raise TabloBuyutHatasi(_COK_AGIR)
        if n > _EN_COK_KOMUT:
            raise TabloBuyutHatasi(_COK_AGIR)
        return n

    icerik = sayfa.obj.get("/Contents")
    if icerik is None:
        return
    for akis in (icerik if isinstance(icerik, pikepdf.Array) else [icerik]):
        toplam_bayt[0] += len(akis.read_bytes())
    if toplam_bayt[0] > _EN_COK_AKIS_BAYTI:
        raise TabloBuyutHatasi(_COK_AGIR)
    ac(sayfa, _pc._inherited(sayfa, "/Resources"), 0, frozenset())


def _sayfa_numarasi_mi(metin: str) -> bool:
    return bool(metin) and bool(_SAYFA_NO.match(metin))


def _numara_ayikla(s: _Sayfa) -> None:
    """Serbest bloktaki eski sayfa numarasını atar; aynı şeritteki diğer yazılar kalır."""
    kalan: list[_Bant] = []
    for b in s.bantlar:
        if b.tur != "serbest" or not (b.ust < s.yukseklik * 0.12 or b.alt > s.yukseklik * 0.88):
            kalan.append(b)
            continue
        icindekiler = [g for g in s.glifler if _icinde(g, b.x0, b.ust, b.x1, b.alt)]
        satirlar: dict[int, list] = {}
        for g in icindekiler:
            satirlar.setdefault(round(g.oy / 3), []).append(g)
        if not satirlar:
            kalan.append(b)
            continue
        korunan = {k: v for k, v in satirlar.items() if not _sayfa_numarasi_mi(_metin(v))}
        if len(korunan) == len(satirlar):
            kalan.append(b)
        elif korunan:
            harfler = [g for v in korunan.values() for g in v]
            kalan.append(_Bant(b.sayfa, min(g.y0 for g in harfler) - 1.5, max(g.y1 for g in harfler) + 1.5,
                               "serbest", min(g.x0 for g in harfler) - 2, max(g.x1 for g in harfler) + 2,
                               _metin(harfler)))
    s.bantlar = kalan


# ── içerik akışını dilimlere ayırma ─────────────────────────────────────────
class _Bolucu:
    """Bir sayfanın içerik akışını TEK GEÇİŞTE n kopyaya ayırır; her harf yalnız kendi kopyasında
    kalır. Silinen harfin ilerlemesi TJ sayısıyla telafi edilir → kalanlar yerinden oynamaz."""

    def __init__(self, pdf: pikepdf.Pdf, atama: list[int], n: int) -> None:
        self.pdf, self.atama, self.n = pdf, atama, n
        self.k = 0
        self._fontlar: dict = {}

    def _font(self, nesne: Any):
        anahtar = nesne.objgen if nesne.objgen != (0, 0) else id(nesne)
        if anahtar not in self._fontlar:
            self._fontlar[anahtar] = _c.PdfFont(nesne)
        return self._fontlar[anahtar]

    def calistir(self, komutlar: list, kaynaklar: Any, derinlik: int = 0, gorulen: frozenset = frozenset()):
        cikti: list[list] = [[] for _ in range(self.n)]
        yeni_formlar: list[dict] = [{} for _ in range(self.n)]
        font, tfs, tc, tw = None, 0.0, 0.0, 0.0
        yigin: list = []
        isaretli: list[bool] = []

        def herkese(ins: Any) -> None:
            for liste in cikti:
                liste.append(ins)

        def komut(op: str, *args: Any) -> Any:
            return pikepdf.ContentStreamInstruction(list(args), pikepdf.Operator(op))

        def goster(parcalar: list) -> None:
            diziler: list[list] = [[] for _ in range(self.n)]
            bos = [True] * self.n

            def sayi(i: int, v: float) -> None:
                if diziler[i] and isinstance(diziler[i][-1], float):
                    diziler[i][-1] += v
                else:
                    diziler[i].append(v)

            for p in parcalar:
                if not isinstance(p, pikepdf.String):
                    for i in range(self.n):
                        sayi(i, float(p))
                    continue
                ham = bytes(p)
                if font is None:
                    for i in range(self.n):
                        diziler[i].append(bytearray(ham))
                    continue
                konum = 0
                for kod, uzunluk in font.decode(ham):
                    parca = ham[konum: konum + uzunluk]
                    konum += uzunluk
                    hedef = self.atama[self.k] if self.k < len(self.atama) else -1
                    self.k += 1
                    w0 = 0.0 if font.vertical else font.width(kod) / 1000.0
                    ek = tc + (tw if (uzunluk == 1 and kod == 32) else 0.0)
                    telafi = -(w0 * 1000.0 + (ek * 1000.0 / tfs if tfs else 0.0))
                    for i in range(self.n):
                        if i == hedef:
                            bos[i] = False
                            if diziler[i] and isinstance(diziler[i][-1], bytearray):
                                diziler[i][-1] += parca
                            else:
                                diziler[i].append(bytearray(parca))
                        else:
                            sayi(i, telafi)
            for i in range(self.n):
                # Kopyada hiç harf kalmadıysa yalnız ilerleme sayıları yazılır (metin yok).
                dizi = [pikepdf.String(bytes(v)) if isinstance(v, bytearray) else round(v, 3)
                        for v in diziler[i] if not (bos[i] and isinstance(v, bytearray))]
                if dizi:
                    cikti[i].append(komut("TJ", pikepdf.Array(dizi)))

        for ins in komutlar:
            if isinstance(ins, pikepdf.ContentStreamInlineImage):
                herkese(ins)
                continue
            op = str(ins.operator)
            a = ins.operands
            if op == "q":
                yigin.append((font, tfs, tc, tw))
            elif op == "Q" and yigin:
                font, tfs, tc, tw = yigin.pop()
            elif op == "Tf":
                try:
                    font = self._font(kaynaklar.Font[str(a[0])])
                except Exception:
                    font = None
                tfs = float(a[1])
            elif op == "Tc":
                tc = float(a[0])
            elif op == "Tw":
                tw = float(a[0])

            if op == "Tj":
                goster([a[0]])
            elif op == "TJ":
                goster(list(a[0]))
            elif op == "'":
                herkese(komut("T*"))
                goster([a[0]])
            elif op == '"':
                tw, tc = float(a[0]), float(a[1])
                herkese(komut("Tw", a[0]))
                herkese(komut("Tc", a[1]))
                herkese(komut("T*"))
                goster([a[2]])
            elif op in ("BMC", "BDC"):
                # İşaretli içerik (/ActualText gizli metin taşır) atılır; katman (/OC) korunur.
                tut = bool(a) and str(a[0]) == "/OC"
                isaretli.append(tut)
                if tut:
                    herkese(ins)
            elif op == "EMC":
                if not isaretli or isaretli.pop():
                    herkese(ins)
            elif op == "Do" and a and kaynaklar is not None:
                try:
                    xo = kaynaklar.XObject[str(a[0])]
                except Exception:
                    xo = None
                if (xo is not None and str(xo.get("/Subtype", "")) == "/Form"
                        and derinlik < 12 and xo.objgen not in gorulen):
                    alt_cikti, alt_formlar = self.calistir(
                        list(pikepdf.parse_content_stream(xo)), xo.get("/Resources", kaynaklar),
                        derinlik + 1, gorulen | {xo.objgen})
                    for i in range(self.n):
                        kopya = self.form(xo, alt_cikti[i], xo.get("/Resources", kaynaklar), alt_formlar[i])
                        ad = f"/NbT{derinlik}_{len(yeni_formlar[i])}"
                        yeni_formlar[i][ad] = kopya
                        cikti[i].append(komut("Do", pikepdf.Name(ad)))
                else:
                    herkese(ins)
            else:
                herkese(ins)
        return cikti, yeni_formlar

    def form(self, ornek: Any, komutlar: list, kaynaklar: Any, ekler: dict) -> Any:
        akis = self.pdf.make_stream(pikepdf.unparse_content_stream(komutlar))
        for k in list(ornek.keys()):
            if k not in ("/Length", "/Filter", "/DecodeParms", "/Resources"):
                akis[k] = ornek[k]
        res = pikepdf.Dictionary({k: kaynaklar[k] for k in kaynaklar.keys()}) if kaynaklar is not None else pikepdf.Dictionary()
        if ekler:
            xo = pikepdf.Dictionary({k: res.XObject[k] for k in res.XObject.keys()}) if "/XObject" in res else pikepdf.Dictionary()
            for ad, nesne in ekler.items():
                xo[ad] = nesne
            res["/XObject"] = xo
        akis["/Resources"] = res
        return akis


# ── yerleşim ────────────────────────────────────────────────────────────────
@dataclass
class _Parca:
    """Yerleştirilecek bir yatay şerit: sayfa + dikey aralık + yan yana dilimler."""
    sayfa: int
    ust: float
    alt: float
    dilimler: list          # [(x0, x1)] kaynak koordinat
    tur: str
    baslik: bool = False    # sütun başlığı: komşu satırlarla birleştirilmez


def _yonu_duzelt(pdf: pikepdf.Pdf) -> None:
    """Yazısının çoğu yan ya da ters görünen sayfayı /Rotate ile düz hâle getirir."""
    harf_toplami = 0
    for sayfa in pdf.pages:
        _guvenlik_kontrolu(sayfa)
        glifler = _c.scan_page(pdf, sayfa).glyphs
        harf_toplami += len(glifler)
        if len(glifler) > _EN_COK_HARF_SAYFA or harf_toplami > _EN_COK_HARF_BELGE:
            raise TabloBuyutHatasi(_COK_AGIR)
        yonler = Counter(round(g.slope / 90.0) % 4 for g in glifler if not g.ch.isspace())
        if not yonler:
            continue
        yon, adet = yonler.most_common(1)[0]
        if yon and adet > sum(yonler.values()) / 2:
            _pc.rotate_page(sayfa, -90 * yon)


def _baslik_gibi(s: _Sayfa, b: _Bant) -> bool:
    """Hiçbir hücresi salt sayı / tutar olmayan satır sütun başlığı olabilir."""
    sinirlar = s.dikey if len(s.dikey) >= 3 else [b.x0 - 1, b.x1 + 1]
    harfler = [g for g in s.glifler if _icinde(g, b.x0 - 1, b.ust, b.x1 + 1, b.alt)]
    return not any(
        _SAYI.match(_metin([g for g in harfler if x0 <= (g.x0 + g.x1) / 2 < x1]))
        for x0, x1 in zip(sinirlar, sinirlar[1:])
    )


def _ayni_sutunlar(a: list, b: list) -> bool:
    return len(a) == len(b) and all(abs(x - y) < 2.0 for x, y in zip(a, b))


def tablo_buyut(
    giris_yolu: str,
    cikis_yolu: str,
    yon: str = "dikey",
    daralt: bool = True,
    baslik_tekrar: bool = True,
    sifre: Optional[str] = None,
) -> dict:
    """Küçük yazılı tabloyu büyütür.

    yon: "dikey" | "yatay" (A4). daralt: sütunlardaki boşlukları daralt.
    baslik_tekrar: tablo yeni sayfaya taşınca sütun başlığını tekrarla.
    Döner: {"sayfa", "cikis_sayfa", "olcek", "daraltildi", "tablosuz_sayfa", "satir"}
    """
    if yon not in ("dikey", "yatay"):
        raise TabloBuyutHatasi("Sayfa yönü 'dikey' veya 'yatay' olmalıdır.")
    pdf = _pc.open_pdf(giris_yolu, sifre, suppress_warnings=True)
    try:
        if len(pdf.pages) > _EN_COK_SAYFA:
            raise TabloBuyutHatasi(f"Bu araç en çok {_EN_COK_SAYFA} sayfalık belgelerde çalışır.")
        if any("/Annots" in p.obj for p in pdf.pages):
            from src.pdf_toolkit_extra import _aciklamalari_sayfaya_isle

            _aciklamalari_sayfaya_isle(pdf)
        _yonu_duzelt(pdf)
        ara = _pc.pdf_to_bytes(pdf)
    finally:
        pdf.close()

    pdf = _pc.open_pdf(ara, suppress_warnings=True)
    okuyucu = PdfiumReader(ara)
    try:
        return _uret(pdf, okuyucu, cikis_yolu, yon, daralt, baslik_tekrar)
    finally:
        okuyucu.close()
        pdf.close()


def _uret(pdf, okuyucu, cikis_yolu, yon, daralt, baslik_tekrar) -> dict:
    sayfalar: list[_Sayfa] = []
    harf_toplami = 0
    for i, sayfa in enumerate(pdf.pages):
        _guvenlik_kontrolu(sayfa)
        glifler = [_Harf(g.ch, g.x0, g.y0, g.x1, g.y1, g.ox, g.oy) for g in _c.scan_page(pdf, sayfa).glyphs]
        harf_toplami += len(glifler)
        if len(glifler) > _EN_COK_HARF_SAYFA or harf_toplami > _EN_COK_HARF_BELGE:
            raise TabloBuyutHatasi(_COK_AGIR)
        gri = np.asarray(okuyucu.render(i, _RENDER, grayscale=True))
        s = _sayfa_analiz(i, gri, glifler)
        s.gri = None  # bellek: görüntü yalnız analizde gerekli
        _numara_ayikla(s)
        sayfalar.append(s)

    tablolu = [s for s in sayfalar if s.tablolu]
    if not tablolu:
        if not any(s.glifler for s in sayfalar):
            raise TabloBuyutHatasi("Bu belge taranmış (resim) görünüyor. Araç metin içeren tablolarda çalışır.")
        raise TabloBuyutHatasi("Belgede çizgili tablo bulunamadı. Araç satır çizgileri olan tablolarda çalışır.")

    ilk = tablolu[0]
    satirlar = [b for b in ilk.bantlar if b.tur == "satir"]

    # Belge başlığı: ilk tablonun üstündeki serbest bloklar; sonraki sayfalarda da aynıysa
    # (ya da tek sayfada tek tablo varsa) her çıktı sayfasında tekrarlanır.
    onceki = [b for b in ilk.bantlar if b.tur == "serbest" and b.alt <= satirlar[0].ust + 2]
    sonraki_metinler = [{b.metin for b in s.bantlar if b.tur == "serbest" and b.metin} for s in sayfalar[ilk.no + 1:]]
    tek_tablo = all(y.ust - x.alt <= 3 for x, y in zip(satirlar, satirlar[1:]))
    belge_basligi = [
        b for b in onceki
        if (b.alt - b.ust) < ilk.yukseklik * 0.12
        and (any(b.metin and b.metin in m for m in sonraki_metinler) if sonraki_metinler else tek_tablo)
    ]
    tekrar_metinleri = {b.metin for b in belge_basligi if b.metin}

    # Sütunlar daraltılabilir mi?
    dikey = ilk.dikey
    daraltilabilir = (
        daralt and len(dikey) >= 3
        and all(not s.birlesik and len(s.dikey) == len(dikey)
                and all(abs(x - y) < 2.0 for x, y in zip(s.dikey, dikey)) for s in tablolu)
    )

    sol = min(s.sol for s in tablolu) - 0.6
    sag = max(s.sag for s in tablolu) + 0.6
    if daraltilabilir:
        uclar = [[b, a] for a, b in zip(dikey, dikey[1:])]
        for s in tablolu:
            araliklar = [(t.ust, t.alt) for t in s.bantlar if t.tur == "satir"]
            for kova in _satirlara_dagit(araliklar, [g for g in s.glifler if not g.ch.isspace()]):
                for g in kova:
                    i = bisect_right(dikey, (g.x0 + g.x1) / 2) - 1
                    if 0 <= i < len(uclar):
                        uclar[i][0] = min(uclar[i][0], g.x0)
                        uclar[i][1] = max(uclar[i][1], g.x1)
        pencereler = []
        for (a, b), (lo, hi) in zip(zip(dikey, dikey[1:]), uclar):
            if hi <= lo:
                lo, hi = a, min(b, a + 6)
            pencereler.append((max(a + 0.7, lo - _HUCRE_PAYI), min(b - 0.7, hi + _HUCRE_PAYI)))
    else:
        pencereler = [(sol, sag)]
    tablo_eni = sum(b - a for a, b in pencereler)

    sayfa_w, sayfa_h = _A4 if yon == "dikey" else (_A4[1], _A4[0])
    kullan_w = sayfa_w - 2 * _KENAR
    olcek = min(_EN_COK_OLCEK, kullan_w / tablo_eni)

    def satir_parcasi(b: _Bant) -> _Parca:
        return _Parca(b.sayfa, b.ust - _TASMA, b.alt + _TASMA, pencereler, "satir")

    def serbest_parcasi(b: _Bant) -> _Parca:
        return _Parca(b.sayfa, b.ust, b.alt, [(b.x0, b.x1)], "serbest")

    basliklar = [serbest_parcasi(b) for b in belge_basligi]

    # Birden çok sayfada aynen geçen yazı (sayfa üstü/altı) tabloyu bölmez.
    gecis = Counter(m for s in sayfalar for m in {b.metin for b in s.bantlar if b.tur == "serbest" and b.metin})

    # Akış: (tür, öğe, o satırın tablosunun sütun başlığı). Tablosuz sayfa olduğu gibi araya girer.
    akis: list = []
    baslik: Optional[_Bant] = None          # içinde bulunulan tablonun başlık satırı
    baslik_parcasi: Optional[_Parca] = None
    son: Optional[_Bant] = None             # önceki tablo satırı
    son_dikey: list = []
    kesildi = False                         # son satırdan sonra araya özgün bir yazı girdi mi
    for s in sayfalar:
        if not s.tablolu:
            if s.glifler or s.bantlar or s.no == 0:
                akis.append(("sayfa", s.no, None))
                kesildi = True
            continue
        for b in s.bantlar:
            if b.tur == "serbest":
                if b in belge_basligi or (b.metin and b.metin in tekrar_metinleri):
                    continue
                if gecis[b.metin] < 2:
                    kesildi = True
                akis.append(("serbest", serbest_parcasi(b), None))
                continue
            ayni = son is not None and _ayni_sutunlar(s.dikey, son_dikey)
            yeni_tablo = (son is None or kesildi or not ayni
                          or (b.sayfa == son.sayfa and b.ust - son.alt > 3))
            ayni_metin = baslik is not None and bool(b.metin) and b.metin == baslik.metin
            # Önceki sayfadaki tablonun sürmesi: kaynakta yinelenen başlık alınmaz.
            if (baslik_tekrar and ayni and ayni_metin and not kesildi and b.sayfa != son.sayfa):
                son = b
                continue
            if yeni_tablo:
                if son is None or ayni_metin or _baslik_gibi(s, b):
                    baslik, baslik_parcasi = b, satir_parcasi(b)
                    baslik_parcasi.baslik = True
                elif not ayni:
                    baslik, baslik_parcasi = None, None
            parca = baslik_parcasi if b is baslik else satir_parcasi(b)
            akis.append(("satir", parca, baslik_parcasi if baslik_tekrar else None))
            son, son_dikey, kesildi = b, s.dikey, False

    def yukseklik(p: _Parca) -> float:
        en = sum(b - a for a, b in p.dilimler)
        o = olcek if p.tur == "satir" else min(olcek, kullan_w / en)
        # Satır şeritleri çizgiyi kaybetmemek için 0,4 pt taşar; komşular üst üste biner.
        return (p.alt - p.ust - (2 * _TASMA if p.tur == "satir" else 0.0)) * o

    kullan_h = sayfa_h - 2 * _KENAR - _ALT_PAY
    # En yüksek satır başlıklarla birlikte bir sayfaya sığacak biçimde ölçek sınırlanır.
    for _ in range(3):
        tekrar_h = (sum(yukseklik(p) for p in basliklar) + (_BASLIK_ARASI if basliklar else 0)
                    + max((yukseklik(u) for _, _, u in akis if u is not None), default=0.0))
        en_yuksek = max((p.alt - p.ust - 2 * _TASMA for t, p, u in akis if t == "satir" and p is not u),
                        default=0.0) * olcek
        if en_yuksek and tekrar_h + en_yuksek > kullan_h:
            olcek *= kullan_h / (tekrar_h + en_yuksek) * 0.995

    if olcek < 1.03:
        ek = " Yatay seçeneğini deneyin." if yon == "dikey" else ""
        raise TabloBuyutHatasi("Tablo bu sayfa yönünde zaten sayfayı dolduruyor, büyütülecek yer yok." + ek)

    # Sayfalara dağıt
    ciktilar: list = []           # ("tablo", [(parça | None=boşluk)]) | ("sayfa", no)
    acik: list = []
    dolu = 0.0
    veri_var = False

    def sayfa_ac() -> None:
        nonlocal acik, dolu, veri_var
        acik = list(basliklar) + ([None] if basliklar else [])
        dolu = sum(_BASLIK_ARASI if p is None else yukseklik(p) for p in acik)
        veri_var = False
        sayfadaki.clear()

    def sayfa_kapat() -> None:
        nonlocal acik, veri_var
        if veri_var:
            ciktilar.append(("tablo", acik))
        acik, veri_var = [], False

    def gereken(i: int) -> float:
        """Öğenin ayrılmaması gereken devamıyla yüksekliği: ara başlık → sütun başlığı → ilk satır."""
        toplam_h = yukseklik(akis[i][1])
        while i + 1 < len(akis) and akis[i + 1][0] != "sayfa":
            tur, oge, ust = akis[i]
            if tur == "satir" and oge is not ust:
                break
            i += 1
            toplam_h += yukseklik(akis[i][1])
        return toplam_h

    sayfadaki: set = set()        # bu çıktı sayfasında başlığı bulunan tablolar
    satir_sayisi = 0
    for i, (tur, oge, ust) in enumerate(akis):
        if tur == "sayfa":
            sayfa_kapat()
            ciktilar.append(("sayfa", oge))
            continue
        h = yukseklik(oge)
        ek = yukseklik(ust) if ust is not None and oge is not ust and id(ust) not in sayfadaki else 0.0
        butun = gereken(i)
        if butun + ek > kullan_h * 0.6:
            butun = h
        if not acik or (veri_var and dolu + ek + butun > kullan_h):
            sayfa_kapat()
            sayfa_ac()
        if ust is not None:
            if oge is not ust and id(ust) not in sayfadaki:
                acik.append(ust)
                dolu += yukseklik(ust)
            sayfadaki.add(id(ust))
        acik.append(oge)
        dolu += h
        veri_var = True
        satir_sayisi += tur == "satir" and not oge.baslik
    sayfa_kapat()
    if not any(t == "tablo" for t, _ in ciktilar):
        raise TabloBuyutHatasi("Büyütülecek tablo satırı bulunamadı.")

    # Aynı kaynaktan gelen bitişik satırlar tek şerit olur (daha az dilim, ek yeri izi yok).
    def birlestir(liste: list) -> list:
        sonuc: list = []
        for p in liste:
            o = sonuc[-1] if sonuc else None
            if (p is not None and o is not None and p.tur == o.tur == "satir" and p.sayfa == o.sayfa
                    and not p.baslik and not o.baslik and abs((o.alt - _TASMA) - (p.ust + _TASMA)) < 0.05):
                sonuc[-1] = _Parca(o.sayfa, o.ust, p.alt, o.dilimler, "satir")
            else:
                sonuc.append(p)
        return sonuc

    ciktilar = [(t, birlestir(v) if t == "tablo" else v) for t, v in ciktilar]

    # Her kaynak sayfa için gerekli dilimler
    dilimler: dict[int, dict] = {}
    for tur, liste in ciktilar:
        if tur != "tablo":
            continue
        for p in liste:
            if p is None:
                continue
            for x0, x1 in p.dilimler:
                kume = dilimler.setdefault(p.sayfa, {})
                kume.setdefault((x0, p.ust, x1, p.alt), len(kume))

    out = pikepdf.new()
    formlar: dict[int, list] = {}
    kutular: dict[int, tuple] = {}
    for no, kume in dilimler.items():
        sayfa = pdf.pages[no]
        s = sayfalar[no]
        dikdortgenler = list(kume)
        atama = []
        for g in s.glifler:
            hedef = -1
            for i, (x0, y0, x1, y1) in enumerate(dikdortgenler):
                if _icinde(g, x0, y0, x1, y1):
                    hedef = i
                    break
            atama.append(hedef)
        ornek = sayfa.as_form_xobject()
        kaynaklar = ornek.get("/Resources")
        bolucu = _Bolucu(pdf, atama, len(dikdortgenler))
        komutlar, ekler = bolucu.calistir(list(pikepdf.parse_content_stream(sayfa)), kaynaklar)
        if bolucu.k != len(atama):
            raise TabloBuyutHatasi("Belgenin yazı yapısı bu araçla işlenemiyor.")
        formlar[no] = [out.copy_foreign(pdf.make_indirect(bolucu.form(ornek, komutlar[i], kaynaklar, ekler[i])))
                       for i in range(len(dikdortgenler))]
        bb = [float(v) for v in ornek.BBox]
        m = [float(v) for v in ornek.get("/Matrix", pikepdf.Array([1, 0, 0, 1, 0, 0]))]
        koseler = [_c.apply(tuple(m), x, y) for x in (bb[0], bb[2]) for y in (bb[1], bb[3])]
        kutular[no] = (min(k[0] for k in koseler), max(k[1] for k in koseler))  # (sol, üst)

    font = out.make_indirect(pikepdf.Dictionary(Type=pikepdf.Name.Font, Subtype=pikepdf.Name.Type1,
                                                BaseFont=pikepdf.Name.Helvetica))
    toplam = len(ciktilar)
    for sira, (tur, veri) in enumerate(ciktilar, 1):
        if tur == "sayfa":
            out.pages.append(pdf.pages[veri])
            # Olduğu gibi taşınan sayfada eylem/bağlantı kalmasın (notlar önceden sayfaya işlendi).
            for anahtar in ("/AA", "/Annots"):
                if anahtar in out.pages[-1].obj:
                    del out.pages[-1].obj[anahtar]
            continue
        komut: list[str] = []
        kullanilan: dict[str, Any] = {}
        y = sayfa_h - _KENAR
        tablo_ust: Optional[float] = None

        def cizgileri_ciz(ust: float, alt: float) -> None:
            x = (sayfa_w - tablo_eni * olcek) / 2
            for en in [0.0] + [b - a for a, b in pencereler]:
                x += en * olcek
                komut.append(f"q 0 G {0.55 * olcek:.3f} w {x:.3f} {ust:.3f} m {x:.3f} {alt:.3f} l S Q")

        for p in veri:
            if p is None:
                y -= _BASLIK_ARASI
                continue
            en = sum(b - a for a, b in p.dilimler)
            o = olcek if p.tur == "satir" else min(olcek, kullan_w / en)
            h = (p.alt - p.ust) * o
            tasma = _TASMA * o if p.tur == "satir" else 0.0
            if daraltilabilir and p.tur == "satir" and tablo_ust is None:
                tablo_ust = y
            if daraltilabilir and p.tur == "serbest" and tablo_ust is not None:
                cizgileri_ciz(tablo_ust, y)
                tablo_ust = None
            x = (sayfa_w - en * o) / 2
            kutu_sol, kutu_ust = kutular[p.sayfa]
            for x0, x1 in p.dilimler:
                i = dilimler[p.sayfa][(x0, p.ust, x1, p.alt)]
                ad = f"/D{p.sayfa}_{i}"
                kullanilan[ad] = formlar[p.sayfa][i]
                w = (x1 - x0) * o
                komut.append(
                    f"q {x:.3f} {y + tasma - h:.3f} {w:.3f} {h:.3f} re W n {o:.5f} 0 0 {o:.5f} "
                    f"{x - (kutu_sol + x0) * o:.3f} {y + tasma - (kutu_ust - p.ust) * o:.3f} cm {ad} Do Q")
                x += w
            y -= h - 2 * tasma
        if tablo_ust is not None:
            cizgileri_ciz(tablo_ust, y)
        komut.append(f"BT /NbNo 8 Tf {sayfa_w / 2 - 10:.2f} {_KENAR - 6:.2f} Td ({sira} / {toplam}) Tj ET")
        yeni = out.add_blank_page(page_size=(sayfa_w, sayfa_h))
        yeni.obj["/Resources"] = pikepdf.Dictionary(
            XObject=pikepdf.Dictionary(kullanilan), Font=pikepdf.Dictionary(NbNo=font))
        yeni.obj["/Contents"] = out.make_stream("\n".join(komut).encode())

    _pc.save_pdf(out, cikis_yolu, object_streams=True)
    out.close()
    return {
        "sayfa": len(sayfalar),
        "cikis_sayfa": toplam,
        "olcek": round(olcek, 3),
        "daraltildi": bool(daraltilabilir),
        "tablosuz_sayfa": sum(1 for t, _ in ciktilar if t == "sayfa"),
        "satir": satir_sayisi,
    }
