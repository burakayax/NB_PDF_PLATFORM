"""Çıktı dosya adı: yön değiştiren/görünmez karakterler ve yol parçaları atılır."""
from app.core.operations import format_derived_filename, get_safe_stem


def test_rtl_ve_gizli_karakterler_atilir():
    assert "\u202e" not in get_safe_stem("\u202egnp.fdp.pdf")
    assert get_safe_stem("a\u200bb\u2066c.pdf") == "abc"
    assert get_safe_stem("x\x00y\x1fz.pdf") == "xyz"


def test_yol_parcalari_ve_nokta_ad():
    for ad in ["../../evil.pdf", "..\\..\\evil.pdf", "/etc/passwd.pdf", "C:\\Windows\\win.ini.pdf"]:
        s = get_safe_stem(ad)
        assert "/" not in s and "\\" not in s and ":" not in s and ".." not in s
    assert get_safe_stem("...pdf") != ""
    assert get_safe_stem("   ") == "dosya"
    assert get_safe_stem("") == "dosya"


def test_uzun_ad_kisaltilir_ve_cikti_adi_gecerli():
    assert len(get_safe_stem("x" * 400 + ".pdf")) <= 120
    assert format_derived_filename("\u202egnp.fdp.pdf", "metin", "txt") == "gnp.fdp(metin).txt"
    assert get_safe_stem("Özgeçmiş ğüşiöç.pdf") == "Özgeçmiş ğüşiöç"
