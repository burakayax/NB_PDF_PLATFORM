"""PDF Tablo Büyüt: farklı tablo türlerinde veri kaybı, gizli kopya, seçenekler ve hata durumları."""

from __future__ import annotations

import io

import pikepdf
import pytest
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.pdfgen import canvas

from src.pdf_tablo_buyut import TabloBuyutHatasi, tablo_buyut
from src.pdfcore.pdfium_io import PdfiumReader

SOL = 90.0
SUTUNLAR = (50.0, 90.0, 190.0, 40.0)  # toplam 370 pt
SATIR_H = 12.0


def _tablo(c, ust, satirlar, *, dolgu_baslik=False, yalniz_yatay=False, birlesik=(), sutunlar=SUTUNLAR):
    """ust: sayfanın üstünden uzaklık değil, PDF y'si. Döner: tablonun alt y'si."""
    xs = [SOL]
    for g in sutunlar:
        xs.append(xs[-1] + g)
    y = ust
    c.setLineWidth(0.5)
    c.line(xs[0], y, xs[-1], y)
    for i, satir in enumerate(satirlar):
        if dolgu_baslik and i == 0:
            c.setFillColor(colors.Color(0.85, 0.85, 0.85))
            c.rect(xs[0], y - SATIR_H, xs[-1] - xs[0], SATIR_H, stroke=0, fill=1)
            c.setFillColor(colors.black)
        c.setFont("Helvetica", 5)
        if i in birlesik:
            c.drawString(xs[0] + 3, y - 8, satir[0])
            cizgiler = (xs[0], xs[-1])
        else:
            for x, deger in zip(xs, satir):
                c.drawString(x + 3, y - 8, deger)
            cizgiler = xs
        if not yalniz_yatay:
            for x in cizgiler:
                c.line(x, y, x, y - SATIR_H)
        y -= SATIR_H
        c.line(xs[0], y, xs[-1], y)
    return y


BASLIK = ("NO", "SEHIR", "KURUM ADI", "SAYI")


def _satirlar(bas, adet):
    return [(f"R{i:04d}", f"Sehir{i}", f"Kurum numarasi {i} fakultesi", str(i % 7)) for i in range(bas, bas + adet)]


def _belge(yol, sayfa=3, adet=50, *, tekrar_baslik=False, sayfa_boyutu=A4, not_metni=None,
           tablosuz_son=False, sifre=None, **tablo_ayar):
    c = canvas.Canvas(str(yol), pagesize=sayfa_boyutu, encrypt=sifre)
    h = sayfa_boyutu[1]
    for s in range(sayfa):
        c.setFont("Helvetica-Bold", 7)
        c.drawString(SOL + 100, h - 25, "KONTENJAN LISTESI")
        c.setFont("Helvetica", 6)
        c.drawString(sayfa_boyutu[0] - 60, h - 20, f"Sayfa: {s + 1}/{sayfa}")
        satirlar = _satirlar(s * adet, adet)
        if s == 0 or tekrar_baslik:
            satirlar = [BASLIK] + satirlar
        alt = _tablo(c, h - 45, satirlar, **tablo_ayar)
        if not_metni and s == sayfa - 1:
            c.setFont("Helvetica", 6)
            c.drawString(SOL, alt - 25, not_metni)
        c.showPage()
    if tablosuz_son:
        c.setFont("Helvetica", 11)
        c.drawString(100, h - 100, "EK ACIKLAMA SAYFASI TABLOSUZ")
        c.showPage()
    c.save()


def _metinler(yol) -> list[str]:
    with PdfiumReader(str(yol)) as r:
        return [r.text(i) for i in range(r.page_count)]


def _hepsi(yol) -> str:
    return "\n".join(_metinler(yol))


def _veri_tam(cikti, adet):
    """Her veri satırının kimliği çıktıda TAM BİR KEZ geçer (kayıp yok, gizli kopya yok)."""
    metin = _hepsi(cikti)
    eksik_veya_cift = [i for i in range(adet) if metin.count(f"R{i:04d}") != 1]
    assert eksik_veya_cift == [], eksik_veya_cift[:10]


@pytest.mark.parametrize("yon", ["dikey", "yatay"])
@pytest.mark.parametrize("daralt", [True, False])
def test_dort_secenekte_veri_tam_ve_yazi_buyur(tmp_path, yon, daralt):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src)
    r = tablo_buyut(str(src), str(out), yon=yon, daralt=daralt)
    assert r["satir"] == 150 and r["daraltildi"] is daralt
    assert r["olcek"] > 1.3
    _veri_tam(out, 150)
    with pikepdf.open(out) as p:
        w, h = [float(v) for v in p.pages[0].mediabox][2:]
        assert (w > h) is (yon == "yatay")


def test_daraltma_ve_yatay_olcegi_artirir(tmp_path):
    src = tmp_path / "a.pdf"
    _belge(src)
    o = {(y, d): tablo_buyut(str(src), str(tmp_path / "x.pdf"), yon=y, daralt=d)["olcek"]
         for y in ("dikey", "yatay") for d in (True, False)}
    assert o["dikey", True] > o["dikey", False]
    assert o["yatay", False] > o["dikey", False]
    assert o["yatay", True] > o["yatay", False]


def test_baslik_her_sayfada_ve_eski_numara_yok(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src)
    r = tablo_buyut(str(src), str(out))
    for i, m in enumerate(_metinler(out), 1):
        assert m.count("KONTENJAN LISTESI") == 1
        assert m.count("KURUM ADI") == 1
        assert f"{i} / {r['cikis_sayfa']}" in m
    assert "Sayfa:" not in _hepsi(out)


def test_kaynakta_tekrarlanan_sutun_basligi_ciftlenmez(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, tekrar_baslik=True)
    tablo_buyut(str(src), str(out))
    assert all(m.count("KURUM ADI") == 1 for m in _metinler(out))
    _veri_tam(out, 150)


def test_baslik_tekrari_kapaliyken_yalniz_ilk_sayfada(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src)
    tablo_buyut(str(src), str(out), baslik_tekrar=False)
    assert _hepsi(out).count("KURUM ADI") == 1


def test_tek_sayfalik_belge(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, sayfa=1, adet=10)
    r = tablo_buyut(str(src), str(out))
    assert r["cikis_sayfa"] == 1
    _veri_tam(out, 10)
    assert "KONTENJAN LISTESI" in _hepsi(out)


def test_tablo_altindaki_not_kaybolmaz(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, not_metni="DIPNOT basvurular on gun surer")
    tablo_buyut(str(src), str(out))
    assert _hepsi(out).count("DIPNOT basvurular on gun surer") == 1


def test_tablosuz_sayfa_oldugu_gibi_kalir(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, tablosuz_son=True)
    r = tablo_buyut(str(src), str(out))
    assert r["tablosuz_sayfa"] == 1
    assert "EK ACIKLAMA SAYFASI TABLOSUZ" in _metinler(out)[-1]
    _veri_tam(out, 150)


def test_birlesik_hucre_varsa_sutunlar_daraltilmaz(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    c = canvas.Canvas(str(src), pagesize=A4)
    satirlar = [BASLIK] + _satirlar(0, 20)
    satirlar[8] = ("ARA BASLIK butun sutunlari kaplayan cok uzun bir bolum adi yazisi", "", "", "")
    _tablo(c, A4[1] - 45, satirlar, birlesik=(8,))
    c.save()
    r = tablo_buyut(str(src), str(out), daralt=True)
    assert r["daraltildi"] is False
    assert "ARA BASLIK butun sutunlari kaplayan cok uzun bir bolum adi yazisi" in _hepsi(out)


@pytest.mark.parametrize("ayar", [{"dolgu_baslik": True}, {"yalniz_yatay": True}])
def test_dolgulu_baslik_ve_yalniz_yatay_cizgili_tablo(tmp_path, ayar):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, **ayar)
    tablo_buyut(str(src), str(out))
    _veri_tam(out, 150)


def test_cizilen_goruntu_ayni_kalir_sutun_kaymaz(tmp_path):
    """Daraltılan çıktıda her satırın hücreleri aynı satırda ve soldan sağa aynı sırada durur."""
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, sayfa=1, adet=20)
    tablo_buyut(str(src), str(out))
    with PdfiumReader(str(out)) as r:
        kutu = {k: r.search_rects(0, k)[0] for k in ("R0005", "Sehir5", "Kurum numarasi 5 ")}
    assert kutu["R0005"][0] < kutu["Sehir5"][0] < kutu["Kurum numarasi 5 "][0]
    assert abs(kutu["R0005"][1] - kutu["Sehir5"][1]) < 2


def test_sifreli_dosya(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, sifre="gizli1")
    with pytest.raises(Exception, match="parola"):
        tablo_buyut(str(src), str(out))
    with pytest.raises(Exception, match="hatalı"):
        tablo_buyut(str(src), str(out), sifre="yanlis")
    tablo_buyut(str(src), str(out), sifre="gizli1")
    _veri_tam(out, 150)


def test_yan_dondurulmus_sayfa(tmp_path):
    """İçeriği döndürülmüş saklanıp /Rotate ile düz görünen sayfa."""
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    c = canvas.Canvas(str(src), pagesize=landscape(A4))
    c.translate(A4[1], 0)
    c.rotate(90)
    _tablo(c, A4[1] - 45, [BASLIK] + _satirlar(0, 30))
    c.save()
    with pikepdf.open(src, allow_overwriting_input=True) as p:
        p.pages[0].obj["/Rotate"] = 90
        p.save(src)
    tablo_buyut(str(src), str(out))
    _veri_tam(out, 30)


def test_form_nesnesi_icindeki_tablo(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    c = canvas.Canvas(str(src), pagesize=A4)
    c.beginForm("t")
    _tablo(c, A4[1] - 45, [BASLIK] + _satirlar(0, 40))
    c.endForm()
    c.doForm("t")
    c.save()
    tablo_buyut(str(src), str(out))
    _veri_tam(out, 40)


def test_sayfadan_yuksek_satir_sigdirilir(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    c = canvas.Canvas(str(src), pagesize=A4)
    xs = (150, 200, 350)
    for y in (800, 785, 385):
        c.line(xs[0], y, xs[-1], y)
    for x in xs:
        c.line(x, 800, x, 385)
    c.setFont("Helvetica", 5)
    c.drawString(153, 790, "A")
    c.drawString(153, 770, "UZUNHUCRE")
    c.save()
    r = tablo_buyut(str(src), str(out), yon="yatay")
    assert "UZUNHUCRE" in _hepsi(out) and r["cikis_sayfa"] == 1


def test_tablosuz_belge_anlasilir_hata(tmp_path):
    src = tmp_path / "a.pdf"
    c = canvas.Canvas(str(src), pagesize=A4)
    c.drawString(100, 700, "Duz yazi, tablo yok.")
    c.save()
    with pytest.raises(TabloBuyutHatasi, match="tablo bulunamadı"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_taranmis_belge_anlasilir_hata(tmp_path):
    from PIL import Image
    from reportlab.lib.utils import ImageReader

    src = tmp_path / "a.pdf"
    c = canvas.Canvas(str(src), pagesize=A4)
    b = io.BytesIO()
    Image.new("RGB", (300, 400), (230, 230, 230)).save(b, "PNG")
    b.seek(0)
    c.drawImage(ImageReader(b), 50, 200, 400, 500)
    c.save()
    with pytest.raises(TabloBuyutHatasi, match="taranmış"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_zaten_sayfayi_dolduran_tablo(tmp_path):
    src = tmp_path / "a.pdf"
    c = canvas.Canvas(str(src), pagesize=landscape(A4))
    _tablo(c, 550, [BASLIK] + _satirlar(0, 10), sutunlar=(100, 150, 440, 60))
    c.save()
    with pytest.raises(TabloBuyutHatasi, match="zaten"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"), yon="dikey", daralt=False)


def test_cok_sayfali_belge_siniri(tmp_path):
    src = tmp_path / "a.pdf"
    p = pikepdf.new()
    for _ in range(41):
        p.add_blank_page()
    p.save(src)
    with pytest.raises(TabloBuyutHatasi, match="40"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_form_bombasi_reddedilir(tmp_path):
    """Her biri bir altındakini on kez çizen iç içe formlar: içerik açılmadan reddedilmeli."""
    src = tmp_path / "a.pdf"
    p = pikepdf.new()
    p.add_blank_page(page_size=(595, 842))
    alt = p.make_stream(b"0 0 m 1 1 l S " * 10, Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form,
                        BBox=[0, 0, 10, 10])
    for _ in range(9):
        alt = p.make_stream(b"/A Do " * 10, Type=pikepdf.Name.XObject, Subtype=pikepdf.Name.Form,
                            BBox=[0, 0, 10, 10],
                            Resources=pikepdf.Dictionary(XObject=pikepdf.Dictionary(A=alt)))
    p.pages[0].obj["/Resources"] = pikepdf.Dictionary(XObject=pikepdf.Dictionary(A=alt))
    p.pages[0].obj["/Contents"] = p.make_stream(b"/A Do")
    p.save(src)
    with pytest.raises(TabloBuyutHatasi, match="güvenli"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_asiri_buyuk_sayfa_reddedilir(tmp_path):
    src = tmp_path / "a.pdf"
    p = pikepdf.new()
    p.add_blank_page(page_size=(14000, 14000))
    p.save(src)
    with pytest.raises(TabloBuyutHatasi, match="güvenli"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_sisirilmis_icerik_akisi_reddedilir(tmp_path):
    src = tmp_path / "a.pdf"
    p = pikepdf.new()
    p.add_blank_page(page_size=(595, 842))
    p.pages[0].obj["/Contents"] = p.make_stream(b"q Q " * 5_000_000)
    p.save(src, compress_streams=True)
    with pytest.raises(TabloBuyutHatasi, match="güvenli"):
        tablo_buyut(str(src), str(tmp_path / "b.pdf"))


def test_eylem_ve_baglanti_ciktiya_tasinmaz(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _belge(src, tablosuz_son=True)
    with pikepdf.open(src, allow_overwriting_input=True) as p:
        eylem = pikepdf.Dictionary(S=pikepdf.Name.JavaScript, JS=pikepdf.String("app.alert(1)"))
        p.pages[-1].obj["/AA"] = pikepdf.Dictionary(O=eylem)
        p.Root["/OpenAction"] = eylem
        p.save(src)
    tablo_buyut(str(src), str(out))
    with pikepdf.open(out) as p:
        assert "/OpenAction" not in p.Root
        assert all("/AA" not in s.obj and "/Annots" not in s.obj for s in p.pages)


def _bolumlu(yol, bolum=6, adet=14, donus=()):
    """Her sayfada özgün bir bölüm yazısı ve kendi başlık satırı olan tablo."""
    c = canvas.Canvas(str(yol), pagesize=A4)
    for s in range(bolum):
        c.setFont("Helvetica", 8)
        c.drawString(SOL, A4[1] - 35, f"Bolum {s + 1}")
        _tablo(c, A4[1] - 45, [BASLIK] + _satirlar(s * adet, adet))
        c.showPage()
    c.save()
    if donus:
        with pikepdf.open(yol, allow_overwriting_input=True) as p:
            for i, aci in donus:
                p.pages[i].obj["/Rotate"] = aci
            p.save(yol)


@pytest.mark.parametrize("donus", [(), ((1, 90), (2, 180), (4, 270))])
def test_her_tablonun_basligi_kendi_bolumunde_kalir(tmp_path, donus):
    """Başlıklar silinmez, bölüm yazısının altında durur; yan/ters sayfalar düzelir."""
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    _bolumlu(src, donus=donus)
    r = tablo_buyut(str(src), str(out))
    assert r["tablosuz_sayfa"] == 0 and r["satir"] == 6 * 14
    _veri_tam(out, 6 * 14)
    metin = _hepsi(out)
    assert metin.count("KURUM ADI") >= 6
    parcalar = metin.split("Bolum ")[1:]
    assert len(parcalar) == 6
    for s, parca in enumerate(parcalar):
        assert parca.index("KURUM ADI") < parca.index(f"R{s * 14:04d}")
    with PdfiumReader(str(out)) as o:
        for i in range(o.page_count):
            for k in o.search_rects(i, "KURUM ADI"):
                assert k[2] - k[0] > k[3] - k[1]      # yazı yatay


def test_ikinci_tablo_tasinca_kendi_basligi_tekrarlanir(tmp_path):
    src, out = tmp_path / "a.pdf", tmp_path / "b.pdf"
    ikinci = ("KOD", "ILCE", "ACIKLAMA", "ADET")
    c = canvas.Canvas(str(src), pagesize=A4)
    alt = _tablo(c, A4[1] - 45, [BASLIK] + _satirlar(0, 10))
    c.drawString(SOL, alt - 12, "Ikinci liste")
    _tablo(c, alt - 20, [ikinci] + _satirlar(10, 45))
    c.save()
    r = tablo_buyut(str(src), str(out))
    assert r["cikis_sayfa"] > 1
    sayfalar = _metinler(out)
    assert sayfalar[0].count("KURUM ADI") == 1
    for m in sayfalar[1:]:
        assert "ACIKLAMA" in m and "KURUM ADI" not in m
    _veri_tam(out, 55)
