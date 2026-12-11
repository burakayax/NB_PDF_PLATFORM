"""Ziyaretçi IP'si için TEK yardımcı (hız sınırı, misafir hakkı, günlük kayıtlar)."""

from __future__ import annotations

import ipaddress
import os

from starlette.requests import Request


def _int_env(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, str(default)))
    except ValueError:
        return default


def quota_ip(ip: str) -> str:
    """Günlük hak sayımında kullanılacak adres: IPv6'da /64 bloğu, IPv4'te adresin kendisi.

    Tek bir IPv6 abonesine koca bir /64 verilir; tam adresle saymak her adres değişiminde hakkı yeniden
    doğururdu. IPv4'e eşlenmiş adres (``::ffff:a.b.c.d``) IPv4 sayılır. Çözülemeyen değer aynen döner."""
    try:
        addr = ipaddress.ip_address(ip.split("%", 1)[0])
    except ValueError:
        return ip
    if addr.version == 4:
        return ip
    if addr.ipv4_mapped:
        return str(addr.ipv4_mapped)
    return str(ipaddress.ip_network((int(addr), 64), strict=False))


def client_ip(request: Request) -> str:
    """Ziyaretçinin IP'si — İSTEMCİNİN TAKLİT EDEMEYECEĞİ biçimde.

    ``X-Forwarded-For``'un ilk değeri istemci tarafından yazılabilir (her istekte başka bir değer
    göndererek günlük hak aşılabilir). Güvenilir olan, SAĞDAN sayılan girdidir: her güvenilir ara
    sunucu bağlandığı IP'yi listenin sonuna ekler. ``GUEST_TRUSTED_PROXY_HOPS`` (varsayılan 1) kaç
    güvenilir ara sunucu olduğunu söyler: yalnız Render önünde 1, Cloudflare + Render ise 2.

    ``CF-Connecting-IP`` (Cloudflare'in yazdığı GERÇEK ziyaretçi IP'si): ``GUEST_TRUST_CF_HEADER=1`` ise
    her zaman, ``0`` ise hiçbir zaman; tanımsızsa YALNIZ istek gerçekten Cloudflare'den geçmişse
    (``Cdn-Loop: cloudflare``) kullanılır. Render, servisleri Cloudflare arkasında yayınlar ve Cloudflare
    bu başlığı istemcinin yazdığı değerin ÜSTÜNE kendi değeriyle yazar.

    NEDEN ÖNCELİKLİ: XFF'nin sağ girdisi çoğu zaman Cloudflare'in KENAR sunucusunun adresidir; aynı
    ziyaretçi her istekte farklı kenardan gelebildiği için farklı kişi sayılıp günlük hak yeniden
    doğuyordu (canlıda ölçüldü: aynı ziyaretçide sayaç 1 iken sonra 0 göründü).
    """
    trust = os.getenv("GUEST_TRUST_CF_HEADER", "").strip().lower()
    cf = (request.headers.get("cf-connecting-ip") or "").strip()
    if cf and trust not in ("0", "false", "no"):
        via_cloudflare = "cloudflare" in (request.headers.get("cdn-loop") or "").lower()
        if trust in ("1", "true", "yes") or via_cloudflare:
            return cf
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        parts = [p.strip() for p in fwd.split(",") if p.strip()]
        if parts:
            hops = max(1, _int_env("GUEST_TRUSTED_PROXY_HOPS", 1))
            return parts[max(0, len(parts) - hops)]
    return request.client.host if request.client else "<bilinmiyor>"
