"""PDF→Word denemeleri için farklı türde, tamamen uydurma örnek belgeler üretir.

Elle: python ornek_belgeler.py <klasör>
"""

from __future__ import annotations

import os
import random
import sys
from pathlib import Path

import pikepdf
from PIL import Image as I
from PIL import ImageDraw
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle as PS
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    PageTemplate,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

W, H = 595, 842


def _yazi_tipi() -> None:
    for kok, adlar in (
        ("/usr/share/fonts/truetype/liberation/LiberationSans-", ("Regular", "Bold", "Italic")),
        ("C:/Windows/Fonts/", ("arial", "arialbd", "ariali")),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans", ("", "-Bold", "-Oblique")),
    ):
        yollar = [f"{kok}{a}.ttf" for a in adlar]
        if all(Path(y).is_file() for y in yollar):
            for ad, y in zip(("A", "AB", "AI"), yollar, strict=True):
                pdfmetrics.registerFont(TTFont(ad, y))
            break
    else:
        raise FileNotFoundError("Türkçe harfli yazı tipi yok")
    pdfmetrics.registerFontFamily("A", normal="A", bold="AB", italic="AI", boldItalic="AB")


def uret(klasor: Path) -> None:
    """Örnek PDF'leri klasöre yazar."""
    eski = os.getcwd()
    _yazi_tipi()
    os.chdir(klasor)
    try:
        _uret()
    finally:
        os.chdir(eski)


def _uret() -> None:
    random.seed(1)
    K = "şirketimiz müşteri belge düzen hizmet kalite süreç rapor yıllık değerlendirme sonuç çalışan ürün satış önemli gelişme için ile ve bu bir olarak kadar sonra daha büyük İstanbul Ankara ölçüm".split()

    def t(n):
        w = [random.choice(K) for _ in range(n)]
        w[0] = w[0].capitalize()
        return " ".join(w) + "."

    b = PS("b", fontName="A", fontSize=10.5, leading=14, spaceAfter=8)
    j = PS("j", parent=b, alignment=4)
    h = PS("h", parent=b, fontName="AB", fontSize=15, leading=19, textColor=colors.HexColor("#1F4E79"), spaceBefore=8)
    bu = PS("bu", parent=b, leftIndent=18, bulletIndent=6, spaceAfter=3)
    im = I.new("RGB", (300, 120), (20, 120, 200))
    ImageDraw.Draw(im).ellipse((90, 10, 200, 110), fill=(250, 180, 0))
    im.save("logo.png")

    def grid(d, cw, extra=[], lines=True):
        return Table(
            d,
            colWidths=cw,
            style=[("FONT", (0, 0), (-1, -1), "A", 9), ("FONT", (0, 0), (-1, 0), "AB", 9)]
            + ([("GRID", (0, 0), (-1, -1), 0.5, colors.black)] if lines else [])
            + extra,
        )

    def doc(n, story, on=None, ps=(W, H), **k):
        d = SimpleDocTemplate(n, pagesize=ps, leftMargin=60, rightMargin=60, topMargin=70, bottomMargin=60)
        f = on or (lambda c, d: None)
        d.build(story, onFirstPage=f, onLaterPages=f)

    # 1 mektup
    doc(
        "mektup.pdf",
        [
            Image("logo.png", 120, 48, hAlign="LEFT"),
            Spacer(1, 14),
            Paragraph("12.01.2027", PS("r", parent=b, alignment=2)),
            Paragraph("Sayın Yetkili,", b),
        ]
        + [Paragraph(t(60), j) for _ in range(3)]
        + [Paragraph(t(8), bu, bulletText="•") for _ in range(4)]
        + [Spacer(1, 10), Paragraph("Saygılarımızla,<br/><b>Ayşe Örnek</b><br/><i>Genel Müdür</i>", b)],
    )
    # 2 cizgisiz tablolu fatura
    rows = [["Ürün", "Açıklama", "Adet", "Tutar"]] + [
        ["U%03d" % i, t(4), str(i), "%d,00 TL" % (i * 125)] for i in range(1, 14)
    ]
    doc(
        "cizgisiz.pdf",
        [
            Paragraph("Sipariş Özeti", h),
            Paragraph(t(25), b),
            grid(
                rows,
                [60, 250, 60, 100],
                [("ALIGN", (2, 0), (-1, -1), "RIGHT"), ("LINEBELOW", (0, 0), (-1, 0), 1, colors.black)],
                False,
            ),
            Spacer(1, 10),
            Paragraph("<b>Toplam: 11.375,00 TL</b>", PS("r", parent=b, alignment=2)),
        ],
    )
    # 3 zebra
    doc(
        "zebra.pdf",
        [
            Paragraph("Fiyat Listesi", h),
            grid(
                rows,
                [60, 250, 60, 100],
                [
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#E8F0F8")]),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1F4E79")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("ALIGN", (2, 0), (-1, -1), "RIGHT"),
                ],
                False,
            ),
            Paragraph(t(30), b),
        ],
    )
    # 4 iki sutun
    d = BaseDocTemplate("sutun.pdf", pagesize=(W, H))
    fs = [Frame(50, 50, 240, 640), Frame(305, 50, 240, 640)]

    def ust(c, d):
        c.setFont("AB", 20)
        c.drawCentredString(W / 2, 770, "Haber Bülteni")
        c.setFont("A", 9)
        c.drawCentredString(W / 2, 750, "Ocak 2027 sayısı")
        c.line(50, 735, 545, 735)

    d.addPageTemplates(PageTemplate(frames=fs, onPage=ust))
    s = []
    for i in range(6):
        s += [Paragraph("Başlık %d" % (i + 1), h)] + [Paragraph(t(45), j) for _ in range(3)]
        if i == 1:
            s.append(Image("logo.png", 200, 80))
    d.build(s)

    # 5 uzun rapor; tablo yalniz bir sayfada
    def on(c, d):
        c.setFont("A", 8)
        c.drawString(60, 805, "Yıllık Faaliyet Raporu")
        c.drawImage("logo.png", 485, 795, 50, 20)
        c.line(60, 790, 535, 790)
        c.drawCentredString(W / 2, 30, "Sayfa %d" % d.page)

    s = []
    for i in range(8):
        s += [Paragraph("%d. Bölüm" % (i + 1), h)] + [Paragraph(t(70), j) for _ in range(5)]
        if i == 3:
            s += [
                grid(
                    [["Yıl", "Gelir", "Gider"]] + [[str(2020 + k), str(k * 100), str(k * 70)] for k in range(6)],
                    [100, 120, 120],
                )
            ]
        if i == 5:
            s += [Image("logo.png", 250, 100)]
    doc("rapor.pdf", s, on)
    # 6 ozgecmis
    c = canvas.Canvas("cv.pdf", pagesize=(W, H))
    c.setFillColor(colors.HexColor("#22384F"))
    c.rect(0, 0, 190, H, fill=1, stroke=0)
    c.drawImage("logo.png", 45, 720, 100, 70)
    c.setFillColor(colors.white)
    c.setFont("AB", 12)
    c.drawString(25, 680, "İLETİŞİM")
    c.setFont("A", 9)
    for i, x in enumerate(["0555 000 00 00", "ornek@ornek.com", "Ankara, Türkiye"]):
        c.drawString(25, 662 - i * 15, x)
    c.setFont("AB", 12)
    c.drawString(25, 590, "YETENEKLER")
    c.setFont("A", 9)
    for i, x in enumerate(["Excel", "Raporlama", "Satış"]):
        c.drawString(25, 572 - i * 22, x)
        c.setFillColor(colors.grey)
        c.rect(90, 571 - i * 22, 80, 6, fill=1, stroke=0)
        c.setFillColor(colors.orange)
        c.rect(90, 571 - i * 22, 30 + i * 20, 6, fill=1, stroke=0)
        c.setFillColor(colors.white)
    c.setFillColor(colors.black)
    c.setFont("AB", 24)
    c.drawString(215, 770, "Ayşe Örnek")
    c.setFont("AI", 12)
    c.drawString(215, 750, "Satış Yöneticisi")
    y = 715
    for x in ("Deneyim", "Eğitim", "Projeler"):
        c.setFont("AB", 13)
        c.drawString(215, y, x)
        c.line(215, y - 4, 560, y - 4)
        y -= 20
        for k in range(2):
            p = Paragraph("<b>%d - %d Örnek Şirket</b><br/>" % (2018 + k, 2020 + k) + t(28), b)
            _, hh = p.wrap(345, 500)
            p.drawOn(c, 215, y - hh + 10)
            y -= hh + 12
    c.save()
    # 7 yatay, birlesik hucre
    d = (
        [["Bölge", "1. Yarı", "", "2. Yarı", ""]]
        + [["", "Plan", "Gerçek", "Plan", "Gerçek"]]
        + [[x] + [str(random.randint(10, 999)) for _ in range(4)] for x in ("Marmara", "Ege", "Akdeniz", "Karadeniz")]
    )
    doc(
        "yatay.pdf",
        [
            Paragraph("Bölge Raporu", h),
            grid(
                d,
                [140] + [110] * 4,
                [
                    ("SPAN", (1, 0), (2, 0)),
                    ("SPAN", (3, 0), (4, 0)),
                    ("SPAN", (0, 0), (0, 1)),
                    ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ],
            ),
            Spacer(1, 20),
            Paragraph(t(90), j),
        ],
        ps=(H, W),
    )
    # grafik + filigran + kenar yazısı
    c = canvas.Canvas("grafik.pdf", pagesize=(W, H))
    c.saveState()
    c.setFillColorRGB(0.9, 0.85, 0.85)
    c.setFont("AB", 90)
    c.translate(120, 300)
    c.rotate(45)
    c.drawString(0, 0, "TASLAK")
    c.restoreState()
    c.setFont("AB", 14)
    c.drawString(60, 780, "Aylık Satış Grafiği")
    c.setFont("A", 8)
    c.setStrokeColor(colors.lightgrey)
    for i in range(6):
        c.line(80, 500 + i * 40, 500, 500 + i * 40)
        c.drawRightString(75, 498 + i * 40, str(i * 20))
    c.setStrokeColor(colors.black)
    c.line(80, 500, 80, 700)
    for i in range(6):
        c.setFillColorRGB(0.1, 0.4 + 0.08 * i, 0.7)
        c.rect(100 + i * 65, 500, 35, 60 + i * 22, fill=1, stroke=0)
        c.setFillColor(colors.black)
        c.drawCentredString(117 + i * 65, 488, "Ay %d" % (i + 1))
    p = Paragraph(t(120), j)
    p.wrap(475, 300)
    p.drawOn(c, 60, 330)
    c.saveState()
    c.translate(25, 300)
    c.rotate(90)
    c.drawString(0, 0, "Belge kodu: GR-2027-01")
    c.restoreState()
    c.save()
    # mixed sizes + crop + rotate
    with pikepdf.open("mektup.pdf") as a, pikepdf.open("yatay.pdf") as b2:
        a.pages.extend(b2.pages)
        a.pages[0].obj["/CropBox"] = pikepdf.Array([30, 60, 565, 815])
        a.save("karma.pdf")
    # sütun içinde tablo; 3 sütun
    d = BaseDocTemplate("sutuntablo.pdf", pagesize=(W, H))
    d.addPageTemplates(PageTemplate(frames=[Frame(50, 50, 240, 740), Frame(305, 50, 240, 740)]))
    s = []
    for i in range(4):
        s += [Paragraph("Bölüm %d" % (i + 1), h), Paragraph(t(70), j)]
        if i in (1,):
            s.append(grid([["Yıl", "Gelir"]] + [[str(2020 + k), str(k * 100)] for k in range(5)], [100, 100]))
        s.append(Paragraph(t(90), b))
    d.build(s)
    d = BaseDocTemplate("brosur.pdf", pagesize=(H, W))
    d.addPageTemplates(PageTemplate(frames=[Frame(20 + i * 274, 30, 254, 535) for i in range(3)]))
    d.build(sum([[Paragraph("Hizmet %d" % i, h), Paragraph(t(75), b)] for i in range(8)], []))
    # form satirlari
    c = canvas.Canvas("form.pdf", pagesize=(W, H))
    c.setFont("AB", 16)
    c.drawCentredString(W / 2, 780, "BAŞVURU FORMU")
    c.setFont("A", 10)
    for i, (x, y) in enumerate(
        [
            ("Adı Soyadı:", "T.C. Kimlik No:"),
            ("Doğum Tarihi:", "Telefon:"),
            ("Adres:", "E-posta:"),
            ("Meslek:", "Tarih:"),
        ]
    ):
        c.drawString(60, 720 - i * 30, x)
        c.line(140, 718 - i * 30, 290, 718 - i * 30)
        c.drawString(310, 720 - i * 30, y)
        c.line(395, 718 - i * 30, 540, 718 - i * 30)
    for i in range(3):
        c.rect(60, 560 - i * 20, 9, 9)
        c.drawString(76, 561 - i * 20, "Seçenek %d onaylıyorum" % (i + 1))
    c.drawString(60, 80, "İmza:")
    c.rect(60, 90, 150, 60)
    c.save()


if __name__ == "__main__":
    uret(Path(sys.argv[1]))
