"""Araç denetimi düzeltmeleri: form değerleri korunur, yan/ters sayfa düz okunur, Excel'de kod ve binlik."""

from __future__ import annotations

import io
import pathlib

import docx
import openpyxl
import pikepdf
import pytest
from reportlab.pdfgen import canvas

from src import pdf_engine as engine
from src import pdf_toolkit_extra as ptx
from src.pdfcore import PdfiumReader
from src.pdfcore import pages as _pc


def _form(path):
    c = canvas.Canvas(str(path))
    c.drawString(60, 780, "Basvuru Formu")
    c.acroForm.textfield(name="ad", x=140, y=732, width=250, height=22, value="Ayse Yilmaz")
    c.save()
    return str(path)


def _fields(path):
    with pikepdf.open(path) as pdf:
        form = pdf.Root.get("/AcroForm")
        return [] if form is None else [(str(f["/T"]), str(f["/V"])) for f in form.Fields]


def test_merge_keeps_filled_fields_and_renames_duplicates(tmp_path):
    f = _form(tmp_path / "f.pdf")
    out = str(tmp_path / "o.pdf")
    engine.merge_pdfs([f, f], out)
    assert _fields(out) == [("ad", "Ayse Yilmaz"), ("ad_2", "Ayse Yilmaz")]


@pytest.mark.parametrize("islem", ["ayikla", "sirala", "serpistir"])
def test_page_operations_keep_filled_fields(tmp_path, islem):
    f = _form(tmp_path / "f.pdf")
    out = str(tmp_path / "o.pdf")
    if islem == "ayikla":
        engine.extract_pages(f, [1], out)
    elif islem == "sirala":
        ptx.organize_pdf(f, out, [1])
    else:
        ptx.alternate_mix_pdfs([f, f], out)
    assert _fields(out)[0] == ("ad", "Ayse Yilmaz")


def test_flip_bakes_field_values_into_page(tmp_path):
    f = _form(tmp_path / "f.pdf")
    out = str(tmp_path / "o.pdf")
    ptx.flip_pdf(f, out)
    with PdfiumReader(out) as r:
        assert "Ayse Yilmaz" in r.text(0)


def test_resize_keeps_form_links_and_bookmarks(tmp_path):
    src = str(tmp_path / "s.pdf")
    c = canvas.Canvas(src, pagesize=(600, 800))
    c.bookmarkPage("bir")
    c.addOutlineEntry("Bolum", "bir")
    c.drawString(60, 740, "web baglantisi")
    c.linkURL("https://example.com", (60, 736, 200, 752))
    c.acroForm.textfield(name="ad", x=140, y=600, width=200, height=20, value="Ayse Yilmaz")
    c.showPage()
    c.drawString(60, 740, "ikinci")
    c.save()
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        with pdf.open_outline() as outline:
            outline.root[0].destination = pikepdf.Array([pdf.pages[0].obj, pikepdf.Name.XYZ, 60, 740, 0])
        pdf.save(src)

    out = str(tmp_path / "o.pdf")
    ptx.resize_pdf_pages(src, out, size="custom", custom_w_mm=105.8333, custom_h_mm=141.1111)  # 300×400 pt

    assert _fields(out) == [("ad", "Ayse Yilmaz")]
    with pikepdf.open(out) as pdf:
        annots = {str(a["/Subtype"]): [round(float(v)) for v in a["/Rect"]] for a in pdf.pages[0].obj["/Annots"]}
        assert annots == {"/Link": [30, 368, 100, 376], "/Widget": [70, 300, 170, 310]}
        assert [round(float(v)) for v in pdf.pages[0].obj["/MediaBox"]] == [0, 0, 300, 400]
        with pdf.open_outline() as outline:
            hedef = outline.root[0].destination
        assert [round(float(v)) for v in list(hedef)[2:4]] == [30, 370]
    with PdfiumReader(out) as r:
        assert "web baglantisi" in r.text(0)


def _lines(path, rotate):
    c = canvas.Canvas(str(path))
    for k in range(6):
        c.drawString(60, 780 - k * 20, f"{k + 1}. satir duz okunmali")
    c.save()
    with pikepdf.open(str(path), allow_overwriting_input=True) as pdf:
        pdf.pages[0].obj["/Rotate"] = rotate
        pdf.save(str(path))
    return str(path)


@pytest.mark.parametrize("rotate", [90, 180, 270])
def test_pdf_to_word_reads_sideways_pages_upright(tmp_path, rotate):
    src = _lines(tmp_path / "s.pdf", rotate)
    out = str(tmp_path / "o.docx")
    engine.pdf_to_word(src, out)
    metin = "\n".join(p.text for p in docx.Document(out).paragraphs)
    assert "satir duz okunmali" in metin


@pytest.mark.parametrize(
    "ham, beklenen",
    [
        ("00123", ("00123", False)),
        ("05321234567", ("05321234567", False)),
        ("1234567890123456", ("1234567890123456", False)),
        ("1.250", (1250, True)),
        ("1.250,50", (1250.5, True)),
        ("0,50", (0.5, True)),
        ("1,250.75", (1250.75, True)),
        ("12", (12, True)),
    ],
)
def test_excel_cell_value(ham, beklenen):
    assert engine._excel_hucre_degeri(ham) == beklenen


def test_pdf_to_excel_without_text_raises_clear_message(tmp_path):
    src = str(tmp_path / "bos.pdf")
    c = canvas.Canvas(src)
    c.rect(10, 10, 100, 100)
    c.save()
    with pytest.raises(Exception, match="okunacak metin yok"):
        engine.pdf_text_to_excel(src, str(tmp_path / "o.xlsx"), preserve_tables=True)


def _renkli_piksel_orani(yol) -> float:
    import pypdfium2 as pdfium

    belge = pdfium.PdfDocument(str(yol))
    try:
        im = belge[0].render(scale=1.0).to_pil().convert("RGB")
    finally:
        belge.close()
    renkli = sum(1 for r, g, b in im.getdata() if max(r, g, b) - min(r, g, b) > 6)
    return renkli / (im.width * im.height)


def test_grayscale_removes_every_colour_source(tmp_path):
    """Satır içi görsel (eskiden çökme), spot renk, desen, renk geçişi, açıklama ve ağ geçişi."""
    import struct

    pdf = pikepdf.new()
    sayfa = pdf.add_blank_page(page_size=(300, 300))
    spot = pikepdf.Array([pikepdf.Name.Separation, pikepdf.Name("/Spot"), pikepdf.Name.DeviceCMYK,
                          pikepdf.Dictionary(FunctionType=2, Domain=[0, 1], C0=[0, 0, 0, 0], C1=[0, 0.8, 1, 0], N=1)])
    desen = pdf.make_stream(b"1 0 0 rg 0 0 5 5 re f")
    desen.Type, desen.PatternType, desen.PaintType, desen.TilingType = pikepdf.Name.Pattern, 1, 1, 1
    desen.BBox, desen.XStep, desen.YStep, desen.Resources = [0, 0, 10, 10], 10, 10, pikepdf.Dictionary()
    gecis = pikepdf.Dictionary(ShadingType=2, ColorSpace=pikepdf.Name.DeviceRGB, Coords=[0, 0, 300, 0],
                               Function=pikepdf.Dictionary(FunctionType=2, Domain=[0, 1], C0=[1, 0, 0], C1=[0, 0, 1], N=1))
    kose = lambda x, y, c: struct.pack(">BHH", 0, x, y) + bytes(c)
    ag = pdf.make_stream(kose(0, 0, (255, 0, 0)) + kose(65535, 0, (0, 255, 0)) + kose(0, 65535, (0, 0, 255)))
    ag.ShadingType, ag.ColorSpace = 4, pikepdf.Name.DeviceRGB
    ag.BitsPerCoordinate, ag.BitsPerComponent, ag.BitsPerFlag = 16, 8, 8
    ag.Decode = [200, 290, 200, 290, 0, 1, 0, 1, 0, 1]
    sayfa.obj.Resources = pikepdf.Dictionary(
        ColorSpace=pikepdf.Dictionary(Sp=spot), Pattern=pikepdf.Dictionary(P=pdf.make_indirect(desen)),
        Shading=pikepdf.Dictionary(S=gecis, M=ag))
    sayfa.obj.Contents = pdf.make_stream(
        b"/Sp cs 1 scn 10 10 60 60 re f /Pattern cs /P scn 80 10 60 60 re f "
        b"q 10 100 80 80 re W n /S sh Q q 200 200 90 90 re W n /M sh Q "
        b"q 60 0 0 60 100 100 cm BI /W 2 /H 1 /CS /RGB /BPC 8 ID \xff\x00\x00\x00\x00\xff EI Q")
    sayfa.obj.Annots = pikepdf.Array([pdf.make_indirect(pikepdf.Dictionary(
        Type=pikepdf.Name.Annot, Subtype=pikepdf.Name.Square, Rect=[200, 10, 280, 80], C=[1, 0, 0], IC=[0, 0, 1]))])
    src, out = tmp_path / "renkli.pdf", tmp_path / "gri.pdf"
    pdf.save(src)

    assert _renkli_piksel_orani(src) > 0.1
    sonuc = ptx.grayscale_pdf(str(src), str(out))
    assert sonuc["gorsel"] == 1
    assert _renkli_piksel_orani(out) == 0


def _yer_imli(yol, imler, sayfa=6):
    """imler: [(düzey, başlık, sayfa_1_tabanlı | -1)]; -1 = sayfasız grup başlığı."""
    pdf = pikepdf.new()
    for _ in range(sayfa):
        pdf.add_blank_page(page_size=(200, 200))
    with pdf.open_outline() as outline:
        son: dict = {}
        for duzey, baslik, no in imler:
            oge = pikepdf.OutlineItem(baslik, no - 1) if no > 0 else pikepdf.OutlineItem(baslik)
            (outline.root if duzey == 1 else son[duzey - 1].children).append(oge)
            son[duzey] = oge
    pdf.save(yol)
    return str(yol)


def _parcalar(sonuc):
    cikti = []
    for yol in sonuc["dosyalar"]:
        with pikepdf.open(yol) as p:
            cikti.append((pathlib.Path(yol).stem, len(p.pages)))
    return cikti


def test_split_by_outline_descends_below_single_root(tmp_path):
    src = _yer_imli(tmp_path / "tek.pdf", [(1, "Kitap", 1), (2, "Bir", 1), (2, "Iki", 4)])
    sonuc = ptx.split_pdf_advanced(src, str(tmp_path / "o"), "outline")
    assert _parcalar(sonuc) == [("01 Bir", 3), ("02 Iki", 3)]


def test_split_by_outline_uses_child_page_for_group_headings(tmp_path):
    src = _yer_imli(tmp_path / "grup.pdf", [(1, "Kisim A", -1), (2, "A1", 1), (1, "Kisim B", -1), (2, "B1", 5)])
    sonuc = ptx.split_pdf_advanced(src, str(tmp_path / "o"), "outline")
    assert _parcalar(sonuc) == [("01 Kisim A", 4), ("02 Kisim B", 2)]


def test_merge_keeps_bookmarks_of_every_file(tmp_path):
    a = _yer_imli(tmp_path / "a.pdf", [(1, "A", 1), (2, "A1", 3)], sayfa=3)
    b = _yer_imli(tmp_path / "b.pdf", [(1, "B", 2)], sayfa=2)
    out = tmp_path / "m.pdf"
    engine.merge_pdfs([a, b], str(out))
    with pikepdf.open(out) as pdf:
        assert _pc.get_toc(pdf) == [(1, "A", 1), (2, "A1", 3), (1, "B", 5)]


def _excel_satirlari(tmp_path, ciz):
    src, out = tmp_path / "t.pdf", tmp_path / "t.xlsx"
    c = canvas.Canvas(str(src))
    ciz(c)
    c.save()
    engine.pdf_text_to_excel(str(src), str(out), preserve_tables=True)
    ws = openpyxl.load_workbook(out).worksheets[0]
    return [[("" if v is None else v) for v in r] for r in ws.iter_rows(values_only=True)]


def test_borderless_statement_with_title_keeps_four_columns(tmp_path):
    """Çizgisiz ekstre: üstte künye, solda başlık / sağa yaslı tutar, çok kelimeli açıklama."""

    def ciz(c):
        c.drawString(40, 800, "ORNEK BANKASI HESAP EKSTRESI")
        satirlar = [("Tarih", "Aciklama", "Tutar", "Bakiye")] + [
            (f"0{i}.03.2026", ["Kira", "Elektrik faturasi odemesi", "Maas"][i % 3], f"1.{i}00,50", f"9.{i}00,00")
            for i in range(1, 9)]
        for n, (a, b, t, k) in enumerate(satirlar):
            y = 760 - n * 16
            c.drawString(40, y, a)
            c.drawString(130, y, b)
            c.drawRightString(440, y, t)
            c.drawRightString(545, y, k)

    got = _excel_satirlari(tmp_path, ciz)
    assert got[0][0] == "ORNEK BANKASI HESAP EKSTRESI"
    assert ["Tarih", "Aciklama", "Tutar", "Bakiye"] in got
    assert ["02.03.2026", "Maas", 1200.5, 9200] in got
    assert ["01.03.2026", "Elektrik faturasi odemesi", 1100.5, 9100] in got


def test_borderless_wrapped_cell_and_page_frame(tmp_path):
    """Alt satıra taşan açıklama tek hücrede kalır; sayfa çerçevesi içeriği yutmaz."""

    def ciz(c):
        c.rect(20, 20, 555, 800)
        for x, h in ((40, "Kod"), (120, "Aciklama"), (500, "Fiyat")):
            c.drawString(x, 760, h)
        y = 736
        for kod, satirlar, fiyat in (("1001", ["Uzun aciklama birinci satir", "ve devami"], "12,50"),
                                     ("1002", ["Kisa"], "7,00"), ("1003", ["Son kalem"], "1,00")):
            c.drawString(40, y, kod)
            c.drawString(500, y, fiyat)
            for i, parca in enumerate(satirlar):
                c.drawString(120, y - i * 12, parca)
            y -= 20 + 12 * (len(satirlar) - 1)

    got = _excel_satirlari(tmp_path, ciz)
    assert got[1] == [1001, "Uzun aciklama birinci satir ve devami", 12.5]
    assert len(got) == 4


def _ocr_hazir() -> bool:
    try:
        import pytesseract

        return {"tur", "eng", "osd"} <= set(pytesseract.get_languages(config=""))
    except Exception:
        return False


@pytest.mark.skipif(not _ocr_hazir(), reason="Tesseract (tur, eng, osd) kurulu değil")
def test_scanned_text_reads_upside_down_page_with_app_stamp(tmp_path):
    """Ters taranmış sayfa + tarayıcı uygulaması damgası: damga var diye OCR atlanmamalı."""
    from PIL import Image, ImageDraw, ImageFont
    from reportlab.lib.utils import ImageReader

    img = Image.new("L", (1654, 2339), 255)
    ciz = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=42)
    for i in range(12):
        ciz.text((150, 200 + i * 90), f"Invoice line {i + 1}: payment received for the annual contract", font=font, fill=0)
    tampon = io.BytesIO()
    img.rotate(180).save(tampon, "PNG")
    tampon.seek(0)
    src, out = tmp_path / "tarama.pdf", tmp_path / "metin.txt"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.drawImage(ImageReader(tampon), 0, 0, 595, 842)
    c.drawString(40, 20, "Scanned with app")
    c.save()

    ptx.pdf_to_text(str(src), str(out))
    assert out.read_text(encoding="utf-8").count("payment received") >= 11


@pytest.mark.parametrize("aci", [90, 180, 270])
def test_ppt_turns_sideways_page_upright_and_keeps_text_editable(tmp_path, aci):
    from pptx import Presentation

    src, out = tmp_path / "yan.pdf", tmp_path / "yan.pptx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.drawString(50, 780, "UST BASLIK quarterly report")
    c.drawString(50, 750, "sales grew by five percent")
    c.save()
    with pikepdf.open(src, allow_overwriting_input=True) as pdf:
        pdf.pages[0].Rotate = aci
        pdf.save(src)

    ptx.pdf_to_pptx(str(src), str(out))
    sunum = Presentation(str(out))
    yazi = " ".join(s.text_frame.text for s in sunum.slides[0].shapes if s.has_text_frame)
    assert "quarterly report" in yazi
    assert sunum.slide_height > sunum.slide_width


@pytest.mark.skipif(not _ocr_hazir(), reason="Tesseract (tur, eng, osd) kurulu değil")
def test_scanned_pdf_to_excel_reads_text_with_ocr(tmp_path):
    """Taranmış (yalnız görüntü) PDF Excel'e 'okunacak metin yok' hatasıyla düşmez; OCR satırları gelir."""
    from PIL import Image, ImageDraw, ImageFont
    from reportlab.lib.utils import ImageReader

    img = Image.new("L", (1654, 2339), 255)
    ciz = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=42)
    for i in range(10):
        ciz.text((150, 200 + i * 90), f"Invoice line {i + 1}: payment received for the annual contract", font=font, fill=0)
    tampon = io.BytesIO()
    img.save(tampon, "PNG")
    tampon.seek(0)
    src, out = tmp_path / "tarama.pdf", tmp_path / "tarama.xlsx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    c.drawImage(ImageReader(tampon), 0, 0, 595, 842)
    c.save()

    engine.pdf_text_to_excel(str(src), str(out), preserve_tables=True)
    ws = openpyxl.load_workbook(out).worksheets[0]
    metin = " ".join(str(r[-1]) for r in ws.iter_rows(min_row=2, values_only=True) if r[-1])
    assert metin.count("payment received") >= 9


@pytest.mark.skipif(not _ocr_hazir(), reason="Tesseract (tur, eng, osd) kurulu değil")
def test_mixed_pdf_to_excel_keeps_table_and_ocrs_scanned_page(tmp_path):
    """Bir sayfa metinli tablo, bir sayfa taranmış: taranmış sayfa sessizce atlanmaz, OCR ile eklenir."""
    from PIL import Image, ImageDraw, ImageFont
    from reportlab.lib.utils import ImageReader

    img = Image.new("L", (1654, 2339), 255)
    ciz = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=42)
    for i in range(8):
        ciz.text((150, 200 + i * 90), f"Scanned receipt line {i + 1}: total amount paid in full", font=font, fill=0)
    tampon = io.BytesIO()
    img.save(tampon, "PNG")
    tampon.seek(0)
    src, out = tmp_path / "karisik.pdf", tmp_path / "karisik.xlsx"
    c = canvas.Canvas(str(src), pagesize=(595, 842))
    for r in range(6):
        for x, t in zip((50, 200, 350), ("Urun", "Adet", "Fiyat") if r == 0 else (f"Kalem{r}", str(r), "10.50")):
            c.drawString(x, 780 - r * 20, t)
    for r in range(7):
        c.line(40, 790 - r * 20, 500, 790 - r * 20)
    for x in (40, 190, 340, 500):
        c.line(x, 790, x, 670)
    c.showPage()
    c.drawImage(ImageReader(tampon), 0, 0, 595, 842)
    c.showPage()
    c.save()

    engine.pdf_text_to_excel(str(src), str(out), preserve_tables=True)
    wb = openpyxl.load_workbook(out)
    tablo = [r for r in wb["Tablo"].iter_rows(values_only=True)]
    assert tablo[0][:3] == ("Urun", "Adet", "Fiyat")
    metin = " ".join(str(r[1]) for r in wb["Metin"].iter_rows(min_row=2, values_only=True) if r[1])
    assert metin.count("total amount paid") >= 7


def test_pdf_to_excel_scanned_page_limit_gives_clear_error(tmp_path, monkeypatch):
    """OCR'a düşecek (metinsiz) sayfa sayısı sınırı aşarsa iş başlamadan anlaşılır hata verilir."""
    monkeypatch.setenv("NB_EXCEL_OCR_MAX_PAGES", "2")
    src = str(tmp_path / "taranmis.pdf")
    c = canvas.Canvas(src)
    for _ in range(3):
        c.rect(10, 10, 100, 100)
        c.showPage()
    c.save()
    with pytest.raises(Exception, match="en fazla 2 taranmış sayfa"):
        engine.pdf_text_to_excel(src, str(tmp_path / "o.xlsx"), preserve_tables=True)


def test_pdf_to_excel_text_pdf_not_limited_by_ocr_cap(tmp_path, monkeypatch):
    """Metinli sayfalar OCR sınırına sayılmaz."""
    monkeypatch.setenv("NB_EXCEL_OCR_MAX_PAGES", "1")
    src = str(tmp_path / "metin.pdf")
    c = canvas.Canvas(src)
    for i in range(3):
        c.drawString(50, 800, f"Sayfa metni {i}")
        c.showPage()
    c.save()
    assert engine.pdf_text_to_excel(src, str(tmp_path / "o.xlsx"), preserve_tables=True)


def test_pdf_to_excel_ocr_runs_once_when_nothing_readable(tmp_path, monkeypatch):
    """Okunamayan taramada OCR tablo yolunda denendiyse satır satır yolda tekrarlanmaz."""
    cagri = []
    monkeypatch.setattr(engine, "ocr_page_text", lambda reader, index, *a, **k: cagri.append(index) or "")
    src = str(tmp_path / "bos.pdf")
    c = canvas.Canvas(src)
    c.rect(10, 10, 100, 100)
    c.save()
    with pytest.raises(Exception, match="okunacak metin yok"):
        engine.pdf_text_to_excel(src, str(tmp_path / "o.xlsx"), preserve_tables=True)
    assert cagri == [0]


def test_pdf_to_excel_plan_page_limit_processes_first_n_pages_and_reports(tmp_path, monkeypatch):
    """Paket sınırı verilince (ocr_max_pages) env sınırı hata vermez: ilk N taranmış sayfa işlenir, bilgi doldurulur."""
    monkeypatch.setenv("NB_EXCEL_OCR_MAX_PAGES", "1")
    src = str(tmp_path / "taranmis.pdf")
    c = canvas.Canvas(src)
    for _ in range(4):
        c.rect(10, 10, 100, 100)
        c.showPage()
    c.save()
    bilgi: dict = {}
    try:
        engine.pdf_text_to_excel(src, str(tmp_path / "o.xlsx"), preserve_tables=True, ocr_max_pages=2, bilgi=bilgi)
    except Exception as exc:  # bos sayfalarda okunacak metin cikmayabilir; onemli olan sinirin uygulanmasi
        assert "en fazla" not in str(exc)
    assert bilgi.get("ocr_sayfa_toplam") == 4
    assert bilgi.get("ocr_sayfa_islenen") == 2
