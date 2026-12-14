"""Hedef boyut kapısı: güvenli varsayılan KAPALI; mesaj yalnız gerçekten ücretsiz/misafire "Başlangıç ve üstü" der."""

import pytest
from fastapi import HTTPException

import app.api.routes as rt


def _call(decision, target=200 * 1024):
    rt._require_target_size_allowed(target, decision)


def test_hedef_yoksa_kapi_devreye_girmez():
    _call({}, target=0)
    _call({"targetSizeAllowed": False}, target=0)


def test_izin_true_ise_gecer():
    _call({"targetSizeAllowed": True, "plan": "STARTER"})


def test_alan_yoksa_kapi_kapali_kalir_ucretsiz_icin_baslangic_mesaji():
    with pytest.raises(HTTPException) as e:
        _call({"allowed": True, "plan": "FREE"})
    assert e.value.status_code == 403
    assert "Başlangıç ve üstü" in e.value.detail


def test_alan_yoksa_ucretli_uyeye_baslangic_mesaji_denmez():
    with pytest.raises(HTTPException) as e:
        _call({"allowed": False, "plan": "PRO"})
    assert e.value.status_code == 503
    assert "Başlangıç ve üstü" not in e.value.detail


def test_alan_none_ya_da_true_olmayan_deger_kapiyi_acmaz():
    for bad in (None, "true", 1, "yes"):
        with pytest.raises(HTTPException):
            _call({"targetSizeAllowed": bad})


def test_false_ve_ucretsiz_ise_baslangic_mesaji():
    with pytest.raises(HTTPException) as e:
        _call({"targetSizeAllowed": False, "plan": "FREE"})
    assert e.value.status_code == 403
    assert "Başlangıç ve üstü" in e.value.detail


def test_false_ve_ucretli_ise_paket_esigi_mesaji():
    # Panelde eşik Plus'a yükseltilmiş, üye Başlangıç'ta: "Başlangıç ve üstü" demek yanlış olurdu.
    with pytest.raises(HTTPException) as e:
        _call({"targetSizeAllowed": False, "plan": "STARTER"})
    assert e.value.status_code == 403
    assert "Başlangıç ve üstü" not in e.value.detail
    assert "daha üst" in e.value.detail
