"""PDF'in tüm renklerini gerçek gri tonlamaya çevirir (metin ve vektörler seçilebilir kalır).

Renk dönüşümü elle yazılmış formüllerle değil, görüntüleyicinin kendisiyle (PDFium) ölçülür:
özel renk uzayları (spot/Separation, DeviceN, Lab, ICC, Indexed) ve görseller, ekranda göründükleri
renge göre griye çevrilir. Kapsanan yerler: sayfa ve form içerikleri, desenler, renk geçişleri,
görseller (satır içi olanlar dâhil), Type3 yazı tipleri, notlar ve form alanları.
Yumuşak maske grupları görünen renk taşımadığı için bilerek olduğu gibi bırakılır.
"""

from __future__ import annotations

import io
import re
import zlib
from typing import Dict, List, Optional, Sequence

import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageChops

from .pdfium_io import _LOCK

_GRI_ADLARI = ("/DeviceGray", "/CalGray", "/G")
_SABIT = {"/DeviceGray": 1, "/G": 1, "/CalGray": 1, "/DeviceRGB": 3, "/RGB": 3, "/CalRGB": 3,
          "/DeviceCMYK": 4, "/CMYK": 4}
_ORNEK = 256  # renk geçişi fonksiyonunun örnek sayısı


def _luma(r: float, g: float, b: float) -> float:
    return max(0.0, min(1.0, 0.299 * r + 0.587 * g + 0.114 * b))


def _cmyk_gri(c: float, m: float, y: float, k: float) -> float:
    return _luma(1.0 - min(1.0, c + k), 1.0 - min(1.0, m + k), 1.0 - min(1.0, y + k))


def _yalniz_siyah(sayilar: Sequence[float]) -> bool:
    """Baskıda yalnız siyah mürekkep (C=M=Y=0): ekran dönüşümü uygulanmaz, siyah siyah kalır."""
    return len(sayilar) == 4 and not any(sayilar[:3])


def _sayilardan_gri(sayilar: Sequence[float]) -> Optional[float]:
    if len(sayilar) == 1:
        return max(0.0, min(1.0, sayilar[0]))
    if len(sayilar) == 3:
        return _luma(*sayilar)
    if len(sayilar) == 4:
        return _cmyk_gri(*sayilar)
    return None


def _render(yapi, genislik: int, yukseklik: int, gri: bool = False) -> Image.Image:
    """`yapi(pdf)` → (kaynak sözlüğü, içerik). Tek sayfalık geçici belge çizilip RGB döner.
    gri=True: doğrudan tek kanallı çizilir (büyük görsellerde bellek üçte bire iner)."""
    gecici = pikepdf.new()
    try:
        kaynak, icerik = yapi(gecici)
        sayfa = gecici.add_blank_page(page_size=(max(3, genislik), max(3, yukseklik)))
        sayfa.obj["/Resources"] = kaynak
        sayfa.obj["/Contents"] = gecici.make_stream(icerik)
        tampon = io.BytesIO()
        gecici.save(tampon)
    finally:
        gecici.close()
    with _LOCK:
        belge = pdfium.PdfDocument(tampon.getvalue())
        try:
            resim = belge[0].render(scale=1.0, no_smoothimage=True, no_smoothpath=True, grayscale=gri).to_pil()
            resim = resim.convert("L" if gri else "RGB")
        finally:
            belge.close()
    # 3 pikselden küçük sayfa olmaz; küçük görseller sol üste yerleştirilir, fazlalık kırpılır.
    return resim.crop((0, 0, genislik, yukseklik))


class _Griye:
    def __init__(self, pdf: pikepdf.Pdf) -> None:
        self.pdf = pdf
        self.gorsel = 0
        self.icerik = 0
        self._gorulen: set = set()
        self._renkler: Dict[tuple, float] = {}

    # ── yardımcılar ─────────────────────────────────────────────────────
    def _yeni_mi(self, nesne, tur: str = "") -> bool:
        if not getattr(nesne, "is_indirect", False):
            return True
        anahtar = (nesne.objgen, tur)
        if anahtar in self._gorulen:
            return False
        self._gorulen.add(anahtar)
        return True

    @staticmethod
    def _uzay(cs, kaynak):
        """Ad ile verilen renk uzayını kaynak sözlüğünden çözer."""
        if isinstance(cs, pikepdf.Name) and str(cs) not in _SABIT and str(cs) != "/Pattern":
            tablo = kaynak.get("/ColorSpace") if kaynak is not None else None
            if tablo is not None and cs in tablo:
                return tablo[cs]
        return cs

    def _bilesen(self, cs) -> int:
        if isinstance(cs, pikepdf.Name):
            return _SABIT.get(str(cs), 0)
        ad = str(cs[0])
        if ad == "/ICCBased":
            return int(cs[1].get("/N", 3))
        if ad in ("/Separation", "/Indexed", "/CalGray"):
            return 1
        if ad == "/DeviceN":
            return len(cs[1])
        if ad in ("/Lab", "/CalRGB"):
            return 3
        return _SABIT.get(ad, 0)

    def _gri_uzay_mi(self, cs) -> bool:
        if cs is None:
            return False
        if isinstance(cs, pikepdf.Name):
            return str(cs) in _GRI_ADLARI
        ad = str(cs[0])
        if ad == "/CalGray" or (ad == "/ICCBased" and int(cs[1].get("/N", 0)) == 1):
            return True
        return ad == "/Indexed" and self._gri_uzay_mi(cs[1])

    def _baslangic(self, cs) -> List[float]:
        """`cs` seçildiğinde geçerli olan renk (PDF 8.6)."""
        if not isinstance(cs, pikepdf.Name) and str(cs[0]) in ("/Separation", "/DeviceN"):
            return [1.0] * self._bilesen(cs)
        n = self._bilesen(cs)
        return [0.0, 0.0, 0.0, 1.0] if n == 4 else [0.0] * n

    def _kopyala(self, hedef: pikepdf.Pdf, nesne):
        """Nesneyi başka belgeye aktarır (dolaysız renk uzayı dizileri dâhil)."""
        if isinstance(nesne, pikepdf.Name):
            return pikepdf.Name(str(nesne))  # dolaysız adlar da kaynak belgeye bağlı kalır
        if not getattr(nesne, "is_indirect", False):
            nesne = self.pdf.make_indirect(nesne)
        return hedef.copy_foreign(nesne)

    def renk(self, cs, sayilar: Sequence[float]) -> Optional[float]:
        """`cs` uzayındaki rengin gri karşılığı (0–1)."""
        if isinstance(cs, pikepdf.Name):
            if len(sayilar) != _SABIT.get(str(cs), -1):
                return None
            if len(sayilar) != 4 or _yalniz_siyah(sayilar):
                return _sayilardan_gri(sayilar)
        if self._gri_uzay_mi(cs) and str(cs[0]) != "/Indexed":
            return _sayilardan_gri(sayilar)
        if len(sayilar) != self._bilesen(cs):
            return None
        uzay_adi = str(cs) if isinstance(cs, pikepdf.Name) else cs.unparse(resolved=True)
        anahtar = (uzay_adi, tuple(round(s, 4) for s in sayilar))
        if anahtar not in self._renkler:
            degerler = " ".join(f"{s:.5f}" for s in sayilar)

            def yapi(g):
                kaynak = pikepdf.Dictionary(ColorSpace=pikepdf.Dictionary(C=self._kopyala(g, cs)))
                return kaynak, f"/C cs {degerler} sc 0 0 3 3 re f".encode()

            try:
                r, gr, b = _render(yapi, 3, 3).getpixel((1, 1))
            except Exception:
                return None
            self._renkler[anahtar] = _luma(r / 255.0, gr / 255.0, b / 255.0)
        return self._renkler[anahtar]

    # ── görseller ───────────────────────────────────────────────────────
    def _gorsel_ciz(self, xobj, w: int, h: int, zemin: Optional[float] = None) -> Image.Image:
        def yapi(g):
            sozluk = {k: xobj[k] for k in xobj.keys()
                      if k not in ("/SMask", "/Length", "/Filter", "/DecodeParms", "/Metadata", "/OC",
                                   "/StructParent", "/SMaskInData")}
            if zemin is None:
                sozluk.pop("/Mask", None)
            kopya = g.make_stream(xobj.read_raw_bytes())
            for k, v in sozluk.items():
                if isinstance(v, pikepdf.Object):
                    v = self._kopyala(g, v)
                kopya[k] = v
            for k in ("/Filter", "/DecodeParms"):
                if k in xobj:
                    v = xobj[k]
                    if isinstance(v, pikepdf.Object):
                        v = self._kopyala(g, v)
                    kopya.stream_dict[k] = v
            kaynak = pikepdf.Dictionary(XObject=pikepdf.Dictionary(Im=kopya))
            fon = "" if zemin is None else f"{zemin} g 0 0 {max(3, w)} {max(3, h)} re f "
            return kaynak, f"{fon}q {w} 0 0 {h} 0 {max(3, h) - h} cm /Im Do Q".encode()

        return _render(yapi, w, h, gri=True)

    def gorsel_cevir(self, xobj) -> None:
        if not self._yeni_mi(xobj, "img"):
            return
        yumusak = xobj.get("/SMask")
        if yumusak is not None and "/Matte" in yumusak:
            matte = [float(v) for v in yumusak["/Matte"]]
            g = _sayilardan_gri(matte)
            if g is not None and len(matte) > 1:
                yumusak["/Matte"] = pikepdf.Array([round(g, 4)])
        if bool(xobj.get("/ImageMask", False)):
            return
        cs = xobj.get("/ColorSpace")
        if self._gri_uzay_mi(cs):
            return
        try:
            w, h = int(xobj["/Width"]), int(xobj["/Height"])
            maske = xobj.get("/Mask")
            filtre = xobj.get("/Filter")
            adlar = [str(f) for f in filtre] if isinstance(filtre, pikepdf.Array) else [str(filtre)]
            if isinstance(maske, pikepdf.Array):
                # Renk anahtarlı saydamlık özgün renk değerlerine bakar: ayrı maske görseline çevrilir.
                siyahta = self._gorsel_ciz(xobj, w, h, zemin=0.0)
                beyazda = self._gorsel_ciz(xobj, w, h, zemin=1.0)
                alfa = ImageChops.difference(beyazda, siyahta).point(lambda v: 0 if v > 127 else 255)
                gri = self._gorsel_ciz(xobj, w, h)
                if yumusak is None:
                    sm = self.pdf.make_stream(zlib.compress(alfa.tobytes()))
                    sm.stream_dict["/Filter"] = pikepdf.Name.FlateDecode
                    sm["/Type"] = pikepdf.Name.XObject
                    sm["/Subtype"] = pikepdf.Name.Image
                    sm["/Width"], sm["/Height"] = w, h
                    sm["/ColorSpace"] = pikepdf.Name.DeviceGray
                    sm["/BitsPerComponent"] = 8
                    xobj["/SMask"] = sm
            else:
                gri = self._gorsel_ciz(xobj, w, h)
        except Exception as exc:
            raise Exception("PDF içindeki bir görsel griye çevrilemedi; dosya bozuk olabilir.") from exc
        for anahtar in ("/Decode", "/DecodeParms", "/Intent", "/Mask", "/SMaskInData", "/ColorSpace",
                        "/BitsPerComponent"):
            if anahtar in xobj:
                del xobj[anahtar]
        if any(a in ("/DCTDecode", "/JPXDecode") for a in adlar):
            tampon = io.BytesIO()
            gri.save(tampon, format="JPEG", quality=90, optimize=True)
            xobj.write(tampon.getvalue(), filter=pikepdf.Name.DCTDecode)
        else:  # kayıpsız kaynak kayıpsız kalır (ekran görüntüsü, tarama, logo)
            xobj.write(zlib.compress(gri.tobytes(), 9), filter=pikepdf.Name.FlateDecode)
        xobj["/ColorSpace"] = pikepdf.Name.DeviceGray
        xobj["/BitsPerComponent"] = 8
        self.gorsel += 1

    def _satir_ici(self, komut, kaynak):
        """Satır içi görseli gri XObject'e çevirir; renksiz/maske ise None."""
        sozluk = komut.iimage.obj
        w = int(sozluk.get("/Width", sozluk.get("/W", 0)))
        h = int(sozluk.get("/Height", sozluk.get("/H", 0)))
        cs = sozluk.get("/ColorSpace", sozluk.get("/CS"))
        if bool(sozluk.get("/ImageMask", sozluk.get("/IM", False))) or w <= 0 or h <= 0:
            return None
        if cs is not None and self._gri_uzay_mi(self._uzay(cs, kaynak)):
            return None
        ham = pikepdf.unparse_content_stream([komut])

        def yapi(g):
            res = pikepdf.Dictionary()
            tablo = kaynak.get("/ColorSpace") if kaynak is not None else None
            if tablo is not None:
                res["/ColorSpace"] = pikepdf.Dictionary(
                    {k: self._kopyala(g, tablo[k]) for k in tablo.keys()})
            return res, f"q {w} 0 0 {h} 0 {max(3, h) - h} cm\n".encode() + ham + b"\nQ"

        gri = _render(yapi, w, h, gri=True)
        yeni = self.pdf.make_stream(zlib.compress(gri.tobytes(), 9))
        yeni.stream_dict["/Filter"] = pikepdf.Name.FlateDecode
        yeni["/Type"] = pikepdf.Name.XObject
        yeni["/Subtype"] = pikepdf.Name.Image
        yeni["/Width"], yeni["/Height"] = w, h
        yeni["/ColorSpace"] = pikepdf.Name.DeviceGray
        yeni["/BitsPerComponent"] = 8
        self._gorulen.add((yeni.objgen, "img"))
        self.gorsel += 1
        return yeni

    # ── içerik akışları ─────────────────────────────────────────────────
    def akis(self, nesne, kaynak) -> None:
        """Bir içerik akışındaki renk komutlarını gri komutlara çevirir."""
        try:
            komutlar = pikepdf.parse_content_stream(nesne)
        except Exception as exc:
            raise Exception("PDF sayfa içeriği okunamadı; dosyayı önce PDF Onar ile düzeltin.") from exc
        yeni = []
        degisti = False
        # [dolgu uzayı, çizgi uzayı]; None = aygıt grisi ya da bilinmiyor
        durum = [None, None]
        yigin: list = []

        def komut(islenen, ad):
            yeni.append(pikepdf.ContentStreamInstruction(islenen, pikepdf.Operator(ad)))

        for k in komutlar:
            if isinstance(k, pikepdf.ContentStreamInlineImage):
                xobj = self._satir_ici(k, kaynak)
                if xobj is None:
                    yeni.append(k)
                    continue
                if "/XObject" not in kaynak:
                    kaynak["/XObject"] = pikepdf.Dictionary()
                no = 0
                while f"/NbGri{no}" in kaynak["/XObject"]:
                    no += 1
                kaynak["/XObject"][f"/NbGri{no}"] = xobj
                komut([pikepdf.Name(f"/NbGri{no}")], "Do")
                degisti = True
                continue
            islenen, op = k.operands, str(k.operator)
            cizgi = 1 if op in ("RG", "K", "CS", "SC", "SCN", "G") else 0
            if op == "q":
                yigin.append(list(durum))
            elif op == "Q" and yigin:
                durum = yigin.pop()
            elif op in ("g", "G"):
                durum[cizgi] = None
            elif op in ("rg", "RG", "k", "K"):
                uzay = pikepdf.Name.DeviceCMYK if op in ("k", "K") else pikepdf.Name.DeviceRGB
                g = self.renk(uzay, [float(x) for x in islenen])
                durum[cizgi] = None
                if g is not None:
                    komut([round(g, 4)], "G" if cizgi else "g")
                    degisti = True
                    continue
            elif op in ("cs", "CS"):
                ad = islenen[0]
                cs = self._uzay(ad, kaynak)
                durum[cizgi] = cs
                if str(cs) == "/Pattern" or (not isinstance(cs, pikepdf.Name) and str(cs[0]) == "/Pattern"):
                    if not isinstance(cs, pikepdf.Name) and len(cs) > 1:
                        if "/ColorSpace" not in kaynak:
                            kaynak["/ColorSpace"] = pikepdf.Dictionary()
                        kaynak["/ColorSpace"]["/NbGriDesen"] = pikepdf.Array(
                            [pikepdf.Name.Pattern, pikepdf.Name.DeviceGray])
                        komut([pikepdf.Name("/NbGriDesen")], op)
                        degisti = True
                        continue
                else:
                    g = self.renk(cs, self._baslangic(cs))
                    komut([pikepdf.Name.DeviceGray], op)
                    komut([round(g or 0.0, 4)], "SC" if cizgi else "sc")
                    degisti = True
                    continue
            elif op in ("sc", "SC", "scn", "SCN"):
                cs = durum[cizgi]
                desen = bool(islenen) and isinstance(islenen[-1], pikepdf.Name)
                sayilar = [float(x) for x in (list(islenen)[:-1] if desen else islenen)]
                if desen:
                    if sayilar:  # renksiz desen: renk burada, taban uzayında verilir
                        taban = None
                        if cs is not None and not isinstance(cs, pikepdf.Name) and len(cs) > 1:
                            taban = self._uzay(cs[1], kaynak)
                        g = self.renk(taban, sayilar) if taban is not None else _sayilardan_gri(sayilar)
                        if g is not None:
                            komut([round(g, 4), islenen[-1]], op)
                            degisti = True
                            continue
                else:
                    g = self.renk(cs, sayilar) if cs is not None else _sayilardan_gri(sayilar)
                    if g is not None:
                        komut([round(g, 4)], op)
                        degisti = True
                        continue
            elif op == "sh":
                tablo = kaynak.get("/Shading") if kaynak is not None else None
                if tablo is not None and islenen[0] in tablo:
                    self.gecis(tablo[islenen[0]], kaynak)
            yeni.append(k)
        if degisti:
            nesne.write(pikepdf.unparse_content_stream(yeni))
            self.icerik += 1

    # ── renk geçişleri ──────────────────────────────────────────────────
    def _ornekle(self, cs, fonksiyon, alan) -> pikepdf.Stream:
        """Tek girdili renk fonksiyonunu gri örnek tablosuna (Type 0) çevirir."""
        bas, son = float(alan[0]), float(alan[1])

        def yapi(g):
            golge = pikepdf.Dictionary(
                ShadingType=2, ColorSpace=self._kopyala(g, cs), Coords=[0, 0, _ORNEK, 0],
                Domain=[bas, son],
                Function=([self._kopyala(g, f) for f in fonksiyon] if isinstance(fonksiyon, pikepdf.Array)
                          else self._kopyala(g, fonksiyon)),
            )
            return pikepdf.Dictionary(Shading=pikepdf.Dictionary(S=golge)), b"/S sh"

        satir = _render(yapi, _ORNEK, 3).crop((0, 1, _ORNEK, 2)).convert("L")
        akim = self.pdf.make_stream(satir.tobytes())
        akim["/FunctionType"] = 0
        akim["/Domain"] = pikepdf.Array([bas, son])
        akim["/Range"] = pikepdf.Array([0, 1])
        akim["/Size"] = pikepdf.Array([_ORNEK])
        akim["/BitsPerSample"] = 8
        return akim

    def _ornekle_iki(self, cs, golge) -> pikepdf.Stream:
        """İki girdili (ShadingType 1) fonksiyonu gri örnek tablosuna çevirir."""
        n = 128
        x0, x1, y0, y1 = [float(v) for v in golge.get("/Domain", [0, 1, 0, 1])]

        def yapi(g):
            kopya = pikepdf.Dictionary(
                ShadingType=1, ColorSpace=self._kopyala(g, cs), Domain=[x0, x1, y0, y1],
                Matrix=[n / (x1 - x0), 0, 0, n / (y1 - y0), -x0 * n / (x1 - x0), -y0 * n / (y1 - y0)],
                Function=self._kopyala(g, golge["/Function"]),
            )
            return pikepdf.Dictionary(Shading=pikepdf.Dictionary(S=kopya)), b"/S sh"

        # Tablo satırları alttan üste (y artan) sıralanır.
        tablo = _render(yapi, n, n).convert("L").transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        akim = self.pdf.make_stream(tablo.tobytes())
        akim["/FunctionType"] = 0
        akim["/Domain"] = pikepdf.Array([x0, x1, y0, y1])
        akim["/Range"] = pikepdf.Array([0, 1])
        akim["/Size"] = pikepdf.Array([n, n])
        akim["/BitsPerSample"] = 8
        return akim

    def _ag_renkleri(self, golge, cs) -> None:
        """Fonksiyonsuz ağ geçişinde (tür 4–7) köşe renklerini griye çevirip veriyi yeniden yazar."""
        tur = int(golge["/ShadingType"])
        bk, br = int(golge["/BitsPerCoordinate"]), int(golge["/BitsPerComponent"])
        bb = int(golge["/BitsPerFlag"]) if tur != 5 else 0
        cozum = [float(v) for v in golge["/Decode"]]
        n = (len(cozum) - 4) // 2
        veri = golge.read_bytes()
        toplam = len(veri) * 8
        sayi = int.from_bytes(veri, "big")
        yer = 0

        def oku(bit: int) -> int:
            nonlocal yer
            deger = (sayi >> (toplam - yer - bit)) & ((1 << bit) - 1)
            yer += bit
            return deger

        cikti = bytearray()
        while yer + bb + 2 * bk <= toplam:
            bayrak = oku(bb) if bb else 0
            if tur in (4, 5):
                nokta, adet = 1, 1
            else:
                tam = 12 if tur == 6 else 16
                nokta, adet = (tam, 4) if bayrak == 0 else (tam - 4, 2)
            if yer + nokta * 2 * bk + adet * n * br > toplam:
                break
            parca, uzunluk = bayrak, bb
            for _ in range(nokta * 2):
                parca, uzunluk = (parca << bk) | oku(bk), uzunluk + bk
            for _ in range(adet):
                renk = []
                for i in range(n):
                    alt, ust = cozum[4 + 2 * i], cozum[5 + 2 * i]
                    renk.append(alt + oku(br) * (ust - alt) / ((1 << br) - 1))
                g = self.renk(cs, renk)
                parca, uzunluk = (parca << 8) | int(round((g or 0.0) * 255)), uzunluk + 8
            dolgu = (-uzunluk) % 8
            cikti += (parca << dolgu).to_bytes((uzunluk + dolgu) // 8, "big")
            yer += (-yer) % 8
        golge.write(bytes(cikti))
        golge["/BitsPerComponent"] = 8
        golge["/Decode"] = pikepdf.Array(cozum[:4] + [0, 1])

    def gecis(self, golge, kaynak) -> None:
        if not self._yeni_mi(golge, "sh"):
            return
        cs = self._uzay(golge.get("/ColorSpace"), kaynak)
        if cs is None or self._gri_uzay_mi(cs):
            return
        tur = int(golge.get("/ShadingType", 0))
        if "/Background" in golge:
            g = self.renk(cs, [float(v) for v in golge["/Background"]])
            golge["/Background"] = pikepdf.Array([round(g or 0.0, 4)])
        if tur == 1:
            golge["/Function"] = self._ornekle_iki(cs, golge)
        elif tur in (2, 3):
            golge["/Function"] = self._ornekle(cs, golge["/Function"], golge.get("/Domain", [0, 1]))
        elif "/Function" in golge:  # ağ + fonksiyon: köşelerde yalnız parametre durur
            golge["/Function"] = self._ornekle(cs, golge["/Function"], list(golge["/Decode"])[4:6])
        else:
            self._ag_renkleri(golge, cs)
        golge["/ColorSpace"] = pikepdf.Name.DeviceGray

    # ── kaynak ağacı ────────────────────────────────────────────────────
    def form(self, nesne, ust_kaynak) -> None:
        if not self._yeni_mi(nesne, "form"):
            return
        kaynak = nesne.get("/Resources")
        if kaynak is None:
            kaynak = ust_kaynak
        grup = nesne.get("/Group")
        if grup is not None and "/CS" in grup:
            grup["/CS"] = pikepdf.Name.DeviceGray
        self.akis(nesne, kaynak)
        self.kaynaklar(kaynak)

    def kaynaklar(self, res) -> None:
        if res is None or not self._yeni_mi(res, "res"):
            return
        for _ad, x in list((res.get("/XObject") or {}).items()):
            alt = str(x.get("/Subtype", ""))
            if alt == "/Image":
                self.gorsel_cevir(x)
            elif alt == "/Form":
                self.form(x, res)
        for _ad, desen in list((res.get("/Pattern") or {}).items()):
            if int(desen.get("/PatternType", 0)) == 1:
                if int(desen.get("/PaintType", 1)) == 1:
                    self.form(desen, res)
                else:
                    self.kaynaklar(desen.get("/Resources"))
            elif "/Shading" in desen:
                self.gecis(desen["/Shading"], res)
        for _ad, golge in list((res.get("/Shading") or {}).items()):
            self.gecis(golge, res)
        for _ad, yazi in list((res.get("/Font") or {}).items()):
            if str(yazi.get("/Subtype", "")) == "/Type3" and "/CharProcs" in yazi:
                alt_kaynak = yazi.get("/Resources")
                if alt_kaynak is None:
                    alt_kaynak = res
                for _g, glif in list(yazi["/CharProcs"].items()):
                    if self._yeni_mi(glif, "form"):
                        self.akis(glif, alt_kaynak)
                self.kaynaklar(alt_kaynak)

    # ── açıklamalar ve form alanları ────────────────────────────────────
    @staticmethod
    def _dizi(sozluk, anahtar) -> None:
        if anahtar in sozluk and len(sozluk[anahtar]) in (3, 4):
            g = _sayilardan_gri([float(v) for v in sozluk[anahtar]])
            sozluk[anahtar] = pikepdf.Array([round(g, 4)])

    @staticmethod
    def da_cevir(sozluk) -> None:
        if sozluk is None or "/DA" not in sozluk:
            return
        metin = bytes(sozluk["/DA"]).decode("latin-1")
        sayi = r"[-+]?(?:\d+\.?\d*|\.\d+)"

        def cevir(m):
            g = _sayilardan_gri([float(v) for v in m.group(1).split()])
            return f"{g:.4f} {'G' if m.group(2) in ('RG', 'K') else 'g'}"

        yeni = re.sub(rf"((?:{sayi}\s+){{3}})(rg|RG)\b", cevir, metin)
        yeni = re.sub(rf"((?:{sayi}\s+){{4}})(k|K)\b", cevir, yeni)
        if yeni != metin:
            sozluk["/DA"] = pikepdf.String(yeni)

    def aciklama(self, annot, sayfa_kaynak) -> None:
        self._dizi(annot, "/C")
        self._dizi(annot, "/IC")
        mk = annot.get("/MK")
        if mk is not None:
            self._dizi(mk, "/BG")
            self._dizi(mk, "/BC")
        self.da_cevir(annot)
        self.da_cevir(annot.get("/Parent"))
        gorunum = annot.get("/AP")
        if gorunum is None:
            return
        for anahtar in ("/N", "/R", "/D"):
            g = gorunum.get(anahtar)
            if g is None:
                continue
            if isinstance(g, pikepdf.Stream):
                self.form(g, sayfa_kaynak)
            else:  # durumlu alan (işaret kutusu): her durumun ayrı görünümü var
                for _ad, alt in list(g.items()):
                    if isinstance(alt, pikepdf.Stream):
                        self.form(alt, sayfa_kaynak)


def convert_to_grayscale(pdf: pikepdf.Pdf) -> dict:
    """Açık belgeyi yerinde griye çevirir. Döner: {"gorsel": n, "icerik": m}."""
    isci = _Griye(pdf)
    for sayfa in pdf.pages:
        nesne = sayfa.obj
        # Sayfa ağacından devralınan kaynaklar sayfaya bağlanır (yeni adlar buraya eklenir).
        dugum, kaynak = nesne, None
        for _ in range(32):  # bozuk dosyada /Parent kendine dönebilir
            if dugum is None or kaynak is not None:
                break
            kaynak = dugum.get("/Resources")
            dugum = dugum.get("/Parent")
        if kaynak is None:
            kaynak = pikepdf.Dictionary()
        nesne["/Resources"] = kaynak
        grup = nesne.get("/Group")
        if grup is not None and "/CS" in grup:
            grup["/CS"] = pikepdf.Name.DeviceGray
        if "/Thumb" in nesne:
            del nesne["/Thumb"]
        if "/Contents" in nesne:
            sayfa.contents_coalesce()
            isci.akis(nesne["/Contents"], nesne["/Resources"])
        isci.kaynaklar(nesne["/Resources"])
        for annot in nesne.get("/Annots", []):
            isci.aciklama(annot, nesne["/Resources"])
    form = pdf.Root.get("/AcroForm")
    if form is not None:
        isci.da_cevir(form)
    return {"gorsel": isci.gorsel, "icerik": isci.icerik}
