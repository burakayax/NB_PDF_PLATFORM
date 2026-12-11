"""src/pdfcore/lira_sablon.npz dosyasını üretir (Windows yazı tipleriyle, bir kez çalıştırılır)."""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from src.pdfcore.scan_text import _norm

FONTS = ["arial", "arialbd", "calibri", "calibrib", "times", "timesbd", "verdana", "verdanab",
         "tahoma", "segoeui", "segoeuib", "cour"]
OTHERS = ("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
          "$€£¥+#&@()[]{}?/\\§ŞĞÇşğç")


def glyph(font, ch):
    img = Image.new("L", (200, 200), 255)
    ImageDraw.Draw(img).text((40, 20), ch, font=font, fill=0)
    ink = np.asarray(img) < 128
    ys, xs = np.nonzero(ink)
    return ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


if __name__ == "__main__":
    bits, aspects, lira, euro = [], [], [], None
    for name in FONTS:
        font = ImageFont.truetype(os.path.join(r"C:\Windows\Fonts", name + ".ttf"), 96)
        missing = glyph(font, "\ue000")
        for ch in "₺" + OTHERS:
            g = glyph(font, ch)
            if ch == "₺" and g.shape == missing.shape and (g == missing).all():
                continue
            if ch == "€" and name == "arial":
                euro = g
            b, a = _norm(g)
            bits.append(np.packbits(b))
            aspects.append(a)
            lira.append(ch == "₺")
    np.savez_compressed(os.path.join("src", "pdfcore", "lira_sablon.npz"), bits=np.array(bits),
                        aspects=np.array(aspects, dtype=np.float32), lira=np.array(lira), euro=euro)
    print(len(bits), "şablon,", sum(lira), "adedi ₺")
