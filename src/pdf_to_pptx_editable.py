"""PDF → DÜZENLENEBİLİR PPTX (yazı gerçek metin kutularında, şekil/resimler arka planda).

Lisans: yalnız projede zaten kullanılan açık/izinli kütüphaneler (pikepdf, python-pptx, Pillow) ve
projenin kendi içerik akışı yorumlayıcısı (src/pdfcore). PyMuPDF/pdf2docx gibi ticari/AGPL-GPL bileşen YOK.

Her sayfa bir slayttır:
  * Arka plan: sayfanın YAZISIZ görüntüsü (vektör şekiller, çizgiler, fotoğraflar). Yazı, sayfanın içerik
    akışından silinerek çizilir; bu yüzden zeminde leke/gölge kalmaz.
  * Üstte: her metin bloğu için gerçek bir metin kutusu (yazı tipi, punto, kalın/italik, renk, konum).
    Satırlar kutu içinde ayrı paragraflardır; kutu sabit genişlikte ve sarmasızdır, yedek yazı tipi biraz
    geniş olsa bile görünüm bozulmaz.
Kapsam dışı (bilinçli, ilk sürüm): taranmış sayfadaki yazıyı tanıma (OCR) ve yan yana gerçek tablo nesnesi;
görüntü (taranmış) sayfalar yazısız değil, tek resim olarak yerleşir.
"""

from __future__ import annotations

import io
import os
import re
from typing import Any, Callable, Dict, List, Optional, Tuple

from PIL import Image

from src.pdfcore import PdfiumReader
from src.pdfcore.pdfium_io import OUTPUT_MAX_PIXELS
from src.pdfcore import content as _ct
from src.pdfcore import layout as _lay
from src.pdfcore import pages as _pc
from src.pdfcore.pages import page_visual_size

_EMU_PT = 12700
_DEFAULT_ASCENT = 0.9  # yedek: yazı tipi yükseltisi bilinmiyorsa (Arial ≈ 0,905)


def _clean_font_name(name: str) -> str:
    n = re.sub(r"^[A-Z]{6}\+", "", name or "")
    n = re.sub(r"[-,](Bold|Italic|Oblique|BoldItalic|BoldOblique|Regular|Roman|Medium|MT|PSMT|PS).*$", "", n, flags=re.I)
    n = n[:-2] if n.endswith("MT") else n
    n = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", n)
    n = n.strip() or "Arial"
    low = n.lower().replace(" ", "")
    if low in ("helvetica", "arial", "arialnarrow", "liberationsans", "dejavusans"):
        return "Arial"
    if low in ("timesroman", "times", "timesnewroman", "liberationserif"):
        return "Times New Roman"
    if low in ("courier", "couriernew", "liberationmono"):
        return "Courier New"
    return n


def _flags(font: Any) -> Tuple[bool, bool]:
    nm = (font.name or "").lower()
    d = int(getattr(font, "desc_flags", 0) or 0)
    bold = bool(d & 262144) or any(k in nm for k in ("bold", "black", "heavy", "semibold"))
    italic = bool(d & 64) or abs(getattr(font, "italic_angle", 0.0)) > 0.5 or "italic" in nm or "oblique" in nm
    return bold, italic


def _png_or_jpeg(im: Image.Image) -> Tuple[bytes, str]:
    """Düz/çizgisel arka planda PNG, fotoğraflıda JPEG: küçük olan seçilir."""
    j = io.BytesIO()
    im.save(j, "JPEG", quality=88, optimize=True)
    p = io.BytesIO()
    im.save(p, "PNG", optimize=True)
    if len(p.getvalue()) <= len(j.getvalue()):
        return p.getvalue(), "png"
    return j.getvalue(), "jpg"


def _text_free_render(page: Any, W: float, H: float, dpi: float) -> Optional[Image.Image]:
    """Sayfanın YAZISIZ görüntüsü. Döndürülmüş (eğik) yazı silinmez; blokları metin kutusuna alınmadığı için
    görüntüde kalır."""
    try:
        one = _pc.new_pdf()
        one.pages.append(page)
        _ct.remove_in_rects(
            one, one.pages[0], [(-5.0, -5.0, W + 5.0, H + 5.0)], text=True, paths=False, images=False,
            glyph_filter=lambda g: abs(g.slope) <= 1.0,
        )
        data = _pc.pdf_to_bytes(one)
        with PdfiumReader(data) as rd:
            return rd.render(0, dpi=dpi, max_pixels=OUTPUT_MAX_PIXELS).convert("RGB")
    except Exception:
        return None


def _add_block(slide: Any, block: List[List[List[Any]]], k: float, ox: float, oy: float,
               Emu: Any, Pt: Any, RGBColor: Any, MSO_AUTO_SIZE: Any, MSO_ANCHOR: Any) -> bool:
    """Bir metin bloğunu (satırlar → span'lar) tek metin kutusuna yazar."""
    from pptx.oxml.ns import qn

    glyph_lines = [[g for sp in ln for g in sp] for ln in block]
    glyph_lines = [gl for gl in glyph_lines if any(g.ch.strip() for g in gl)]
    if not glyph_lines:
        return False
    all_g = [g for gl in glyph_lines for g in gl]
    bx0 = min(g.x0 for g in all_g)
    bx1 = max(g.x1 for g in all_g)
    by1 = max(g.y1 for g in all_g)
    first = glyph_lines[0][0]
    asc = getattr(first.font, "ascent", None)
    asc = asc if isinstance(asc, (int, float)) and 0.6 <= asc <= 1.1 else _DEFAULT_ASCENT
    size0 = max(g.size for g in glyph_lines[0])
    top = glyph_lines[0][0].oy - asc * size0  # ilk satırın taban çizgisinden kutu üstü
    n_lines = len(glyph_lines)
    pitch = None
    if n_lines >= 2:
        ds = sorted(glyph_lines[i + 1][0].oy - glyph_lines[i][0].oy for i in range(n_lines - 1))
        pitch = ds[len(ds) // 2]
        if pitch <= 0.5:
            pitch = None

    width = (bx1 - bx0) + 4.0
    height = max(by1 - top, size0 * 1.2 * n_lines)
    shape = slide.shapes.add_textbox(
        Emu(int((ox + bx0 * k) * _EMU_PT)), Emu(int((oy + top * k) * _EMU_PT)),
        Emu(int(width * k * _EMU_PT)), Emu(int(height * k * _EMU_PT)),
    )
    tf = shape.text_frame
    tf.word_wrap = False
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.TOP

    for li, gl in enumerate(glyph_lines):
        par = tf.paragraphs[0] if li == 0 else tf.add_paragraph()
        if pitch:
            par.line_spacing = Pt(max(1.0, pitch * k))
        par.space_before = par.space_after = Pt(0)
        indent = (gl[0].x0 - bx0) * k
        if indent > 0.5:
            par._p.get_or_add_pPr().set("marL", str(int(indent * _EMU_PT)))
        # Aynı stildeki ardışık harfleri tek çalıştırmada topla
        runs: List[Tuple[Tuple[Any, ...], List[str]]] = []
        for g in gl:
            bold, italic = _flags(g.font)
            key = (_clean_font_name(g.font.name), round(g.size * k * 2) / 2, bold, italic,
                   tuple(int(round(255 * v)) for v in g.color))
            ch = g.ch if g.ch else "�"
            if runs and runs[-1][0] == key:
                runs[-1][1].append(ch)
            else:
                runs.append((key, [ch]))
        for key, chars in runs:
            fam, size_pt, bold, italic, rgb = key
            run = par.add_run()
            run.text = "".join(chars)
            f = run.font
            f.name = fam
            f.size = Pt(max(1.0, size_pt))
            f.bold = bold or None
            f.italic = italic or None
            if rgb != (0, 0, 0):
                f.color.rgb = RGBColor(*rgb)
    return True


def _split_cells(blocks: List[List[List[List[Any]]]]) -> List[List[List[List[Any]]]]:
    """Bir satırda büyük boşlukla ayrılan parçalar (tablo hücreleri/sütunlar) ayrı metin kutusu olur;
    aksi halde hücreler tek satırda birleşip kayar. Boşluksuz bloklar olduğu gibi kalır."""
    out: List[List[List[List[Any]]]] = []
    for b in blocks:
        segs_per_line: List[List[List[List[Any]]]] = []
        multi = False
        for ln in b:
            gl = [g for sp in ln for g in sp]
            segs: List[List[List[Any]]] = []
            cur: List[Any] = []
            for g in gl:
                if g.ch == " " and g.adv > 1.0 * max(g.size, 1.0):
                    if cur:  # geniş boşluk = sütun ayracı; boşluğun kendisi atılır
                        segs.append([cur])
                        cur = []
                        multi = True
                    continue
                cur.append(g)
            if cur:
                segs.append([cur])
            segs_per_line.append(segs)
        for i in range(len(b) - 1):  # aynı taban çizgisinde yan yana satırlar da hücredir
            a0, b0 = b[i][0][0], b[i + 1][0][0]
            if abs(a0.oy - b0.oy) <= 0.35 * max(a0.size, b0.size, 1.0):
                multi = True
                break
        if not multi:
            out.append(b)
            continue
        for segs in segs_per_line:
            for seg in segs:
                out.append([seg])
    return out


def _one_page_bytes(page: Any) -> bytes:
    one = _pc.new_pdf()
    one.pages.append(page)
    return _pc.pdf_to_bytes(one)


def _is_scanned_page(sc: Any, W: float, H: float) -> bool:
    """Sayfanın büyük kısmını kaplayan tek resim varsa taranmış sayfadır (varsa altbilgi gibi gerçek yazı
    resmin üstünde durur)."""
    for im in sc.images:
        a = (im.rect[2] - im.rect[0]) * (im.rect[3] - im.rect[1])
        if a > 0.85 * W * H:
            return True
    return False


def _ocr_lines(img: Image.Image) -> Tuple[Any, List[Dict[str, Any]]]:
    """Görüntüde yazı satırlarını bulur (Word hibrit hattıyla aynı OCR)."""
    import numpy as np
    from src import pdf_designed_scan as ds

    arr = np.asarray(img).copy()
    lay = ds.analyze_page(img) or {"zones": [{"x0": 0, "x1": img.width, "role": "main", "bands": [],
                                              "bg": ds._dominant(arr.reshape(-1, 3))[0]}]}
    lines: List[Dict[str, Any]] = []
    for z in lay["zones"]:
        photos = ds._find_photos(arr, z["bg"], z["x0"], z["x1"])
        for it in ds._build_items(arr, z, photos):
            if it["kind"] == "text":
                for l in it["lines"]:
                    mid = (l["top"] + l["bottom"]) / 2
                    bd = next((b for b in z["bands"] if b["y0"] - 4 <= mid <= b["y1"] + 4), None)
                    l["zbg"] = bd["color"] if bd else z["bg"]
                lines.extend(it["lines"])
    return arr, lines


def _add_ocr_line(slide: Any, l: Dict[str, Any], text: str, size: float, k_img: float, ox: float, oy: float,
                  k: float, Emu: Any, Pt: Any, RGBColor: Any, MSO_AUTO_SIZE: Any, MSO_ANCHOR: Any) -> None:
    """OCR satırı → orijinal yerinde düzenlenebilir metin kutusu (punto/harf aralığı genişliği tutturur)."""
    from src.pdf_hybrid_scan import _natural_width, _runs

    kk = k_img * k  # görüntü pikseli → slayt punto
    target = (l["right"] - l["left"]) * kk
    runs = _runs(l, text)
    nchar = max(1, sum(len(t) for t, _ in runs))
    spacing = max(-0.5, min(0.8, (target - _natural_width(runs, size)) / nchar))
    top = l["top"] * kk - 0.2 * size
    shape = slide.shapes.add_textbox(
        Emu(int((ox + l["left"] * kk) * _EMU_PT)), Emu(int((oy + max(0.0, top)) * _EMU_PT)),
        Emu(int((target * 1.35 + 40) * _EMU_PT)), Emu(int(size * 1.4 * _EMU_PT)))
    tf = shape.text_frame
    tf.word_wrap = False
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.TOP
    par = tf.paragraphs[0]
    par.space_before = par.space_after = Pt(0)
    for t, bold in runs:
        r = par.add_run()
        r.text = t
        r.font.name = "Arial"
        r.font.size = Pt(size)
        r.font.bold = bool(bold) or None
        r.font.color.rgb = RGBColor(*[int(c) for c in l["color"]])
        r._r.get_or_add_rPr().set("spc", str(int(round(spacing * 100))))


def _deck_size(pdf: Any) -> Tuple[float, float, float]:
    """Slayt boyutu = tüm sayfaları KAPSAYAN en küçük boyut (en geniş × en yüksek). PowerPoint slayt başına
    boyut desteklemez; böylece hiçbir sayfa küçültülmez, her sayfa gerçek ölçüsünde ortalanır. PowerPoint'in
    üst sınırı (≈4032 pt) aşılırsa tüm sayfalar aynı oranda küçülür; alt sınırı 1 inçtir (72 pt). Dönüş: (genişlik, yükseklik, ölçek)."""
    mw = mh = 1.0
    for pg in pdf.pages:
        w, h = page_visual_size(pg)
        mw, mh = max(mw, w), max(mh, h)
    sc = min(1.0, 4000.0 / mw, 4000.0 / mh)
    return max(72.0, mw * sc), max(72.0, mh * sc), sc


# NOT: Taranmış sayfa OCR'ı varsayılan KAPALI (2026-12-02, Patron): canlıda sayfa başına 10-18 sn; kısmi (ilk N sayfa) OCR
# kullanıcıya tutarsız görünür. Açmak için NB_PPT_OCR_MAX_PAGES=<sayfa> (tümünü kapsayacak değer).
def pdf_to_pptx_editable(
    pdf_path: str,
    pptx_path: str,
    password: Optional[str] = None,
    progress_callback: Optional[Callable[[int, int, str], bool]] = None,
    dpi: float = 150.0,
) -> bool:
    """Metin katmanlı sayfaları düzenlenebilir slayta çevirir. Dönüş: dosya yazıldı mı."""
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE
    from pptx.util import Emu, Pt

    pdf = _pc.open_pdf(pdf_path, password)
    try:
        n = len(pdf.pages)
        if n == 0:
            return False
        W0, H0, deck_k = _deck_size(pdf)
        prs = Presentation()
        prs.slide_width = Emu(int(W0 * _EMU_PT))
        prs.slide_height = Emu(int(H0 * _EMU_PT))
        try:
            blank = prs.slide_layouts[6]
        except (IndexError, KeyError):
            blank = prs.slide_layouts[0]

        try:
            ocr_left = int(os.environ.get("NB_PPT_OCR_MAX_PAGES", "0"))
        except ValueError:
            ocr_left = 0
        for pi, page in enumerate(pdf.pages):
            if progress_callback:
                if progress_callback(pi + 1, n, f"Sayfa {pi + 1}/{n} düzenlenebilir slayta aktarılıyor") is False:
                    raise RuntimeError("İptal edildi.")
            W, H = page_visual_size(page)
            k = deck_k  # her sayfa gerçek ölçüsünde (yalnız PowerPoint üst sınırı aşılırsa ortak oranla küçülür)
            ox, oy = (W0 - W * k) / 2, (H0 - H * k) / 2
            sc = _ct.scan_page(pdf, page)
            glyphs = [g for g in sc.glyphs if g.mode != 3 and g.font is not None and abs(g.slope) <= 1.0]
            blocks = _lay.build_blocks(glyphs)
            blocks = [b for b in blocks if any(g.ch.strip() for ln in b for sp in ln for g in sp)]

            if ocr_left > 0 and _is_scanned_page(sc, W, H):
                try:
                    ocr_left -= 1
                    with PdfiumReader(_one_page_bytes(page)) as rd:
                        img = rd.render(0, dpi=max(200.0, dpi), max_pixels=OUTPUT_MAX_PIXELS).convert("RGB")
                    arr, lines = _ocr_lines(img)
                    if lines:
                        from src.pdf_hybrid_scan import _erase_text, _fit_sizes

                        slide = prs.slides.add_slide(blank)

                        k_img = W / float(img.width)
                        texts = [l["text"] for l in lines]
                        clean = Image.fromarray(_erase_text(arr, lines))
                        data, ext = _png_or_jpeg(clean)
                        slide.shapes.add_picture(io.BytesIO(data), Emu(int(ox * _EMU_PT)), Emu(int(oy * _EMU_PT)),
                                                 width=Emu(int(W * k * _EMU_PT)), height=Emu(int(H * k * _EMU_PT)))
                        for l, t, sz in zip(lines, texts, _fit_sizes(lines, texts, k_img * k)):
                            try:
                                _add_ocr_line(slide, l, t, sz, k_img, ox, oy, k, Emu, Pt, RGBColor,
                                              MSO_AUTO_SIZE, MSO_ANCHOR)
                            except Exception:
                                continue
                        continue
                    # satır bulunamadı: aşağıdaki düz resim yoluna düşülür
                except Exception:
                    if len(prs.slides) > pi:  # slayt yarım eklendiyse tekrar eklenmesin
                        raise
            bg = _text_free_render(page, W, H, dpi) if blocks else None
            if bg is None:
                try:
                    one = _pc.new_pdf()
                    one.pages.append(page)
                    with PdfiumReader(_pc.pdf_to_bytes(one)) as rd:
                        bg = rd.render(0, dpi=dpi, max_pixels=OUTPUT_MAX_PIXELS).convert("RGB")
                    blocks = []  # arka plan yazılı kaldıysa metin kutusu eklenmez (çift yazı olmasın)
                except Exception:
                    bg = None
            slide = prs.slides.add_slide(blank)
            if bg is not None:
                data, ext = _png_or_jpeg(bg)
                slide.shapes.add_picture(io.BytesIO(data), Emu(int(ox * _EMU_PT)), Emu(int(oy * _EMU_PT)),
                                         width=Emu(int(W * k * _EMU_PT)), height=Emu(int(H * k * _EMU_PT)))
            for b in _split_cells(blocks):
                try:
                    _add_block(slide, b, k, ox, oy, Emu, Pt, RGBColor, MSO_AUTO_SIZE, MSO_ANCHOR)
                except Exception:
                    continue  # tek blok hatası sayfayı düşürmesin
        prs.save(pptx_path)
    finally:
        pdf.close()
    return os.path.isfile(pptx_path) and os.path.getsize(pptx_path) > 0
