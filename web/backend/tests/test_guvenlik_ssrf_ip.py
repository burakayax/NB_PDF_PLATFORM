"""SSRF (HTML→PDF) ve istemci IP'si taklidi."""

from __future__ import annotations

import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app.api import guest_compress_routes, tool_routes_extra as tre
from app.core import ssrf
from app.core.client_ip import client_ip
from src import pdf_toolkit_extra as ptx


@pytest.mark.parametrize(
    "ip",
    ["127.0.0.1", "10.0.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::", "::1", "::ffff:127.0.0.1",
     "::ffff:a9fe:a9fe", "::ffff:10.0.0.1", "2002:7f00:1::", "64:ff9b::7f00:1", "fe80::1%eth0", "fd00::1",
     "224.0.0.1", "yanlis"],
)
def test_internal_addresses_rejected(ip):
    assert ssrf.is_public_ip(ip) is False


@pytest.mark.parametrize("ip", ["93.184.215.14", "2606:4700:4700::1111", "::ffff:8.8.8.8"])
def test_public_addresses_allowed(ip):
    assert ssrf.is_public_ip(ip) is True


@pytest.mark.parametrize("url", ["http://[::ffff:127.0.0.1]/", "http://[::]/", "http://127.1/", "http://localhost/",
                                 "http://[::ffff:a9fe:a9fe]/latest/", "file:///etc/passwd"])
def test_url_rejected(url):
    with pytest.raises(HTTPException):
        tre._resolve_ssrf_safe(url)
    assert tre._ssrf_safe_request_guard(url) is False


@pytest.fixture()
def ic_sunucu():
    """İç ağ hizmetini temsil eden yerel sunucu; gelen istekleri sayar."""
    gelen: list[str] = []

    class H(BaseHTTPRequestHandler):
        def do_GET(self):
            gelen.append(self.path)
            self.send_response(200)
            self.send_header("Content-Length", "6")
            self.end_headers()
            self.wfile.write(b"GIZLI!")

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}", gelen
    srv.shutdown()
    srv.server_close()


def test_guard_proxy_blocks_internal_target(ic_sunucu):
    url, gelen = ic_sunucu
    with ssrf.GuardProxy() as proxy, httpx.Client(proxy=proxy, trust_env=False) as c:
        assert c.get(url + "/x").status_code == 403
    assert gelen == []


def test_guard_proxy_forwards_to_verified_ip_only(ic_sunucu):
    url, gelen = ic_sunucu
    port = url.rsplit(":", 1)[1]
    # Ad çözümlemesi yalnız vekilde yapılır; bağlantı onun döndürdüğü IP'ye gider.
    with ssrf.GuardProxy(resolver=lambda host: "127.0.0.1") as proxy, httpx.Client(proxy=proxy, trust_env=False) as c:
        assert c.get(f"http://ornek.invalid:{port}/y").text == "GIZLI!"
    assert gelen == ["/y"]


def test_guard_proxy_closed_mode_rejects_everything():
    with ssrf.GuardProxy(allow=False, resolver=lambda h: "93.184.215.14") as proxy:
        host, port = proxy.removeprefix("http://").split(":")
        with socket.create_connection((host, int(port)), timeout=5) as s:
            s.sendall(b"CONNECT example.com:443 HTTP/1.1\r\n\r\n")
            assert s.recv(100).startswith(b"HTTP/1.1 403")


def test_redirect_to_internal_is_rejected(monkeypatch):
    class _Sahte:
        def __init__(self, **kw): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def build_request(self, *a, **kw): return httpx.Request(*a, headers=kw["headers"])
        def send(self, req, **kw):
            return httpx.Response(302, headers={"location": "http://[::ffff:127.0.0.1]/"}, request=req)

    monkeypatch.setattr(httpx, "Client", _Sahte)
    monkeypatch.setattr(ssrf, "resolve_public", lambda h: "93.184.215.14" if h == "ornek.com" else None)
    with pytest.raises(HTTPException):
        tre._fetch_public_page("http://ornek.com/")


def test_raw_html_loads_no_remote_resource(ic_sunucu):
    url, _ = ic_sunucu
    html = (f'<img src="{url}/a"><link rel=stylesheet href="{url}/b"><style>@import "{url}/c";</style>'
            f'<div style="background:url({url}/d)">Merhaba</div><iframe src="{url}/e"></iframe>'
            f'<meta http-equiv="refresh" content="0;url={url}/f"><svg><image xlink:href="{url}/g"/></svg>'
            f'<a href="{url}/h">bag</a><img src="data:image/png;base64,AAAA">')
    temiz = ptx._uzak_kaynaklari_sok(html)
    assert "Merhaba" in temiz and "data:image/png" in temiz
    assert temiz.count(url) == 1 and f'<a href="{url}/h">' in temiz


@pytest.mark.parametrize("ham", [True, False])
def test_chromium_never_reaches_internal_service(ic_sunucu, tmp_path, ham):
    pytest.importorskip("playwright")
    url, gelen = ic_sunucu
    out = str(tmp_path / "o.pdf")
    with ssrf.GuardProxy(allow=not ham) as proxy:
        # İzin filtresi bilerek devre dışı: vekil tek başına iç adresi kapatmalı.
        ok = ptx.render_url_via_browser(
            "" if ham else url + "/ana", out, request_guard=lambda u: True, proxy_server=proxy,
            html=f'<img src="{url}/img"><p>Merhaba</p>' if ham else None, timeout_ms=15000,
        )
    if not ok and ham:
        pytest.skip("Chromium kurulu değil")
    assert gelen == []


def _req(headers: dict[str, str], host: str = "10.0.0.9") -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in headers.items()]
    return Request({"type": "http", "headers": raw, "client": (host, 1)})


def test_forged_xff_does_not_change_identity(monkeypatch):
    monkeypatch.delenv("GUEST_TRUSTED_PROXY_HOPS", raising=False)
    a = client_ip(_req({"X-Forwarded-For": "1.1.1.1, 203.0.113.7"}))
    b = client_ip(_req({"X-Forwarded-For": "2.2.2.2, 203.0.113.7"}))
    assert a == b == "203.0.113.7"
    assert tre._client_ip is client_ip and guest_compress_routes._client_ip is client_ip
