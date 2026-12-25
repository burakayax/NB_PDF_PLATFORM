"""PDF PLATFORM web API giris noktasi."""

from __future__ import annotations

import asyncio
import time
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

# .env dosyasini os.environ'a yukle — pydantic_settings yalnizca kendi
# alanlarini okur, BILLING_PROVIDER gibi alanlari os.environ'a koymaz.
try:
    from dotenv import load_dotenv as _load_dotenv
    _env_path = Path(__file__).resolve().parent.parent / ".env"
    if _env_path.exists():
        _load_dotenv(_env_path, override=False)
except ImportError:
    pass  # python-dotenv yuklu degil; env degiskenleri sistem ortamindan okunur

from app.core.logging_config import configure_logging

configure_logging()

# Sentry — yalnızca SENTRY_DSN ortam değişkeni tanımlıysa başlatılır
_sentry_dsn = os.getenv("SENTRY_DSN")
if _sentry_dsn:
    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    from sentry_sdk.integrations.starlette import StarletteIntegration
    sentry_sdk.init(
        dsn=_sentry_dsn,
        # Render'da ENVIRONMENT=production ayarlı; yerelde boşsa "development".
        environment=os.getenv("ENVIRONMENT", "development"),
        # CI'daki deploy kaydıyla (nb-pdf-api@<sha>) birebir eşleşmeli.
        release=(
            f"nb-pdf-api@{os.environ['RENDER_GIT_COMMIT']}"
            if os.getenv("RENDER_GIT_COMMIT")
            else None
        ),
        traces_sample_rate=0.2,
        integrations=[StarletteIntegration(), FastApiIntegration()],
    )

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import JSONResponse

from app.core.saas_gate import PlanLockedError, plan_locked_payload
from app.core.tool_errors import GENERIC_TOOL_FAILURE_TR
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.auth_routes import router as auth_router
from app.api.routes import router
from app.api.guest_compress_routes import router as guest_compress_router
from app.api.tool_routes_extra import router as tool_routes_extra
from app.api.internal_billing import router as internal_billing_router
from app.core.result_store import start_ttl_sweeper
from app.core import mem_gate
from app.core.thread_pool import (
    CpuCapacityTimeout,
    init_pdf_thread_pool,
    shutdown_pdf_thread_pool,
)

# Trial abuse reference routes (disabled by default; see app.auth.registration_workflow_example):
# from app.auth.registration_workflow_example import example_router
from app.limiter import limiter, rate_limit_key_func
from app.security.headers_middleware import SecurityHeadersMiddleware

logger = logging.getLogger(__name__)


def _check_tool_dependencies() -> None:
    """Uygulama başlangıcında araç bağımlılıklarını kontrol eder ve durumu loglar."""
    import shutil

    wk = shutil.which("wkhtmltopdf")
    if wk:
        logger.info("tool_dep wkhtmltopdf=available path=%s", wk)
    else:
        logger.warning(
            "tool_dep wkhtmltopdf=NOT_FOUND  "
            "html-to-pdf aracı xhtml2pdf fallback'ini kullanacak "
            "(CSS/JavaScript desteği sınırlıdır). "
            "Tam destek için Render build komutuna "
            "'apt-get install -y wkhtmltopdf' ekleyin."
        )

    # Diğer opsiyonel araçlar
    for binary, tool in [("tesseract", "OCR"), ("libreoffice", "Office dönüşüm")]:
        if shutil.which(binary):
            logger.info("tool_dep %s=available", binary)
        else:
            logger.info("tool_dep %s=not_found  (%s bazı özellikler kısıtlı olabilir)", binary, tool)


@asynccontextmanager
async def _app_lifespan(app: FastAPI):
    """PDF CPU havuzu + TTL sweeper; kapanışta executor düzgün durdurulur."""
    _check_tool_dependencies()
    # PDF kütüphane versiyonlarını logla ve uygulama state'ine kaydet
    from app.core.pdf_security import log_pdf_library_versions
    app.state.pdf_library_versions = log_pdf_library_versions()
    init_pdf_thread_pool()
    mem_gate.get_gate()  # bütçe, iş yokken (boştaki bellek doğru ölçülürken) hesaplanır
    start_ttl_sweeper()
    # Hizmet sağlık kaydı: her dakika Node'a kalp atışı (kendi kesinti kaydımız; dış izleyiciden bağımsız).
    from app.core.service_health import heartbeat_loop

    heartbeat_task = asyncio.create_task(heartbeat_loop())
    from app.core.mem_release import idle_release_loop

    release_task = asyncio.create_task(idle_release_loop())
    yield
    heartbeat_task.cancel()
    release_task.cancel()
    shutdown_pdf_thread_pool(wait=True, cancel_futures=False)


# GÜVENLİK: Üretimde otomatik API belgesi (/docs, /redoc, /openapi.json) kapalı — tüm uç
# noktaların haritasını herkese açmamak için. Yerelde/testte açık kalır.
_IS_PRODUCTION = os.getenv("ENVIRONMENT", "development").strip().lower() == "production"

app = FastAPI(
    docs_url=None if _IS_PRODUCTION else "/docs",
    redoc_url=None if _IS_PRODUCTION else "/redoc",
    openapi_url=None if _IS_PRODUCTION else "/openapi.json",
    title="PDF PLATFORM Web API",
    version="1.0.0",
    description=(
        "NB PDF Platform PDF işleme API'si.\n\n"
        "**Versiyon:** Tüm yanıtlarda `X-API-Version: 1` header'ı döner. "
        "Kırılma değişiklikleri yeni major versiyon numarasıyla yayınlanır."
    ),
    lifespan=_app_lifespan,
)

app.state.limiter = limiter


@app.exception_handler(CpuCapacityTimeout)
async def cpu_capacity_exception_handler(request: Request, exc: CpuCapacityTimeout):
    logger.warning(
        "pdf_cpu_capacity_timeout ip=%s path=%s retry_after=%s",
        rate_limit_key_func(request),
        request.url.path,
        exc.retry_after_sec,
    )
    ra = str(exc.retry_after_sec)
    return JSONResponse(
        status_code=503,
        headers={"Retry-After": ra},
        content={
            "detail": "Sunucu şu an yoğun; lütfen kısa süre sonra yeniden deneyin.",
            "error": "server_busy",
            "retry_after_seconds": exc.retry_after_sec,
        },
    )


@app.exception_handler(PlanLockedError)
async def plan_locked_exception_handler(request: Request, exc: PlanLockedError):
    return JSONResponse(status_code=403, content=plan_locked_payload(exc))


@app.exception_handler(RateLimitExceeded)
async def rate_limit_exception_handler(request: Request, exc: RateLimitExceeded):
    logger.warning(
        "security type=rate_limit_exceeded ip=%s path=%s detail=%s",
        rate_limit_key_func(request),
        request.url.path,
        getattr(exc, "detail", exc),
    )
    return _rate_limit_exceeded_handler(request, exc)


# CORS: virgülle ayrılmış kökenler (ör. https://app.example.com) veya boş = yalnızca localhost/127.0.0.1 her port.
_cors_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()]
_ALLOWED_METHODS = ["GET", "POST", "DELETE", "OPTIONS", "PATCH"]
_ALLOWED_HEADERS = [
    "Content-Type",
    "Authorization",
    "X-NB-Device-Id",
    "X-Request-Id",
    "Accept",
    "Accept-Language",
]
if _cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins,
        allow_credentials=True,
        allow_methods=_ALLOWED_METHODS,
        allow_headers=_ALLOWED_HEADERS,
        expose_headers=["X-SaaS-Gating"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        allow_credentials=True,
        allow_methods=_ALLOWED_METHODS,
        allow_headers=_ALLOWED_HEADERS,
        expose_headers=["X-SaaS-Gating"],
    )

app.add_middleware(mem_gate.RequestPathMiddleware)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(SecurityHeadersMiddleware)


@app.middleware("http")
async def attach_nb_device_id(request: Request, call_next):
    """Expose X-NB-Device-Id on request.state for trial / abuse hooks (desktop already sends this)."""
    raw = request.headers.get("X-NB-Device-Id") or request.headers.get("x-nb-device-id")
    request.state.nb_device_id = raw.strip() if raw and raw.strip() else None
    return await call_next(request)


@app.middleware("http")
async def unhandled_exception_safety_net(request: Request, call_next):
    """En dış katman: yakalanmamış istisnalarda ham yığın / yol sızdırmaz."""
    try:
        return await call_next(request)
    except StarletteHTTPException:
        raise
    except Exception:
        logger.exception("unhandled_request_failure path=%s", request.url.path)
        return JSONResponse(
            status_code=500,
            content={"detail": GENERIC_TOOL_FAILURE_TR},
        )


@app.middleware("http")
async def report_server_errors(request: Request, call_next):
    """5xx yanıtlarını (yol + durum kodu) hizmet sağlık kaydına bildirir; içerik/kullanıcı bilgisi gönderilmez."""
    response = await call_next(request)
    path = request.url.path
    if response.status_code >= 500 and path.startswith("/api") and not path.startswith("/api/health"):
        try:
            from app.core.service_health import report_http_failure

            asyncio.create_task(report_http_failure(path, response.status_code))
        except Exception:  # noqa: BLE001 — bildirim asla yanıtı bozmamalı
            pass
    return response


_TOOL_CALL_SKIP_PREFIXES = ("/api/health", "/api/internal", "/api/auth")


@app.middleware("http")
async def track_tool_calls(request: Request, call_next):
    """Her POST /api araç isteğini kaydeder: yol, durum, süre, boyut ve (Node'da doğrulanacak) oturum anahtarı.
    Sürmekte olan işlemler kalp atışına eklenir (bellek aşımında hangi işlemin sürdüğü görünsün). İçerik/dosya adı tutulmaz."""
    path = request.url.path
    if request.method != "POST" or not path.startswith("/api/") or path.startswith(_TOOL_CALL_SKIP_PREFIXES):
        return await call_next(request)
    from app.core import service_health

    try:
        size_kb = int(request.headers.get("content-length", "")) // 1024
    except ValueError:
        size_kb = None
    auth = request.headers.get("authorization") or ""
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else None
    handle = service_health.inflight_start(path, size_kb, token)
    started = time.monotonic()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        service_health.inflight_end(handle)
        try:
            asyncio.create_task(
                service_health.report_tool_call(path, status, (time.monotonic() - started) * 1000, size_kb, token)
            )
        except Exception:  # noqa: BLE001 — kayıt asla yanıtı bozmamalı
            pass


@app.middleware("http")
async def log_incoming_pdf_requests(request: Request, call_next):
    """Son eklenen middleware ilk çalışır — POST /api istekleri hemen loglanır."""
    if request.method == "POST" and request.url.path.startswith("/api/"):
        logger.info("pdf_api_incoming %s %s", request.method, request.url.path)
    return await call_next(request)


app.include_router(router)
app.include_router(tool_routes_extra)
app.include_router(guest_compress_router)
app.include_router(auth_router, prefix="/api")
app.include_router(internal_billing_router, prefix="/api/internal")
# app.include_router(example_router, prefix="/api")

# BirFatura artık doğrudan API çağrısı yapar; ek router gerekmez.


if __name__ == "__main__":
    """`python -m app.main` çalışır (cwd: web/backend). Üretim: uvicorn CLI veya run-pdf-api.mjs."""
    import uvicorn

    _host = (os.getenv("PDF_API_HOST") or "127.0.0.1").strip() or "127.0.0.1"
    _port = int((os.getenv("PDF_API_PORT") or "8000").strip() or "8000")
    uvicorn.run(app, host=_host, port=_port)
