"""Taranmış sayfada Tesseract'ın kendi başına okuyamadıkları: ₺ işareti ve çizgili tablolar.

₺: Tesseract'ın Türkçe ve İngilizce modellerinde bu harf yok ($, +, 8 diye okur ya da atlar). Sayfadaki
₺ şekilleri görüntüden bulunur, OCR görüntüsünde yerine € çizilir, sonuçta o € tekrar ₺ yapılır.

Tablo: çizgiler görüntüden bulunur, her hücre ayrı okunur (tek haneli sayılar tam sayfa okumada
kayboluyordu). Hücreler tek bir uzun şeride dizilip bir kerede OCR'lanır.
"""
from __future__ import annotations

import os
from functools import lru_cache
from typing import Any, Dict, List, Tuple

import cv2
import numpy as np
from PIL import Image

_W, _H = 20, 28
_ESIK = 0.78  # ₺ şablonuna yakın benzerlik
_FARK = 0.03  # en yakın başka harften en az bu kadar ileride olmalı
# bulanık/küçük taramada benzerlik düşer; başka hiçbir harfe benzemiyorsa yine ₺ sayılır
_ESIK_ZAYIF, _FARK_ZAYIF = 0.66, 0.2


# ───────────────────────── ₺ ─────────────────────────

def _norm(ink: np.ndarray) -> Tuple[np.ndarray, float]:
    """Mürekkep maskesi → sabit boyutlu bit haritası + en/boy oranı."""
    small = cv2.resize(ink.astype(np.uint8) * 255, (_W, _H), interpolation=cv2.INTER_AREA)
    return small > 100, ink.shape[1] / float(ink.shape[0])


def _vector(bits: np.ndarray) -> np.ndarray:
    v = cv2.GaussianBlur(bits.astype(np.float32), (3, 3), 0.8).ravel()
    v -= v.mean()
    return v / (np.linalg.norm(v) or 1.0)


@lru_cache(maxsize=1)
def _templates():
    z = np.load(os.path.join(os.path.dirname(__file__), "lira_sablon.npz"))
    bits = np.unpackbits(z["bits"], axis=1)[:, :_W * _H].reshape(-1, _H, _W)
    return (np.stack([_vector(b) for b in bits]), z["aspects"], z["lira"], z["euro"])


def _is_lira(ink: np.ndarray) -> bool:
    vecs, aspects, lira, _ = _templates()
    bits, aspect = _norm(ink)
    v = _vector(bits)
    penalty = 0.35 * np.abs(np.log(aspect / aspects))
    # önce yalnız ₺ şablonları: sayfadaki harflerin neredeyse tamamı burada elenir (hız)
    best = float((vecs[lira] @ v - penalty[lira]).max())
    if best < _ESIK_ZAYIF:
        return False
    gap = best - float((vecs[~lira] @ v - penalty[~lira]).max())
    return (best >= _ESIK and gap >= _FARK) or gap >= _FARK_ZAYIF


def mask_lira(gray: Image.Image) -> Tuple[Image.Image, List[Tuple[int, int, int, int]]]:
    """(₺ yerine € çizilmiş görüntü, [(x, y, w, h)]). ₺ yoksa görüntü aynen döner."""
    a = np.asarray(gray.convert("L"))
    _, ink = cv2.threshold(a, 0, 255, cv2.THRESH_BINARY_INV | cv2.THRESH_OTSU)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)
    found = []
    for i in range(1, n):
        x, y, w, h, _area = stats[i]
        if not (12 <= h <= 140 and 0.35 <= w / float(h) <= 1.05):
            continue
        if _is_lira(lab[y:y + h, x:x + w] == i):
            found.append((i, (int(x), int(y), int(w), int(h))))
    if not found:
        return gray, []
    out = a.copy()
    euro = _templates()[3].astype(np.uint8) * 255
    for i, (x, y, w, h) in found:
        sub = out[y:y + h, x:x + w]
        paper = int(np.percentile(sub, 95))
        dark = int(np.percentile(sub, 5))
        grown = cv2.dilate((lab[y:y + h, x:x + w] == i).astype(np.uint8), np.ones((3, 3), np.uint8))
        sub[grown > 0] = paper
        ew = max(4, int(round(h * euro.shape[1] / float(euro.shape[0]))))
        ew = min(ew, int(w * 1.25))
        e = cv2.resize(euro, (ew, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        x0 = max(0, x + (w - ew) // 2)
        dst = out[y:y + h, x0:x0 + ew].astype(np.float32)
        e = e[:, :dst.shape[1]]
        out[y:y + h, x0:x0 + ew] = (dst * (1 - e) + dark * e).astype(np.uint8)
    return Image.fromarray(out), [b for _, b in found]


def restore_lira(text: str, left: float, top: float, width: float, height: float,
                 boxes: List[Tuple[int, int, int, int]]) -> str:
    """Kelime kutusuna düşen ₺ sayısı kadar € (ya da benzeri yanlış okumayı) ₺ yapar."""
    n = sum(1 for (x, y, w, h) in boxes
            if left - 3 <= x + w / 2.0 <= left + width + 3 and top - 3 <= y + h / 2.0 <= top + height + 3)
    for wrong in "€$£¢₤":
        while n and wrong in text:
            text = text.replace(wrong, "₺", 1)
            n -= 1
    return text


# ───────────────────────── tablo ─────────────────────────

def _line_positions(mask: np.ndarray, axis: int, min_len: int) -> List[int]:
    """Çizgi maskesinde yeterince dolu satır/sütunların ortaları."""
    idx = np.where((mask > 0).sum(axis=axis) >= min_len)[0]
    out: List[List[int]] = []
    for i in idx:
        if out and i - out[-1][-1] <= 6:
            out[-1].append(int(i))
        else:
            out.append([int(i)])
    return [(g[0] + g[-1]) // 2 for g in out]


def find_tables(arr: np.ndarray) -> List[Dict[str, Any]]:
    """Çizgili tablolar: {"xs", "ys", "box", "cells": [(r0, r1, c0, c1)]}. Piksel koordinatı."""
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    H, W = gray.shape
    ink = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, 12)
    unit = max(20, W // 45)
    hor = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (unit, 1)))
    ver = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, unit)))
    grid = cv2.dilate(hor | ver, np.ones((5, 5), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(grid, connectivity=8)
    tables = []
    for i in range(1, n):
        x, y, w, h, _area = stats[i]
        if w < 0.2 * W or h < 2 * unit * 0.6:
            continue
        own = lab[y:y + h, x:x + w] == i
        h_own = hor[y:y + h, x:x + w] * own
        v_own = ver[y:y + h, x:x + w] * own
        ys = _line_positions(h_own, 1, int(w * 0.5))
        xs = _line_positions(v_own, 0, int(h * 0.5))
        # tek kutu (çerçeve) tablo sayılmaz
        if len(xs) < 3 or len(ys) < 3 or len(xs) > 30 or len(ys) > 80:
            continue
        if min(np.diff(xs)) < 14 or min(np.diff(ys)) < 14:
            continue
        rows, cols = len(ys) - 1, len(xs) - 1

        def has_v(r: int, c: int) -> bool:
            seg = v_own[ys[r] + 4:ys[r + 1] - 3, max(0, xs[c] - 6):xs[c] + 7]
            return seg.size > 0 and (seg > 0).any(axis=1).mean() > 0.5

        def has_h(r: int, c: int) -> bool:
            seg = h_own[max(0, ys[r] - 6):ys[r] + 7, xs[c] + 4:xs[c + 1] - 3]
            return seg.size > 0 and (seg > 0).any(axis=0).mean() > 0.5

        used = set()
        cells = []
        for r in range(rows):
            for c in range(cols):
                if (r, c) in used:
                    continue
                c1 = c
                while c1 + 1 < cols and not has_v(r, c1 + 1) and (r, c1 + 1) not in used:
                    c1 += 1
                r1 = r
                while r1 + 1 < rows and not any(has_h(r1 + 1, k) for k in range(c, c1 + 1)):
                    r1 += 1
                used.update((a, b) for a in range(r, r1 + 1) for b in range(c, c1 + 1))
                cells.append((r, r1, c, c1))
        tables.append({"xs": [x + v for v in xs], "ys": [y + v for v in ys],
                       "box": (int(x), int(y), int(w), int(h)), "cells": cells})
    tables.sort(key=lambda t: t["box"][1])
    return tables


def _ocr_strip(crops: List[Image.Image], psm: int, lang: str = "tur+eng") -> List[List[Dict[str, Any]]]:
    """Kırpıkları alt alta dizip tek OCR çağrısıyla okur; her kırpık için kelime listesi döner."""
    import pytesseract

    gap, pad = 40, 30
    width = max(c.width for c in crops) + 2 * pad
    tops, y = [], gap
    for c in crops:
        tops.append(y)
        y += c.height + gap
    strip = Image.new("L", (width, y), 255)
    for c, t in zip(crops, tops):
        strip.paste(c, (pad, t))
    strip, boxes = mask_lira(strip)
    d = pytesseract.image_to_data(strip, lang=lang, config=f"--oem 3 --psm {psm}",
                                  output_type=pytesseract.Output.DICT)
    out: List[List[Dict[str, Any]]] = [[] for _ in crops]
    for i, t in enumerate(d["text"]):
        t = (t or "").strip().strip("|")
        conf = float(d["conf"][i])
        if not t or conf < 20:
            continue
        t = restore_lira(t, d["left"][i], d["top"][i], d["width"][i], d["height"][i], boxes)
        mid = d["top"][i] + d["height"][i] / 2.0
        for k, (c, top) in enumerate(zip(crops, tops)):
            if top - gap / 2 <= mid < top + c.height + gap / 2:
                out[k].append({"text": t, "conf": conf, "left": d["left"][i] - pad, "top": d["top"][i] - top,
                               "width": d["width"][i], "height": d["height"][i],
                               "line": (d["block_num"][i], d["par_num"][i], d["line_num"][i])})
                break
    return out


def _stroke_width(ink: np.ndarray) -> float:
    """Ortalama çizgi kalınlığı (px): alan / çevre. Harfin şeklinden bağımsız kalınlık ölçüsü."""
    mask = ink.astype(np.uint8)
    edge = int(mask.sum()) - int(cv2.erode(mask, np.ones((3, 3), np.uint8)).sum())
    return 2.0 * float(mask.sum()) / max(1, edge)


def _vote_digit(crop: Image.Image, first: str) -> str:
    """Tek rakamlı hücre: kırpığı birkaç boyutta okuyup en çok çıkan rakamı döndürür (ilk okuma da bir oy)."""
    import pytesseract
    from collections import Counter

    votes = Counter({first: 1})
    for scale in (1.0, 1.5, 3.0):
        im = crop.resize((max(1, int(crop.width * scale)), max(1, int(crop.height * scale))), Image.LANCZOS)
        padded = Image.new("L", (im.width + 80, im.height + 80), 255)
        padded.paste(im, (40, 40))
        for psm in (10, 8):
            try:
                r = pytesseract.image_to_string(
                    padded, lang="eng", config=f"--oem 3 --psm {psm} -c tessedit_char_whitelist=0123456789").strip()
            except Exception:
                continue
            if len(r) == 1 and r.isdigit():
                votes[r] += 1
    best, n = votes.most_common(1)[0]
    return best if n > votes[first] else first


def read_cells(arr: np.ndarray, table: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Her hücre için {"pos", "lines", "bg", "color", "align", "bold", "h"} (h: harf yüksekliği, px)."""
    xs, ys = table["xs"], table["ys"]
    gray = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY)
    cells, crops, metas = [], [], []
    for (r0, r1, c0, c1) in table["cells"]:
        x0, x1, y0, y1 = xs[c0] + 5, xs[c1 + 1] - 4, ys[r0] + 5, ys[r1 + 1] - 4
        reg = gray[y0:y1, x0:x1]
        rgb = arr[y0:y1, x0:x1]
        cell = {"pos": (r0, r1, c0, c1), "lines": [], "bg": (255, 255, 255), "color": (0, 0, 0),
                "align": "left", "bold": False, "h": 0}
        cells.append(cell)
        if reg.size == 0 or min(reg.shape) < 8:
            continue
        paper = float(np.percentile(reg, 80))
        cell["bg"] = tuple(int(v) for v in np.median(rgb[reg >= paper], axis=0))
        ink = reg < paper - 70
        if ink.mean() < 0.002:
            continue
        cell["color"] = tuple(int(v) for v in np.percentile(rgb[ink], 25, axis=0))
        iys, ixs = np.nonzero(ink)
        left, right = int(ixs.min()), reg.shape[1] - int(ixs.max()) - 1
        if abs(left - right) <= 0.08 * reg.shape[1] and left > 0.12 * reg.shape[1]:
            cell["align"] = "center"
        elif left > right * 1.6 + 6:
            cell["align"] = "right"
        crop = Image.fromarray(reg[max(0, iys.min() - 8):iys.max() + 9, max(0, ixs.min() - 8):ixs.max() + 9])
        crop = crop.point(lambda v, p=paper: min(255, int(v * 255.0 / max(1.0, p))))
        crops.append(crop.resize((crop.width * 2, crop.height * 2), Image.LANCZOS))
        metas.append((len(cells) - 1, ink))
    if not crops:
        return cells
    results = _ocr_strip(crops, 6)
    # okunamayan kısa hücreler (tek rakam gibi) tek tek denenir
    for k, words in enumerate(results):
        if not words:
            results[k] = _ocr_strip([crops[k]], 10 if crops[k].width < crops[k].height * 1.5 else 7)[0]
    # tek karakterlik hücrede harf okunduysa ya da güven düşükse (7 → "A") bir de büyütülmüş hali denenir
    for k, words in enumerate(results):
        c = crops[k]
        if c.width >= c.height * 1.5 or len(words) != 1 or len(words[0]["text"]) > 2:
            continue
        if words[0]["text"].isdigit() and len(words[0]["text"]) == 1:
            # Tek rakamı Tesseract görüntü boyutuna göre farklı okuyabiliyor (3 ↔ 5): birkaç boyutta okunup çoğunluk alınır.
            words[0]["text"] = _vote_digit(c, words[0]["text"])
            continue
        if words[0]["text"].isdigit() and words[0]["conf"] >= 80:
            continue
        again = _ocr_strip([c.resize((c.width * 3 // 2, c.height * 3 // 2), Image.LANCZOS)], 10)[0]
        if len(again) == 1 and again[0]["text"].isdigit() and again[0]["conf"] > words[0]["conf"]:
            words[0]["text"], words[0]["conf"] = again[0]["text"], again[0]["conf"]
    for (i, ink), words in zip(metas, results):
        cell = cells[i]
        # el yazısı, imza gibi güvensiz okuma: yazıya çevirme, görüntüde kalsın
        if words and np.mean([w["conf"] for w in words]) < 40:
            words = []
        cell["unread"] = not words
        grouped: Dict[Any, List[Dict[str, Any]]] = {}
        for w in words:
            grouped.setdefault(w["line"], []).append(w)
        cell["lines"] = [" ".join(w["text"] for w in sorted(g, key=lambda w: w["left"]))
                         for g in sorted(grouped.values(), key=lambda g: min(w["top"] for w in g))]
        if words:
            cell["h"] = float(np.median([w["height"] for w in words])) / 2.0
            cell["stroke"] = _stroke_width(ink)
    strokes = [c["stroke"] for c in cells if c.get("stroke")]
    if len(strokes) >= 4:
        med = float(np.median(strokes))
        for c in cells:
            c["bold"] = c.get("stroke", 0) > med * 1.22
    return cells


def erase_table(arr: np.ndarray, table: Dict[str, Any], cells: List[Dict[str, Any]]) -> None:
    """Tabloyu arka plan görüntüsünden siler (yerine gerçek Word tablosu konacak).
    Okunamayan hücrelerin içi (imza, mühür, simge) görüntüde bırakılır."""
    x, y, w, h = table["box"]
    xs, ys = table["xs"], table["ys"]
    H, W = arr.shape[:2]
    ring = np.concatenate([arr[max(0, y - 8):y, x:x + w].reshape(-1, 3),
                           arr[y + h:min(H, y + h + 8), x:x + w].reshape(-1, 3)])
    paper = np.median(ring, axis=0) if len(ring) else (255, 255, 255)
    keep = []
    for c in cells:
        if c.get("unread"):
            r0, r1, c0, c1 = c["pos"]
            area = (slice(ys[r0] + 5, ys[r1 + 1] - 4), slice(xs[c0] + 5, xs[c1 + 1] - 4))
            keep.append((area, arr[area].copy()))
    arr[max(0, y - 2):y + h + 3, max(0, x - 2):x + w + 3] = np.array(paper, dtype=np.uint8)
    for area, patch in keep:
        arr[area] = patch


def add_table(doc, table: Dict[str, Any], cells: List[Dict[str, Any]], k: float) -> None:
    """Tabloyu sayfadaki yerine sabitlenmiş, düzenlenebilir Word tablosu olarak ekler (k: pt/px)."""
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt, RGBColor

    def el(tag: str, **attrs):
        e = OxmlElement("w:" + tag)
        for name, value in attrs.items():
            e.set(qn("w:" + name), str(value))
        return e

    xs, ys = table["xs"], table["ys"]
    tbl = doc.add_table(rows=len(ys) - 1, cols=len(xs) - 1)
    tbl.style = doc.styles["Table Grid"]
    tbl.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl.autofit = False
    pr = tbl._tbl.tblPr
    pos = el("tblpPr", vertAnchor="page", horzAnchor="page", tblpX=int(xs[0] * k * 20),
             tblpY=int(ys[0] * k * 20), leftFromText=0, rightFromText=0)
    pr.insert(1, pos)  # şemada tblStyle'dan hemen sonra gelir
    mar = el("tblCellMar")
    for side, v in (("top", 0), ("left", 60), ("bottom", 0), ("right", 60)):
        mar.append(el(side, w=v, type="dxa"))
    pr.append(mar)
    for i, col in enumerate(tbl._tbl.tblGrid.findall(qn("w:gridCol"))):
        col.set(qn("w:w"), str(int((xs[i + 1] - xs[i]) * k * 20)))
    for r, row in enumerate(tbl.rows):
        row._tr.get_or_add_trPr().append(el("trHeight", val=int((ys[r + 1] - ys[r]) * k * 20), hRule="atLeast"))
        for c, cell in enumerate(row.cells):
            cell.width = Pt((xs[c + 1] - xs[c]) * k)

    heights = [c["h"] for c in cells if c["h"]]
    base = float(np.median(heights)) if heights else 0.0
    for info in cells:
        r0, r1, c0, c1 = info["pos"]
        cell = tbl.cell(r0, c0)
        if (r1, c1) != (r0, c0):
            cell = cell.merge(tbl.cell(r1, c1))
        tcpr = cell._tc.get_or_add_tcPr()
        if min(info["bg"]) < 240:
            tcpr.append(el("shd", val="clear", color="auto", fill="%02X%02X%02X" % info["bg"]))
        tcpr.append(el("vAlign", val="center"))
        p = cell.paragraphs[0]
        pf = p.paragraph_format
        pf.space_before = pf.space_after = Pt(0)
        pf.line_spacing = 1.0
        p.alignment = {"left": WD_ALIGN_PARAGRAPH.LEFT, "center": WD_ALIGN_PARAGRAPH.CENTER,
                       "right": WD_ALIGN_PARAGRAPH.RIGHT}[info["align"]]
        row_h = (ys[r0 + 1] - ys[r0]) * k
        # satırdaki harfler hep küçük/rakam olabilir: ölçü tablonun ortancasından alınır
        size = max(6.0, min(24.0, round(base * k / 0.85 * 2) / 2.0, row_h * 0.7)) if base else 9.0
        for n, line in enumerate(info["lines"]):
            if n:
                p.add_run().add_break()
            run = p.add_run(line)
            run.font.size = Pt(size)
            run.font.name = "Arial"
            run.bold = info["bold"]
            run.font.color.rgb = RGBColor(*info["color"])
