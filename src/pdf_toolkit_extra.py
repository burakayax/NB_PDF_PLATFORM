"""
Ek PDF araçları (sayfa yönetimi, dönüşüm, güvenlik).
pikepdf, pypdfium2 (PDFium), reportlab, PyPDF2 ve mevcut pdf_engine yardımcılarıyla
(src.pdfcore çekirdeği üzerinden; AGPL lisanslı PyMuPDF KULLANILMAZ).
"""

from __future__ import annotations

import io
import logging
import os
import shutil
import subprocess
import tempfile
import zipfile
from typing import Callable, Dict, List, Optional
from urllib.parse import urlsplit

from src.pdfcore import PdfiumReader
from src.pdfcore import overlay as _ov
from src.pdfcore import pages as _pc

# pdf_engine'den parola açma + OCR (taranmış sayfalar için)
from src.pdf_engine import (
    _open_pdf_reader,
    ensure_pdf_openable,
    is_pdf_encrypted,
    get_num_pages,
    page_text_with_ocr,
    gotenberg_convert_to_pdf,
)

# Web SaaS: single quality tier (DPI not user-configurable).
PDF_EXPORT_DPI_WEB = 300

# SAYFA SAYFA İŞLE — TOPLU DEĞİL.
#
# NEDEN 1: A4 bir sayfa 300 DPI'da 2480x3508 piksele açılır; ham hâlde ~26 MB.
# Altı sayfayı dört iş parçacığıyla aynı anda açmak tek seferde 150 MB+ ham veri
# demekti. Sunucunun toplam belleği 512 MB olduğu için 30 sayfalık sıradan bir
# belge SÜRECİ ÖLDÜRÜYORDU: canlı ölçümde yalnız o istek değil, TÜM PDF servisi
# yaklaşık bir dakika kapandı (sağlık ucu dâhil 502). Yani tek bir kullanıcının
# isteği sitedeki herkesi etkiliyordu.
#
# NEDEN 2: Sayfa sayfa işlemek aynı zamanda daha hızlı — bellek baskısı altında
# takas/çöp toplama maliyeti, paralellikten kazanılandan fazlaydı.
_RASTER_PAGE_BATCH = 1

# Eğri düzeltmede sayfa hem çizilir hem döndürülür (iki kopya): tavan daha düşük.
_DESKEW_MAX_PIXELS = 35_000_000

logger = logging.getLogger(__name__)


def _guvenli_raster_dpi(sayfa_sayisi: int, istenen_dpi: int) -> int:
    """Sayfa sayısına göre güvenli çözünürlük.

    Çok sayfalı belgelerde 300 DPI hem dakikalar sürer hem de yüzlerce megabaytlık
    bir arşiv üretir; kullanıcı onu indiremez bile. Kısa belgelerde tam kalite
    korunur, uzun belgelerde ekran kalitesine düşülür.
    """
    if sayfa_sayisi <= 30:
        return istenen_dpi
    if sayfa_sayisi <= 80:
        return min(istenen_dpi, 200)
    return min(istenen_dpi, 150)


def _open_pdf(pdf_path: str, password: Optional[str] = None):
    """pikepdf ile açar; şifreliyse parola ister. Hata iletileri eski davranışla aynıdır
    ("Şifreli PDF için parola gerekli." / "Girilen PDF parolası hatalı.")."""
    return _pc.open_pdf(pdf_path, password, suppress_warnings=True)


def delete_pages_pdf(
    pdf_path: str,
    output_path: str,
    pages_to_delete: List[int],
    password: Optional[str] = None,
    *,
    total_pages: Optional[int] = None,
) -> bool:
    """İstenen sayfalar çıkarılmış yeni belge oluşturur (sayfa kaynakları kaynak belge başına bir kez
    kopyalanır; yer imleri ve belge bilgisi taşınır)."""
    src = _open_pdf(pdf_path, password=password)
    try:
        n = len(src.pages)
        to_del = {int(p) for p in pages_to_delete}
        if any(p < 1 or p > n for p in to_del):
            raise Exception("Geçersiz sayfa numarası.")
        if len(to_del) >= n:
            raise Exception("Tüm sayfalar silinemez; en az bir sayfa kalmalıdır.")
        keep = [i for i in range(n) if (i + 1) not in to_del]
        _pc.write_selected_pages(src, output_path, keep)
    finally:
        src.close()
    return True


def rotate_pdf(
    pdf_path: str,
    output_path: str,
    degrees: int,
    pages_1based: Optional[List[int]],
    password: Optional[str] = None,
    per_page_degrees: Optional[Dict[int, int]] = None,
) -> bool:
    """Rotate pages. Use either legacy (degrees + pages_1based) or per_page_degrees (1-based page -> add 90/180/270)."""
    doc = _open_pdf(pdf_path, password=password)
    try:
        n = len(doc.pages)
        if per_page_degrees is not None:
            for p in range(1, n + 1):
                add_deg = int(per_page_degrees.get(p, 0))
                if add_deg == 0:
                    continue
                if add_deg not in (90, 180, 270):
                    raise Exception("Sayfa başına dönüş yalnızca 90, 180 veya 270 olabilir.")
                _pc.rotate_page(doc.pages[p - 1], add_deg)
        else:
            if degrees not in (90, 180, 270):
                raise Exception("Dönüş açısı 90, 180 veya 270 olmalıdır.")
            targets = [p - 1 for p in (pages_1based or list(range(1, n + 1)))]
            for i in targets:
                if i < 0 or i >= n:
                    continue
                _pc.rotate_page(doc.pages[i], degrees)
        # Döndürme yalnızca sayfa sözlüğündeki /Rotate meta-verisini değiştirir;
        # içerik akışları dokunulmaz.
        _pc.save_pdf(doc, output_path)
    finally:
        doc.close()
    return True


def organize_pdf(
    pdf_path: str,
    output_path: str,
    new_order_1based: List[int],
    password: Optional[str] = None,
    *,
    total_pages: Optional[int] = None,
) -> bool:
    """Sayfaları yeni sıraya göre düzenler (ör. [3,1,2]). Yer imleri yeni sıraya taşınır."""
    src = _open_pdf(pdf_path, password=password)
    try:
        n = len(src.pages)
        for p in new_order_1based:
            if p < 1 or p > n:
                raise Exception(f"Geçersiz sayfa: {p} (1–{n})")
        if len(new_order_1based) != n:
            raise Exception("Sıra listesi, tüm sayfaları tam olarak bir kez içermelidir.")
        if len(set(new_order_1based)) != n:
            raise Exception("Aynı sayfa iki kez kullanılamaz.")
        _pc.write_selected_pages(src, output_path, [p - 1 for p in new_order_1based])
    finally:
        src.close()
    return True


def unlock_pdf_pikepdf(input_path: str, output_path: str, password: str) -> bool:
    """Kullanıcı parolası ile açıp şifresiz PDF kaydeder."""
    try:
        import pikepdf
    except ImportError as e:
        raise Exception("pikepdf gerekli.") from e
    if not (password or "").strip():
        raise Exception("PDF şifresini girmeniz gerekir.")
    if not is_pdf_encrypted(input_path):
        shutil.copy2(input_path, output_path)
        return True
    with pikepdf.open(input_path, password=password.strip(), allow_overwriting_input=False) as pdf:
        pdf.save(output_path, linearize=True)
    return True


def _hex_to_rgb(hex_color: str) -> tuple:
    """#RRGGBB → (r, g, b) 0-1 aralığında."""
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (0.55, 0.55, 0.55)
    try:
        return tuple(int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError:
        return (0.55, 0.55, 0.55)


def add_watermark_text(
    input_path: str,
    output_path: str,
    text: str,
    opacity: float = 0.12,
    password: Optional[str] = None,
    font_name: str = "helv",
    font_color: str = "#8C8C8C",
    rotation: float = 45.0,
    size_pct: float = 70.0,
    from_page: int = 1,
    to_page: int = 0,
) -> bool:
    """rotation: derece (0 = yatay, 45 = çapraz, pozitif = saat yönünün tersi). size_pct: metnin sayfa
    genişliğine oranı (%). from_page/to_page: filigranlanacak aralık (1 tabanlı, to_page=0 → son sayfa)."""
    if not (text or "").strip():
        raise Exception("Filigran metni boş olamaz.")
    # Üst sınır %100: rakiplerde tam opak filigran var; kullanıcı isterse okunaklı basabilmeli.
    op = max(0.01, min(1.0, float(opacity)))
    rot = max(-360.0, min(360.0, float(rotation)))
    boyut_orani = max(10.0, min(100.0, float(size_pct))) / 100.0
    color = _hex_to_rgb(font_color)
    metin = (text or "").strip()

    # TÜRKÇE HARFLER İÇİN GÖMÜLÜ YAZI TİPİ.
    #
    # NEDEN: PDF'in yerleşik yazı tipleri (helv/tiro/cour) WinAnsi kodlamasıyla
    # sınırlı; İ, Ş, Ğ, ı harfleri yok. "GİZLİ ŞİRKET BİLGİSİ" yazan bir filigran
    # çıktıda "G·ZL· ··RKET B·LG·S·" görünüyordu. Ürün Türkçe olduğu için bu
    # kabul edilemez. Aynı klasördeki gömülü TTF'ler (metin düzenleme aracının
    # kullandığı yazı tipleri) tam Türkçe destekler; yazı tipi seçimi kullanıcıya
    # göründüğü gibi (düz / tırnaklı / daktilo) bunlara eşlenir.
    _ttf = {
        "helv": "Roboto-Regular.ttf",
        "tiro": "NotoSerif-Regular.ttf",
        "cour": "RobotoMono-Regular.ttf",
    }.get(font_name, "Roboto-Regular.ttf")
    _yollar = [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "backend", "app", "assets", _ttf),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", _ttf),
    ]
    ttf_yolu = next((y for y in _yollar if os.path.isfile(y)), None)

    def _filigran_ciz(cv: "_ov.Canvas2D") -> None:
        genislik, yukseklik = cv.width, cv.height
        # Boyut sayfaya göre: metin sayfanın (varsayılan) yaklaşık %70'ini kaplasın.
        # Sabit 22 punto A4'te kaybolacak kadar küçük kalıyordu.
        punto = max(14.0, min(150.0, (genislik * boyut_orani) / max(1, len(metin)) * 1.9))
        orta_x, orta_y = genislik / 2, yukseklik / 2
        if ttf_yolu:
            uzunluk = _ov.text_width(metin, ttf_yolu, punto)
            # Önce sayfanın TAM ORTASINA yatay yazılır, sonra aynı nokta etrafında döndürülür:
            # filigran her sayfa ölçüsünde ortada kalır. Varsayılan 45 derece çapraz.
            cv.text(
                orta_x - uzunluk / 2, orta_y, metin, font=ttf_yolu, size=punto,
                color=color, alpha=op, rotate=rot, pivot=(orta_x, orta_y),
            )
        else:
            # Gömülü yazı tipi bulunamazsa eski davranış (yalnız acil yedek).
            cv.text(orta_x, orta_y, metin, font="helv", size=22, color=color, alpha=op)

    doc = _open_pdf(input_path, password=password)
    try:
        toplam = len(doc.pages)
        ilk = max(1, int(from_page))
        son = toplam if int(to_page) <= 0 else min(toplam, int(to_page))
        _ov.stamp_pages(doc, {i: _filigran_ciz for i in range(ilk - 1, son)})
        # Gömülü yazı tipi yalnızca kullanılan harflerle (alt küme) yazılır (reportlab bunu kendiliğinden yapar).
        _pc.save_pdf(doc, output_path)
    finally:
        doc.close()
    return True


def add_watermark_image(
    input_path: str,
    output_path: str,
    image_bytes: bytes,
    opacity: float = 0.3,
    password: Optional[str] = None,
    rotation: float = 0.0,
    size_pct: float = 40.0,
    from_page: int = 1,
    to_page: int = 0,
    position: str = "center",
) -> bool:
    """Logo/görsel filigranı ekler.

    size_pct: görselin sayfa genişliğine oranı (%). rotation: derece. opacity: 0.05–1.
    position: center | top-left | top-right | bottom-left | bottom-right.
    Saydam PNG'lerin saydamlığı korunur; opaklık görselin alfa kanalına uygulanır.
    """
    import io

    from PIL import Image

    if not image_bytes:
        raise Exception("Filigran görseli boş.")
    try:
        img = Image.open(io.BytesIO(image_bytes))
        img.load()
    except Exception as e:
        raise Exception("Filigran görseli okunamadı. PNG, JPG veya WebP kullanın.") from e
    img = img.convert("RGBA")
    # Çok büyük görseller dosyayı şişirmesin: en uzun kenar 1600 px ile sınırlı.
    if max(img.size) > 1600:
        oran = 1600 / max(img.size)
        img = img.resize((max(1, int(img.width * oran)), max(1, int(img.height * oran))), Image.LANCZOS)
    op = max(0.05, min(1.0, float(opacity)))
    alfa = img.getchannel("A").point(lambda v: int(v * op))
    img.putalpha(alfa)
    rot = max(-360.0, min(360.0, float(rotation)))
    if rot % 360 != 0:
        img = img.rotate(rot, expand=True, resample=Image.BICUBIC)
    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    png = buf.getvalue()
    oran_genislik = max(5.0, min(100.0, float(size_pct))) / 100.0
    kenar = 24.0

    def _gorsel_ciz(cv: "_ov.Canvas2D") -> None:
        gw, gh = cv.width, cv.height
        w = gw * oran_genislik
        h = w * img.height / img.width
        if h > gh * 0.95:  # sayfadan uzun olmasın
            h = gh * 0.95
            w = h * img.width / img.height
        if position == "top-left":
            x0, y0 = kenar, kenar
        elif position == "top-right":
            x0, y0 = gw - kenar - w, kenar
        elif position == "bottom-left":
            x0, y0 = kenar, gh - kenar - h
        elif position == "bottom-right":
            x0, y0 = gw - kenar - w, gh - kenar - h
        else:
            x0, y0 = (gw - w) / 2, (gh - h) / 2
        cv.image((x0, y0, x0 + w, y0 + h), png, keep_proportion=True)

    doc = _open_pdf(input_path, password=password)
    try:
        toplam = len(doc.pages)
        ilk = max(1, int(from_page))
        son = toplam if int(to_page) <= 0 else min(toplam, int(to_page))
        _ov.stamp_pages(doc, {i: _gorsel_ciz for i in range(ilk - 1, son)})
        _pc.save_pdf(doc, output_path)
    finally:
        doc.close()
    return True


# ═══════════════════════════════════════════════════════════════════════════
# GRİ TONLAMA · SAYFA BOYUTLANDIRMA · AYNA · DÖNÜŞÜMLÜ BİRLEŞTİRME · BÖLME KİPLERİ
# (Rakip karşılaştırması, 8 Ekim 2026: Sejda'da olup bizde olmayan araçlar)
# ═══════════════════════════════════════════════════════════════════════════

def grayscale_pdf(input_path: str, output_path: str, password: Optional[str] = None) -> dict:
    """PDF'in tüm renklerini gri tonlamaya çevirir (metin ve vektörler seçilebilir kalır).

    Ayrıntı: ``src/pdfcore/grayscale.py``. Döner: {"gorsel": n, "icerik": m}.
    """
    from src.pdfcore.grayscale import convert_to_grayscale

    import pikepdf

    pdf = _open_pdf(input_path, password=password)
    try:
        sonuc = convert_to_grayscale(pdf)
        pdf.save(output_path, compress_streams=True, object_stream_mode=pikepdf.ObjectStreamMode.generate)
    finally:
        pdf.close()
    return sonuc


_SAYFA_BOYUTLARI_MM = {
    "a3": (297.0, 420.0),
    "a4": (210.0, 297.0),
    "a5": (148.0, 210.0),
    "a6": (105.0, 148.0),
    "letter": (215.9, 279.4),
    "legal": (215.9, 355.6),
}


def _sayfayi_olcekle(pdf, page, w: float, h: float, sx: float, sy: float, tasinan: set) -> tuple:
    """Sayfanın görünür alanını (sx, sy) ile ölçekleyip w×h kâğıda ortalar; açıklamaları da taşır."""
    import re

    import pikepdf

    x0, y0, x1, y1 = _pc.page_box(page)
    e = (w - (x1 - x0) * sx) / 2.0 - sx * x0
    f = (h - (y1 - y0) * sy) / 2.0 - sy * y0

    def nokta(dizi) -> "pikepdf.Array":
        return pikepdf.Array([round(float(v) * (sx if k % 2 == 0 else sy) + (e if k % 2 == 0 else f), 4)
                              for k, v in enumerate(dizi)])

    # Eski içerik tek bir form nesnesine alınır: içeride dengesiz q/Q olsa bile ölçek bozulmaz,
    # kırpma kutusu dışındaki (gizli) içerik de kenar boşluğu açılınca görünmez.
    kaynaklar = _pc._inherited(page, "/Resources", pikepdf.Dictionary())
    page.contents_coalesce()
    icerik = page.obj.get("/Contents")
    form = pdf.make_stream(icerik.read_bytes() if icerik is not None else b"")
    form["/Type"] = pikepdf.Name.XObject
    form["/Subtype"] = pikepdf.Name.Form
    form["/BBox"] = pikepdf.Array([x0, y0, x1, y1])
    form["/Resources"] = kaynaklar
    if "/Group" in page.obj:  # saydamlık grubu korunmazsa karışım renkleri değişir
        form["/Group"] = page.obj["/Group"]
    page.obj["/Resources"] = pikepdf.Dictionary(XObject=pikepdf.Dictionary(NbPg=form))
    cizim = f"q {sx:.8f} 0 0 {sy:.8f} {e:.6f} {f:.6f} cm /NbPg Do Q\n"
    page.obj["/Contents"] = pdf.make_stream(cizim.encode("ascii"))

    for annot in page.obj.get("/Annots", []):
        if annot.is_indirect:
            if annot.objgen in tasinan:
                continue
            tasinan.add(annot.objgen)
        for anahtar in ("/Rect", "/QuadPoints", "/L", "/Vertices", "/CL"):
            if anahtar in annot:
                annot[anahtar] = nokta(annot[anahtar])
        if "/InkList" in annot:
            annot["/InkList"] = pikepdf.Array([nokta(yol) for yol in annot["/InkList"]])
        # Alan düzenlenince görüntüleyici yazıyı yeniden çizer; punto da kutuyla küçülsün.
        for sahip in (annot, annot.get("/Parent")):
            if sahip is None or "/DA" not in sahip:
                continue
            if sahip.is_indirect and sahip is not annot:
                if sahip.objgen in tasinan:
                    continue
                tasinan.add(sahip.objgen)
            da = bytes(sahip["/DA"]).decode("latin-1")
            sahip["/DA"] = pikepdf.String(
                re.sub(r"([\d.]+)(\s+Tf)", lambda m: f"{float(m.group(1)) * min(sx, sy):.2f}{m.group(2)}", da)
            )

    kutu = pikepdf.Array([0, 0, round(w, 4), round(h, 4)])
    page.obj["/MediaBox"] = kutu
    for anahtar in ("/CropBox", "/TrimBox", "/BleedBox", "/ArtBox"):
        page.obj[anahtar] = kutu
        del page.obj[anahtar]
    return sx, sy, e, f


def _hedefleri_olcekle(pdf, matrisler: dict) -> None:
    """Yer imi ve iç bağlantılardaki konumları (ör. [sayfa /XYZ x y z]) yeni ölçeğe taşır."""
    import pikepdf

    # Her tür için dizideki x (0) / y (1) konumları.
    eksenler = {"/XYZ": (0, 1), "/FitH": (1,), "/FitBH": (1,), "/FitV": (0,), "/FitBV": (0,), "/FitR": (0, 1, 0, 1)}

    def gez(o) -> None:
        if isinstance(o, pikepdf.Array):
            if len(o) > 2 and isinstance(o[0], pikepdf.Dictionary) and isinstance(o[1], pikepdf.Name):
                m = matrisler.get(o[0].objgen)
                if m:
                    for i, eksen in enumerate(eksenler.get(str(o[1]), ()), start=2):
                        if i < len(o) and o[i] is not None:
                            olcek, kayma = (m[0], m[2]) if eksen == 0 else (m[1], m[3])
                            o[i] = round(float(o[i]) * olcek + kayma, 4)
                    return
            degerler = list(o)
        elif isinstance(o, (pikepdf.Dictionary, pikepdf.Stream)):
            degerler = [o[k] for k in o.keys()]
        else:
            return
        for v in degerler:
            # Dolaylı nesneler dıştaki döngüde bir kez gezilir.
            if isinstance(v, (pikepdf.Array, pikepdf.Dictionary)) and not v.is_indirect:
                gez(v)

    for nesne in pdf.objects:
        gez(nesne)


def resize_pdf_pages(
    input_path: str,
    output_path: str,
    size: str = "a4",
    custom_w_mm: float = 0.0,
    custom_h_mm: float = 0.0,
    orientation: str = "auto",
    fit: str = "fit",
    margin_mm: float = 0.0,
    password: Optional[str] = None,
) -> dict:
    """Her sayfayı hedef kâğıt boyutuna getirir (vektör içerik, form, bağlantı ve yer imleri korunur).

    size: a3|a4|a5|a6|letter|legal|custom (custom_w_mm × custom_h_mm).
    orientation: auto (her sayfanın yönü korunur) | portrait | landscape.
    fit: fit (oranı koru, sığdır, ortala) | fill (oranı koru, doldur, taşan kırpılır) | stretch (esnet).
    margin_mm: hedef sayfanın her kenarında bırakılacak boşluk.
    """
    if size == "custom":
        w_mm, h_mm = float(custom_w_mm), float(custom_h_mm)
        if not (20 <= w_mm <= 2000 and 20 <= h_mm <= 2000):
            raise Exception("Özel ölçü 20 ile 2000 mm arasında olmalıdır.")
    elif size in _SAYFA_BOYUTLARI_MM:
        w_mm, h_mm = _SAYFA_BOYUTLARI_MM[size]
    else:
        raise Exception("Sayfa boyutu geçersiz.")
    if orientation not in ("auto", "portrait", "landscape"):
        orientation = "auto"
    if fit not in ("fit", "fill", "stretch"):
        fit = "fit"
    marj = max(0.0, min(100.0, float(margin_mm))) * _MM

    # Sayfalar YENİDEN YARATILMAZ, yerinde ölçeklenir: doldurulabilir form, bağlantılar, notlar ve
    # yer imleri belgede kalır. İçerik matrisle taşınır, açıklama kutuları aynı matrisle güncellenir.
    pdf = _open_pdf(input_path, password=password)
    try:
        n = len(pdf.pages)
        tasinan: set = set()
        matrisler: dict = {}
        for page in pdf.pages:
            kw, kh = _pc.page_visual_size(page)
            w, h = w_mm * _MM, h_mm * _MM
            yatay = kw > kh
            if orientation == "landscape" or (orientation == "auto" and yatay):
                w, h = max(w, h), min(w, h)
            else:
                w, h = min(w, h), max(w, h)
            hw, hh = w - 2 * marj, h - 2 * marj
            if hw <= 0 or hh <= 0:
                raise Exception("Boşluk sayfadan büyük.")
            sx, sy = hw / kw, hh / kh  # görünen eksenlerde
            if fit == "fill":
                sx = sy = max(sx, sy)
            elif fit != "stretch":
                sx = sy = min(sx, sy)
            # /Rotate korunur; hesap sayfanın kendi (döndürülmemiş) koordinatlarında yapılır.
            if _pc.page_rotation(page) in (90, 270):
                w, h, sx, sy = h, w, sy, sx
            matrisler[page.obj.objgen] = _sayfayi_olcekle(pdf, page, w, h, sx, sy, tasinan)
        _hedefleri_olcekle(pdf, matrisler)
        _pc.save_pdf(pdf, output_path)
        return {"sayfa": n, "genislik_mm": round(w_mm, 1), "yukseklik_mm": round(h_mm, 1)}
    finally:
        pdf.close()


def flip_pdf(
    input_path: str,
    output_path: str,
    direction: str = "horizontal",
    from_page: int = 1,
    to_page: int = 0,
    password: Optional[str] = None,
) -> dict:
    """Sayfaları ayna gibi çevirir: horizontal (soldan sağa), vertical (baş aşağı).

    Görünen yöne göre uygulanır (döndürülmüş sayfalarda da "yatay" ekrandaki yataydır).
    Form değerleri ve notlar içerikle birlikte çevrilir (sayfaya işlenir, artık düzenlenemez).
    """
    import pikepdf

    if direction not in ("horizontal", "vertical"):
        raise Exception("Çevirme yönü geçersiz.")
    op = (password or "").strip()
    try:
        pdf = pikepdf.open(input_path, password=op) if op else pikepdf.open(input_path)
    except pikepdf.PasswordError:
        raise Exception("PDF şifreli; doğru parolayı girin.")
    try:
        toplam = len(pdf.pages)
        ilk = max(1, int(from_page))
        son = toplam if int(to_page) <= 0 else min(toplam, int(to_page))
        if ilk > son:
            raise Exception("Sayfa aralığı geçersiz.")
        # Form kutuları ve notlar içerikle birlikte çevrilsin diye önce sayfaya işlenir.
        if any("/Annots" in pdf.pages[i].obj for i in range(ilk - 1, son)):
            _aciklamalari_sayfaya_isle(pdf)
        for i in range(ilk - 1, son):
            page = pdf.pages[i]
            kutu = [float(x) for x in (page.get("/CropBox") or page.MediaBox)]
            x0, y0, x1, y1 = kutu
            donus = int(page.get("/Rotate", 0)) % 360
            # Döndürülmüş sayfada görünen "yatay" eksen, döndürülmemiş koordinatta dikeydir.
            yatay = direction == "horizontal"
            if donus in (90, 270):
                yatay = not yatay
            if yatay:
                m = f"-1 0 0 1 {x0 + x1:.4f} 0 cm"
            else:
                m = f"1 0 0 -1 0 {y0 + y1:.4f} cm"
            on = pikepdf.Stream(pdf, f"q {m}\n".encode())
            arka = pikepdf.Stream(pdf, b"\nQ")
            page.contents_add(on, prepend=True)
            page.contents_add(arka, prepend=False)
        pdf.save(output_path, compress_streams=True)
        return {"cevrilen": son - ilk + 1}
    finally:
        pdf.close()


def alternate_mix_pdfs(
    input_paths: List[str],
    output_path: str,
    reverse_second: bool = False,
    passwords: Optional[List[Optional[str]]] = None,
) -> dict:
    """Birden çok PDF'in sayfalarını sırayla serpiştirir: A1, B1, A2, B2 …

    reverse_second: ikinci (ve sonraki) belge ters sırada okunur. Çift taraflı tarayıcıda
    önce ön yüzleri sonra arka yüzleri (ters sırada) taradıysanız doğru sıra budur.
    Belgelerin sayfa sayıları farklıysa uzun olanın kalan sayfaları sona eklenir.
    """
    if len(input_paths) < 2:
        raise Exception("Serpiştirmek için en az 2 PDF gerekli.")
    if len(input_paths) > 10:
        raise Exception("En fazla 10 PDF serpiştirilebilir.")
    passwords = passwords or [None] * len(input_paths)
    docs = []
    out = _pc.new_pdf()
    try:
        for i, yol in enumerate(input_paths):
            docs.append(_open_pdf(yol, password=(passwords[i] if i < len(passwords) else None)))
        sirali = []
        for i, d in enumerate(docs):
            idx = list(range(len(d.pages)))
            if reverse_second and i >= 1:
                idx.reverse()
            sirali.append(idx)
        en_uzun = max(len(x) for x in sirali)
        for k in range(en_uzun):
            for d, idx in zip(docs, sirali):
                if k < len(idx):
                    out.pages.append(d.pages[idx[k]])
        toplam = len(out.pages)
        defaults: dict = {}
        for d in docs:
            _pc.collect_form_defaults(out, d, defaults)
        _pc.rebuild_acroform(out, defaults)
        _pc.save_pdf(out, output_path)
        return {"sayfa": toplam, "belge": len(docs)}
    finally:
        out.close()
        for d in docs:
            d.close()


def _egrilik_acisi(gri, azami: float = 10.0) -> float:
    """Gri (0-255) bir sayfa görüntüsünün eğriliğini derece cinsinden tahmin eder.

    Yöntem: yazı satırları düz olduğunda yatay izdüşüm profili (satır satır koyu piksel sayısı)
    en keskin ZIT değişimi gösterir. Görüntü küçük açılarla döndürülür, profilin varyansı en
    büyük olan açı seçilir (önce kaba 0,5°, sonra ince 0,1° adımlarla). Boş/yazısız sayfada 0 döner.
    Dönüş: görüntüyü DÜZELTMEK için uygulanması gereken PIL.rotate açısı (saat yönünün tersi pozitif).
    """
    import numpy as np
    from PIL import Image

    im = Image.fromarray(gri)
    # Hız için ~1000 piksel genişliğe indir.
    if im.width > 1000:
        oran = 1000 / im.width
        im = im.resize((1000, max(1, int(im.height * oran))), Image.BILINEAR)
    a = np.asarray(im, dtype=np.uint8)
    esik = a.mean() - 0.5 * a.std()
    ikili = (a < esik).astype(np.uint8) * 255
    if ikili.mean() < 1.0:  # neredeyse boş sayfa
        return 0.0
    ikili_im = Image.fromarray(ikili)

    def puan(aci: float) -> float:
        r = np.asarray(ikili_im.rotate(aci, resample=Image.NEAREST, fillcolor=0), dtype=np.float32)
        profil = r.sum(axis=1)
        return float(np.var(profil))

    en_iyi_aci, en_iyi = 0.0, puan(0.0)
    aci = -azami
    while aci <= azami + 1e-9:
        v = puan(aci)
        if v > en_iyi:
            en_iyi, en_iyi_aci = v, aci
        aci += 0.5
    aci = en_iyi_aci - 0.5
    ince_en_iyi, ince_aci = en_iyi, en_iyi_aci
    while aci <= en_iyi_aci + 0.5 + 1e-9:
        v = puan(aci)
        if v > ince_en_iyi:
            ince_en_iyi, ince_aci = v, aci
        aci += 0.1
    return round(ince_aci, 2)


def _gorunur_not_var(sayfa) -> bool:
    """Sayfada bağlantı dışında görünen bir ek (annotation) var mı?"""
    return any(str(a.get("/Subtype", "")) != "/Link" for a in (sayfa.obj.get("/Annots") or []))


def _sayfayi_dondur(sayfa, aci: float) -> None:
    """Sayfa içeriğini merkez çevresinde `aci` derece (saat yönünün tersine) döndürür.

    Taranmış görüntü yeniden kodlanmaz: dosya büyümez, kalite kaybı olmaz. Sayfa kutusu
    aynı kalır, taşan köşeler kırpılır, açılan köşeler beyaz görünür.
    """
    import math

    x0, y0, x1, y1 = (float(v) for v in sayfa.cropbox)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    c, s = math.cos(math.radians(aci)), math.sin(math.radians(aci))
    bas = (
        f"q {c:.6f} {s:.6f} {-s:.6f} {c:.6f} "
        f"{cx - c * cx + s * cy:.4f} {cy - s * cx - c * cy:.4f} cm "
        f"{min(x0, x1):.4f} {min(y0, y1):.4f} {abs(x1 - x0):.4f} {abs(y1 - y0):.4f} re W n q\n"
    )
    sayfa.contents_add(bas.encode("ascii"), prepend=True)
    sayfa.contents_add(b"\nQ Q\n")


def deskew_pdf(
    input_path: str,
    output_path: str,
    azami_aci: float = 10.0,
    esik_aci: float = 0.3,
    dpi: int = 200,
    password: Optional[str] = None,
) -> dict:
    """Taranmış (yalnızca görüntüden oluşan) sayfalardaki eğriliği düzeltir.

    Metin katmanı olan sayfalara DOKUNULMAZ (OCR'lı ya da dijital sayfa zaten düz; yeniden
    resme çevirmek metni seçilemez yapardı). `esik_aci`'ndan az eğri sayfa da olduğu gibi kalır.
    Düzeltilen sayfanın ölçüsü değişmez; içeriği yerinde döndürülür (bkz. `_sayfayi_dondur`).
    Döner: {"duzeltilen": n, "atlanan_metinli": m, "atlanan_duz": k, "acilar": {sayfa: derece}}.
    """
    import io

    import numpy as np
    from PIL import Image

    azami = max(1.0, min(20.0, float(azami_aci)))
    src = _open_pdf(input_path, password=password)
    out = _pc.new_pdf()
    reader = PdfiumReader(input_path, (password or "").strip() or None)
    try:
        n = len(src.pages)
        if n > 300:
            raise Exception("Eğri düzeltme en fazla 300 sayfalık belgelerde çalışır.")
        duzeltilen = atlanan_metin = atlanan_duz = 0
        acilar: dict = {}
        for i in range(n):
            metin_var = bool(reader.text(i).strip())
            taranmis = (not metin_var) and reader.has_images(i)
            if not taranmis:
                out.pages.append(src.pages[i])
                if metin_var:
                    atlanan_metin += 1
                continue
            gri = np.asarray(reader.render(i, dpi=int(dpi), grayscale=True, max_pixels=_DESKEW_MAX_PIXELS), dtype=np.uint8)
            aci = _egrilik_acisi(gri, azami)
            if abs(aci) < float(esik_aci):
                out.pages.append(src.pages[i])
                atlanan_duz += 1
                continue
            if _gorunur_not_var(src.pages[i]):
                # Damga, imza kutusu gibi görünen ekler sayfa içeriğiyle birlikte dönmez;
                # bu sayfa tek resme çevrilip öyle döndürülür.
                im = reader.render(i, dpi=int(dpi), max_pixels=_DESKEW_MAX_PIXELS).convert("RGB")
                im = im.rotate(aci, resample=Image.BICUBIC, fillcolor=(255, 255, 255))
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=88, optimize=True, dpi=(int(dpi), int(dpi)))
                pw, ph = reader.page_size(i)
                _pc.add_image_page(out, buf.getvalue(), im.width, im.height, pw, ph)
            else:
                out.pages.append(src.pages[i])
                _sayfayi_dondur(out.pages[-1], aci)
            duzeltilen += 1
            acilar[i + 1] = aci
        if duzeltilen == 0:
            if atlanan_metin == n:
                raise Exception("Bu PDF taranmış görüntü değil (yazı katmanı var); eğri düzeltme gerekmiyor.")
            raise Exception(
                f"Düzeltilecek eğri sayfa bulunamadı: {atlanan_duz} taranmış sayfa zaten düz, "
                f"{atlanan_metin} sayfa yazı katmanlı. Dosyan olduğu gibi kullanılabilir."
            )
        _pc.save_pdf(out, output_path)
        return {
            "duzeltilen": duzeltilen, "atlanan_metinli": atlanan_metin,
            "atlanan_duz": atlanan_duz, "acilar": acilar,
        }
    finally:
        reader.close()
        out.close()
        src.close()


def _guvenli_ad(metin: str, varsayilan: str = "bolum") -> str:
    import re

    ad = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', " ", metin or "").strip().strip(".")
    ad = re.sub(r"\s+", " ", ad)
    return (ad[:60] or varsayilan)


def _aralik_boyutu(src, a: int, b: int) -> int:
    """src'nin [a, b] (0 tabanlı, dahil) sayfa aralığının gerçek (sıkıştırılmış) dosya boyutu."""
    d = _pc.new_pdf()
    try:
        _pc.append_pages(d, src, range(a, b + 1))
        _pc.strip_unselected_content(d)
        return len(_pc.pdf_to_bytes(d))
    finally:
        d.close()


def split_pdf_advanced(
    input_path: str,
    out_dir: str,
    mode: str,
    every_n: int = 1,
    max_mb: float = 5.0,
    base_name: str = "belge",
    password: Optional[str] = None,
) -> dict:
    """Gelişmiş bölme. Çıktı dosyalarını out_dir'e yazar.

    mode:
      "every"   → her `every_n` sayfada bir dosya.
      "size"    → her dosya en fazla `max_mb` MB (gerçek dosya boyutuna göre).
      "outline" → üst düzey yer imlerinde böl (dosya adı yer imi başlığı).
    Döner: {"dosyalar": [yollar], "asan": [tek başına limiti aşan sayfa numaraları]}
    """
    os.makedirs(out_dir, exist_ok=True)
    src = _open_pdf(input_path, password=password)
    try:
        n = len(src.pages)
        aralıklar: list[tuple[int, int, str]] = []  # (ilk, son, ad) 0 tabanlı, dahil
        asan: list[int] = []
        if mode == "every":
            k = max(1, int(every_n))
            for a in range(0, n, k):
                b = min(n - 1, a + k - 1)
                aralıklar.append((a, b, f"{base_name}_{a + 1}-{b + 1}"))
        elif mode == "size":
            limit = int(float(max_mb) * 1024 * 1024)
            if limit < 20 * 1024:
                raise Exception("En küçük sınır 0,02 MB'tır.")
            a = 0
            while a < n:
                # Üstel büyüt, sonra ikili arama: en büyük sığan aralığı bul.
                if _aralik_boyutu(src, a, a) > limit:
                    asan.append(a + 1)
                    aralıklar.append((a, a, f"{base_name}_{a + 1}"))
                    a += 1
                    continue
                dogru = a
                adim = 1
                while dogru + adim < n and _aralik_boyutu(src, a, dogru + adim) <= limit:
                    dogru += adim
                    adim *= 2
                alt, ust = dogru, min(n - 1, dogru + adim)
                while alt < ust:
                    orta = (alt + ust + 1) // 2
                    if _aralik_boyutu(src, a, orta) <= limit:
                        alt = orta
                    else:
                        ust = orta - 1
                aralıklar.append((a, alt, f"{base_name}_{a + 1}-{alt + 1}"))
                a = alt + 1
        elif mode == "outline":
            tum = [t for t in _pc.fill_headings(_pc.get_toc(src)) if t[2] <= n]
            if not tum:
                raise Exception("Bu PDF'te yer imi (bookmark) bulunamadı.")
            # En üst düzey tek parça veriyorsa (ör. tek kök: belge adı, altında bölümler) bir alt düzeye inilir.
            baslangiclar: list = []
            for duzey in sorted({t[0] for t in tum}):
                secilen: dict = {}  # sayfa dizini -> (düzey, başlık); aynı sayfada ilk üst düzey adı
                for lvl, baslik, sayfa in tum:
                    if lvl > duzey:
                        continue
                    onceki = secilen.get(sayfa - 1)
                    if onceki is None or (duzey > 1 and lvl > onceki[0]):
                        secilen[sayfa - 1] = (lvl, baslik)
                baslangiclar = [(secilen[a][1], a) for a in sorted(secilen)]
                if len(baslangiclar) > 1 or (baslangiclar and baslangiclar[0][1] > 0):
                    break
            if len(baslangiclar) == 1 and baslangiclar[0][1] == 0:
                raise Exception("Yer imlerinin hepsi ilk sayfayı gösteriyor; bölünecek bir şey yok.")
            if baslangiclar[0][1] > 0:
                baslangiclar.insert(0, ("Giriş", 0))
            for idx, (baslik, a) in enumerate(baslangiclar):
                b = (baslangiclar[idx + 1][1] - 1) if idx + 1 < len(baslangiclar) else n - 1
                if b >= a:
                    aralıklar.append((a, b, f"{idx + 1:02d} {_guvenli_ad(baslik)}"))
        else:
            raise Exception("Bölme kipi geçersiz.")

        if len(aralıklar) > 300:
            raise Exception(f"Bu ayarla {len(aralıklar)} dosya çıkıyor; en fazla 300 olabilir. Ayarı büyütün.")
        if len(aralıklar) <= 1 and mode != "outline":
            raise Exception("Bu ayarla belge zaten tek parça; bölünecek bir şey yok.")
        yollar: list[str] = []
        kullanilan: set = set()
        for a, b, ad in aralıklar:
            temiz = _guvenli_ad(ad, "bolum")
            ham, sayac = temiz, 2
            while ham.lower() in kullanilan:
                ham = f"{temiz} ({sayac})"
                sayac += 1
            kullanilan.add(ham.lower())
            yol = os.path.join(out_dir, f"{ham}.pdf")
            _pc.write_selected_pages(src, yol, list(range(a, b + 1)), carry_docinfo=False)
            yollar.append(yol)
        return {"dosyalar": yollar, "asan": asan}
    finally:
        src.close()


_MM = 72.0 / 25.4  # 1 mm = 2,8346 punto


_HF_KONUMLAR = (
    "header-left", "header-center", "header-right",
    "footer-left", "footer-center", "footer-right",
)


def add_header_footer(
    input_path: str,
    output_path: str,
    slots: dict,
    password: Optional[str] = None,
    font_size: float = 10.0,
    color: str = "#444444",
    from_page: int = 1,
    to_page: int = 0,
    start_at: int = 1,
    file_name: str = "",
    date_text: str = "",
) -> bool:
    """Üst/alt bilgi: altı konuma (header|footer × left|center|right) serbest metin yazar.

    Metinde yer tutucular kullanılabilir: {sayfa} (numara), {toplam} (toplam sayfa),
    {tarih} (bugün), {dosya} (dosya adı, uzantısız). {sayfa:6} gibi bir sayı eklenirse numara
    sıfırla doldurulur (000147) — Bates numarası: "DAVA-{sayfa:6}". Birden çok dosyayı
    kesintisiz numaralamak için start_at'a önceki dosyanın son numarası + 1 verilir.
    Türkçe harfler için gömülü Türkçe destekli yazı tipi kullanılır
    (yerleşik Helvetica ç, ğ, ş, İ çizemez).
    """
    import re

    _pad_re = re.compile(r"\{(sayfa|toplam)(?::(\d{1,2}))?\}")
    import datetime

    temiz = {
        k: (v or "").strip()
        for k, v in (slots or {}).items()
        if k in _HF_KONUMLAR and (v or "").strip()
    }
    if not temiz:
        raise Exception("Üst/alt bilgi için en az bir metin yazın.")
    for v in temiz.values():
        if len(v) > 200:
            raise Exception("Üst/alt bilgi metni en fazla 200 karakter olabilir.")

    ttf = "Roboto-Regular.ttf"
    yollar = [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web", "backend", "app", "assets", ttf),
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", ttf),
    ]
    ttf_yolu = next((y for y in yollar if os.path.isfile(y)), None)
    bugun = date_text or datetime.date.today().strftime("%d.%m.%Y")
    dosya_adi = os.path.splitext(os.path.basename(file_name or ""))[0]
    size = max(6.0, min(48.0, float(font_size)))
    strip_h = max(24.0, size * 2.0 + 8.0)
    rgb = _hex_to_rgb(color) if color else (0.27, 0.27, 0.27)
    margin_x = 36

    doc = _open_pdf(input_path, password=password)
    try:
        toplam = len(doc.pages)
        ilk = max(1, int(from_page))
        son = toplam if int(to_page) <= 0 else min(toplam, int(to_page))
        sayac0 = int(start_at)

        def _sayfa_ciz(sayac: int):
            def _ciz(cv: "_ov.Canvas2D") -> None:
                for konum, sablon in temiz.items():
                    def _doldur(m):
                        deger = sayac if m.group(1) == "sayfa" else toplam
                        return str(deger).zfill(int(m.group(2))) if m.group(2) else str(deger)

                    metin = _pad_re.sub(_doldur, sablon).replace("{tarih}", bugun).replace("{dosya}", dosya_adi)
                    dikey, _, yatay = konum.partition("-")
                    if dikey == "header":
                        kutu = (margin_x, 6, cv.width - margin_x, strip_h)
                    else:
                        kutu = (margin_x, cv.height - strip_h, cv.width - margin_x, cv.height - 6)
                    hiza = yatay if yatay in ("left", "right") else "center"
                    cv.textbox_line(kutu, metin, font=ttf_yolu, size=size, color=rgb, align=hiza, shrink_to_fit=True)
            return _ciz

        builders = {i: _sayfa_ciz(sayac0 + (i - (ilk - 1))) for i in range(ilk - 1, son)}
        _ov.stamp_pages(doc, builders)
        _pc.save_pdf(doc, output_path)
    finally:
        doc.close()
    return True


def add_page_numbers(
    input_path: str,
    output_path: str,
    start_at: int = 1,
    position: str = "footer",
    password: Optional[str] = None,
    fmt: str = "plain",
    font_size: float = 9.0,
    color: str = "#666666",
    from_page: int = 1,
    to_page: int = 0,
) -> bool:
    """
    fmt: "plain"    → "3"
         "page"     → "Sayfa 3"  / "Page 3"
         "of"       → "3 / 10"
         "page-of"  → "Sayfa 3 / 10"
    position: "footer" | "header" (ortada) ya da "footer-left|center|right",
              "header-left|center|right".
    from_page / to_page: numaralanacak aralık (1 tabanlı, to_page=0 → son sayfa).
        Numara, aralığın ilk sayfasında start_at değerinden başlar.
    """
    doc = _open_pdf(input_path, password=password)
    try:
        total = len(doc.pages)
        num = int(start_at)
        margin_x = 36
        size = max(6.0, min(48.0, float(font_size)))
        # Kutu, yazıyı sığdıracak kadar yüksek olmalı (eski yerleşimle aynı ölçüler).
        strip_h = max(24.0, size * 2.0 + 8.0)
        rgb = _hex_to_rgb(color) if color else (0.4, 0.4, 0.4)
        vert, _, horiz = (position or "footer").partition("-")
        vert = "header" if vert == "header" else "footer"
        align = horiz if horiz in ("left", "right") else "center"
        first = max(1, int(from_page))
        last = total if int(to_page) <= 0 else min(total, int(to_page))
        # "n / toplam" biçiminde toplam, basılan SON numaradır (başlangıç ve aralık hesaba katılır).
        last_no = num + (last - first)

        def _sayfa_ciz(no: int):
            def _ciz(cv: "_ov.Canvas2D") -> None:
                if fmt == "page":
                    label = f"Sayfa {no}"
                elif fmt == "of":
                    label = f"{no} / {last_no}"
                elif fmt == "page-of":
                    label = f"Sayfa {no} / {last_no}"
                else:
                    label = str(no)
                if vert == "header":
                    rect = (margin_x, 6, cv.width - margin_x, strip_h)
                else:
                    rect = (margin_x, cv.height - strip_h, cv.width - margin_x, cv.height - 6)
                cv.textbox_line(rect, label, font="helv", size=size, color=rgb, align=align, shrink_to_fit=True)
            return _ciz

        builders = {i: _sayfa_ciz(num + (i - (first - 1))) for i in range(first - 1, last)}
        _ov.stamp_pages(doc, builders)
        _pc.save_pdf(doc, output_path)
    finally:
        doc.close()
    return True


def _onarim_kazanci(output_path: str) -> tuple[int, int]:
    """Onarım çıktısını ölçer: (sayfa sayısı, içerik taşıyan sayfa sayısı).

    NEDEN: Onarım stratejileri "dosya yazıldı" diye başarılı sayılıyordu; ağır
    hasarlı bir belgede bu, kullanıcıya BOŞ bir PDF vermek demekti ve hiçbir
    uyarı çıkmıyordu. Metni ya da görseli olan sayfa sayısı, gerçekten bir şey
    kurtarılıp kurtarılmadığının ölçüsüdür.
    """
    try:
        okuyucu = PdfiumReader(output_path)
    except Exception:
        return (0, 0)
    try:
        icerikli = 0
        for i in range(len(okuyucu)):
            try:
                if okuyucu.text_len(i) > 0 or okuyucu.has_images(i):
                    icerikli += 1
            except Exception:
                continue
        return (len(okuyucu), icerikli)
    finally:
        okuyucu.close()


def _beklenen_sayfa_sayisi(yol: str, ust_sinir_mb: int = 100) -> int:
    """Ham dosyada görünen /Type /Page nesnesi sayısı (0 = bilinmiyor).

    Yalnızca nesneleri sıkıştırılmamış (düz) bölgelerde çalışır; nesne akışı içine
    gömülmüş sayfaları göremez, o durumda düşük sayı verir. Bu yüzden yalnızca
    "en az bu kadar sayfa olmalı" ipucu olarak kullanılır. Büyük dosyalarda atlanır.
    """
    import re

    try:
        if os.path.getsize(yol) > ust_sinir_mb * 1024 * 1024:
            return 0
        with open(yol, "rb") as f:
            veri = f.read()
        return len(re.findall(rb"/Type\s*/Page(?![a-zA-Z])", veri))
    except OSError:
        return 0


def _onarim_bozuk_sayfa(output_path: str) -> int:
    """Eksik kaynak (görsel/yazı tipi/grafik durumu) çağıran ya da çizilemeyen sayfa sayısı.

    NEDEN: Onarım, "en az bir sayfada yazı/görsel var" diye ilk yöntemde duruyordu;
    ama o yöntem bazı sayfalardaki görseli düşürebiliyor (sayfa var, içi bozuk).
    Aynı dosyayı başka yöntem kusursuz kurtarabildiği halde kullanıcıya bozuk sayfa
    veriliyordu. Hata sayımı, yöntemleri birbiriyle kıyaslamamızı sağlar.

    Yöntem: sayfanın içerik akışındaki Do/Tf/gs/sh komutlarının adı, sayfanın
    kaynak sözlüğünde var mı diye bakılır (yarım kalmış görselin kendisi hata
    sayılmaz: kısmen de olsa görünür). Ayrıca sayfa çizilirken hata çıkıyor mu denenir.
    """
    import pikepdf

    try:
        pdf = pikepdf.open(output_path, suppress_warnings=True)
    except Exception:
        return 10**6
    bozuk = 0
    kaynak_turu = {"Do": "/XObject", "Tf": "/Font", "gs": "/ExtGState", "sh": "/Shading"}
    try:
        try:
            okuyucu = PdfiumReader(output_path)
        except Exception:
            okuyucu = None
        for i, sayfa in enumerate(pdf.pages):
            hatali = False
            try:
                kaynaklar = sayfa.get("/Resources")
                if kaynaklar is None:
                    kaynaklar = _pc._inherited(sayfa, "/Resources")
                for ops, op in pikepdf.parse_content_stream(sayfa):
                    ad = str(op)
                    tur = kaynak_turu.get(ad)
                    if tur is None or not ops:
                        continue
                    ilk = ops[0] if ad != "Tf" else ops[0]
                    tablo = kaynaklar.get(tur) if kaynaklar is not None else None
                    if tablo is None or str(ilk) not in tablo:
                        hatali = True
                        break
            except Exception:
                hatali = True
            if not hatali and okuyucu is not None:
                try:
                    okuyucu.render(i, 0.2)
                except Exception:
                    hatali = True
            if hatali:
                bozuk += 1
    finally:
        pdf.close()
        if okuyucu is not None:
            okuyucu.close()
    return bozuk


def _kesik_dosyayi_kurtar(ham: bytes) -> Optional[bytes]:
    """Dosya bir akışın ORTASINDA kesilmişse (indirme yarıda kalmış) akışı ve dosya sonunu kapatır.

    NEDEN: Kesilen dosyada son görselin akışı "endstream" ile bitmez ve dosya sonu
    bilgisi (trailer) yoktur; onarım araçları bu son nesneyi komple atar. Biz akışı
    eldeki baytlarla kapatır, uzunluğunu düzeltir ve sonuna dosya sonu bilgisi ekleriz;
    böylece yarım kalmış görsel de (görünen kısmıyla) kurtarılır.
    Dosya zaten düzgün bitiyorsa None döner.
    """
    import re

    son = None
    for m in re.finditer(rb"(?<![a-zA-Z])stream\r?\n", ham):
        son = m
    if son is None or ham.find(b"endstream", son.end()) != -1:
        return None
    veri = ham[son.end():]
    obj_kw = ham.rfind(b"obj", 0, son.start())
    if obj_kw < 0:
        return None
    baslik = ham[obj_kw + 3:son.start()]
    if re.search(rb"/Length\s+\d+(\s+\d+\s+R)?", baslik):
        baslik = re.sub(rb"/Length\s+\d+(\s+\d+\s+R)?", b"/Length %d" % len(veri), baslik, count=1)
    elif b">>" in baslik:
        baslik = baslik.replace(b">>", b"/Length %d>>" % len(veri), 1)
    else:
        return None
    govde = ham[:obj_kw + 3] + baslik + b"stream\n" + veri + b"\nendstream\nendobj\n"
    kok = None
    for m in re.finditer(rb"(\d+) 0 obj\s*<<[^>]*?/Type\s*/Catalog", govde):
        kok = int(m.group(1))
    if kok is None:
        return None
    boyut = max(int(x) for x in re.findall(rb"\n(\d+) 0 obj", govde)) + 1
    return govde + b"trailer\n<</Root %d 0 R/Size %d>>\n%%%%EOF\n" % (kok, boyut)


def repair_pdf(input_path: str, output_path: str, password: Optional[str] = None) -> bool:
    """Bozuk PDF'i çok aşamalı strateji ile onarır. Tüm yöntemler başarısız olursa açıklayıcı hata verir.

    Her yöntem denenir; çıktıda bozuk sayfa varsa sonuç aday olarak saklanır ve diğer
    yöntemler de denenir. En az bozuk sayfalı (eşitlikte en çok içerikli) aday seçilir.
    """
    import shutil
    # (eksik_sayfa, bozuk_sayfa, -icerikli, dosya): küçük olan daha iyi.
    adaylar: list[tuple[int, int, int, str]] = []
    beklenen = _beklenen_sayfa_sayisi(input_path)

    def _aday_degerlendir(yol: str) -> bool:
        """True → kusursuz (eksik/bozuk sayfa yok), hemen kullan. Aksi halde aday olarak saklanır."""
        sayfa, icerikli = _onarim_kazanci(yol)
        if icerikli <= 0:
            return False
        # Ham dosyada daha çok sayfa nesnesi görünüyorsa, az sayfalı sonuç "kusursuz" sayılmaz:
        # bir yöntem sayfa ağacını yarım kurtarıp kalan sayfaları sessizce atabilir.
        eksik = max(0, beklenen - sayfa) if beklenen else 0
        bozuk = _onarim_bozuk_sayfa(yol)
        if bozuk == 0 and eksik == 0:
            for _e, _b, _i, eski in adaylar:
                try:
                    os.remove(eski)
                except OSError:
                    pass
            adaylar.clear()
            return True
        kopya = f"{output_path}.aday{len(adaylar)}"
        shutil.copyfile(yol, kopya)
        adaylar.append((eksik, bozuk, -icerikli, kopya))
        return False

    def _en_iyi_adayi_yaz() -> bool:
        if not adaylar:
            return False
        adaylar.sort()
        shutil.copyfile(adaylar[0][3], output_path)
        for _e, _b, _i, yol in adaylar:
            try:
                os.remove(yol)
            except OSError:
                pass
        return True

    try:
        import pikepdf
    except ImportError as e:
        raise Exception("pikepdf kütüphanesi bulunamadı; sunucu yapılandırmasını kontrol edin.") from e

    op = (password or "").strip()
    errors: list[str] = []

    # Strateji 1: pikepdf — çapraz referans tablosunu yeniden oluşturur, bozuk akışları atlar
    try:
        with pikepdf.open(input_path, password=op, suppress_warnings=True) as pdf:
            pdf.save(output_path, compress_streams=True, recompress_flate=True)
        if os.path.isfile(output_path) and os.path.getsize(output_path) > 32:
            if _aday_degerlendir(output_path):
                return True
            if not adaylar:
                errors.append("pikepdf: dosya yazıldı ama sayfalar boş çıktı")
    except pikepdf.PasswordError:
        raise Exception("PDF şifreli; onarım için doğru parolayı girin.")
    except Exception as e1:
        errors.append(f"pikepdf: {e1!s:.150}")

    # Strateji 2: kesik (yarıda kalmış) dosya kurtarma — son akışı kapat, dosya sonu bilgisi ekle
    try:
        if os.path.getsize(input_path) <= 300 * 1024 * 1024:
            with open(input_path, "rb") as f:
                ham = f.read()
            yama = _kesik_dosyayi_kurtar(ham)
            if yama is not None:
                with pikepdf.open(io.BytesIO(yama), password=op, suppress_warnings=True) as pdf:
                    if len(pdf.pages) > 0:
                        pdf.save(output_path, compress_streams=True, recompress_flate=True)
                if os.path.isfile(output_path) and os.path.getsize(output_path) > 32:
                    if _aday_degerlendir(output_path):
                        return True
                    if not adaylar:
                        errors.append("kesik-dosya: dosya yazıldı ama sayfalar boş çıktı")
    except pikepdf.PasswordError:
        raise Exception("PDF şifreli; onarım için doğru parolayı girin.")
    except Exception as e2:
        errors.append(f"kesik-dosya: {e2!s:.150}")

    # Strateji 2b: pypdf (hoşgörülü okuma) — sayfaları tek tek yeni dosyaya taşır
    try:
        import pypdf

        okuyucu = pypdf.PdfReader(input_path, strict=False)
        if okuyucu.is_encrypted:
            okuyucu.decrypt(op)
        yazici = pypdf.PdfWriter()
        for sayfa in okuyucu.pages:
            yazici.add_page(sayfa)
        if len(yazici.pages) > 0:
            with open(output_path, "wb") as f:
                yazici.write(f)
            if os.path.isfile(output_path) and os.path.getsize(output_path) > 32:
                if _aday_degerlendir(output_path):
                    return True
                if not adaylar:
                    errors.append("pypdf: dosya yazıldı ama sayfalar boş çıktı")
    except Exception as e2b:
        errors.append(f"pypdf: {e2b!s:.150}")

    # Strateji 3: pikepdf lenient mode (çok bozuk dosyalar için, kurtarılabilir sayfalar)
    try:
        with pikepdf.open(input_path, password=op, suppress_warnings=True, ignore_xref_streams=True) as pdf:
            if len(pdf.pages) == 0:
                errors.append("pikepdf-lenient: sayfa bulunamadı")
            else:
                pdf.save(output_path, compress_streams=True)
                if os.path.isfile(output_path) and os.path.getsize(output_path) > 32:
                    if _aday_degerlendir(output_path):
                        return True
                    if not adaylar:
                        errors.append("pikepdf-lenient: sayfalar boş çıktı")
    except Exception as e3:
        errors.append(f"pikepdf-lenient: {e3!s:.150}")

    # Kusursuz sonuç yok ama kısmen kurtarılmış (bazı sayfalar bozuk) adaylar varsa en iyisi verilir.
    if _en_iyi_adayi_yaz():
        return True

    # Buraya gelindiyse ya hiç dosya üretilemedi ya da üretilen dosya BOŞTU.
    # Kullanıcıya boş bir PDF verip "onarıldı" demek en kötü sonuçtur: dosyasını
    # kurtardığını sanır, yedeğini silebilir.
    bos_cikti = any("boş çıktı" in e for e in errors)
    err_summary = " | ".join(errors[:3])
    if bos_cikti:
        try:
            if os.path.isfile(output_path):
                os.remove(output_path)
        except OSError:
            pass
        raise Exception(
            "Dosyanın yapısı onarıldı ama içeriği kurtarılamadı: sayfalar boş çıkıyor. "
            "Bu, belgenin yazı ve görsel verisinin bulunduğu bölümün zarar gördüğü "
            "anlamına gelir. Varsa dosyanın önceki bir kopyasını kullanın."
        )
    raise Exception(
        f"PDF onarılamadı. Dosya kurtarılamayacak kadar ciddi biçimde bozulmuş olabilir. "
        f"Orijinal dosyanın yedeği varsa onu kullanın. ({err_summary})"
    )


def pdf_to_text(input_path: str, output_path: str, password: Optional[str] = None) -> bool:
    """PDF içindeki metin katmanını düz metin dosyasına yazar (sayfa başlıkları dahil)."""
    with PdfiumReader(input_path, password) as okuyucu:
        lines: list[str] = []
        for i in range(len(okuyucu)):
            text = page_text_with_ocr(okuyucu, i)
            if text:
                lines.append(f"--- Sayfa {i + 1} ---")
                lines.append(text)
    if not lines:
        raise Exception("PDF içinde metin bulunamadı (OCR de metin çıkaramadı — görüntü kalitesi düşük olabilir).")
    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    return True


def _alan_degeri(annot, anahtar):
    """Form alanı özelliğini döndürür; özellik üst alandan (/Parent) miras alınmış olabilir."""
    dugum, derinlik = annot, 0
    while dugum is not None and derinlik < 32:
        if anahtar in dugum:
            return dugum[anahtar]
        dugum, derinlik = dugum.get("/Parent"), derinlik + 1
    return None


def _renk_dizisi(dizi):
    """PDF renk dizisini (gri / RGB / CMYK) 0–1 aralığında RGB'ye çevirir; yoksa None."""
    if dizi is None:
        return None
    v = [float(x) for x in dizi]
    if len(v) == 1:
        return (v[0], v[0], v[0])
    if len(v) == 3:
        return (v[0], v[1], v[2])
    if len(v) == 4:
        c, m, y, k = v
        return ((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k))
    return None


def _yazi_bicimi(da: str):
    """Alanın /DA metninden punto (0 = otomatik) ve yazı rengini okur."""
    parcalar = (da or "").split()
    punto, renk = 0.0, (0.0, 0.0, 0.0)
    for i, p in enumerate(parcalar):
        try:
            if p == "Tf" and i >= 1:
                punto = abs(float(parcalar[i - 1]))
            elif p in ("g", "rg", "k"):
                adet = {"g": 1, "rg": 3, "k": 4}[p]
                if i >= adet:
                    renk = _renk_dizisi(parcalar[i - adet:i]) or renk
        except ValueError:
            continue
    return punto, renk


def _satirlara_bol(metin: str, font: str, punto: float, genislik: float) -> list[str]:
    satirlar: list[str] = []
    for paragraf in metin.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        satir = ""
        for kelime in paragraf.split(" "):
            aday = f"{satir} {kelime}" if satir else kelime
            if _ov.text_width(aday, font, punto) <= genislik:
                satir = aday
                continue
            if satir:
                satirlar.append(satir)
            # Tek başına sığmayan kelime harf harf bölünür; hiçbir harf kaybolmaz.
            satir = ""
            for harf in kelime:
                if satir and _ov.text_width(satir + harf, font, punto) > genislik:
                    satirlar.append(satir)
                    satir = ""
                satir += harf
        satirlar.append(satir)
    return satirlar


def _alan_gorunumu(pdf, annot, alan_turu: str, varsayilan_da: str, varsayilan_q: int) -> None:
    """Yazı / seçim alanının (ya da görünümü hiç olmayan işaretli kutunun) görünümünü çizip
    /AP olarak bağlar. PDF'in yerleşik yazı tiplerinde Ş, Ğ, İ, ı bulunmadığı için gömülü
    Türkçe destekli yazı tipi kullanılır."""
    import pikepdf
    from reportlab.pdfgen import canvas as rl_canvas

    x0, y0, x1, y1 = [float(v) for v in annot["/Rect"]]
    en, boy = abs(x1 - x0), abs(y1 - y0)
    if en < 1 or boy < 1:
        return
    mk = annot.get("/MK")
    aci = (int(mk.get("/R", 0)) if mk is not None else 0) % 360
    if aci in (90, 270):
        en, boy = boy, en

    font_yolu = os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "..", "web", "backend", "app", "assets", "Roboto-Regular.ttf"
    )
    if not os.path.isfile(font_yolu):
        # Sessizce eksik çıktı üretmektense işlem durur.
        raise Exception("Form yazıları için gereken yazı tipi bulunamadı.")
    font, _ = _ov.resolve_font(font_yolu)

    tampon = io.BytesIO()
    c = rl_canvas.Canvas(tampon, pagesize=(en, boy))
    zemin = _renk_dizisi(mk.get("/BG")) if mk is not None else None
    cerceve = _renk_dizisi(mk.get("/BC")) if mk is not None else None
    if zemin:
        c.setFillColorRGB(*zemin)
        c.rect(0, 0, en, boy, stroke=0, fill=1)
    if cerceve:
        bs = annot.get("/BS")
        kalinlik = float(bs.get("/W", 1)) if bs is not None else 1.0
        if kalinlik > 0:
            c.setStrokeColorRGB(*cerceve)
            c.setLineWidth(kalinlik)
            c.rect(kalinlik / 2, kalinlik / 2, en - kalinlik, boy - kalinlik, stroke=1, fill=0)

    da = _alan_degeri(annot, "/DA")
    punto, renk = _yazi_bicimi(str(da) if da is not None else varsayilan_da)
    c.setFillColorRGB(*renk)
    pay = 2.0

    if alan_turu == "/Btn":
        c.setFont(font, min(en, boy) * 0.85)
        c.drawCentredString(en / 2, boy / 2 - min(en, boy) * 0.3, "X")
    else:
        deger = _alan_degeri(annot, "/V")
        degerler = [] if deger is None else (list(deger) if isinstance(deger, pikepdf.Array) else [deger])
        metinler = [str(d) for d in degerler]
        secenekler = _alan_degeri(annot, "/Opt")
        if alan_turu == "/Ch" and secenekler is not None:
            # Seçim listesinde saklanan değer ile ekranda görünen yazı farklı olabilir.
            gorunen = {str(o[0]): str(o[1]) for o in secenekler if isinstance(o, pikepdf.Array) and len(o) > 1}
            metinler = [gorunen.get(m, m) for m in metinler]
        metin = "\n".join(metinler)
        bayrak = int(_alan_degeri(annot, "/Ff") or 0)
        azami = int(_alan_degeri(annot, "/MaxLen") or 0)
        hizalama = _alan_degeri(annot, "/Q")
        hizalama = int(hizalama) if hizalama is not None else varsayilan_q
        if alan_turu == "/Tx" and bayrak & (1 << 13):
            metin = "*" * len(metin)
        cok_satirli = (alan_turu == "/Tx" and bool(bayrak & (1 << 12))) or len(metinler) > 1
        tarak = alan_turu == "/Tx" and bool(bayrak & (1 << 24)) and azami > 0 and not cok_satirli

        if metin:
            if cok_satirli:
                boyut = punto or min(12.0, boy * 0.65)
                satirlar = _satirlara_bol(metin, font, boyut, en - 2 * pay)
                # Alana sığmıyorsa punto küçültülür; yazı kesilmez.
                while len(satirlar) * boyut * 1.15 > boy - pay and boyut > 4:
                    boyut -= 0.5
                    satirlar = _satirlara_bol(metin, font, boyut, en - 2 * pay)
                taban = boy - pay - boyut * 0.93
            else:
                boyut = punto or max(4.0, min(12.0, boy * 0.65))
                if not tarak:
                    genislik = _ov.text_width(metin, font, boyut)
                    if genislik > en - 2 * pay:
                        boyut = max(3.0, boyut * (en - 2 * pay) / genislik)
                satirlar = [metin]
                taban = (boy - boyut) / 2 + boyut * 0.22
            c.setFont(font, boyut)
            if tarak:
                hucre = en / azami
                for i, harf in enumerate(metin[:azami]):
                    c.drawCentredString(hucre * (i + 0.5), taban, harf)
            else:
                for i, satir in enumerate(satirlar):
                    y = taban - i * boyut * 1.15
                    if hizalama == 1:
                        c.drawCentredString(en / 2, y, satir)
                    elif hizalama == 2:
                        c.drawRightString(en - pay, y, satir)
                    else:
                        c.drawString(pay, y, satir)
    c.showPage()
    c.save()

    with pikepdf.open(io.BytesIO(tampon.getvalue())) as gecici:
        xobj = pdf.copy_foreign(gecici.make_indirect(gecici.pages[0].as_form_xobject()))
    if aci:
        xobj.Matrix = pikepdf.Array(
            {90: [0, 1, -1, 0, boy, 0], 180: [-1, 0, 0, -1, en, boy], 270: [0, -1, 1, 0, 0, en]}.get(aci, [1, 0, 0, 1, 0, 0])
        )
    annot["/AP"] = pikepdf.Dictionary(N=xobj)
    if alan_turu == "/Btn" and "/AS" in annot:
        del annot["/AS"]


def _form_gorunumlerini_hazirla(pdf) -> None:
    """Düzleştirmeden önce her form alanının görünümünün güncel olmasını sağlar."""
    import pikepdf

    acro = pdf.Root.get("/AcroForm")
    # NeedAppearances: dosyayı dolduran program görünümü güncellemediğini bildiriyor.
    yenile = acro is not None and bool(acro.get("/NeedAppearances", False))
    varsayilan_da = str(acro.get("/DA", "")) if acro is not None else ""
    varsayilan_q = int(acro.get("/Q", 0)) if acro is not None else 0
    for page in pdf.pages:
        for annot in page.obj.get("/Annots", []):
            if str(annot.get("/Subtype", "")) != "/Widget" or "/Rect" not in annot:
                continue
            alan_turu = str(_alan_degeri(annot, "/FT") or "")
            gorunum = annot.get("/AP")
            gorunum_var = gorunum is not None and "/N" in gorunum
            if alan_turu in ("/Tx", "/Ch"):
                if yenile or (not gorunum_var and _alan_degeri(annot, "/V") is not None):
                    _alan_gorunumu(pdf, annot, alan_turu, varsayilan_da, varsayilan_q)
            elif alan_turu == "/Btn":
                deger = str(_alan_degeri(annot, "/V") or "/Off")
                isaretli = deger != "/Off"
                if not gorunum_var:
                    basma_dugmesi = bool(int(_alan_degeri(annot, "/Ff") or 0) & (1 << 16))
                    if isaretli and not basma_dugmesi:
                        _alan_gorunumu(pdf, annot, alan_turu, varsayilan_da, varsayilan_q)
                elif yenile or "/AS" not in annot:
                    durumlar = gorunum["/N"]
                    if isinstance(durumlar, pikepdf.Dictionary):
                        annot["/AS"] = pikepdf.Name(deger if deger in durumlar else "/Off")
    if yenile:
        del acro["/NeedAppearances"]


def _aciklamalari_sayfaya_isle(pdf) -> None:
    """Form değerlerini ve görünür açıklamaları sayfa içeriğine işler; form kutuları kalkar."""
    import pikepdf

    _form_gorunumlerini_hazirla(pdf)
    # ÖNCE görünümler sayfaya işlenir; açıklama nesneleri ancak bundan sonra kalkar.
    pdf.flatten_annotations("all")
    # Geriye kalan form kutuları boş / gizlidir (görünümü olmayan imza alanı vb.).
    for page in pdf.pages:
        if "/Annots" in page.obj:
            kalan = [a for a in page.obj["/Annots"] if str(a.get("/Subtype", "")) != "/Widget"]
            if kalan:
                page.obj["/Annots"] = pikepdf.Array(kalan)
            else:
                del page.obj["/Annots"]
    if "/AcroForm" in pdf.Root:
        del pdf.Root["/AcroForm"]


def flatten_pdf(input_path: str, output_path: str, password: Optional[str] = None) -> bool:
    """Form alanlarını ve görünür açıklamaları sayfa içeriğine işler (düzleştirir).

    Yazılan değerler, işaretler ve notlar sayfada kalır; yalnız artık değiştirilemez olurlar.
    Bağlantılar korunur, gizli alanlar sayfaya işlenmez.
    """
    try:
        import pikepdf
    except ImportError as e:
        raise Exception("pikepdf kütüphanesi bulunamadı.") from e
    op = (password or "").strip()
    try:
        # pikepdf password varsayılanı "" (parolasız); None geçmek bazı sürümlerde
        # TypeError verir. Her zaman string geçiyoruz.
        with pikepdf.open(input_path, password=op) as pdf:
            _aciklamalari_sayfaya_isle(pdf)
            pdf.save(output_path, compress_streams=True)
    except pikepdf.PasswordError:
        raise Exception("PDF şifreli; düzleştirmek için doğru parolayı girin.")
    except Exception as e:
        if "password" in str(e).lower():
            raise Exception("PDF şifreli; düzleştirmek için doğru parolayı girin.")
        raise
    return True


def pdf_to_images_zip(
    pdf_path: str,
    workdir: str,
    image_format: str = "jpg",
    dpi: int = PDF_EXPORT_DPI_WEB,
    password: Optional[str] = None,
    progress_callback=None,
    pages: Optional[List[int]] = None,
) -> str:
    """ZIP dosya yolunu döndürür; sayfalar TEK TEK rasterize edilip doğrudan arşive yazılır.

    pages: yalnızca bu sayfalar (1 tabanlı) çevrilir; None → tüm sayfalar. Dosya adındaki
    numara özgün sayfa numarasıdır (sayfa_0003.jpg = belgenin 3. sayfası).
    Çıktı dosyalarına DPI bilgisi yazılır (yazdırırken doğru fiziksel boyut için).

    Bellek, sayfa sayısından bağımsız olarak tek sayfalık kalır (bkz.
    `_RASTER_PAGE_BATCH`); çözünürlük uzun belgelerde otomatik düşürülür
    (bkz. `_guvenli_raster_dpi`).
    """
    from src.pdfcore.pdfium_io import OUTPUT_MAX_PIXELS, render_pdf_pages

    fmt = (image_format or "jpg").lower()
    if fmt not in ("jpg", "jpeg", "png", "tif", "tiff"):
        raise Exception("Görüntü formatı jpg, png veya tiff olmalıdır.")
    ext = "png" if fmt == "png" else ("tiff" if fmt in ("tif", "tiff") else "jpg")
    pwd = (password or "").strip()
    ensure_pdf_openable(pdf_path, password=password)
    n = get_num_pages(pdf_path, password=password)

    # Tek sayfa işlendiği için ek iş parçacığı kazanç sağlamaz, yalnızca bellek
    # tüketir: bilerek 1.
    guvenli_dpi = _guvenli_raster_dpi(n, int(dpi))
    zip_path = os.path.join(workdir, "sayfalar.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        page_index = 0
        if pages:
            secili = sorted({int(p) for p in pages if 1 <= int(p) <= n})
            if not secili:
                raise Exception("Seçilen sayfalar belgede yok.")
            # Seçili sayfalar tek tek çevrilir (bitişik olmayabilirler).
            parcalar = [(p, p) for p in secili]
        else:
            parcalar = [
                (st, min(st + _RASTER_PAGE_BATCH - 1, n))
                for st in range(1, n + 1, _RASTER_PAGE_BATCH)
            ]
        toplam_cevrilecek = len(secili) if pages else n
        for start, end in parcalar:
            for _i, im in render_pdf_pages(
                pdf_path, pwd or None, dpi=guvenli_dpi, pages=range(start - 1, end), max_pixels=OUTPUT_MAX_PIXELS
            ):
                page_index += 1
                sayfa_no = start if pages else page_index
                # Sayfa sayfa ilerleme: 150 sayfalık bir belgede işlem dakikayı
                # aşıyor; kullanıcı kaçıncı sayfada olduğunu görmezse sekmeyi
                # kapatıyor.
                if progress_callback:
                    progress_callback(page_index, max(1, toplam_cevrilecek), f"Sayfa {page_index}/{toplam_cevrilecek} görsele çevriliyor")
                buf = io.BytesIO()
                # Dev sayfada çözünürlük düşürülmüş olabilir: etikete gerçekte kullanılan yazılır.
                gercek_dpi = round(im.info.get("nb_dpi", guvenli_dpi))
                dpi_etiketi = (gercek_dpi, gercek_dpi)
                if ext == "png":
                    im.save(buf, format="PNG", dpi=dpi_etiketi)
                    name = f"sayfa_{sayfa_no:04d}.png"
                elif ext == "tiff":
                    im.save(buf, format="TIFF", dpi=dpi_etiketi, compression="tiff_lzw")
                    name = f"sayfa_{sayfa_no:04d}.tiff"
                else:
                    im.save(buf, format="JPEG", quality=90, dpi=dpi_etiketi)
                    name = f"sayfa_{sayfa_no:04d}.jpg"
                zf.writestr(name, buf.getvalue())
                del im
    return zip_path


def _gomulu_gorsel_baytlari(nesne) -> tuple[bytes, str]:
    """Gömülü bir görselin baytlarını ve uzantısını döndürür.

    Saydamlık maskesi (SMask) olan görseller (logo, şeffaf PNG) düz çıkarılınca
    şeffaflığı kaybeder ve arkası siyah/renkli görünür. Bu durumda ana görsel ile
    maske birleştirilip şeffaf bir PNG üretilir. Maskesi olmayanlar özgün biçimiyle
    (JPEG/PNG…) hiç yeniden kodlanmadan çıkarılır.
    """
    from pikepdf import PdfImage

    try:
        maske = nesne.get("/SMask")
    except Exception:
        maske = None
    if maske is not None:
        try:
            ana = PdfImage(nesne).as_pil_image()
            alfa = PdfImage(maske).as_pil_image().convert("L")
            if alfa.size != ana.size:
                alfa = alfa.resize(ana.size)
            if ana.mode not in ("RGB", "RGBA", "L", "LA"):
                ana = ana.convert("RGB")
            ana = ana.convert("RGBA")
            ana.putalpha(alfa)
            tampon = io.BytesIO()
            ana.save(tampon, format="PNG")
            return tampon.getvalue(), ".png"
        except Exception:
            pass  # maske çözülemezse düz çıkarmaya düş
    tampon = io.BytesIO()
    uzanti = PdfImage(nesne).extract_to(stream=tampon)
    return tampon.getvalue(), uzanti


def extract_images_zip(
    pdf_path: str,
    workdir: str,
    password: Optional[str] = None,
) -> str:
    """PDF'e GÖMÜLÜ ham görselleri (sayfa rasterize DEĞİL) ayıklayıp ZIP yolunu döndürür.

    - pdf_to_images_zip sayfaları resme çevirir; bu ise dokümanın içindeki asıl
      görsel akışlarını (fotoğraf/logo vb.) özgün formatıyla (jpg/png…) çıkarır.
    - Aynı görsel birden çok sayfada kullanılıyorsa xref ile TEKİLLEŞTİRİLİR.
    - Hiç görsel yoksa açıklayıcı hata verir (boş ZIP dönmez).
    """
    import pikepdf
    from pikepdf import PdfImage

    try:
        pdf = pikepdf.open(pdf_path, password=(password or "").strip())
    except pikepdf.PasswordError:
        raise Exception("Şifreli PDF için parola gerekli." if not (password or "").strip() else "Girilen PDF parolası hatalı.")
    try:
        zip_path = os.path.join(workdir, "gorseller.zip")
        gorulen: set[tuple[int, int]] = set()
        count = 0
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for sayfa in pdf.pages:
                try:
                    gorseller = list(sayfa.images.items())
                except Exception:
                    continue
                for _ad, nesne in gorseller:
                    # Aynı görsel birden çok sayfada kullanılıyorsa nesne kimliğiyle tekilleştir.
                    kimlik = nesne.objgen
                    if kimlik != (0, 0) and kimlik in gorulen:
                        continue
                    gorulen.add(kimlik)
                    try:
                        veri, uzanti = _gomulu_gorsel_baytlari(nesne)
                    except Exception:
                        continue
                    if not veri:
                        continue
                    count += 1
                    zf.writestr(f"gorsel_{count:04d}{uzanti}", veri)
        if count == 0:
            try:
                os.remove(zip_path)
            except OSError:
                pass
            raise Exception("Bu PDF'de ayıklanabilir gömülü görsel bulunamadı.")
        return zip_path
    finally:
        pdf.close()


def images_to_pdf(
    image_paths: List[str],
    output_path: str,
    page_size: str = "a4",
) -> bool:
    """Görselleri tek PDF'te toplar.

    page_size:
        "a4"       → görsel, yönü korunarak A4 sayfaya sığdırılır (VARSAYILAN)
        "original" → sayfa, görselin kendi ölçüsü kadar olur (eski davranış)

    NEDEN A4 VARSAYILAN: Görselin piksel ölçüsü doğrudan sayfa ölçüsü sayıldığında
    1600x1200 piksellik sıradan bir fotoğraf 56x42 cm'lik bir sayfa üretiyordu;
    yazdırmak isteyen kullanıcı ölçeklenmiş, kenarları taşan bir çıktı alıyordu.
    """
    if page_size not in ("a4", "original"):
        page_size = "a4"

    import img2pdf
    from PIL import Image

    A4_W, A4_H = 595.28, 841.89
    BOSLUK = 18.0

    def _a4_yerlesim(w_px, h_px, ndpi):
        # Yönü korur: yatay görsel yatay A4'e, dikey görsel dikey A4'e; kenarlarda boşluk kalır.
        yatay = w_px > h_px
        sayfa_w, sayfa_h = (A4_H, A4_W) if yatay else (A4_W, A4_H)
        olcek = min((sayfa_w - 2 * BOSLUK) / w_px, (sayfa_h - 2 * BOSLUK) / h_px)
        return sayfa_w, sayfa_h, w_px * olcek, h_px * olcek

    yerlesim = img2pdf.get_layout_fun(None) if page_size == "original" else _a4_yerlesim

    temizlik: list[str] = []
    girdiler: list[str] = []
    try:
        for yol in image_paths:
            # img2pdf saydamlı görseli reddeder → beyaz zemine düzleştirip geçici dosyaya yaz.
            with Image.open(yol) as im:
                saydam = im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info)
                if saydam:
                    rgba = im.convert("RGBA")
                    zemin = Image.new("RGB", rgba.size, (255, 255, 255))
                    zemin.paste(rgba, mask=rgba.getchannel("A"))
                    fd, gecici = tempfile.mkstemp(suffix=".png")
                    os.close(fd)
                    zemin.save(gecici, "PNG")
                    temizlik.append(gecici)
                    girdiler.append(gecici)
                    continue
            girdiler.append(yol)
        # Çok sayfalı TIFF: img2pdf her kareyi ayrı sayfa yapar.
        veri = img2pdf.convert(girdiler, layout_fun=yerlesim)
        with open(output_path, "wb") as f:
            f.write(veri)
    finally:
        for g in temizlik:
            try:
                os.remove(g)
            except OSError:
                pass
    return True


def render_url_via_browser(
    url: str,
    output_path: str,
    request_guard: Optional[Callable[[str], bool]] = None,
    timeout_ms: int = 45000,
    proxy_server: Optional[str] = None,
    html: Optional[str] = None,
) -> bool:
    """Gerçek Chromium (Playwright) ile URL'yi olduğu gibi PDF'e basar.

    iLovePDF gibi rakiplerin kullandığı yaklaşım: sayfa gerçek bir tarayıcıda
    açılır, CSS/webfont/görseller tam yüklenir, ardından tarayıcının kendi
    "yazdır" motoruyla PDF üretilir. wkhtmltopdf/xhtml2pdf modern CSS'i
    (flexbox/grid, webfont) düzgün işleyemediği için stilsiz, bozuk karakterli
    çıktı veriyordu; bu fonksiyon birincil motor olarak onların yerini alır.

    request_guard her istekte çağrılır (önbellek yok). proxy_server verilirse tarayıcının TÜM
    trafiği (yönlendirmeler ve sonradan gezinme dahil, localhost da) o vekilden geçer.
    html verilirse adres yerine bu metin, JavaScript kapalı olarak basılır. Playwright kurulu değilse veya render
    başarısız olursa False döner (çağıran yedek motora düşer).
    """
    try:
        from playwright.sync_api import Error as _PwError, sync_playwright
    except ImportError:
        return False
    try:
        with sync_playwright() as p:
            launch_args: dict = {
                "args": [
                    "--no-sandbox",
                    "--disable-dev-shm-usage",
                    "--disable-quic",
                    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
                ]
            }
            if proxy_server:
                launch_args["proxy"] = {"server": proxy_server, "bypass": "<-loopback>"}
            browser = p.chromium.launch(**launch_args)
            try:
                context = browser.new_context(
                    user_agent="Mozilla/5.0 (compatible; PDFPlatformBot/1.0; +https://pdfplatform.app)",
                    service_workers="block",
                    java_script_enabled=html is None,
                )
                page = context.new_page()
                if request_guard is not None:
                    # DİKKAT: Playwright, handler'ın parametre SAYISINA bakıp
                    # 2+ parametreli fonksiyonları (route, request) ikilisiyle
                    # çağırıyor; bu yüzden handler TEK parametreli olmalı.
                    def _route(route):
                        try:
                            allowed = bool(request_guard(route.request.url))
                        except Exception:
                            allowed = False
                        try:
                            if allowed:
                                route.continue_()
                            else:
                                route.abort()
                        except Exception:
                            pass
                    page.route("**/*", _route)
                try:
                    if html is not None:
                        page.set_content(html, wait_until="load", timeout=timeout_ms)
                    else:
                        page.goto(url, wait_until="networkidle", timeout=timeout_ms)
                except _PwError:
                    # Ağ hiç durulmadı (ör. sürekli analytics isteği) — sayfa
                    # yine de DOM'a yüklenmiş olabilir, elimizdekiyle devam et.
                    pass
                page.emulate_media(media="print")
                page.pdf(
                    path=output_path,
                    format="A4",
                    print_background=True,
                    margin={"top": "12mm", "bottom": "12mm", "left": "10mm", "right": "10mm"},
                )
            finally:
                browser.close()
    except Exception:
        return False
    return os.path.isfile(output_path) and os.path.getsize(output_path) > 32


def _uzak_kaynaklari_sok(html_text: str) -> str:
    """Gömülü olmayan her kaynağı (görsel, stil, çerçeve, @import, url()) HTML'den çıkarır."""
    from html import escape
    from html.parser import HTMLParser

    atilan = {"script", "iframe", "frame", "frameset", "object", "embed", "applet", "link", "base", "meta"}
    adresli = {"src", "srcset", "background", "poster", "data", "href", "xlink:href", "lowsrc", "dynsrc",
               "action", "formaction", "archive", "codebase", "code", "profile", "manifest"}

    def css_guvenli(css: str) -> bool:
        d = css.lower()
        return not any(k in d for k in ("url", "@import", "\\", "image-set", "expression"))

    class _Suzgec(HTMLParser):
        def __init__(self) -> None:
            super().__init__(convert_charrefs=True)
            self.out: list[str] = []
            self.raw: Optional[str] = None  # içinde olunan script/style
            self.css: list[str] = []

        def handle_starttag(self, tag, attrs):
            if tag in ("script", "style"):
                self.raw, self.css = tag, []
                return
            if tag in atilan:
                return
            parts = [tag]
            for name, value in attrs:
                value = value or ""
                if name.startswith("on") or (name == "style" and not css_guvenli(value)):
                    continue
                if name in adresli and not (tag == "a" and name == "href"):
                    if not value.strip().lower().startswith(("data:", "#")):
                        continue
                parts.append(f'{name}="{escape(value)}"')
            self.out.append("<" + " ".join(parts) + ">")

        def handle_endtag(self, tag):
            if tag == self.raw:
                css = "".join(self.css)
                if tag == "style" and css_guvenli(css):
                    self.out.append(f"<style>{css}</style>")
                self.raw = None
            elif tag not in atilan:
                self.out.append(f"</{tag}>")

        def handle_data(self, data):
            if self.raw:
                self.css.append(data)
            else:
                self.out.append(escape(data, quote=False))

    f = _Suzgec()
    f.feed(html_text or "")
    f.close()
    return '<meta charset="utf-8">' + "".join(f.out)


def html_to_pdf_file(
    html: str, output_path: str, base_url: Optional[str] = None, allow_remote: bool = True
) -> bool:
    """Önce wkhtmltopdf (daha uyumlu), sonra xhtml2pdf dener.

    Bu, render_url_via_browser (Playwright) kullanılamadığında ya da ham HTML
    metni (URL değil) verildiğinde devreye giren YEDEK yoldur.
    wkhtmltopdf sistemde yoksa xhtml2pdf ile devam eder (sınırlı CSS desteği).
    Her ikisi de başarısız olursa kullanıcı dostu bir hata mesajı fırlatır.
    """
    ek_bayraklar: list[str] = []
    if not allow_remote:
        # Web sunucusu: kullanıcı HTML'i iç ağa istek attıramasın. Kaynaklar sökülür; kaçan olursa
        # wkhtmltopdf kapalı bir vekile yönlendirildiği için dışarı çıkamaz.
        html = _uzak_kaynaklari_sok(html)
        base_url = None
        ek_bayraklar = [
            "--proxy", "http://127.0.0.1:9",
            "--load-error-handling", "ignore",
            "--load-media-error-handling", "ignore",
        ]
    wk = shutil.which("wkhtmltopdf")
    if wk:
        # NOT: pdfkit (Python sarmalayıcısı) CVE-2025-26240 nedeniyle kaldırıldı;
        # wkhtmltopdf ikilisini doğrudan çağırıyoruz.
        # GÜVENLİK: Girdi (ham HTML veya çekilen URL içeriği) tamamen kullanıcı
        # kontrolünde. Güvenilmeyen girdi için wkhtmltopdf sıkılaştırması:
        #   --disable-javascript      → sayfa içi JS çalıştırılmaz (CVE kök nedeni)
        #   --disable-local-file-access → file:// ile yerel dosya sızdırma (LFI)
        #     engellenir; URL yolundaki SSRF korumasını render katmanında tamamlar.
        # Uzak http(s) CSS/görseller bu bayraklarla yine yüklenir.
        try:
            html_bytes = (html or "<html><body></body></html>").encode("utf-8")
            proc = subprocess.run(
                [
                    wk,
                    "--quiet",
                    "--disable-javascript",
                    "--disable-local-file-access",
                    "--disable-smart-shrinking",
                    *ek_bayraklar,
                    "-",  # HTML'i stdin'den oku
                    output_path,
                ],
                input=html_bytes,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=120,
            )
            if (
                proc.returncode == 0
                and os.path.isfile(output_path)
                and os.path.getsize(output_path) > 32
            ):
                return True
        except Exception:
            pass
        if os.path.isfile(output_path) and os.path.getsize(output_path) <= 32:
            try:
                os.remove(output_path)
            except OSError:
                pass
    try:
        from xhtml2pdf import pisa
    except ImportError as e:
        raise Exception(
            "HTML→PDF dönüşümü şu anda kullanılamıyor. "
            "Sunucuda wkhtmltopdf kurulu değil ve xhtml2pdf paketi de bulunamadı. "
            "Lütfen daha sonra tekrar deneyin veya destek ekibiyle iletişime geçin."
        ) from e
    html_src = html or "<html><body></body></html>"
    # xhtml2pdf modern CSS'i parse edemez; tüm stylesheet referanslarını ve inline style bloklarını kaldır
    import re as _re
    html_src = _re.sub(r'<link[^>]+rel=["\']stylesheet["\'][^>]*>', '', html_src, flags=_re.IGNORECASE)
    html_src = _re.sub(r'<link[^>]+href=["\'][^"\']*\.css[^"\']*["\'][^>]*>', '', html_src, flags=_re.IGNORECASE)
    html_src = _re.sub(r'<style[^>]*>.*?</style>', '', html_src, flags=_re.IGNORECASE | _re.DOTALL)
    html_src = _re.sub(r'@import\s+["\'][^"\']+["\'];?', '', html_src, flags=_re.IGNORECASE)
    if "<meta charset" not in html_src[:1000].lower():
        if "<head>" in html_src.lower():
            html_src = html_src.replace("<head>", '<head><meta charset="utf-8">', 1)
        else:
            html_src = f'<html><head><meta charset="utf-8"></head><body>{html_src}</body></html>'
    def _run_pisa(src: str) -> bool:
        with open(output_path, "wb") as out:
            status = pisa.CreatePDF(
                src=src.encode("utf-8"),
                dest=out,
                encoding="utf-8",
                path_base=base_url or None,
                link_callback=None if allow_remote else (lambda uri, _rel: uri if uri.startswith("data:") else ""),
            )
        return not status.err and os.path.isfile(output_path) and os.path.getsize(output_path) > 32

    try:
        ok = _run_pisa(html_src)
    except Exception:
        ok = False

    if not ok:
        # xhtml2pdf/reportlab, rowspan/colspan uyuşmayan karmaşık tablolarda
        # (ör. Wikipedia infobox tabloları) çöküyor. Tabloları kaldırıp yeniden dene.
        html_no_tables = _re.sub(r'<table\b.*?</table>', '', html_src, flags=_re.IGNORECASE | _re.DOTALL)
        if html_no_tables != html_src:
            try:
                ok = _run_pisa(html_no_tables)
            except Exception:
                ok = False

    if not ok:
        raise Exception(
            "HTML PDF'e dönüştürülemedi. "
            "Sayfanın geçerli HTML içerdiğinden emin olun ve JavaScript gerektirmeyen basit sayfalar deneyin. "
            "Karmaşık CSS/JS/tablo içeren sayfalar için URL yerine sayfa kaynağını (HTML metnini) kullanın."
        )
    return True


def html_url_to_pdf(url: str, output_path: str) -> bool:
    import httpx

    u = (url or "").strip()
    if not u.startswith(("http://", "https://")):
        u = "https://" + u
    r = httpx.get(u, timeout=60.0, follow_redirects=True)
    r.raise_for_status()
    ct = r.headers.get("content-type", "")
    if "html" not in ct.lower() and "text" not in ct.lower() and "application" not in ct.lower():
        pass
    return html_to_pdf_file(r.text, output_path, base_url=u)


def _slayta_gorunmez_metin(slide, sayfa, slide_w, slide_h, sayfa_w_pt, sayfa_h_pt) -> int:
    """Slayttaki görselin üzerine, PDF'teki yerlerinde GÖRÜNMEZ metin kutuları koyar.

    NEDEN: PDF→PowerPoint çıktısı her sayfayı tek parça GÖRSEL olarak koyuyordu;
    tanıtımda "düzenlenebilir slayt" dendiği hâlde kullanıcı tek bir kelimeyi bile
    seçemiyor, kopyalayamıyordu. Görselin üstüne saydam (alfa=0) metin konunca
    slayt göze aynı görünür ama metin seçilebilir, aranabilir ve kopyalanabilir
    olur — arama motorları için ürettiğimiz "aranabilir PDF" ile aynı yaklaşım.

    Satır bazında çalışır (kelime bazında değil): büyük belgelerde slayt başına
    binlerce şekil üretmemek için. Dönüş: eklenen kutu sayısı.
    """
    from pptx.util import Emu, Pt

    PT_TO_EMU = 12700
    try:
        satirlar = sayfa.extract_text_lines(layout=False, strip=True, return_chars=False) or []
    except Exception:
        return 0

    # Aşırı yoğun sayfalarda (tablo dökümleri) şekil sayısını sınırla: dosya
    # şişer, PowerPoint yavaşlar. 300 satır pratikte tüm normal belgeleri kapsar.
    if len(satirlar) > 300:
        satirlar = satirlar[:300]

    olcek_x = slide_w / (sayfa_w_pt * PT_TO_EMU) if sayfa_w_pt else 1.0
    olcek_y = slide_h / (sayfa_h_pt * PT_TO_EMU) if sayfa_h_pt else 1.0
    eklenen = 0

    for ln in satirlar:
        metin = (ln.get("text") or "").strip()
        if not metin:
            continue
        x0 = float(ln.get("x0", 0.0))
        ust = float(ln.get("top", 0.0))
        x1 = float(ln.get("x1", x0 + 10))
        alt = float(ln.get("bottom", ust + 10))
        yukseklik_pt = max(4.0, alt - ust)

        kutu = slide.shapes.add_textbox(
            Emu(int(x0 * PT_TO_EMU * olcek_x)),
            Emu(int(ust * PT_TO_EMU * olcek_y)),
            Emu(int(max(1.0, x1 - x0) * PT_TO_EMU * olcek_x)),
            Emu(int(yukseklik_pt * PT_TO_EMU * olcek_y)),
        )
        tf = kutu.text_frame
        tf.word_wrap = False
        try:
            tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        except Exception:
            pass
        par = tf.paragraphs[0]
        run = par.add_run()
        run.text = metin
        run.font.size = Pt(max(4.0, yukseklik_pt * 0.82))

        # Metni GÖRÜNMEZ yap: rengin alfa değeri 0. python-pptx'te doğrudan alfa
        # ayarı yok; renk düğümüne alfa çocuğu eklenir.
        try:
            from pptx.oxml.ns import qn
            rPr = run._r.get_or_add_rPr()
            fill = rPr.makeelement(qn("a:solidFill"), {})
            srgb = rPr.makeelement(qn("a:srgbClr"), {"val": "000000"})
            alpha = rPr.makeelement(qn("a:alpha"), {"val": "0"})
            srgb.append(alpha)
            fill.append(srgb)
            rPr.append(fill)
        except Exception:
            # Alfa eklenemezse metni hiç koyma: görünür metin, görselin üstüne
            # binip çıktıyı bozardı.
            try:
                slide.shapes._spTree.remove(kutu._element)
            except Exception:
                pass
            continue
        eklenen += 1

    return eklenen


_YAZI_PARCA_SAYFA = 25


class _ParcaliYaziOkuyucu:
    """pdfplumber ile sayfa yazısını PARÇA PARÇA okur.

    pdfminer açık belgede okuduğu her nesneyi (taranmış sayfaların görüntüleri dâhil) elinde tutar;
    sayfa önbelleğini boşaltmak yetmez, bellek dosya boyutuyla büyür. Belge her
    ``_YAZI_PARCA_SAYFA`` sayfada bir kapatılıp yalnız sıradaki sayfalar için yeniden açılır.
    Ölçüm (2026-12-01, 500 sayfalık 465 MB taranmış belge): bu ve ``ensure_pdf_openable`` ile
    tepe bellek 1964 MB → 605 MB; çıktı ve süre aynı.
    """

    def __init__(self, yol: str, parola: str, sayfa_sayisi: int) -> None:
        self._yol, self._parola, self._n = yol, parola or "", sayfa_sayisi
        self._belge = None
        self._bas = -1

    def sayfa(self, i: int):
        """0 tabanlı sayfa; yazı katmanı okunamıyorsa None."""
        import gc

        import pdfplumber

        if not 0 <= i < self._n:
            return None
        bas = i - i % _YAZI_PARCA_SAYFA
        if bas != self._bas:
            self.kapat()
            gc.collect()  # pdfminer nesneleri birbirine bağlı: döngüler hemen toplanmalı
            self._bas = bas
            try:
                numaralar = list(range(bas + 1, min(bas + _YAZI_PARCA_SAYFA, self._n) + 1))
                self._belge = pdfplumber.open(self._yol, password=self._parola, pages=numaralar)
            except Exception:
                self._belge = None
        if self._belge is None or i - bas >= len(self._belge.pages):
            return None
        return self._belge.pages[i - bas]

    def birak(self, i: int) -> None:
        if self._belge is None or not 0 <= i - self._bas < len(self._belge.pages):
            return
        try:
            s = self._belge.pages[i - self._bas]
            s.flush_cache()
            s.get_textmap.cache_clear()
        except Exception:
            pass

    def kapat(self) -> None:
        belge, self._belge = self._belge, None
        if belge is not None:
            try:
                belge.close()
            except Exception:
                pass


_SLAYT_PNG_ESIK = 400 * 1024


def _slayt_resmi_kaydet(im, png_yolu: str) -> str:
    """Slayta konacak sayfa görüntüsünü yazar; dönüş: kullanılacak dosya.

    Düz yazı/çizim sayfaları PNG kalır (küçük ve kayıpsız). Taranmış ya da fotoğraf ağırlıklı sayfada
    PNG sayfa başına MB'larca yer tutar (500 sayfada 1,1 GB sunum, 1,7 GB bellek); bunlar yüksek
    kaliteli, renk örneklemesi düşürülmemiş JPEG olur (ölçüm: 2352 KB → 835 KB, PSNR 40 dB).
    """
    im.save(png_yolu, "PNG")
    png_boyut = os.path.getsize(png_yolu)
    if png_boyut <= _SLAYT_PNG_ESIK:
        return png_yolu
    jpg_yolu = png_yolu[:-4] + ".jpg"
    rgb = im if im.mode in ("RGB", "L") else im.convert("RGB")
    rgb.save(jpg_yolu, "JPEG", quality=92, subsampling=0, optimize=True)
    if os.path.getsize(jpg_yolu) < png_boyut * 0.6:
        os.remove(png_yolu)
        return jpg_yolu
    os.remove(jpg_yolu)
    return png_yolu


def pdf_to_pptx(
    pdf_path: str,
    pptx_path: str,
    password: Optional[str] = None,
    dpi: int = PDF_EXPORT_DPI_WEB,
    progress_callback=None,
) -> bool:
    from src.pdfcore.pdfium_io import OUTPUT_MAX_PIXELS, render_pdf_pages
    from pptx import Presentation
    from pptx.util import Emu
    import pdfplumber

    from src.pdfcore.orientation import upright_copy

    # Yan / ters görünen sayfalar slaytta da yan kalır ve yazıları düzenlenemez (resme gömülür):
    # önce metin yönüne göre düzeltilmiş kopya çıkarılır (PDF→Word/Excel ile aynı).
    with tempfile.TemporaryDirectory() as yon_dir:
        duz = upright_copy(pdf_path, yon_dir, password)
        if duz != pdf_path:
            return pdf_to_pptx(duz, pptx_path, None, dpi=dpi, progress_callback=progress_callback)

    pwd = (password or "").strip()
    ensure_pdf_openable(pdf_path, password=password)
    n = get_num_pages(pdf_path, password=password)

    # Sayfa sayfa ve tek iş parçacığıyla — PDF→Görsel ile aynı sebep: 300 DPI'da
    # birkaç sayfayı birden açmak 512 MB'lık sunucuda süreci öldürüyor ve TÜM
    # servisi düşürüyordu. Uzun belgelerde çözünürlük de otomatik düşer.
    guvenli_dpi = _guvenli_raster_dpi(n, int(dpi))
    # Düzenlenebilir sunum: yazı gerçek metin kutusu, şekil/resim arka planda. NB_PPT_EDITABLE=0 ile kapatılır;
    # herhangi bir hata olursa aşağıdaki eski (resim + görünmez metin) yola düşülür.
    if os.environ.get("NB_PPT_EDITABLE", "1").strip() != "0":
        try:
            from src.pdf_to_pptx_editable import pdf_to_pptx_editable

            if pdf_to_pptx_editable(pdf_path, pptx_path, password=pwd or None,
                                    progress_callback=progress_callback, dpi=float(guvenli_dpi)):
                return True
        except Exception as exc:
            if "iptal" in str(exc).lower():
                raise
    # PDF'in gerçek sayfa boyutunu al (ilk sayfa referans)
    # pdfplumber sayfa boyutunu pt cinsinden verir; 1 pt = 12700 EMU
    PT_TO_EMU = 12700
    page_w_pt, page_h_pt = 595.0, 842.0  # A4 varsayılan
    try:
        with pdfplumber.open(pdf_path, password=pwd or "", pages=[1]) as _pdf:
            if _pdf.pages:
                p0 = _pdf.pages[0]
                page_w_pt = float(p0.width)
                page_h_pt = float(p0.height)
    except Exception:
        pass

    prs = Presentation()
    # Slayt boyutunu PDF sayfa boyutuna eşitle → görüntü bozulmadan yerleşir
    # (PowerPoint 1-56 inç arası kabul eder; dışındaki sayfa en-boy oranı korunarak içine sığdırılır.)
    _k = min(1.0, 4000.0 / max(page_w_pt, page_h_pt, 1.0))
    prs.slide_width = Emu(int(max(72.0, page_w_pt * _k) * PT_TO_EMU))
    prs.slide_height = Emu(int(max(72.0, page_h_pt * _k) * PT_TO_EMU))

    try:
        blank = prs.slide_layouts[6]
    except (IndexError, KeyError):
        blank = prs.slide_layouts[0]

    slide_w = prs.slide_width
    slide_h = prs.slide_height

    # Metin katmanı için pdfplumber belgesi döngü boyunca açık kalır. Sayfalar
    # tembel yüklenir ve her sayfadan sonra önbelleği boşaltılır: 200 sayfalık bir
    # belgede bellek sayfa sayısıyla büyümesin (sunucu 512 MB ile çalışıyor).
    _yazi = _ParcaliYaziOkuyucu(pdf_path, pwd, n)

    _done = 0
    for start in range(1, n + 1, _RASTER_PAGE_BATCH):
        end = min(start + _RASTER_PAGE_BATCH - 1, n)
        for _i, im in render_pdf_pages(
            pdf_path, pwd or None, dpi=guvenli_dpi, pages=range(start - 1, end), max_pixels=OUTPUT_MAX_PIXELS
        ):
            # Arka plan isinde kullaniciya GERCEK ilerleme gosterilir; islem
            # dakikalar surdugu icin donuk bir cubuk "takildi" izlenimi verir.
            _done += 1
            if progress_callback:
                progress_callback(_done, n, f"Sayfa {_done}/{n} slayta aktarılıyor")
            slide = prs.slides.add_slide(blank)
            fd, tmp = tempfile.mkstemp(suffix=".png")
            os.close(fd)
            try:
                resim_yolu = _slayt_resmi_kaydet(im, tmp)
                img_w_px, img_h_px = im.size
                # En-boy oranını koruyarak slayta sığdır (letterbox)
                scale = min(slide_w / img_w_px, slide_h / img_h_px)
                pic_w = Emu(int(img_w_px * scale))
                pic_h = Emu(int(img_h_px * scale))
                left = Emu(int((slide_w - pic_w) / 2))
                top = Emu(int((slide_h - pic_h) / 2))
                slide.shapes.add_picture(resim_yolu, left, top, width=pic_w, height=pic_h)
                # Görselin üzerine seçilebilir (görünmez) metin katmanı.
                try:
                    _sayfa = _yazi.sayfa(_done - 1)
                    if _sayfa is not None:
                        _slayta_gorunmez_metin(slide, _sayfa, slide_w, slide_h, page_w_pt, page_h_pt)
                except Exception:
                    # Metin katmanı eklenemezse slayt yine geçerlidir (yalnız görsel).
                    pass
            finally:
                for gecici in (tmp, tmp[:-4] + ".jpg"):
                    try:
                        os.remove(gecici)
                    except OSError:
                        pass
            # Sayfa önbelleğini bırak: uzun belgelerde bellek birikmesin.
            _yazi.birak(_done - 1)
            del im

    _yazi.kapat()

    prs.save(pptx_path)
    return True


def _fix_slide_xml_for_libreoffice(xml: str) -> str:
    """Slayt XML'inde PowerPoint'in hoşgördüğü ama LibreOffice'in yanlış çizdiği
    üç kalıbı düzeltir (PowerPoint'teki görünüm değişmez):

    1. Metin içinde ham satır sonu (`<a:t>…\\n…</a:t>`): PowerPoint satır
       kırar, LibreOffice hizayı bozar → gerçek `<a:br/>` yapılır.
    2. `wrap="none"` + otomatik sığdırma: LibreOffice dar kutuda metni
       kendiliğinden ikiye böler → kutu %35 genişletilip `wrap="square"` yapılır
       (hiza korunur: ortalı/sağa dayalı kutu merkezden/sağdan büyür).
    3. Boş efekt listesi (`<a:effectLst/>`) "gölge yok" demektir; LibreOffice
       bunu yok sayıp tema gölgesini çizer → şeklin tema efekt başvurusu sıfırlanır.
    """
    import re

    def _split_lf_run(m: "re.Match[str]") -> str:
        rpr, text = m.group(1) or "", m.group(2)
        parts = re.split(r"\r\n|\r|\n", text)
        out = []
        for i, part in enumerate(parts):
            if i:
                out.append("<a:br/>")
            if part:
                out.append(f"<a:r>{rpr}<a:t>{part}</a:t></a:r>")
        return "".join(out)

    xml = re.sub(
        r"<a:r>(<a:rPr\b[^>]*?(?:/>|>.*?</a:rPr>))?<a:t>([^<]*[\r\n][^<]*)</a:t></a:r>",
        _split_lf_run,
        xml,
        flags=re.S,
    )

    def _fix_shape(m: "re.Match[str]") -> str:
        sp = m.group(0)
        if "<a:effectLst/>" in sp:
            sp = re.sub(r'(<a:effectRef idx=")\d+(")', r"\g<1>0\2", sp)
        if 'wrap="none"' in sp:
            xf = re.search(r'<a:off x="(-?\d+)" y="(-?\d+)"/><a:ext cx="(\d+)" cy="(\d+)"/>', sp)
            if xf:
                x, y, cx, cy = (int(v) for v in xf.groups())
                extra = int(cx * 0.35)
                algn = re.search(r'<a:pPr[^>]*\balgn="(\w+)"', sp)
                algn = algn.group(1) if algn else "l"
                if algn == "ctr":
                    x -= extra // 2
                elif algn == "r":
                    x -= extra
                sp = sp.replace(
                    xf.group(0),
                    f'<a:off x="{x}" y="{y}"/><a:ext cx="{cx + extra}" cy="{cy}"/>',
                    1,
                )
                sp = sp.replace('wrap="none"', 'wrap="square"')
        return sp

    return re.sub(r"<p:sp>.*?</p:sp>", _fix_shape, xml, flags=re.S)


def _normalize_ooxml_package(src_path: str) -> Optional[str]:
    """Sunumu LibreOffice'in doğru işleyeceği biçime getirir.

    * Bazı araçlar (ör. Python ElementTree ile yazanlar) [Content_Types].xml'i
      `ns0:` gibi öneklerle kaydeder. PowerPoint bunu okur ama LibreOffice dosyayı
      HİÇ yükleyemez ("çıktı dosyası oluşmadı").
    * Slayt XML'indeki LibreOffice'e özgü çizim sapmaları düzeltilir
      (bkz. _fix_slide_xml_for_libreoffice).
    Değişiklik gerekirse düzeltilmiş geçici kopya yolunu döndürür; gerekmiyorsa
    None (orijinal dosya kullanılır)."""
    import re

    try:
        with zipfile.ZipFile(src_path) as zin:
            replacements: dict[str, bytes] = {}
            raw = zin.read("[Content_Types].xml").decode("utf-8")
            m = re.search(r"xmlns:([A-Za-z_][\w.-]*)=\"http://schemas\.openxmlformats\.org/package/2006/content-types\"", raw)
            if m:
                prefix = m.group(1)
                fixed = raw.replace(f"xmlns:{prefix}=", "xmlns=").replace(f"<{prefix}:", "<").replace(f"</{prefix}:", "</")
                replacements["[Content_Types].xml"] = fixed.encode("utf-8")
            for name in zin.namelist():
                if re.fullmatch(r"ppt/slides/slide\d+\.xml", name):
                    orig = zin.read(name).decode("utf-8")
                    new = _fix_slide_xml_for_libreoffice(orig)
                    if new != orig:
                        replacements[name] = new.encode("utf-8")
            if not replacements:
                return None
            fd, tmp = tempfile.mkstemp(prefix="ooxml_fix_", suffix=os.path.splitext(src_path)[1] or ".pptx")
            os.close(fd)
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
                for item in zin.infolist():
                    zout.writestr(item, replacements.get(item.filename, zin.read(item.filename)))
            return tmp
    except Exception:
        return None


def pptx_to_pdf(pptx_path: str, pdf_path: str) -> bool:
    fixed = _normalize_ooxml_package(pptx_path)
    try:
        return _pptx_to_pdf_impl(fixed or pptx_path, pdf_path)
    finally:
        if fixed:
            try:
                os.remove(fixed)
            except OSError:
                pass


def _pptx_to_pdf_impl(pptx_path: str, pdf_path: str) -> bool:
    import shutil
    import subprocess

    # Sunucuda (GOTENBERG_URL tanımlıysa) önce Gotenberg denenir — aynı
    # LibreOffice motoru, ama process açıp kapatma maliyeti yok. Masaüstünde
    # (env yok) hemen False döner, aşağıdaki PowerPoint COM/LibreOffice
    # yoluna sorunsuz düşülür.
    if gotenberg_convert_to_pdf(pptx_path, pdf_path):
        return True

    timeout_sec = max(30, int(os.environ.get("NB_PDF_TOOL_TIMEOUT_SEC", "300")))

    def _soffice_executable() -> Optional[str]:
        for c in (shutil.which("soffice"), shutil.which("libreoffice")):
            if c:
                return c
        if os.name == "nt":
            for pf in (
                os.environ.get("ProgramFiles", r"C:\Program Files"),
                os.environ.get("ProgramFiles(x86)", ""),
            ):
                if not pf:
                    continue
                for sub in (
                    os.path.join(pf, "LibreOffice", "program", "soffice.com"),
                    os.path.join(pf, "LibreOffice", "program", "soffice.exe"),
                ):
                    if os.path.isfile(sub):
                        return sub
        return None

    def _via_libreoffice() -> bool:
        soffice = _soffice_executable()
        if not soffice:
            return False
        pptx_abs = os.path.abspath(pptx_path)
        os.makedirs(os.path.dirname(os.path.abspath(pdf_path)), exist_ok=True)
        # İzole kullanıcı profili: eşzamanlı dönüşümlerde profil kilidini önler.
        profile_dir = tempfile.mkdtemp(prefix="lo_profile_")
        # İzole çıktı dizini: LibreOffice çıktıyı kaynak basename'iyle üretir →
        # hedef dizindeki aynı isimli mevcut dosyayı ezmesin diye ayrı dizine üretilir.
        conv_dir = tempfile.mkdtemp(prefix="lo_out_")
        try:
            subprocess.run(
                [
                    soffice,
                    f"-env:UserInstallation=file://{profile_dir}",
                    "--headless", "--convert-to", "pdf", "--outdir", conv_dir, pptx_abs,
                ],
                check=True,
                timeout=timeout_sec,
                capture_output=True,
                text=True,
            )
        except subprocess.CalledProcessError as e:
            shutil.rmtree(conv_dir, ignore_errors=True)
            raise Exception(f"LibreOffice dönüşümü başarısız: {e.stderr or e}") from e
        finally:
            shutil.rmtree(profile_dir, ignore_errors=True)
        base = os.path.splitext(os.path.basename(pptx_abs))[0]
        produced = os.path.join(conv_dir, base + ".pdf")
        try:
            if not os.path.isfile(produced):
                raise Exception("LibreOffice çıktı dosyası oluşmadı.")
            shutil.move(produced, pdf_path)
        finally:
            shutil.rmtree(conv_dir, ignore_errors=True)
        return os.path.isfile(pdf_path)

    if os.name == "nt":
        try:
            import pythoncom
            from win32com.client import DispatchEx

            com_inited = False
            try:
                pythoncom.CoInitialize()
                com_inited = True
            except Exception:
                com_inited = False
            app = None
            pres = None
            try:
                app = DispatchEx("PowerPoint.Application")
                try:
                    app.DisplayAlerts = 0
                except Exception:
                    pass
                pres = app.Presentations.Open(os.path.abspath(pptx_path), WithWindow=False, ReadOnly=True)
                out = os.path.abspath(pdf_path)
                pres.SaveAs(out, 32)  # ppSaveAsPDF
                pres.Close()
                pres = None
            finally:
                if pres is not None:
                    try:
                        pres.Close()
                    except Exception:
                        pass
                if app is not None:
                    try:
                        app.Quit()
                    except Exception:
                        pass
                if com_inited:
                    try:
                        pythoncom.CoUninitialize()
                    except Exception:
                        pass
            return os.path.isfile(pdf_path)
        except Exception:
            if _soffice_executable():
                return _via_libreoffice()
            raise

    if not _soffice_executable():
        raise Exception(
            "PPTX→PDF: LibreOffice gerekli (`soffice` veya `libreoffice` PATH'te). "
            "Windows'ta PowerPoint yüklüyse o da denenir."
        )
    return _via_libreoffice()


# ─────────────────────────────────────────────────────────────────────────────
#  PDF/A — ARŞİV BİÇİMİ
# ─────────────────────────────────────────────────────────────────────────────
#
#  NEDEN GEREKLİ: Kamu ihaleleri, e-arşiv, mahkeme ve üniversite tesliminde
#  belgenin "PDF/A" olması isteniyor. PDF/A, belgenin 20 yıl sonra da aynı
#  görünmesini garanti eden ISO biçimidir: yazı tipleri dosyanın İÇİNE gömülür,
#  renkler cihazdan bağımsız tanımlanır, dış kaynağa bağlanma ve şifreleme
#  yasaktır.
#
#  NASIL: `pdftopdfa` kütüphanesi (MPL-2.0+; AGPL DEĞİL) kullanılır. Yazı tiplerini
#  gömer, renk profili (çıktı niyeti) ekler, üst veriyi düzeltir, PDF/A'ya aykırı
#  öğeleri (şifreleme, dış bağlantı, JavaScript vb.) temizler.
#
#  Daha önce Ghostscript (AGPL) kullanılıyordu; lisans riski nedeniyle çıkarıldı.
#  Doğrulama: örnek belgeler veraPDF (PDF/A için sektör doğrulayıcısı) ile
#  denetlendi; dönüştürülmemiş kontrol dosyaları kaldı, dönüştürülenlerin hepsi
#  geçti. Çalışma anında veraPDF yoktur; bu yüzden kütüphanenin "çıktı üretildi"
#  bilgisi kontrol edilir (aşağıya bakın).
#
#  Desteklenen düzeyler: 2b ve 3b. PDF/A-1b kütüphanede yok; kullanıcıya da
#  sunulmaz (eski istekler 2b'ye yönlendirilir).

_PDFA_SURUMLERI = {"2b": 2, "3b": 3}


def _pdfa_yazi_tipi_alt_kumesi() -> None:
    """pdftopdfa'nın tam gömdüğü yazı tiplerini de alt kümeye indirir (dosya şişmesin).

    Kütüphane (0.10.0) iki durumda yazı tipinin tamamını bırakıyor: Arial/Times gibi alt kümeleri
    kendi tam yazı tipiyle değiştirdiğinde (değiştirme, alt kümelemeden SONRA gelir) ve belgede
    tanımlı olup hiç kullanılmayan yazı tipinde (ör. Helvetica, ~560 KB). İkinci alt kümeleme
    o adımın hemen ardından, PDF/A temizliğinden önce çalışır. Kütüphane içi yapı değişirse
    sessizce devre dışı kalır: dosya büyük olur ama dönüşüm bozulmaz.
    """
    try:
        from pdftopdfa.fonts import FontEmbedder
        from pdftopdfa.fonts.analysis import get_font_name, get_font_type, is_font_embedded
        from pdftopdfa.fonts.glyph_usage import collect_font_usage
        from pdftopdfa.fonts.subsetter import FontSubsetter, SubsettingResult
        from pdftopdfa.fonts.traversal import iter_all_page_fonts

        asil = FontEmbedder.replace_subsetted_standard14_fonts
    except Exception:
        return
    if getattr(asil, "_nb_alt_kume", False):
        return

    def sarmal(self, *args, **kwargs):
        sonuc = asil(self, *args, **kwargs)
        try:
            kullanim = collect_font_usage(self.pdf, require_resolved_font=True)
            kumeleyici, rapor = FontSubsetter(self.pdf), SubsettingResult()
            bakilan: set = set()
            for sayfa in self.pdf.pages:
                for _ad, yazi in iter_all_page_fonts(sayfa):
                    try:
                        anahtar = yazi.objgen
                        if anahtar == (0, 0) or anahtar in bakilan or not is_font_embedded(yazi):
                            continue
                        bakilan.add(anahtar)
                        # Kullanımı görülmeyen basit yazı tipinde 256 kodun TAMAMI tutulur:
                        # basit yazı tipi başka kod kullanamaz, yani hiçbir harf kaybolamaz.
                        if get_font_type(yazi) in ("TrueType", "Type1", "MMType1"):
                            kullanim.setdefault(anahtar, set(range(256)))
                        kumeleyici._subset_font(yazi, anahtar, kullanim, rapor)
                    except Exception:
                        logger.debug("Yazı tipi alt kümelenemedi: %s", get_font_name(yazi), exc_info=True)
        except Exception:
            logger.warning("PDF/A yazı tipi alt kümeleme atlandı", exc_info=True)
        return sonuc

    sarmal._nb_alt_kume = True
    FontEmbedder.replace_subsetted_standard14_fonts = sarmal


def pdf_to_pdfa(
    input_path: str,
    output_path: str,
    surum: str = "2b",
) -> dict:
    """
    PDF'i PDF/A arşiv biçimine dönüştürür.

    Args:
        surum: "2b" ya da "3b". Varsayılan 2b — şeffaflığı desteklediği için
            modern belgelerde en az bozulmayı veren düzey budur.

    Returns:
        {"surum": "2b", "cikti_niyeti": bool, "uyari": str | None}
    """
    if surum not in _PDFA_SURUMLERI:
        raise Exception("Geçersiz PDF/A sürümü. Seçenekler: 2b, 3b.")

    from pathlib import Path

    try:
        from pdftopdfa import convert_to_pdfa
    except Exception as exc:  # kütüphane kurulu değil
        raise Exception("PDF/A dönüşümü bu sunucuda kullanılamıyor.") from exc

    _pdfa_yazi_tipi_alt_kumesi()

    with tempfile.TemporaryDirectory() as gecici:
        kaynak = Path(input_path)
        # PDF/A şifrelemeye izin VERMEZ ve kütüphane şifreli belgeyi atlar. Açılış parolası
        # istemeyen ama düzenleme/kopyalama kısıtı olan belgeler (çok yaygın) önce
        # kısıtsız bir kopyaya çevrilir; Ghostscript bunu sessizce yapıyordu.
        # Açılış parolası isteyen belgeyi çağıran taraf zaten çözmüş olmalıdır.
        try:
            import pikepdf

            with pikepdf.open(str(kaynak)) as pdf:
                if pdf.is_encrypted:
                    cozulmus = Path(gecici) / "cozulmus.pdf"
                    pdf.save(str(cozulmus), encryption=False)
                    kaynak = cozulmus
        except Exception:
            pass  # açılamıyorsa özgün dosya kütüphaneye verilir; o kendi hatasını söyler

        try:
            sonuc = convert_to_pdfa(
                kaynak,
                Path(output_path),
                surum,
                publication_policy="always",
                # Dijital imzalı belge: PDF/A dönüşümü imzayı zaten geçersiz kılar (Ghostscript da
                # öyle yapıyordu). İzin verilmezse kütüphane belgeyi hiç dönüştürmez; kullanıcı
                # araç açıklamasında bu konuda uyarılır.
                allow_signature_invalidation=True,
            )
        except Exception as exc:
            raise Exception(
                "Belge PDF/A biçimine dönüştürülemedi."
                f" (Ayrıntı: {str(exc)[:200]})"
            ) from exc

    # Kütüphane bazı durumlarda (ör. desteklenmeyen girdi) özgün dosyayı DEĞİŞTİRMEDEN
    # kopyalayıp başarı döner. Bu, kullanıcıya "PDF/A oldu" demek olurdu; reddediyoruz.
    if (
        not sonuc.success
        or getattr(sonuc, "skipped", False)
        or not getattr(sonuc, "target_produced", True)
        or not os.path.isfile(output_path)
        or os.path.getsize(output_path) < 64
    ):
        ayrinti = str(getattr(sonuc, "error", "") or "")[:200]
        if not ayrinti and getattr(sonuc, "warnings", None):
            ayrinti = str(sonuc.warnings[0])[:200]
        raise Exception(
            "Belge PDF/A biçimine dönüştürülemedi."
            + (f" (Ayrıntı: {ayrinti})" if ayrinti else "")
        )

    return {"surum": surum, "cikti_niyeti": True, "uyari": None}
