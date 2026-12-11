"""
Karma (hibrit) Word çıktısı — taranmış/tasarımlı sayfa için.

  * Arka plan: sayfa görüntüsü, ÜZERİNDEKİ YAZILAR SİLİNMİŞ halde (fotoğraf, panel, şerit,
    çizgi, simge ve madde işaretleri kalır).
  * Yazılar: gerçek, düzenlenebilir Word metni; her satır orijinaldeki yerine sabitlenir.
    Punto ve harf aralığı, orijinal satır genişliğini tutturacak şekilde hesaplanır.
  * İsteğe bağlı: Claude görüntüye bakarak OCR yazım hatalarını düzeltir (ücretli; kullanım ölçülür).
"""
from __future__ import annotations

import base64
import io
import json
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

from src import pdf_designed_scan as ds
from src.pdfcore import scan_text

_Y_OFFSET = 0.2  # satır kutusunun üstü ile harf üstü arasındaki fark (punto oranı)


def _claude_fix(img: Image.Image, lines: List[Dict[str, Any]], api_key: str, model: str) -> Dict[str, Any]:
    """OCR satırlarını görüntüye bakarak düzelt. {'usage':..., 'fixed': {id: text}}"""
    im = img.copy()
    im.thumbnail((1500, 2100))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    payload = [{"id": i, "text": l["text"]} for i, l in enumerate(lines)]
    prompt = (
        "Ekteki görüntü bir belge sayfası. Aşağıda OCR ile okunmuş satırlar var (JSON). "
        "Görüntüye bakarak SADECE OCR yazım/harf hatalarını düzelt (Türkçe karakterler, rakamlar, e-posta). "
        "Satır ekleme, silme, birleştirme, yeniden yazma YAPMA; görüntüde yazmayan hiçbir şeyi uydurma. "
        "Yalnızca değişen satırları şu biçimde döndür, başka hiçbir şey yazma: "
        '{"fixes": [{"id": 3, "text": "düzeltilmiş satır"}]}\n\n' + json.dumps(payload, ensure_ascii=False)
    )
    body = {
        "model": model, "max_tokens": 4000,
        "messages": [{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                          "data": base64.b64encode(buf.getvalue()).decode()}},
            {"type": "text", "text": prompt}]}],
    }
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(), method="POST",
        headers={"x-api-key": api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        res = json.loads(r.read().decode())
    text = "".join(c.get("text", "") for c in res.get("content", []) if c.get("type") == "text")
    s, e = text.find("{"), text.rfind("}")
    fixed: Dict[int, str] = {}
    try:
        for f in json.loads(text[s:e + 1]).get("fixes", []):
            fixed[int(f["id"])] = str(f["text"]).strip()
    except Exception:
        pass
    return {"usage": res.get("usage", {}), "fixed": fixed}


def _erase_text(arr: np.ndarray, lines: List[Dict[str, Any]]) -> np.ndarray:
    """Yalnızca satır kutularındaki YAZI piksellerini sil; çevre zemine dokunma (gölge/leke kalmasın)."""
    out = arr.copy()
    mask = np.zeros(arr.shape[:2], dtype=np.uint8)
    for l in lines:
        y0, y1 = max(0, l["top"] - 4), min(arr.shape[0], l["bottom"] + 5)
        x0, x1 = max(0, l["left"] - 4), min(arr.shape[1], l["right"] + 5)
        if y1 <= y0 or x1 <= x0:
            continue
        reg = arr[y0:y1, x0:x1, :].astype(np.int32)
        bg = np.array(l.get("local_bg") or ds._dominant(reg.reshape(-1, 3))[0], dtype=np.int32)
        d = np.sqrt(((reg - bg) ** 2).sum(axis=2))
        mask[y0:y1, x0:x1] |= (d > 38).astype(np.uint8)
    try:
        import cv2
        mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
        return cv2.inpaint(out, mask * 255, 3, cv2.INPAINT_TELEA)
    except Exception:
        for l in lines:
            y0, y1 = max(0, l["top"] - 3), min(out.shape[0], l["bottom"] + 4)
            x0, x1 = max(0, l["left"] - 3), min(out.shape[1], l["right"] + 4)
            out[y0:y1, x0:x1, :] = np.array(l.get("zbg") or l.get("local_bg") or (255, 255, 255), dtype=np.uint8)
        return out


def _smallest_image(img: Image.Image) -> bytes:
    """Arka planı JPEG (kalite 82) ve PNG olarak dener, küçük olanı döndürür (düz belgelerde PNG, fotoğraflıda JPEG)."""
    j = io.BytesIO()
    img.save(j, "JPEG", quality=82, optimize=True, subsampling=0)
    p = io.BytesIO()
    img.save(p, "PNG", optimize=True)
    return j.getvalue() if len(j.getvalue()) < len(p.getvalue()) else p.getvalue()


def _anchor_background(doc, png_bytes: bytes, w_pt: float, h_pt: float) -> None:
    """Görüntüyü sayfaya sabit, metnin ARKASINDA duran şekilde ekle."""
    from docx.shared import Pt
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    p = doc.add_paragraph()
    p.paragraph_format.space_before = p.paragraph_format.space_after = Pt(0)
    run = p.add_run()
    shape = run.add_picture(io.BytesIO(png_bytes), width=Pt(w_pt), height=Pt(h_pt))
    inline = shape._inline
    graphic = inline.graphic
    cx, cy = inline.extent.cx, inline.extent.cy
    docpr_id = inline.docPr.id
    anchor = parse_xml(
        '<wp:anchor %s distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" '
        'behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1">'
        '<wp:simplePos x="0" y="0"/>'
        '<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>'
        '<wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>'
        '<wp:extent cx="%d" cy="%d"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/>'
        '<wp:docPr id="%d" name="Arka plan"/><wp:cNvGraphicFramePr/></wp:anchor>'
        % (nsdecls("wp"), cx, cy, docpr_id))
    anchor.append(graphic)
    inline.getparent().replace(inline, anchor)


def _runs(l: Dict[str, Any], text: str) -> List[Tuple[str, bool]]:
    words = text.split(" ")
    flags = l.get("bold_flags") or []
    runs: List[Tuple[str, bool]] = []
    for i, w in enumerate(words):
        bold = flags[i] if len(words) == len(flags) and i < len(flags) else False
        if runs and runs[-1][1] == bold:
            runs[-1] = (runs[-1][0] + " " + w, bold)
        else:
            runs.append(((" " if runs else "") + w, bold))
    return runs


def _natural_width(runs: List[Tuple[str, bool]], size: float) -> float:
    from src.pdfcore.overlay import text_width
    # Yerleşik Helvetica yalnızca Latin-1 biliyor; Türkçe harfler 0 genişlik sayılıp punto şişmesin
    tr = str.maketrans("İıŞşĞğ₺", "IiSsGgL")
    return sum(text_width(t.translate(tr), "hebo" if b else "helv", size)
               for t, b in runs)


def _fit_sizes(lines: List[Dict[str, Any]], texts: List[str], k: float) -> List[float]:
    """Her satırın punto değeri: orijinal satır genişliğini Arial-benzeri yazıyla tutturan değer.
    OCR gürültüsü punto oynatmasın diye benzer değerler tek seviyeye toplanır; seviye hiçbir zaman
    satırın kendi genişliğinden büyük olmaz (satır taşıp bölünmesin)."""
    raw: List[Optional[float]] = []
    for l, t in zip(lines, texts):
        words = t.split(" ")
        flags = l.get("bold_flags") or []
        ests: List[float] = []
        if len(words) == len(l["words"]):
            for i, (tok, ow) in enumerate(zip(words, l["words"])):
                if len(tok) < 3:
                    continue
                b = flags[i] if i < len(flags) else False
                nat = _natural_width([(tok, b)], 1.0)
                if nat > 0:
                    ests.append(ow["width"] * k / nat)
        r: Optional[float] = None
        if ests:
            ests.sort()
            r = ests[len(ests) // 2]  # kelime genişliklerinin medyanı: iki yana yaslı boşluklardan etkilenmez
        if r is not None:
            hp = ds._font_pt(l["h"], k)
            if r > hp * 1.5 or r < hp * 0.55:
                r = None
        raw.append(r)
    good = sorted(v for v in raw if v)
    levels: List[float] = []
    cur: List[float] = []
    for v in good:
        if cur and v > cur[0] * 1.08:
            levels.append(sorted(cur)[len(cur) // 2])
            cur = []
        cur.append(v)
    if cur:
        levels.append(sorted(cur)[len(cur) // 2])
    out: List[float] = []
    for l, r in zip(lines, raw):
        if r is None:
            r = ds._font_pt(l["h"], k)
        cand = [v for v in levels if r / 1.08 <= v <= r * 1.02]
        if cand:
            r = max(cand)
        r = min(r, ds._font_pt(l["h"], k) * 1.3)  # yüksekliğin izin verdiğinden büyük olmasın
        out.append(max(6.0, min(40.0, round(r * 2) / 2.0)))
    return out


def _frame_line(doc, l: Dict[str, Any], k: float, size: float, text: str, page_w: float = 0.0) -> None:
    from docx.shared import Pt, RGBColor
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.space_before = pf.space_after = Pt(0)
    pf.line_spacing = 1.0
    target = (l["right"] - l["left"]) * k
    fr = OxmlElement("w:framePr")
    wid = min(target * 1.35 + 84, page_w - l["left"] * k - 2) if page_w else target * 1.35 + 84
    fr.set(qn("w:w"), str(int(wid * 20)))
    fr.set(qn("w:wrap"), "around")
    fr.set(qn("w:vAnchor"), "page")
    fr.set(qn("w:hAnchor"), "page")
    fr.set(qn("w:x"), str(int(max(0, l["left"] * k) * 20)))
    fr.set(qn("w:y"), str(int(max(0, l["top"] * k - _Y_OFFSET * size) * 20)))
    p._p.get_or_add_pPr().insert(0, fr)

    words = text.split(" ")
    flags = l.get("bold_flags") or []
    ow = l["words"]
    if len(words) == len(ow):
        def _add(t: str, bold: bool, spacing_pt: float) -> None:
            r = p.add_run(t)
            r.font.size = Pt(size)
            r.font.name = "Arial"
            r.bold = bold
            r.font.color.rgb = RGBColor(*l["color"])
            sp = OxmlElement("w:spacing")
            sp.set(qn("w:val"), str(int(round(spacing_pt * 20))))
            r._element.get_or_add_rPr().append(sp)

        space_nat = _natural_width([(" ", False)], size)
        # Harf aralığı kelimeden kelimeye aşırı oynamasın (OCR kutusu komşu kelimeyi
        # kapsayınca tek kelime açık çıkıyordu): satırın medyanına yakın tut.
        sps = []
        for tok, w, i in zip(words, ow, range(len(ow))):
            b = flags[i] if i < len(flags) else False
            sps.append((w["width"] * k - _natural_width([(tok, b)], size)) / max(1, len(tok)))
        med = sorted(sps)[len(sps) // 2] if sps else 0.0
        for i, (tok, w) in enumerate(zip(words, ow)):
            b = flags[i] if i < len(flags) else False
            sp = max(med - 0.25, min(med + 0.25, sps[i]))
            _add(tok, b, max(-0.6, min(1.0, sp)))
            if i + 1 < len(ow):
                gap = (ow[i + 1]["left"] - (w["left"] + w["width"])) * k
                _add(" ", False, max(-1.0, min(60.0, gap - space_nat)))
        return

    runs = _runs(l, text)
    nchar = max(1, sum(len(t) for t, _ in runs))
    spacing = (target - _natural_width(runs, size)) / nchar
    spacing = max(-0.5, min(0.8, spacing))
    for t, b in runs:
        r = p.add_run(t)
        r.font.size = Pt(size)
        r.font.name = "Arial"
        r.bold = b
        r.font.color.rgb = RGBColor(*l["color"])
        sp = OxmlElement("w:spacing")
        sp.set(qn("w:val"), str(int(round(spacing * 20))))
        r._element.get_or_add_rPr().append(sp)


def _put_table(doc, table: Dict[str, Any], cells: List[Dict[str, Any]], k: float) -> None:
    from docx.shared import Pt

    scan_text.add_table(doc, table, cells, k)
    # ardışık iki tablo Word'de tek tablo olmasın
    gap = doc.add_paragraph()
    gap.paragraph_format.space_before = gap.paragraph_format.space_after = Pt(0)
    gap.paragraph_format.line_spacing = Pt(1)


def _straighten(img: Image.Image) -> Image.Image:
    """Hafif eğik taramayı düzeltir (satırlar ve tablo çizgileri düz bulunsun)."""
    from src.pdf_toolkit_extra import _egrilik_acisi

    angle = _egrilik_acisi(np.asarray(img.convert("L")))
    if not 0.2 <= abs(angle) < 10.0:
        return img
    paper = ds._dominant(np.asarray(img).reshape(-1, 3))[0]
    return img.rotate(angle, resample=Image.BICUBIC, fillcolor=paper)


def _take_tables(arr: np.ndarray) -> List[Tuple[Dict[str, Any], List[Dict[str, Any]]]]:
    """Çizgili tabloları okur ve görüntüden siler; yazısı okunamayan ızgaralar (çizim vb.) olduğu gibi kalır."""
    taken = []
    for table in scan_text.find_tables(arr):
        cells = scan_text.read_cells(arr, table)
        filled = sum(1 for c in cells if c["lines"])
        if filled < 4 or filled < 0.4 * len(cells):
            continue
        scan_text.erase_table(arr, table, cells)
        taken.append((table, cells))
    return taken


def hybrid_pdf_to_word(pdf_path: str, docx_path: str, *, use_claude: bool = False,
                       api_key: str = "", model: str = "claude-haiku-5-5",
                       password: Optional[str] = None, progress_callback=None) -> Dict[str, Any]:
    from docx import Document
    from docx.shared import Pt
    from src.pdfcore import PdfiumReader
    from src.pdfcore.errors import PdfPasswordRequired, PdfPasswordWrong

    info: Dict[str, Any] = {"usage": {}, "fixes": 0}
    try:
        doc = PdfiumReader(pdf_path, password)
    except (PdfPasswordRequired, PdfPasswordWrong):
        raise ValueError("PDF şifreli")
    dw = Document()
    sec = dw.sections[0]
    wpt, hpt = doc.page_size(0)
    sec.page_width, sec.page_height = Pt(wpt), Pt(hpt)
    sec.left_margin = sec.right_margin = sec.top_margin = sec.bottom_margin = Pt(0)

    for i in range(len(doc)):
        if progress_callback:
            progress_callback(i + 1, len(doc), f"Görünüm korunarak okunuyor: sayfa {i + 1}/{len(doc)}")
        scale = max(1.5, min(3.0, 1700.0 / max(1.0, doc.page_size(i)[0])))
        img = _straighten(doc.render(i, scale).convert("RGB"))
        arr = np.asarray(img).copy()
        tables = _take_tables(arr)
        if tables:
            img = Image.fromarray(arr)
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
        k = wpt / float(img.width)

        texts = [l["text"] for l in lines]
        if use_claude and lines:
            res = _claude_fix(img, lines, api_key, model)
            for kk, v in res["usage"].items():
                if isinstance(v, int):
                    info["usage"][kk] = info["usage"].get(kk, 0) + v
            for idx, t in res["fixed"].items():
                if 0 <= idx < len(texts) and t:
                    if len(t.split(" ")) != len(texts[idx].split(" ")):
                        lines[idx]["bold_flags"] = []
                    texts[idx] = t
                    info["fixes"] += 1

        clean = Image.fromarray(_erase_text(arr, lines))
        buf = _smallest_image(clean)
        if i > 0:
            dw.add_page_break()
        _anchor_background(dw, buf, wpt, hpt)
        sizes = _fit_sizes(lines, texts, k)
        # okuma sırası bozulmasın: tablolar satırların arasına, yüksekliğine göre girer
        pending = list(tables)
        for l, t, sz in zip(lines, texts, sizes):
            while pending and pending[0][0]["box"][1] < l["top"]:
                _put_table(dw, *pending.pop(0), k)
            _frame_line(dw, l, k, sz, t, wpt)
        for table, cells in pending:
            _put_table(dw, table, cells, k)
    dw.save(docx_path)
    doc.close()
    return info


# 2026-12-01: 10 → 50. Ölçüm (taranmış, sayfa başı farklı): 10 sayfa 44 sn/686 MB, 30 sayfa 132 sn/771 MB,
# 100 sayfa 486 sn/1147 MB, 200 sayfa 864 sn/1833 MB (2 GB sınırına dayanıyor). Değişirse ön yüzdeki
# SCANNED_LOOK_MAX_PAGES ve mem_gate.SCAN_LOOK_MAX_PAGES de değişmeli.
_PRODUCT_MAX_PAGES = 50


def try_hybrid_pdf_to_word(pdf_path: str, docx_path: str, password: Optional[str] = None,
                           progress_callback=None) -> bool:
    """Taranmış PDF'i hibrit Word'e çevir (ürün girişi). Uygun değilse veya hata olursa False."""
    from src.pdfcore import PdfiumReader
    from src.pdfcore.errors import PdfPasswordRequired, PdfPasswordWrong
    try:
        doc = PdfiumReader(pdf_path, password)
    except (PdfPasswordRequired, PdfPasswordWrong):
        return False
    try:
        n = len(doc)
        if n == 0 or n > _PRODUCT_MAX_PAGES:
            return False
        w0, h0 = doc.page_size(0)
        for i in range(1, n):
            rw, rh = doc.page_size(i)
            if abs(rw - w0) > 2 or abs(rh - h0) > 2:
                return False  # karışık sayfa boyutu: tek bölümlü düzen uymaz
    finally:
        doc.close()
    hybrid_pdf_to_word(pdf_path, docx_path, password=password, progress_callback=progress_callback)
    import os
    return os.path.isfile(docx_path) and os.path.getsize(docx_path) > 0
