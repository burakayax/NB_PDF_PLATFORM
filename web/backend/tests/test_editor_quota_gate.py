"""PDF Düzenle — hakkı kalmayana analiz yapılmaz; hak durumu hak düşmeden sorulur."""

import io

from fastapi import HTTPException
from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas

from app.api import tool_routes_extra as tr
from app.main import app

client = TestClient(app)


def _pdf() -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    c.drawString(72, 720, "Merhaba")
    c.save()
    return buf.getvalue()


def _analyze():
    return client.post("/api/pdf-analyze", files={"file": ("a.pdf", _pdf(), "application/pdf")})


def _fake_quota(monkeypatch, allowed: bool, calls: list):
    async def fake(key, *, peek=False, plan=None):
        calls.append(peek)
        return {"allowed": allowed, "used": 0 if allowed else 1, "limit": 1, "resetAt": None}

    monkeypatch.setattr(tr, "consume_editor_download", fake)


def test_exhausted_quota_blocks_analyze(monkeypatch):
    calls: list = []
    _fake_quota(monkeypatch, False, calls)
    r = _analyze()
    assert r.status_code == 429
    assert r.json()["error"] == "daily_limit"
    q = client.get("/api/edit-text/quota").json()
    assert q["allowed"] is False and q["unlimited"] is False and q["guest"] is True
    assert calls and all(calls)  # yalnız okuma: hak düşmedi


def test_available_quota_allows_analyze_without_consuming(monkeypatch):
    calls: list = []
    _fake_quota(monkeypatch, True, calls)
    r = _analyze()
    assert r.status_code == 200, r.text
    assert r.json()["pages"]
    assert calls and all(calls)


def test_unlimited_plan_skips_quota(monkeypatch):
    calls: list = []
    _fake_quota(monkeypatch, False, calls)

    async def pro(token):
        return {"role": "USER", "plan": "PRO", "user_id": "u1"}

    monkeypatch.setattr(tr, "saas_user_identity", pro)
    headers = {"Authorization": "Bearer x"}
    assert client.get("/api/edit-text/quota", headers=headers).json() == {"unlimited": True, "allowed": True}
    r = client.post("/api/pdf-analyze", files={"file": ("a.pdf", _pdf(), "application/pdf")}, headers=headers)
    assert r.status_code == 200, r.text
    assert not calls


def test_identity_service_down_is_not_treated_as_guest(monkeypatch):
    """Kimlik servisi yanıt vermezse üye misafir sayılıp 'hakkın bitti' denmez."""
    calls: list = []
    _fake_quota(monkeypatch, False, calls)

    async def down(token):
        raise HTTPException(status_code=502, detail="x")

    monkeypatch.setattr(tr, "saas_user_identity", down)
    r = client.get("/api/edit-text/quota", headers={"Authorization": "Bearer x"})
    assert r.status_code == 503
    assert not calls


def test_invalid_token_is_guest(monkeypatch):
    calls: list = []
    _fake_quota(monkeypatch, True, calls)

    async def invalid(token):
        raise HTTPException(status_code=401, detail="x")

    monkeypatch.setattr(tr, "saas_user_identity", invalid)
    q = client.get("/api/edit-text/quota", headers={"Authorization": "Bearer x"}).json()
    assert q["guest"] is True
