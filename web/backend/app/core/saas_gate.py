"""Thin HTTP bridge from the Python tool workers to the Node SaaS API.

Every gate decision now flows through the Node-side entitlement engine
(`web/api/src/modules/subscription/entitlement.engine.ts`) via the HTTP
endpoints ``POST /api/entitlement/check`` and ``POST /api/entitlement/consume``.
The engine is the single source of truth for tool-execution rights; Python
only relays the caller's Bearer token and the ``toolId`` being invoked.

This module intentionally DOES NOT:
  - speak to any payment provider (Stripe / iyzico),
  - maintain its own credit / balance state,
  - enforce any daily usage limit,
  - compute processing tiers or friction banners.

The legacy ``saas_assert_feature`` / ``saas_record_usage`` helpers have been
removed together with the daily-limit system they fed.
"""

from __future__ import annotations

import asyncio
import logging
import os
import warnings
from typing import Any

import httpx
from fastapi import HTTPException

from app.core import mem_gate

logger = logging.getLogger(__name__)

# Node SaaS API (Express :4000). Açık zaman aşımı + bağlantı süresi — Windows’ta sonsuz beklemeyi önler.
_SAAS_HTTP_TIMEOUT = httpx.Timeout(30.0, connect=5.0, read=25.0)
_SAAS_QUICK_GET_TIMEOUT = httpx.Timeout(15.0, connect=3.0, read=10.0)


def _is_production_like_environment() -> bool:
    """Hosted / prod — ``saas_session_ok`` bypass must NEVER run (SaaS revenue / auth)."""
    vercel = os.getenv("VERCEL", "").strip().lower()
    if vercel in ("1", "true", "yes"):
        return True
    env = (os.getenv("ENV") or os.getenv("ENVIRONMENT") or "").strip().lower()
    if env == "production":
        return True
    node_env = os.getenv("NODE_ENV", "").strip().lower()
    if node_env == "production":
        return True
    railway = os.getenv("RAILWAY_ENVIRONMENT", "").strip().lower()
    if railway == "production":
        return True
    return False


def _saas_session_ok_dev_bypass_enabled() -> bool:
    """Yerel geliştirme: Node'a GET /api/subscription/status gitmeden inspect devam eder.

    Üretimde (Vercel vb.) veya ``NB_PDF_FORCE_SAAS_SESSION`` ile asla aktif olmaz.
    """
    if os.getenv("NB_PDF_ALLOW_DEV_BYPASS", "").strip().lower() not in ("1", "true"):
        return False  # bypass devre dışı — production'da bu var'ı asla set etme
    if _is_production_like_environment():
        return False
    force = os.getenv("NB_PDF_FORCE_SAAS_SESSION", "").strip().lower()
    if force in ("1", "true", "yes"):
        return False
    env = (os.getenv("ENV") or os.getenv("ENVIRONMENT") or "").strip().lower()
    if env == "development":
        return True
    debug = os.getenv("DEBUG", "").strip().lower()
    if debug in ("1", "true", "yes"):
        return True
    explicit = os.getenv("NB_PDF_DEV_BYPASS_SAAS_SESSION", "").strip().lower()
    if explicit in ("1", "true", "yes"):
        return True
    return False


if os.getenv("NB_PDF_ALLOW_DEV_BYPASS", "").strip().lower() in ("1", "true"):
    warnings.warn(
        "NB_PDF_ALLOW_DEV_BYPASS is enabled — saas gate bypass is active. Never use in production.",
        stacklevel=1,
    )


def saas_api_base() -> str:
    return os.getenv("NB_SAAS_API_BASE", "http://127.0.0.1:4000").rstrip("/")


def _coerce_httpx_timeout(timeout: httpx.Timeout | float) -> httpx.Timeout:
    if isinstance(timeout, httpx.Timeout):
        return timeout
    return httpx.Timeout(timeout)


async def _httpx_post_json_with_retry(
    url: str,
    *,
    headers: dict[str, str],
    json_body: dict[str, Any] | None,
    timeout: httpx.Timeout | float | None = None,
    attempts: int = 3,
) -> httpx.Response:
    """Retry on transport failure or 5xx from the Node worker.

    ``attempts=1`` for non-idempotent endpoints (e.g. ``entitlement/consume``) so a
    retried POST cannot double-charge credits if the first request committed but the
    response was dropped.
    """
    effective_timeout = _coerce_httpx_timeout(timeout if timeout is not None else _SAAS_HTTP_TIMEOUT)
    last_err: Exception | None = None
    for i in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=effective_timeout) as client:
                r = await client.post(url, headers=headers, json=json_body)
            if r.status_code >= 500 and i < attempts - 1:
                await asyncio.sleep(0.35 * (i + 1))
                continue
            return r
        except (
            httpx.ConnectError,
            httpx.TimeoutException,
            httpx.WriteTimeout,
            httpx.RemoteProtocolError,
        ) as exc:
            last_err = exc
            if i < attempts - 1:
                await asyncio.sleep(0.35 * (i + 1))
    if last_err:
        raise last_err
    raise HTTPException(status_code=502, detail="SaaS isteği tekrar denemelerine rağmen başarısız.")


def _user_headers(token: str) -> dict[str, str]:
    """Kullanıcı token'ı ile Node'a giden çağrılar için standart başlıklar.

    ``X-Internal-Secret`` EKLENİR: bu çağrılar tarayıcıdan değil PDF API
    sürecinden çıkar, dolayısıyla Node'un gördüğü IP tüm kullanıcılar için
    AYNIDIR (Render çıkış adresi). IP başına dakikalık limit bu yüzden tek bir
    kullanıcıyı değil tüm trafiği ortak sayaca koyuyor ve eşik aşılınca
    kötüye-kullanım bloğu giriş yapmış HERKESİ kilitliyordu
    (Sentry: "Abonelik durumu alınamadı: Çok fazla istek").

    Sır ayarlı değilse başlık eklenmez → Node tarafında bypass da olmaz
    (fail-closed). Kullanıcı bazlı kota/entitlement kontrolleri bu başlıktan
    ETKİLENMEZ; yalnızca yanlış boyutta uygulanan IP sayacı devre dışı kalır.
    """
    headers = {"Authorization": f"Bearer {token}"}
    secret = internal_service_secret()
    if secret:
        headers["X-Internal-Secret"] = secret
    return headers


def _detail_from_response(r: httpx.Response) -> str:
    try:
        data = r.json()
        if isinstance(data, dict) and data.get("message"):
            return str(data["message"])
    except Exception:
        pass
    text = (r.text or "").strip()
    return text or getattr(r, "reason_phrase", None) or "SaaS isteği başarısız."


async def _redact_decision(token: str, doc_sha256: str, *, consume: bool) -> None:
    """Gizleme iznini Node verir. Doğrulanamazsa işlem YAPILMAZ / dosya VERİLMEZ (kapalı kalır)."""
    url = f"{saas_api_base()}/api/ai/redact-access"
    busy = "Üyelik şu an doğrulanamadı. Lütfen biraz sonra tekrar deneyin."
    try:
        async with httpx.AsyncClient(timeout=_SAAS_QUICK_GET_TIMEOUT) as client:
            if consume:
                r = await client.post(url, headers=_user_headers(token), json={"doc": doc_sha256})
            else:
                r = await client.get(url, headers=_user_headers(token), params={"doc": doc_sha256})
    except httpx.HTTPError as exc:
        logger.warning("redact access check unreachable: %s", exc)
        raise HTTPException(status_code=503, detail=busy)
    if r.status_code == 200:
        return
    if r.status_code == 401:
        raise HTTPException(status_code=401, detail="Oturumunuz sona ermiş. Lütfen tekrar giriş yapın.")
    if r.status_code == 403:
        raise HTTPException(status_code=403, detail=_detail_from_response(r))
    logger.warning("redact access check failed: status=%s", r.status_code)
    raise HTTPException(status_code=503, detail=busy)


async def require_redact_access(token: str, doc_sha256: str) -> None:
    """İşlemden ÖNCE: kalan hak ya da bu belgenin dahil gizlemesi var mı? Hiçbir şey harcamaz."""
    await _redact_decision(token, doc_sha256, consume=False)


async def consume_redact_access(token: str, doc_sha256: str) -> None:
    """Dosya hazır, teslimden ÖNCE: varsa belgenin dahil gizlemesi burada harcanır."""
    await _redact_decision(token, doc_sha256, consume=True)


# ---------------------------------------------------------------------------
# Session / identity helpers (unchanged)
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# Yerel oturum çözümleme (Node'a gitmeden)
# ---------------------------------------------------------------------------
#
# Oturum jetonu Node tarafında paylaşılan bir sır ile imzalanır; aynı sır bu
# serviste de tanımlıysa jetonu BURADA doğrulayabiliriz. Böylece her PDF isteği
# için Node'a HTTP çağrısı yapmak gerekmez.
#
# NEDEN ÖNEMLİ: Bu çağrılar tek bir çıkış adresinden gittiği için Node'un
# istek sayacı tüm kullanıcıları ortak bir tavana koyuyordu ve eşik aşılınca
# giriş yapmış herkes kilitleniyordu. Ayrıca Node yavaşladığında PDF servisinin
# tamamı yavaşlıyordu.
#
# SADECE değişmeyen bilgiler yerel çözülür: jetonun geçerliliği ve kullanıcı
# kimliği. Plan/rol gibi sonradan değişebilen bilgiler HÂLÂ Node'dan okunur —
# aksi halde plan yükseltmesi jeton yenilenene kadar görünmezdi.


def _local_jwt_secret() -> str:
    return os.getenv("JWT_ACCESS_SECRET", "").strip()


def _user_id_from_local_token(token: str) -> str | None:
    """Jetonu yerel doğrulayıp kullanıcı kimliğini döndürür.

    Sır tanımlı değilse veya jeton çözülemezse ``None`` döner → çağıran Node'a
    sorar (davranış değişmez, yalnızca hızlanma kaybedilir).
    """
    secret = _local_jwt_secret()
    if not secret:
        return None
    try:
        from app.auth.jwt_utils import decode_access_token

        return decode_access_token(token, secret).sub
    except ValueError:
        # Jeton gerçekten geçersiz/süresi dolmuş → Node da 401 verecek.
        raise HTTPException(status_code=401, detail="Oturum süresi doldu. Lütfen tekrar giriş yapın.")
    except Exception:
        logger.warning("local token decode failed unexpectedly", exc_info=True)
        return None


async def saas_session_ok(token: str) -> None:
    """Validate the bearer token against Node's subscription status endpoint.

    Used by read-only preview-ish paths (e.g. ``inspect-pdf``) that want to
    reject expired / invalid tokens without triggering an entitlement check.

    Development only (see ``_saas_session_ok_dev_bypass_enabled``): the HTTP
    call may be skipped so local PDF inspect is not blocked when Node is slow.
    Production / Vercel: never skipped — subscription check always runs.
    """
    if _saas_session_ok_dev_bypass_enabled():
        logger.debug(
            "saas_session_ok: development bypass (Node GET /api/subscription/status skipped)",
        )
        return

    # Jeton yerel doğrulanabiliyorsa Node'a gitmeye gerek yok: bu uç yalnızca
    # "oturum geçerli mi" sorusunu yanıtlıyor.
    if _user_id_from_local_token(token) is not None:
        return

    base = saas_api_base()
    url = f"{base}/api/subscription/status"
    try:
        async with httpx.AsyncClient(timeout=_SAAS_QUICK_GET_TIMEOUT) as client:
            r = await client.get(
                url,
                headers=_user_headers(token),
            )
    except httpx.TimeoutException as exc:
        logger.warning("saas_session_ok timeout url=%s err=%s", url, exc)
        raise HTTPException(
            status_code=502,
            detail=(
                "Kimlik API zaman aşımı (Node :4000). Proje kökünde `npm run dev` ile `[api]` sürecinin "
                "çalıştığını veya `NB_SAAS_API_BASE` adresini doğrulayın."
            ),
        ) from exc
    except httpx.ConnectError as exc:
        logger.warning("saas_session_ok connect_error url=%s err=%s", url, exc)
        raise HTTPException(
            status_code=502,
            detail=(
                "Kimlik API’ye bağlanılamadı (Node :4000). Güvenlik duvarı / `NB_SAAS_API_BASE` "
                "değerini kontrol edin."
            ),
        ) from exc

    if r.status_code == 200:
        return
    if r.status_code == 401:
        raise HTTPException(status_code=401, detail=_detail_from_response(r))
    raise HTTPException(
        status_code=502,
        detail=f"Abonelik durumu alınamadı: {_detail_from_response(r)}",
    )


async def saas_user_identity(token: str) -> dict[str, Any]:
    """PDF editör günlük limiti için kimlik+plan çözer (yan etkisiz).

    ``GET /api/auth/me`` sarmalar. Dönüş: ``{"user_id", "plan", "role"}``. Geçersiz/eksik
    token'da ``HTTPException(401)`` fırlatır → çağıran misafir muamelesi yapabilir."""
    base = saas_api_base()
    url = f"{base}/api/auth/me"
    try:
        async with httpx.AsyncClient(timeout=_SAAS_QUICK_GET_TIMEOUT) as client:
            r = await client.get(url, headers=_user_headers(token))
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail="Kimlik API'ye ulaşılamadı.") from exc
    if r.status_code == 401:
        raise HTTPException(status_code=401, detail=_detail_from_response(r))
    if r.status_code != 200:
        raise HTTPException(status_code=502, detail="Kullanıcı bilgisi alınamadı.")
    try:
        data = r.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Kullanıcı yanıtı okunamadı.") from exc
    user = data.get("user") if isinstance(data, dict) else None
    if not isinstance(user, dict) or not user.get("id"):
        raise HTTPException(status_code=502, detail="Kullanıcı kimliği bulunamadı.")
    demo_editor = user.get("demoEditor")
    return {
        "user_id": str(user.get("id")),
        "plan": str(user.get("plan") or "FREE").upper(),
        "role": str(user.get("role") or "USER").upper(),
        # Yalnız demo hesaplarında dolu: PDF Düzenle iznini paket değil demo ayarı belirler.
        "demo_editor": demo_editor if isinstance(demo_editor, dict) else None,
    }


async def saas_current_user_id(token: str) -> str:
    """Resolve the caller's user id without side effects.

    Wraps ``GET /api/auth/me``. Used by result-store preview/download routes
    to enforce ownership BEFORE any credit-bearing call, so foreign callers
    never decrement another user's credit balance.
    """
    local_id = _user_id_from_local_token(token)
    if local_id:
        return local_id

    base = saas_api_base()
    url = f"{base}/api/auth/me"
    try:
        async with httpx.AsyncClient(timeout=_SAAS_QUICK_GET_TIMEOUT) as client:
            r = await client.get(
                url,
                headers=_user_headers(token),
            )
    except httpx.TimeoutException as exc:
        logger.warning("saas_current_user_id timeout url=%s err=%s", url, exc)
        raise HTTPException(
            status_code=502,
            detail="Kimlik API zaman aşımı (`/api/auth/me`). Node sürecinin ayakta olduğunu doğrulayın.",
        ) from exc
    except httpx.ConnectError as exc:
        logger.warning("saas_current_user_id connect_error url=%s err=%s", url, exc)
        raise HTTPException(
            status_code=502,
            detail="Kimlik API’ye bağlanılamadı (`/api/auth/me`).",
        ) from exc

    if r.status_code == 401:
        raise HTTPException(status_code=401, detail=_detail_from_response(r))
    if r.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Kullanıcı bilgisi alınamadı: {_detail_from_response(r)}",
        )
    try:
        data = r.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Kullanıcı yanıtı okunamadı.") from exc
    user = data.get("user") if isinstance(data, dict) else None
    user_id = user.get("id") if isinstance(user, dict) else None
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(status_code=502, detail="Kullanıcı kimliği bulunamadı.")
    return user_id


# ---------------------------------------------------------------------------
# Entitlement engine bridge
# ---------------------------------------------------------------------------
#
# Wire-level shape of a check response (see CanExecuteResult on the Node side):
#   {
#     "allowed": true | false,
#     "reason": "credit_available" | "active_subscription" | "admin_bypass"
#               | "insufficient_credits" | "tool_not_registered" | "user_not_found",
#     "cost": number,
#     "creditsBefore": number,
#     "creditsAfter": number,
#   }
#
# Wire-level shape of a consume response (see ConsumeResult):
#   {
#     "status": "ok" | "denied",
#     "reason": "credit_available" | "active_subscription" | "admin_bypass"
#               | "insufficient_credits" | "tool_not_registered" | "user_not_found"
#               | "race_lost",
#     "transactionId": string | null,
#     "cost": number,
#     "creditsBefore": number,
#     "creditsAfter": number,
#   }
#
# Neither helper maps denial to an HTTPException. The caller holds the policy
# on whether to reject (pre-run 402) or log-and-continue (post-run race).


def _validate_decision(data: Any) -> dict[str, Any]:
    """Minimal shape check; lets malformed Node responses become 502s."""
    if not isinstance(data, dict) or "allowed" not in data or "reason" not in data:
        raise HTTPException(status_code=502, detail="Entitlement response malformed.")
    return data


def _validate_consume(data: Any) -> dict[str, Any]:
    if (
        not isinstance(data, dict)
        or "status" not in data
        or "reason" not in data
    ):
        raise HTTPException(status_code=502, detail="Entitlement consume response malformed.")
    return data


PLAN_LOCKED_REASON = "tool_not_allowed_on_plan"


class PlanLockedError(HTTPException):
    """Aracın planda kilitli olduğu (``tool_not_allowed_on_plan``) kararı; HTTP 403'e çevrilir.

    HTTPException alt sınıfıdır: rota içindeki ``except HTTPException: raise`` kalıpları onu
    genel hataya (500) çevirmeden yukarı taşır. Gövdeyi main.py'deki özel işleyici üretir."""

    def __init__(self, tool_id: str, decision: dict[str, Any]):
        super().__init__(status_code=403, detail=PLAN_LOCKED_REASON)
        self.tool_id = tool_id
        self.decision = decision


def plan_locked_payload(exc: PlanLockedError) -> dict[str, Any]:
    """403 gövdesi: ön yüzün yükseltme akışı ``saasGating`` alanını okur."""
    d = exc.decision
    return {
        "error": PLAN_LOCKED_REASON,
        # Demo hesabında Node kendi açıklamasını gönderir ("demo hesabınızda kapalı"); o aynen gösterilir.
        "detail": str(d.get("message") or "Bu araç mevcut planınızda kapalı. Kullanmak için planınızı yükseltin."),
        "tool": exc.tool_id,
        "saasGating": {
            "allowed": False,
            "reason": PLAN_LOCKED_REASON,
            "cost": 0,
            "creditsBefore": int(d.get("creditsBefore") or 0),
            "creditsAfter": int(d.get("creditsAfter") or 0),
            "watermarkEnabled": bool(d.get("watermarkEnabled", False)),
        },
    }


async def entitlement_check(
    token: str,
    tool_id: str,
    file_count: int = 1,
    *,
    reject_plan_locked: bool = True,
) -> dict[str, Any]:
    """POST ``/api/entitlement/check`` — pure engine decision, no side effects.

    Raises on transport / auth failure; returns the raw decision dict for
    ``allowed=true`` AND ``allowed=false``. The caller decides whether to
    reject the request (typically ``allowed=false`` → 402).

    İSTİSNA: araç kullanıcının planında KİLİTLİYSE (``tool_not_allowed_on_plan``) varsayılan olarak
    ``PlanLockedError`` (→ 403) fırlatılır; böylece dosya hiç işlenmez. Tüm işlem uçları bu tek
    kapıdan geçer; araç listesi sunucudaki plan tanımından (yönetim paneli ayarı dahil) gelir.
    İndirme/önizleme uçları kendi 402 yanıtını verdiği için ``reject_plan_locked=False`` geçer.
    """
    base = saas_api_base()
    json_body: dict[str, Any] = {"toolId": tool_id}
    if file_count > 1:
        json_body["fileCount"] = file_count
    r = await _httpx_post_json_with_retry(
        f"{base}/api/entitlement/check",
        headers=_user_headers(token),
        json_body=json_body,
    )
    if r.status_code == 401:
        raise HTTPException(status_code=401, detail=_detail_from_response(r))
    if r.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Entitlement check failed: {_detail_from_response(r)}",
        )
    try:
        data = r.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Entitlement response unreadable.") from exc
    decision = _validate_decision(data)
    mem_gate.note_plan(decision.get("plan"))  # yoğunlukta ağır işlerin sırası plana göre
    if (
        reject_plan_locked
        and not decision.get("allowed")
        and decision.get("reason") == PLAN_LOCKED_REASON
    ):
        raise PlanLockedError(tool_id, decision)
    # Demo hesabı retleri: Node'un hazırladığı açıklama kullanıcıya aynen iletilir.
    if (
        reject_plan_locked
        and not decision.get("allowed")
        and str(decision.get("reason") or "").startswith("demo_")
    ):
        raise HTTPException(status_code=403, detail=str(decision.get("message") or "Bu işlem demo hesabınızda kapalı."))
    return decision


async def entitlement_consume(token: str, tool_id: str) -> dict[str, Any]:
    """POST ``/api/entitlement/consume`` — race-safe credit decrement + journal.

    On HTTP success returns the raw ConsumeResult dict. A ``status == "denied"``
    body is NOT raised — the caller chooses whether to surface it to the user
    (rare; normally only happens on ``race_lost`` after a successful check).
    """
    base = saas_api_base()
    r = await _httpx_post_json_with_retry(
        f"{base}/api/entitlement/consume",
        headers=_user_headers(token),
        json_body={"toolId": tool_id},
        attempts=1,
    )
    if r.status_code == 401:
        raise HTTPException(status_code=401, detail=_detail_from_response(r))
    if r.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Entitlement consume failed: {_detail_from_response(r)}",
        )
    try:
        data = r.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Entitlement consume unreadable.") from exc
    return _validate_consume(data)


async def charge_batch_extra(token: str, tool_id: str, files: int) -> None:
    """Toplu işlemde 2. dosyadan itibaren hakkı düşer (ilk dosyanınki indirmede düşer).

    Hata teslimatı bozmaz — yalnızca loglanır.
    """
    if files < 2:
        return
    try:
        r = await _httpx_post_json_with_retry(
            f"{saas_api_base()}/api/entitlement/charge-extra",
            headers=_user_headers(token),
            json_body={"toolId": tool_id, "files": files},
            attempts=1,
        )
        if r.status_code != 200:
            logger.warning("charge_batch_extra non-200: %s %s", r.status_code, r.text[:200])
    except Exception as exc:
        logger.warning("charge_batch_extra failed tool=%s files=%s: %s", tool_id, files, exc)


async def settle_download(
    token: str,
    result_id: str,
    tool_id: str,
    size_bytes: int | None = None,
    page_count: int | None = None,
) -> None:
    """Dosya teslim edildikten sonra kotayı SUNUCU tarafında da düşürür.

    Tarayıcı "indirdim" onayını hiç göndermese bile hak yanar; onay sonradan gelirse
    Node tarafı aynı indirmeyi ikinci kez saymaz. Tarayıcının indirme kaydını açması
    için kısa bir süre beklenir (yoksa aynı indirme için iki satır oluşurdu).
    Hata teslimatı bozmaz — yalnızca loglanır.
    """
    try:
        await asyncio.sleep(3)
        body: dict[str, Any] = {"resultId": result_id, "toolId": tool_id}
        # Boyut/sayfa yalnız ekip kullanım raporu içindir.
        if isinstance(size_bytes, int) and size_bytes >= 0:
            body["sizeBytes"] = size_bytes
        if isinstance(page_count, int) and page_count > 0:
            body["pageCount"] = page_count
        r = await _httpx_post_json_with_retry(
            f"{saas_api_base()}/api/entitlement/download-settle",
            headers=_user_headers(token),
            json_body=body,
            attempts=2,
        )
        if r.status_code != 200:
            logger.warning("settle_download non-200: %s %s", r.status_code, r.text[:200])
    except Exception as exc:
        logger.warning("settle_download failed result_id=%s: %s", result_id, exc)


def internal_service_secret() -> str:
    return os.getenv("INTERNAL_SERVICE_SECRET", "").strip()


async def consume_editor_download(id_key: str, *, peek: bool = False, plan: str | None = None) -> dict[str, Any] | None:
    """PDF Düzenle günlük hak sayacı — Node/Postgres'te atomik check+consume (peek=True → yalnız oku).

    ``INTERNAL_SERVICE_SECRET`` ayarlı DEĞİLSE ya da çağrı başarısızsa ``None`` döner →
    çağıran yerel SQLite sayacına düşer (kesinti olmaz). Başarılıysa
    ``{allowed, used, limit, resetAt, guest}`` döndürür."""
    secret = internal_service_secret()
    if not secret:
        return None
    base = saas_api_base()
    try:
        r = await _httpx_post_json_with_retry(
            f"{base}/api/entitlement/internal/editor-download",
            headers={"X-Internal-Secret": secret},
            json_body={"idKey": id_key, **({"peek": True} if peek else {}), **({"plan": plan} if plan else {})},
            attempts=1,
        )
    except Exception as exc:  # ağ/sunucu hatası → fallback
        logger.warning("consume_editor_download bridge failed: %s", exc)
        return None
    if r.status_code != 200:
        logger.warning("consume_editor_download non-200: %s %s", r.status_code, r.text[:200])
        return None
    try:
        data = r.json()
    except Exception:
        return None
    if not isinstance(data, dict) or "allowed" not in data:
        return None
    return data


async def get_user_file_size_limit_bytes(token: str) -> int | None:
    """GET ``/api/entitlement/balance`` — kullanıcının plan bazlı dosya boyutu limitini bayt cinsinden döndürür.
    999999 MB veya hata durumunda None (sınırsız/bilinmiyor) döner.
    """
    base = saas_api_base()
    try:
        async with httpx.AsyncClient(timeout=_SAAS_QUICK_GET_TIMEOUT) as client:
            r = await client.get(
                f"{base}/api/entitlement/balance",
                headers=_user_headers(token),
            )
        if r.status_code != 200:
            return None
        data = r.json()
        mb = data.get("fileSizeLimitMB")
        if mb is None or mb >= 999999:
            return None
        return int(mb) * 1024 * 1024
    except Exception:
        return None




def sha256_file(path: Any) -> str:
    """Dosyanın SHA-256 özeti (parça parça okur; belleğe tümünü almaz)."""
    import hashlib

    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


async def record_output_proof(
    user_id: str,
    tool: str,
    result_id: str,
    *,
    sha256: str | None = None,
    size_bytes: int | None = None,
    produced_at: float | None = None,
    path: Any = None,
) -> None:
    """Sunucudan çıkan dosyanın parmak izini Node'a (output_records) kaydeder.

    Anlaşmazlıkta "elindeki dosya bizim ürettiğimizle aynı mı?" sorusunu yanıtlar. Dosya
    İÇERİĞİ gönderilmez/saklanmaz. Tamamen non-fatal: kayıt başarısız olsa bile indirme etkilenmez
    (arka plan görevi olarak çalışır)."""
    try:
        secret = internal_service_secret()
        if not secret or not user_id or user_id.startswith("ed:"):
            return
        if not sha256 and path is not None:
            sha256 = await asyncio.to_thread(sha256_file, path)
            if size_bytes is None:
                import os as _os

                size_bytes = _os.path.getsize(path)
        if not sha256 or size_bytes is None:
            return
        body: dict[str, Any] = {
            "userId": user_id,
            "toolId": (tool or "unknown")[:64],
            "resultId": result_id[:256],
            "sha256": sha256,
            "sizeBytes": int(size_bytes),
        }
        if produced_at:
            body["producedAt"] = float(produced_at)
        r = await _httpx_post_json_with_retry(
            f"{saas_api_base()}/api/entitlement/internal/output-record",
            headers={"X-Internal-Secret": secret},
            json_body=body,
            attempts=2,
        )
        if r.status_code not in (200, 201):
            logger.warning("record_output_proof non-2xx: %s %s", r.status_code, r.text[:200])
    except Exception as exc:  # noqa: BLE001 — kanıt kaydı indirmeyi asla bozmamalı
        logger.warning("record_output_proof failed: %s", exc)
