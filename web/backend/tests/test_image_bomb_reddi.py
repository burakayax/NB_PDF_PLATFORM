"""Sıkıştırma bombası: küçük dosya, açılınca onlarca GB'lık görsel. Sunucu belleğini tüketmeden ÖNCE reddedilir."""
import pikepdf
import pytest
from fastapi import HTTPException
from pikepdf import Dictionary, Name

from app.core.pdf_security import IMAGE_BOMB_TR, MAX_IMAGE_DECODED_BYTES, check_image_bombs, validate_pdf_before_processing


def _pdf_with_image(path, w, h, *, cs=Name.DeviceGray, bpc=8, mask=False, data=b"\x00" * 64):
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(500, 500))
    img = pdf.make_stream(data)
    img.Type = Name.XObject
    img.Subtype = Name.Image
    img.Width = w
    img.Height = h
    img.BitsPerComponent = bpc
    if mask:
        img.ImageMask = True
    else:
        img.ColorSpace = cs
    pg = pdf.pages[0]
    pg.Resources = Dictionary(XObject=Dictionary(Im0=img))
    pg.Contents = pdf.make_stream(b"q 500 0 0 500 0 0 cm /Im0 Do Q")
    pdf.save(path)
    pdf.close()


def test_devasa_gorsel_reddedilir(tmp_path):
    p = tmp_path / "bomba.pdf"
    _pdf_with_image(p, 60000, 60000)  # 3,6 GB açılmış, dosya birkaç KB
    assert p.stat().st_size < 5000
    with pytest.raises(HTTPException) as e:
        validate_pdf_before_processing(p)
    assert e.value.status_code == 400
    assert e.value.detail == IMAGE_BOMB_TR.format(w=60000, h=60000)


def test_renkli_orta_boy_gorsel_sinira_gore_karar_verilir(tmp_path):
    # 12000×12000 RGB = 432 MB > sınır → reddedilir; 9000×9000 RGB = 243 MB → geçer.
    assert 12000 * 12000 * 3 > MAX_IMAGE_DECODED_BYTES > 9000 * 9000 * 3
    kotu, iyi = tmp_path / "kotu.pdf", tmp_path / "iyi.pdf"
    _pdf_with_image(kotu, 12000, 12000, cs=Name.DeviceRGB)
    _pdf_with_image(iyi, 9000, 9000, cs=Name.DeviceRGB)
    with pytest.raises(HTTPException):
        check_image_bombs(kotu)
    check_image_bombs(iyi)


def test_normal_belgeler_etkilenmez(tmp_path):
    p = tmp_path / "foto.pdf"
    _pdf_with_image(p, 4000, 3000, cs=Name.DeviceRGB)  # tipik 12 MP fotoğraf
    validate_pdf_before_processing(p)
    q = tmp_path / "bos.pdf"
    with pikepdf.new() as pdf:
        pdf.add_blank_page()
        pdf.save(q)
    validate_pdf_before_processing(q)


def test_maske_ve_cmyk_dogru_hesaplanir(tmp_path):
    maske = tmp_path / "maske.pdf"
    _pdf_with_image(maske, 50000, 50000, bpc=1, mask=True)  # 312 MB → geçer (1 bit)
    check_image_bombs(maske)
    cmyk = tmp_path / "cmyk.pdf"
    _pdf_with_image(cmyk, 11000, 11000, cs=Name.DeviceCMYK)  # 484 MB → sınırı aşar
    with pytest.raises(HTTPException):
        check_image_bombs(cmyk)


def test_parolali_dosya_atlanir_hata_vermez(tmp_path):
    p = tmp_path / "parolali.pdf"
    with pikepdf.new() as pdf:
        pdf.add_blank_page()
        pdf.save(p, encryption=pikepdf.Encryption(user="1234", owner="sahip"))
    check_image_bombs(p)
