"""Excel → PDF: sayı yazımı kullanıcının bölge ayarıyla (dosya değiştirilmeden)."""

import re

import pytest

from src.office_locale import DEFAULT_LOCALE, SUPPORTED_LOCALES, locale_from_accept_language, write_profile


@pytest.mark.parametrize(
    ("header", "beklenen"),
    [
        ("tr-TR,tr;q=0.9,en-US;q=0.8", "tr-TR"),
        ("tr", "tr-TR"),
        ("en-US,en;q=0.9", "en-US"),
        ("en-GB,en;q=0.9", "en-GB"),
        ("en-TR,en;q=0.9", "en-US"),
        ("de", "de-DE"),
        ("fr;q=0.5, tr-TR;q=0.9", "tr-TR"),
        ("xx-YY, de-CH;q=0.4", "de-CH"),
        (None, "tr-TR"),
        ("", "tr-TR"),
        ("*", "tr-TR"),
        ("en;q=abc", "tr-TR"),
    ],
)
def test_tarayici_basligindan_ayar(header, beklenen):
    assert locale_from_accept_language(header) == beklenen


def test_baslik_ayar_dosyasina_ham_yazilmaz(tmp_path):
    kotu = "tr</value></prop></item><item>"
    assert locale_from_accept_language(kotu) == DEFAULT_LOCALE
    write_profile(str(tmp_path), kotu)
    metin = (tmp_path / "user" / "registrymodifications.xcu").read_text(encoding="utf-8")
    assert re.findall(r'ooSetupSystemLocale"[^>]*><value>(.*?)</value>', metin) == [DEFAULT_LOCALE]
    assert "<item><value>" not in metin and metin.count("ooSetupSystemLocale") == 1


def test_her_profilde_makro_ve_dis_baglanti_kapali(tmp_path):
    """Word/PowerPoint'te bölge ayarı yazılmaz ama güvenlik ayarları her zaman yazılır."""
    write_profile(str(tmp_path))
    metin = (tmp_path / "user" / "registrymodifications.xcu").read_text(encoding="utf-8")
    assert "ooSetupSystemLocale" not in metin
    for ad in ("DisableMacrosExecution", "BlockUntrustedRefererLinks"):
        assert re.search(rf'"{ad}"[^>]*><value>true</value>', metin)


def test_donen_her_ayar_izin_listesinde():
    for dil in ("tr", "en", "de", "fr", "es", "it", "pt", "ar", "zh", "bilinmeyen"):
        assert locale_from_accept_language(dil) in SUPPORTED_LOCALES


def test_yalniz_excel_bolge_ayari_alir(monkeypatch, tmp_path):
    """Word/PowerPoint profiline dokunulmaz; Excel'de verilen ayar dönüştürücüye gider."""
    from src import pdf_engine

    gorulen = []
    monkeypatch.setattr(pdf_engine.sys, "platform", "linux")
    monkeypatch.setattr(
        pdf_engine, "_libreoffice_convert_to_pdf",
        lambda src, dst, number_locale=None: (gorulen.append(number_locale), open(dst, "wb").write(b"%PDF-1.4"))[1] > 0,
    )
    kaynak = tmp_path / "a.xlsx"
    kaynak.write_bytes(b"x")
    pdf_engine.excel_to_pdf(str(kaynak), str(tmp_path / "a.pdf"), number_locale="de-DE")
    assert gorulen == ["de-DE"]
