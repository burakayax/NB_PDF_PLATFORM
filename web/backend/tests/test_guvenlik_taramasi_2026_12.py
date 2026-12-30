"""Güvenlik taraması (Aralık 2026): bozuk dosyayla kilitleme, sınırsız indirme, kayıtlarda kişisel veri."""

import io
import logging
import threading

import httpx
import pikepdf
import pytest
from fastapi import HTTPException

from app.api import tool_routes_extra as tre
from app.core import jobs, ssrf


def _kendine_donen_pdf(yol) -> str:
    """Sayfa ağacının kökü kendi kendisinin üst düğümü; /Rotate ve /Resources hiçbir yerde yok."""
    pdf = pikepdf.new()
    pdf.add_blank_page(page_size=(300, 400))
    pdf.Root.Pages["/Parent"] = pdf.Root.Pages
    for anahtar in ("/Rotate", "/Resources"):
        if anahtar in pdf.pages[0].obj:
            del pdf.pages[0].obj[anahtar]
    pdf.save(yol)
    return str(yol)


def _bitmeli(is_):
    t = threading.Thread(target=is_, daemon=True)
    t.start()
    t.join(20)
    assert not t.is_alive(), "sonsuz döngü"


def test_kendine_donen_sayfa_agaci_kilitlemez(tmp_path):
    from app.core import redact_hidden
    from src.pdf_yatay_duzen import _donus
    from src.pdfcore import grayscale

    yol = _kendine_donen_pdf(tmp_path / "a.pdf")
    with pikepdf.open(yol) as pdf:
        _bitmeli(lambda: _donus(pdf.pages[0]))
        _bitmeli(lambda: redact_hidden.prune_unused_xobjects(pdf))
    from src import pdf_toolkit_extra as ptx

    _bitmeli(lambda: ptx.grayscale_pdf(yol, str(tmp_path / "b.pdf")))
    assert grayscale


@pytest.fixture
def sahte_site(monkeypatch):
    def kur(govde):
        gercek = httpx.Client
        tasima = httpx.MockTransport(lambda req: httpx.Response(200, headers={"content-type": "text/html; charset=iso-8859-9"}, content=govde()))
        monkeypatch.setattr(httpx, "Client", lambda **kw: gercek(transport=tasima))
        monkeypatch.setattr(ssrf, "resolve_public", lambda h: "93.184.215.14")
    return kur


def test_url_indirme_boyut_siniri(sahte_site):
    okunan = []

    def sonsuz():
        while True:
            okunan.append(1)
            yield b"x" * (1024 * 1024)

    sahte_site(sonsuz)
    with pytest.raises(HTTPException) as e:
        tre._fetch_public_page("http://ornek.com/")
    assert e.value.status_code == 400 and len(okunan) < 20


def test_url_indirme_karakter_kumesi_korunur(sahte_site):
    sahte_site(lambda: iter(["<p>ışık şöyle</p>".encode("iso-8859-9")]))
    assert tre._fetch_public_page("http://ornek.com/") == ("<p>ışık şöyle</p>", "http://ornek.com/")


def test_indirilmeyen_birlestirme_silinir(tmp_path, monkeypatch):
    silinen = []
    monkeypatch.setattr(jobs, "cleanup_path", silinen.append)
    simdi = jobs._now()
    monkeypatch.setattr(jobs, "_jobs", {
        "eski": {"finished_at": simdi - 4000, "last_seen": simdi - 3900, "workdir": "eski"},
        "yeni": {"finished_at": simdi - 10, "last_seen": simdi, "workdir": "yeni"},
        "bakilan": {"finished_at": simdi - 4000, "last_seen": simdi - 5, "workdir": "bakilan"},
        "suren": {"finished_at": None, "last_seen": simdi - 9000, "workdir": "suren"},
    })
    assert jobs.sweep_finished_jobs(1800) == 1
    assert silinen == ["eski"] and set(jobs._jobs) == {"yeni", "bakilan", "suren"}


def test_fatura_hatasinda_kimlik_no_kayda_yazilmaz(monkeypatch, caplog):
    from app.billing import webhook_handler as wh

    monkeypatch.setattr(wh, "_process", lambda *a: 1 / 0)
    with caplog.at_level(logging.DEBUG):
        wh.handle_iyzico_webhook({"paymentId": "p1", "buyer": {"identityNumber": "12345678901"}}, {})
    assert "p1" in caplog.text and "12345678901" not in caplog.text
