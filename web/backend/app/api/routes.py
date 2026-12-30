"""Tarayıcıdan gelen istekleri PDF motoruna bağlayan web API rotaları.

Gating kararları Node SaaS API'deki entitlement engine üzerinden yapılır:
``POST /api/entitlement/check`` pre-check, ``POST /api/entitlement/consume``
atomic decrement + journal. Legacy daily-limit helpers (assert-feature /
record-usage) kaldırılmıştır.
"""

from __future__ import annotations

import zipfile
import asyncio
import contextlib
import logging
import shutil
import tempfile
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated, Any, Optional

from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from app.api.pdf_auth import extract_bearer_header_only, extract_pdf_access_token
from app.core.operations import (
    build_pdf_download_headers,
    content_disposition,
    cleanup_and_raise,
    cleanup_path,
    create_workdir,
    ensure_page_limit,
    page_limits,
    create_zip_archive,
    download_response,
    format_split_page_filename,
    format_split_single_filename,
    format_split_zip_filename,
    format_derived_filename,
    get_engine,
    operation_capabilities,
    parse_pages_text,
    save_upload,
    save_office_upload,
    save_any_upload,
    max_bytes_from_decision,
    add_to_upload_total,
)
from src.office_locale import locale_from_accept_language  # noqa: E402  (yol, operations içe aktarılınca eklenir)
from app.core.jobs import (
    cleanup_job,
    create_merge_job,
    create_conversion_job,
    get_job_download,
    get_job_status,
    request_cancel_merge_job,
)
from app.core.thread_pool import run_cpu_bound
from app.core.pdf_sandbox import run_sandboxed
from app.core.preview_gate import (
    generate_watermarked_preview_pdf_queued_from_path,
    generate_hero_watermarked_preview_png_queued,
    generate_hero_watermarked_preview_png_queued_from_path,
)
from app.core.preview_thumbnail import generate_blurred_pdf_thumbnail_from_path
from app.core.result_store import (
    delete_result,
    get_result,
    read_meta_only,
    read_payload_bytes,
    save_result_from_file,
)
from app.core.saas_gate import (
    entitlement_check,
    charge_batch_extra,
    entitlement_consume,
    settle_download,
    saas_current_user_id,
    saas_session_ok,
    get_user_file_size_limit_bytes,
    record_output_proof,
)
from app.limiter import limiter
from app.core.pdf_security import validate_pdf_before_processing
import src.pdf_toolkit_extra as ptx

logger = logging.getLogger(__name__)


def _result_payload_looks_like_pdf(mime: str, filename: str, payload_path: Path | None) -> bool:
    """Meta bazen yanlış mime ile yazılır; dosya adı veya %PDF imzası ile doğrula.

    R2/S3 depolamada yerel yol yoktur (``None``): karar yalnızca mime/ada göre verilir."""
    if "pdf" in (mime or "").lower():
        return True
    if (filename or "").lower().strip().endswith(".pdf"):
        return True
    if payload_path is None:
        return False
    try:
        with payload_path.open("rb") as fh:
            return fh.read(5).startswith(b"%PDF-")
    except OSError:
        return False


@asynccontextmanager
async def _preview_source(result_id: str, read: Any):
    """Önizleme üretimi için yerel dosya yolu verir.

    Yerel depoda ``read.payload_path`` doludur. Üretimde sonuçlar R2/S3'te durur ve yol
    ``None`` gelir; o zaman dosya geçici bir klasöre indirilir ve iş bitince silinir.
    (Eskiden yol doğrudan kullanıldığı için her önizleme isteği ``TypeError`` ile 500 veriyordu.)"""
    if read.payload_path is not None:
        yield read.payload_path
        return
    from app.core.result_store import _PAYLOAD_FILENAME, _s3_get

    try:
        data = await asyncio.to_thread(_s3_get, f"{result_id}/{_PAYLOAD_FILENAME}")
    except Exception as exc:
        logger.error("preview payload fetch failed result_id=%s: %s", result_id, exc)
        raise HTTPException(status_code=404, detail="Önizleme oluşturulamadı.")
    tmp_dir = Path(tempfile.mkdtemp(prefix="nb_preview_"))
    suffix = Path(str(read.filename or "")).suffix[:8] or ".pdf"
    path = tmp_dir / f"payload{suffix}"
    try:
        path.write_bytes(data)
        yield path
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


router = APIRouter(prefix="/api", tags=["nb-pdf-TOOLS"])
engine = get_engine()


async def _safe_preview(coro):
    """Önizleme üretimi bozuk/okunamayan dosyada 500 yerine anlamlı bir 422 döndürsün."""
    try:
        return await coro
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 — önizleme hatası kullanıcıya sade mesajla dönmeli
        logger.warning("preview generation failed: %s", exc)
        raise HTTPException(
            status_code=422,
            detail="Dosya okunamadı veya önizlenemiyor. Dosyanın bozuk olmadığından emin olun.",
        ) from exc


async def _require_tool_unlocked(token: str, tool: str) -> None:
    """Sonuç/önizleme yolları: araç kullanıcının planında kilitliyse 403 (PlanLockedError).

    Kilitli araçta işlem zaten başlamaz; bu kontrol plan düşürülmüş ya da eski kalmış sonuçların
    süzülmüş önizlemesinin bile verilmemesini sağlar. Kota/limit durumuna bakmaz (önizleme ücretsiz).
    """
    await entitlement_check(token, tool)


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _saas_gating_from_check(d: dict[str, Any]) -> dict[str, Any]:
    return {
        "allowed": bool(d.get("allowed")),
        "reason": str(d.get("reason", "")),
        "cost": int(d.get("cost") or 0),
        "creditsBefore": int(d.get("creditsBefore") or 0),
        "creditsAfter": int(d.get("creditsAfter") or 0),
        "watermarkEnabled": bool(d.get("watermarkEnabled", False)),
    }


def _saas_gating_from_consume(d: dict[str, Any]) -> dict[str, Any]:
    """Map Node ``consumeTool`` result to the ``saasGating`` / UI shape."""
    if d.get("status") == "ok":
        return {
            "allowed": True,
            "reason": str(d.get("reason", "")),
            "cost": int(d.get("cost") or 0),
            "creditsBefore": int(d.get("creditsBefore") or 0),
            "creditsAfter": int(d.get("creditsAfter") or 0),
        }
    return {
        "allowed": False,
        "reason": str(d.get("reason", "")),
        "cost": int(d.get("cost") or 0),
        "creditsBefore": int(d.get("creditsBefore") or 0),
        "creditsAfter": int(d.get("creditsAfter") or 0),
    }


def _maybe_watermark_pdf(p: Path, enabled: bool) -> None:
    """Plan-level markalama: FREE/Starter (PDF Birleştir dışı) çıktılarına
    PDF PLATFORM alt-bilgi damgasını ekler.

    Merge ile AYNI markalamayı (``app.core.branding.brand_pdf_output``) kullanır:
    her sayfanın alt-sağına gri açıklama + mavi tıklanabilir site adı + görünmez
    metadata. Non-fatal — başarısız olsa bile kullanıcının dosyası teslim edilir.

    NOT: Eski sürüm ``engine.add_watermark_text`` çağırıyordu; o fonksiyon
    ``src.pdf_engine``'de değil ``src.pdf_toolkit_extra``'da olduğundan her seferinde
    sessizce patlıyordu (markalama hiç uygulanmıyordu).
    """
    if not enabled:
        return
    try:
        from app.core.branding import brand_pdf_output

        brand_pdf_output(p, watermark_enabled=True)
    except Exception as exc:
        logger.warning("Plan watermark başarısız (non-fatal): %s", exc)


# ---------------------------------------------------------------------------
# Health / capabilities
# ---------------------------------------------------------------------------


@router.get("/health")
@limiter.exempt
def health(request: Request):
    import shutil
    from app.core.pdf_security import get_library_versions
    lib_versions = getattr(request.app.state, "pdf_library_versions", None) or get_library_versions()
    return {
        "status": "ok",
        "service": "nb-pdf-TOOLS-web",
        "pdf_libraries": lib_versions,
        "system_tools": {
            "wkhtmltopdf": bool(shutil.which("wkhtmltopdf")),
            "tesseract":   bool(shutil.which("tesseract")),
            "libreoffice": bool(shutil.which("libreoffice")),
        },
    }


@router.get("/health/deps")
@limiter.exempt
def health_deps():
    """Dışarıdan izleme için: Office dönüştürücü (Gotenberg) ayakta mı? Hassas bilgi döndürmez."""
    from app.core.dep_health import gotenberg_status

    g = gotenberg_status()
    if g == "down":
        return JSONResponse(status_code=503, content={"status": "degraded", "gotenberg": "down"})
    return {"status": "ok", "gotenberg": g}


@router.get("/capabilities")
def capabilities():
    import shutil
    base = operation_capabilities()
    base["page_limits"] = page_limits()
    base["tool_availability"] = {
        "wkhtmltopdf": bool(shutil.which("wkhtmltopdf")),
        "tesseract":   bool(shutil.which("tesseract")),
        "libreoffice": bool(shutil.which("libreoffice")),
    }
    return base


# ---------------------------------------------------------------------------
# Tool routes
# ---------------------------------------------------------------------------


@router.post("/merge")
async def merge_pdfs(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    files: list[UploadFile] = File(...),
    passwords_json: str = Form(default="{}"),
):
    if len(files) < 2:
        raise HTTPException(status_code=400, detail="Birleştirme için en az iki PDF seçin.")

    # Merge: kota indirme onayında (frontend ack) düşülür; burada sadece limit kontrolü.
    decision = await entitlement_check(token, "merge")
    owner_id = await saas_current_user_id(token)

    workdir = create_workdir()
    try:
        saved_paths: list[Path] = []
        total_bytes = 0
        for idx, upload in enumerate(files):
            orig_name = Path(upload.filename or "upload.pdf").name
            unique_name = f"{idx:04d}__{orig_name}"
            saved = await save_upload(upload, workdir, filename=unique_name, max_bytes=max_bytes_from_decision(decision))
            validate_pdf_before_processing(saved, filename=orig_name, expected_max_bytes=max_bytes_from_decision(decision))
            total_bytes = add_to_upload_total(total_bytes, saved, max_bytes_from_decision(decision))
            saved_paths.append(saved)

        passwords: dict[str, str] = {}
        if passwords_json.strip():
            import json

            resolved = json.loads(passwords_json)
            if isinstance(resolved, list):
                for i, saved in enumerate(saved_paths):
                    if i < len(resolved) and str(resolved[i] or "").strip():
                        passwords[str(saved)] = str(resolved[i]).strip()
            elif isinstance(resolved, dict):
                for saved in saved_paths:
                    name = saved.name
                    orig_suffix = name.split("__", 1)[-1] if "__" in name else name
                    password = str(resolved.get(name, "") or resolved.get(orig_suffix, "") or "").strip()
                    if not password:
                        for key, val in resolved.items():
                            key_name = Path(str(key)).name
                            if key_name == name or str(key) == name or key_name == orig_suffix or str(key) == orig_suffix:
                                password = str(val or "").strip()
                                break
                    if password:
                        passwords[str(saved)] = password

        output_name = "birleştirilmiş.pdf"
        job_id = create_merge_job(
            saved_paths,
            passwords,
            workdir,
            output_name,
            watermark_enabled=bool(decision.get("watermarkEnabled", False)),
            owner_id=owner_id,
        )
        return {"job_id": job_id, "saasGating": _saas_gating_from_check(decision)}
    except Exception as error:
        cleanup_and_raise(workdir, error)


@router.get("/jobs/{job_id}")
@limiter.exempt
async def job_status(job_id: str, token: Annotated[str, Depends(extract_bearer_header_only)]):
    """İstemci sık aralıklarla durum sorar; @limiter.exempt ile genel dakikalık kota merge akışını kesmez."""
    return get_job_status(job_id, await saas_current_user_id(token))


@router.post("/jobs/{job_id}/cancel")
@limiter.exempt
async def cancel_merge_job(
    job_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Cooperative cancel for the in-memory merge worker (sets a flag; worker stops between pages)."""
    if not request_cancel_merge_job(job_id, await saas_current_user_id(token)):
        raise HTTPException(
            status_code=404,
            detail="İşlem bulunamadı, tamamlanmış veya iptal edilemez.",
        )
    return {"ok": True}


@router.get("/jobs/{job_id}/download")
@limiter.exempt
async def download_job_output(
    job_id: str,
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
):
    # Kota artık indirme ONAYINDA (frontend ack) düşülür; burada sadece limit
    # dolu mu kontrol edilir. Böylece indirme yarıda kalırsa kullanıcının hakkı yanmaz.
    decision = await entitlement_check(token, "merge", reject_plan_locked=False)
    if not decision.get("allowed"):
        return JSONResponse(
            status_code=402,
            content={"error": "payment_required", "saasGating": _saas_gating_from_check(decision)},
        )
    _uid = await saas_current_user_id(token)
    output_path, output_name, _workdir = get_job_download(job_id, _uid)
    background_tasks.add_task(record_output_proof, _uid, "merge", f"job:{job_id}", path=output_path)
    background_tasks.add_task(cleanup_job, job_id)
    background_tasks.add_task(settle_download, token, job_id, "merge")
    # Content-Disposition'ı RFC 5987 helper ile elle kur (filename* + ASCII fallback).
    # Starlette'in FileResponse(filename=) varsayılanı bazı sürümlerde Türkçe adı
    # ham ``filename="..."`` olarak gömüp tarayıcıda mojibake ("birleÅtirilmiÅ")
    # üretebiliyor; helper bunu engeller.
    download_headers = build_pdf_download_headers(saas_gating=_saas_gating_from_check(decision)) or {}
    download_headers["Content-Disposition"] = content_disposition(output_name)
    return FileResponse(
        path=str(output_path),
        media_type="application/pdf",
        headers=download_headers,
    )


@router.get("/jobs/{job_id}/preview/hero")
@limiter.exempt
async def preview_merge_job_hero(
    job_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Birleştirilmiş çıktının ilk sayfası — ücretsiz filigranlı PNG (indirme kotası düşmez)."""
    await _require_tool_unlocked(token, "merge")
    output_path, _output_name, _workdir = get_job_download(job_id, await saas_current_user_id(token))
    png = await _safe_preview(generate_hero_watermarked_preview_png_queued_from_path(output_path))
    if not png:
        raise HTTPException(status_code=404, detail="Önizleme oluşturulamadı.")
    return Response(content=png, media_type="image/png")


@router.get("/jobs/{job_id}/preview/pdf")
@limiter.exempt
async def preview_merge_job_pdf(
    job_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Çok sayfalı önizleme (inline). FİLİGRANLI ve düşük çözünürlüklü bir kopya
    döner — kota düşmez. Ham çıktı burada ASLA servis edilmez: tarayıcıya inen
    dosya, indirme kapısını atlamak için kullanılabiliyordu."""
    await _require_tool_unlocked(token, "merge")
    output_path, output_name, _workdir = get_job_download(job_id, await saas_current_user_id(token))
    preview = await _safe_preview(generate_watermarked_preview_pdf_queued_from_path(output_path))
    if not preview:
        raise HTTPException(status_code=404, detail="Önizleme oluşturulamadı.")
    disp_headers = {"Content-Disposition": content_disposition(output_name, disposition="inline")}
    return Response(content=preview, media_type="application/pdf", headers=disp_headers)


@router.post("/inspect-pdf")
@limiter.exempt
async def inspect_pdf(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    # Inspection is a free read-only call — no entitlement charge.
    logger.info(
        "inspect_pdf incoming filename=%s bytes_hint=n/a",
        file.filename,
    )
    await saas_session_ok(token)
    logger.info("inspect_pdf saas_session_ok done filename=%s content_type=%s", file.filename, file.content_type)
    max_bytes = await get_user_file_size_limit_bytes(token)

    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes)
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        p = str(saved_file)

        # 0-byte dosya — geçersiz/bozuk PDF, işleme sokmadan erken dön
        if saved_file.stat().st_size == 0:
            return {
                "filename": file.filename,
                "encrypted": False,
                "page_count": 0,
                "corrupt": True,
                "inspect_error": "Dosya boş (0 byte) — geçersiz veya bozuk PDF.",
                "inspect_diagnostic": {"classification_reason": "empty_file"},
            }

        requires_pw, encrypt_diag = await run_sandboxed(
            engine.classify_pdf_password_requirement,
            p,
        )
        encrypted = requires_pw
        corrupt = bool(encrypt_diag.get("corrupt"))
        pwd = password.strip() or None
        page_count = None
        inspect_error = None
        # Dosyanın ne kadarı görüntü? Sıkıştırmadan gelecek kazancın tek
        # belirleyicisi bu; arayüz gerçekçi bir beklenti gösterebilsin diye
        # ölçülüp geri veriliyor.
        # Ölçülemediğinde 0 DEĞİL, boş dönülür: 0 "hiç görsel yok" demektir ve
        # arayüz buna bakıp gerçekçi olmayan bir beklenti yazardı. Şifreli veya
        # okunamayan dosyada hiçbir şey söylememek doğrusu.
        image_ratio: float | None = None
        if corrupt:
            inspect_error = "Dosya geçersiz veya bozuk — PDF olarak açılamıyor."
        elif encrypted and not pwd:
            pass
        else:
            try:
                page_count = await run_sandboxed(engine.get_num_pages, p, password=pwd)
            except Exception as exc:
                page_count = None
                inspect_error = str(exc)
            try:
                image_ratio = await run_sandboxed(
                    engine.pdf_image_byte_ratio, p, password=pwd
                )
            except Exception:
                image_ratio = None
        return {
            "filename": file.filename,
            "encrypted": encrypted,
            "page_count": page_count,
            "image_ratio": image_ratio,
            "corrupt": corrupt,
            "inspect_error": inspect_error,
            "inspect_diagnostic": encrypt_diag,
            "page_limits": page_limits(),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            from app.core.operations import cleanup_path

            cleanup_path(workdir)


@router.post("/split")
async def split_pdf(
    request: Request,
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    pages_text: str = Form(default=""),
    mode: str = Form(default="single"),
    password: str = Form(default=""),
    every_n: int = Form(default=1),
    max_mb: float = Form(default=5.0),
):
    """Result-store: compute output + blurred preview; credits on
    ``GET /api/pdf/result/{id}/download``."""
    # background_tasks unused but kept for API compatibility with older clients.
    _ = background_tasks
    workdir = create_workdir()
    try:
        decision = await entitlement_check(token, "split")

        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        pwd = password.strip() or None
        sp = str(saved_file)
        if (await run_sandboxed(engine.is_pdf_encrypted, sp)) and not pwd:
            raise HTTPException(status_code=400, detail="Şifreli PDF için kaynak parolası gerekli.")
        user_id = await saas_current_user_id(token)
        file_base = file.filename or saved_file.name
        m = (mode or "single").strip().lower()
        if m not in ("single", "separate", "every", "size", "outline"):
            m = "single"
        if m in ("every", "size", "outline"):
            # Sayfa listesi gerekmez: bölme noktaları sayfa sayısından, boyuttan ya da yer imlerinden gelir.
            def _do_advanced() -> Any:
                return _split_advanced_to_result_store(
                    workdir, sp, file_base, m, pwd, user_id,
                    every_n=max(1, every_n), max_mb=max_mb,
                    watermark_enabled=bool(decision.get("watermarkEnabled", False)),
                )

            handle = await run_sandboxed(_do_advanced)
            return {
                "result_id": handle.result_id,
                "filename": handle.filename,
                "mime": handle.mime,
                "size_bytes": handle.size_bytes,
                "has_thumbnail": handle.has_thumbnail,
                "saasGating": _saas_gating_from_check(decision),
            }
        max_pages = await run_sandboxed(engine.get_num_pages, sp, password=pwd)
        pages = parse_pages_text(pages_text, max_page=max_pages)

        def _do_split() -> Any:
            return _split_to_result_store(workdir, sp, pages, file_base, m, pwd, user_id, watermark_enabled=bool(decision.get("watermarkEnabled", False)))

        handle = await run_sandboxed(_do_split)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except asyncio.CancelledError:
        logger.warning("split_pdf cancelled — client disconnected")
        raise
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


@router.post("/pdf-to-word")
async def pdf_to_word(
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    decision = await entitlement_check(token, "pdf-to-word")
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        pwd = password.strip() or None
        ensure_page_limit(saved_file, pwd, "pdf-to-word")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Word", "docx")
        output_path = workdir / output_name
        user_id = await saas_current_user_id(token)

        def _run():
            if engine.is_pdf_encrypted(sp) and not pwd:
                raise HTTPException(status_code=400, detail="Şifreli PDF için kaynak parolası gerekli.")
            engine.pdf_to_word(sp, str(output_path), password=pwd)
            outp = Path(str(output_path))
            return save_result_from_file(
                outp,
                outp.name,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                user_id=user_id,
                thumbnail_png=None,
                tool="pdf-to-word",
            )

        handle = await run_sandboxed(_run)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


@router.post("/word-to-pdf")
async def word_to_pdf(
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
):
    decision = await entitlement_check(token, "word-to-pdf")
    workdir = create_workdir()
    try:
        saved_file = await save_office_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "PDF", "pdf")
        output_path = workdir / output_name
        await run_sandboxed(engine.word_to_pdf, sp, str(output_path))
        user_id = await saas_current_user_id(token)

        def _store():
            outp = Path(str(output_path))
            _maybe_watermark_pdf(outp, bool(decision.get("watermarkEnabled", False)))
            thumb_png = None
            try:
                thumb_png = generate_blurred_pdf_thumbnail_from_path(outp)
            except OSError:
                thumb_png = None
            return save_result_from_file(
                outp,
                outp.name,
                "application/pdf",
                user_id=user_id,
                thumbnail_png=thumb_png,
                tool="word-to-pdf",
            )

        handle = await run_sandboxed(_store)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


@router.post("/excel-to-pdf")
async def excel_to_pdf(
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    accept_language: str | None = Header(default=None),
):
    decision = await entitlement_check(token, "excel-to-pdf")
    workdir = create_workdir()
    try:
        saved_file = await save_office_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "PDF", "pdf")
        output_path = workdir / output_name
        await run_sandboxed(
            engine.excel_to_pdf, sp, str(output_path),
            number_locale=locale_from_accept_language(accept_language),
        )
        user_id = await saas_current_user_id(token)

        def _store():
            outp = Path(str(output_path))
            _maybe_watermark_pdf(outp, bool(decision.get("watermarkEnabled", False)))
            thumb_png = None
            try:
                thumb_png = generate_blurred_pdf_thumbnail_from_path(outp)
            except OSError:
                thumb_png = None
            return save_result_from_file(
                outp,
                outp.name,
                "application/pdf",
                user_id=user_id,
                thumbnail_png=thumb_png,
                tool="excel-to-pdf",
            )

        handle = await run_sandboxed(_store)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


@router.post("/pdf-to-excel")
async def pdf_to_excel(
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    decision = await entitlement_check(token, "pdf-to-excel")
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Excel", "xlsx")
        output_path = workdir / output_name
        # Eski (yedek) uç: motor ayrı süreçte çalışabildiği için sınır uygulanır ama atlanan sayfa bilgisi
        # geri taşınmaz; arayüz bu işi `/start` ucundan yapar (orada bilgi sonuç ekranına gelir).
        await run_sandboxed(
            engine.pdf_text_to_excel,
            sp,
            str(output_path),
            preserve_tables=True,
            password=password.strip() or None,
            ocr_max_pages=_ocr_page_limit(decision),
        )
        user_id = await saas_current_user_id(token)

        def _store():
            outp = Path(str(output_path))
            return save_result_from_file(
                outp,
                outp.name,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                user_id=user_id,
                thumbnail_png=None,
                tool="pdf-to-excel",
            )

        handle = await run_sandboxed(_store)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


@router.post("/pdf-to-word/start")
async def pdf_to_word_start(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    """PDF -> Word dönüşümünü ARKA PLANDA başlatır.

    Bu aracın süresi ölçüldüğünde en uzun olanıydı: karmaşık bir belgede sayfa
    düzeni analizi dakikalar sürebiliyor. Cevabı bekleyen tek bir istekte
    bağlantı bu süreyi kaldıramıyordu.
    """
    decision = await entitlement_check(token, "pdf-to-word")
    user_id = await saas_current_user_id(token)
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(
            saved_file,
            filename=getattr(file, "filename", None) or "<?>",
            client_ip="<from-route>",
        )
        pwd = password.strip() or None
        ensure_page_limit(saved_file, pwd, "pdf-to-word")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Word", "docx")
        output_path = workdir / output_name

        def _run(progress_cb):
            if engine.is_pdf_encrypted(sp) and not pwd:
                raise Exception("Şifreli PDF için kaynak parolası gerekli.")
            engine.pdf_to_word(sp, str(output_path), progress_callback=progress_cb, password=pwd)
            return output_path

        def _store(outp: Path):
            return save_result_from_file(
                outp,
                outp.name,
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                user_id=user_id,
                thumbnail_png=None,
                tool="pdf-to-word",
            )

        job_id = create_conversion_job(
            run=_run,
            store_result=_store,
            workdir=workdir,
            owner_id=user_id,
            saas_gating=_saas_gating_from_check(decision),
            running_message="Word'e dönüştürülüyor...",
            done_message="Word dosyanız hazır.",
            fail_message="Word'e dönüştürme başarısız oldu.",
        )
        return {"job_id": job_id, "saasGating": _saas_gating_from_check(decision)}
    except Exception as error:
        cleanup_and_raise(workdir, error)


@router.post("/pdf-to-ppt/start")
async def pdf_to_ppt_start(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    """PDF -> Sunum dönüşümünü ARKA PLANDA başlatır.

    Her sayfa görüntüye çevrilip slayta yerleştirildiği için süre sayfa sayısıyla
    doğrusal artıyor; ölçümde 45 sayfa ~50 saniye sürdü (sunucuda daha uzun).
    """
    decision = await entitlement_check(token, "pdf-to-ppt")
    user_id = await saas_current_user_id(token)
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(
            saved_file,
            filename=getattr(file, "filename", None) or "<?>",
            client_ip="<from-route>",
        )
        pwd = password.strip() or None
        ensure_page_limit(saved_file, pwd, "pdf-to-ppt")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Sunum", "pptx")
        output_path = workdir / output_name

        def _run(progress_cb):
            ptx.pdf_to_pptx(sp, str(output_path), password=pwd, progress_callback=progress_cb)
            return output_path

        def _store(outp: Path):
            return save_result_from_file(
                outp,
                outp.name,
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                user_id=user_id,
                thumbnail_png=None,
                tool="pdf-to-ppt",
            )

        job_id = create_conversion_job(
            run=_run,
            store_result=_store,
            workdir=workdir,
            owner_id=user_id,
            saas_gating=_saas_gating_from_check(decision),
            running_message="Sunuma dönüştürülüyor...",
            done_message="Sunumunuz hazır.",
            fail_message="Sunuma dönüştürme başarısız oldu.",
        )
        return {"job_id": job_id, "saasGating": _saas_gating_from_check(decision)}
    except Exception as error:
        cleanup_and_raise(workdir, error)


@router.post("/pdf-to-excel/start")
async def pdf_to_excel_start(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
):
    """PDF -> Excel dönüşümünü ARKA PLANDA başlatır ve iş numarası döner.

    NEDEN AYRI BİR UÇ: Dönüşüm, sayfa sayısına göre dakikalar sürebiliyor.
    Eski uç (`POST /pdf-to-excel`) cevabı üretene kadar bağlantıyı açık
    tutuyordu; bağlantı koptuğunda (mobil ağ, ara sunucu zaman aşımı, sekmenin
    uykuya geçmesi) yapılan iş boşa gidiyor ve kullanıcı ilerleme çubuğunun
    sonunda süresiz takılı kalıyordu.

    Burada istek hemen yanıtlanır. İstemci `GET /api/jobs/{job_id}` ile gerçek
    sayfa ilerlemesini okur; iş bitince aynı yanıtta çıktının kimliği döner ve
    mevcut indirme akışı değişmeden çalışır.

    Eski uç GERİYE DÖNÜK UYUMLULUK için duruyor; önbellekte eski sürümü olan
    tarayıcılar çalışmaya devam etsin.
    """
    decision = await entitlement_check(token, "pdf-to-excel")
    user_id = await saas_current_user_id(token)
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(
            saved_file,
            filename=getattr(file, "filename", None) or "<?>",
            client_ip="<from-route>",
        )
        output_name = format_derived_filename(file.filename or saved_file.name, "Excel", "xlsx")
        output_path = workdir / output_name
        pwd = password.strip() or None
        ocr_info: dict = {}
        ocr_limit = _ocr_page_limit(decision)

        def _run(progress_cb):
            engine.pdf_text_to_excel(
                str(saved_file),
                str(output_path),
                progress_callback=progress_cb,
                preserve_tables=True,
                password=pwd,
                ocr_max_pages=ocr_limit,
                bilgi=ocr_info,
            )
            return output_path

        def _store(outp: Path):
            return save_result_from_file(
                outp,
                outp.name,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                user_id=user_id,
                thumbnail_png=None,
                tool="pdf-to-excel",
            )

        job_id = create_conversion_job(
            run=_run,
            store_result=_store,
            workdir=workdir,
            owner_id=user_id,
            saas_gating=_saas_gating_from_check(decision),
            extra=ocr_info,
            running_message="Excel'e dönüştürülüyor...",
            done_message="Excel dosyanız hazır.",
            fail_message="Excel'e dönüştürme başarısız oldu.",
        )
        return {"job_id": job_id, "saasGating": _saas_gating_from_check(decision)}
    except Exception as error:
        # İş başlatılamadıysa geçici klasörü hemen temizle. Başlatıldıysa
        # temizlik işin kendi sonunda yapılır (dosya hâlâ kullanılıyor).
        cleanup_and_raise(workdir, error)


def _ocr_page_limit(decision: dict) -> int | None:
    """Planın belge başına taranmış-sayfa (OCR) sınırı. Karar Node'dan gelir (``ocrPageLimit``; panelden değişir);
    alan yoksa ya da geçersizse None → motorun eski sunucu sınırı geçerli."""
    v = decision.get("ocrPageLimit")
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 else None


def _parse_compress_target(target_kb: int, allow_rasterize: str) -> tuple[int, bool]:
    """Hedef boyut alanlarını doğrular. Döner: (hedef_bayt — 0 = hedef yok, görüntüye çevirme izni)."""
    if not target_kb:
        return 0, False
    # Motorun sınırlarıyla aynı: 20 KB … 200 MB.
    if target_kb < 20 or target_kb > 200 * 1024:
        raise HTTPException(status_code=400, detail="Hedef boyut 20 KB ile 200 MB arasında olmalıdır.")
    return int(target_kb) * 1024, (allow_rasterize or "").strip().lower() in ("1", "true", "on", "yes")


def _require_target_size_allowed(target_bytes: int, decision: dict) -> None:
    """Hedef boyut (örn. 200 KB) yalnız Başlangıç ve üstünde (panelden değişir). Hazır 3 seviye herkese açık.

    Karar Node'dan gelir (``targetSizeAllowed``). GÜVENLİ VARSAYILAN: alan yoksa ya da ``True`` değilse kapı KAPALI
    kalır (eksik/bozuk yanıt asla kapıyı açmaz). Mesaj yalnız gerçekten ücretsiz/misafir için "Başlangıç ve üstü" der;
    ücretli üyede alan eksikse "doğrulanamadı", panel eşiği daha yüksekse "paketinde açık değil" denir."""
    if not target_bytes:
        return
    allowed = decision.get("targetSizeAllowed")
    if allowed is True:
        return
    plan = str(decision.get("plan") or "").upper()
    paid = plan in ("STARTER", "PLUS", "PRO", "BUSINESS")
    if allowed is None:
        if paid:
            raise HTTPException(
                status_code=503,
                detail="Paket bilgin şu an doğrulanamadı. Lütfen birkaç saniye sonra yeniden dene.",
            )
        detail = "Tam istediğin boyuta sıkıştırma Başlangıç ve üstü paketlerde açık. Hazır kalite seviyeleri herkese açık."
        raise HTTPException(status_code=403, detail=detail)
    if paid:
        raise HTTPException(
            status_code=403,
            detail="Tam istediğin boyuta sıkıştırma mevcut paketinde açık değil; daha üst bir pakette açık. Hazır kalite seviyeleri herkese açık.",
        )
    raise HTTPException(
        status_code=403,
        detail="Tam istediğin boyuta sıkıştırma Başlangıç ve üstü paketlerde açık. Hazır kalite seviyeleri herkese açık.",
    )


@router.post("/compress/start")
async def compress_pdf_start(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
    quality: str = Form(default="auto"),
    target_kb: int = Form(default=0),
    allow_rasterize: str = Form(default=""),
):
    """Sıkıştırmayı ARKA PLANDA başlatır.

    NEDEN: Ölçümde 150 sayfalık bir belge 69 saniye sürüyor. Tek istekte
    beklenirken ekranda yalnızca "işlem sürüyor" yazıyor; bir dakikayı aşan
    sessiz bekleme kullanıcının sekmeyi kapattığı yer. Arka plan işinde ilerleme
    gösterilir ve bağlantı kopsa bile iş sunucuda devam eder.
    """
    target_bytes, want_raster = _parse_compress_target(target_kb, allow_rasterize)
    decision = await entitlement_check(token, "compress")
    _require_target_size_allowed(target_bytes, decision)
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Sıkıştırılmış", "pdf")
        output_path = workdir / output_name
        pwd = password.strip() or None
        user_id = await saas_current_user_id(token)
        q = quality if quality in ("auto", "low", "medium", "high") else "auto"

        def _run(progress_cb):
            if target_bytes:
                info = engine.compress_pdf_to_target(
                    sp, str(output_path), target_bytes,
                    password=pwd, allow_rasterize=want_raster, progress_callback=progress_cb,
                )
                if info.get("rasterized"):
                    # Sayfalar görüntüye çevrildi → yazı artık seçilemez. Arayüz bunu dosya
                    # adındaki "-görüntü" işaretinden tanıyıp kullanıcıya açıkça söyler.
                    marked = workdir / format_derived_filename(
                        file.filename or saved_file.name, "Sıkıştırılmış-görüntü", "pdf"
                    )
                    output_path.replace(marked)
                    return marked
                return output_path
            engine.compress_pdf(sp, str(output_path), progress_callback=progress_cb, password=pwd, quality=q)
            return output_path

        def _store(outp: Path):
            _maybe_watermark_pdf(outp, bool(decision.get("watermarkEnabled", False)))
            thumb = None
            try:
                thumb = generate_blurred_pdf_thumbnail_from_path(outp)
            except OSError:
                thumb = None
            return save_result_from_file(
                outp,
                outp.name,
                "application/pdf",
                user_id=user_id,
                thumbnail_png=thumb,
                tool="compress",
            )

        job_id = create_conversion_job(
            run=_run,
            store_result=_store,
            workdir=workdir,
            owner_id=user_id,
            saas_gating=_saas_gating_from_check(decision),
            running_message="PDF sıkıştırılıyor...",
            done_message="Sıkıştırılmış PDF hazır.",
            fail_message="Sıkıştırma başarısız oldu.",
        )
        return {"job_id": job_id, "saasGating": _saas_gating_from_check(decision)}
    except Exception as error:
        cleanup_and_raise(workdir, error)


@router.post("/compress")
async def compress_pdf(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    password: str = Form(default=""),
    quality: str = Form(default="auto"),
    target_kb: int = Form(default=0),
    allow_rasterize: str = Form(default=""),
):
    """Result-store: build preview; credits are charged on
    ``GET /api/pdf/result/{id}/download`` (not on this POST)."""
    target_bytes, want_raster = _parse_compress_target(target_kb, allow_rasterize)
    decision = await entitlement_check(token, "compress")
    _require_target_size_allowed(target_bytes, decision)

    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Sıkıştırılmış", "pdf")
        output_path = workdir / output_name
        out_str = str(output_path)
        pwd = password.strip() or None
        user_id = await saas_current_user_id(token)

        q = quality if quality in ("auto", "low", "medium", "high") else "auto"

        def _compress_and_store() -> Any:
            if target_bytes:
                info = engine.compress_pdf_to_target(
                    sp, out_str, target_bytes, password=pwd, allow_rasterize=want_raster
                )
                outp = Path(out_str)
                if info.get("rasterized"):
                    marked = workdir / format_derived_filename(
                        file.filename or saved_file.name, "Sıkıştırılmış-görüntü", "pdf"
                    )
                    outp.replace(marked)
                    outp = marked
            else:
                engine.compress_pdf(sp, out_str, password=pwd, quality=q)
                outp = Path(out_str)
            _maybe_watermark_pdf(outp, bool(decision.get("watermarkEnabled", False)))
            thumb = None
            try:
                thumb = generate_blurred_pdf_thumbnail_from_path(outp)
            except OSError:
                thumb = None
            return save_result_from_file(
                outp,
                outp.name,
                "application/pdf",
                user_id=user_id,
                thumbnail_png=thumb,
                tool="compress",
            )

        handle = await run_sandboxed(_compress_and_store)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


_BATCH_ALLOWED_TOOLS = frozenset({
    "compress",
    "pdf-to-word",
    "pdf-to-excel",
    "word-to-pdf",
    "excel-to-pdf",
    "encrypt",
    "pdf-to-text",
    "repair-pdf",
    "page-numbers",
    "watermark",
    "image-to-pdf",
    "pdf-to-image",
    "ppt-to-pdf",
    "pdf-to-ppt",
})


@router.post("/batch")
async def batch_process(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    files: list[UploadFile] = File(...),
    tool_type: str = Form(...),
    password: str = Form(default=""),
    quality: str = Form(default="auto"),
    user_password: str = Form(default=""),
    input_password: str = Form(default=""),
    watermark_text: str = Form(default=""),
    watermark_color: str = Form(default="#000000"),
    watermark_font: str = Form(default="helv"),
    watermark_opacity: str = Form(default="0.5"),
    start_at: str = Form(default="1"),
    position: str = Form(default="bottom-right"),
    fmt: str = Form(default="plain"),
    image_format: str = Form(default="png"),
    # Tek dosyalık uçlarla AYNI alan adları: ayrışırlarsa ayar sessizce yok sayılır.
    watermark_rotation: str = Form(default="45"),
    watermark_size: str = Form(default="70"),
    from_page: str = Form(default="1"),
    to_page: str = Form(default="0"),
    font_size: str = Form(default="9"),
    color: str = Form(default="#666666"),
    pages: str = Form(default=""),
    header_footer_json: str = Form(default=""),
    accept_language: str | None = Header(default=None),
):
    """Birden fazla dosyayı aynı araçla işle; sonuçları ZIP olarak döndür."""
    tool_type = tool_type.strip().lower()
    if tool_type not in _BATCH_ALLOWED_TOOLS:
        raise HTTPException(status_code=400, detail=f"Toplu işlem için desteklenmeyen araç: {tool_type}")
    if len(files) < 2:
        raise HTTPException(status_code=400, detail="Toplu işlem için en az 2 dosya gerekli.")
    if len(files) > 50:
        raise HTTPException(status_code=400, detail="En fazla 50 dosya toplu işlenebilir.")

    decision = await entitlement_check(token, tool_type, file_count=len(files))
    if not decision.get("allowed"):
        raise HTTPException(
            status_code=402,
            detail=decision.get("reason", "batch_not_allowed"),
        )

    user_id = await saas_current_user_id(token)
    pwd = password.strip() or None
    q = quality if quality in ("auto", "low", "medium", "high") else "auto"
    u_pwd = user_password.strip()
    i_pwd = input_password.strip() or None

    wm_text = watermark_text.strip()
    wm_color = watermark_color.strip() or "#000000"
    wm_font = watermark_font.strip() or "helv"
    wm_opacity = watermark_opacity.strip() or "0.5"

    page_start = start_at.strip() or "1"
    page_pos = position.strip() or "footer"
    page_fmt = fmt.strip() or "plain"
    img_fmt = image_format.strip() or "png"

    def _sayi(v: str, varsayilan: float) -> float:
        try:
            return float(str(v).strip())
        except (TypeError, ValueError):
            return varsayilan

    wm_rot = _sayi(watermark_rotation, 45.0)
    wm_size = _sayi(watermark_size, 70.0)
    pg_from = int(_sayi(from_page, 1))
    pg_to = int(_sayi(to_page, 0))
    pn_size = _sayi(font_size, 9.0)
    pn_color = color.strip() or "#666666"
    # PDF→görsel: kullanıcının seçtiği çözünürlük (tek dosyalık uçla aynı tablo).
    img_dpi = {"ekran": 150, "normal": 300, "baski": 400}.get(quality.strip(), 300)
    img_pages = None
    if tool_type == "pdf-to-image" and pages.strip():
        from app.core.operations import parse_pages_text

        img_pages = parse_pages_text(pages)

    workdir = create_workdir()
    try:
        output_paths: list[tuple[Path, str]] = []

        _office_tools = {"word-to-pdf", "excel-to-pdf", "ppt-to-pdf"}
        total_bytes = 0
        for idx, upload in enumerate(files):
            orig_name = Path(upload.filename or f"file_{idx}.pdf").name
            unique_name = f"{idx:04d}__{orig_name}"
            if tool_type in _office_tools:
                saved = await save_office_upload(upload, workdir, filename=unique_name, max_bytes=max_bytes_from_decision(decision))
            elif tool_type == "image-to-pdf":
                saved = await save_any_upload(upload, workdir, filename=unique_name, max_bytes=max_bytes_from_decision(decision))
            else:
                saved = await save_upload(upload, workdir, filename=unique_name, max_bytes=max_bytes_from_decision(decision))
                # Tek dosyalık uçlarla aynı denetim: bozuk PDF boş sayfalarla "başarılı" dönmesin.
                try:
                    validate_pdf_before_processing(saved, filename=orig_name, allow_damaged=tool_type == "repair-pdf")
                except HTTPException as exc:
                    raise HTTPException(status_code=exc.status_code, detail=f"«{orig_name}»: {exc.detail}") from exc
            total_bytes = add_to_upload_total(total_bytes, saved, max_bytes_from_decision(decision))
            sp = str(saved)

            # Tek dosyalık uçlardaki sayfa sınırı toplu işlemde de geçerlidir.
            if tool_type in ("pdf-to-word", "pdf-to-ppt"):
                try:
                    ensure_page_limit(saved, pwd, tool_type)
                except HTTPException as exc:
                    raise HTTPException(status_code=exc.status_code, detail=f"«{orig_name}»: {exc.detail}") from exc

            def _process_one(sp=sp, orig_name=orig_name, idx=idx) -> tuple[Path, str]:
                if tool_type == "compress":
                    out_name = format_derived_filename(orig_name, "Sıkıştırılmış", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.compress_pdf(sp, str(out_path), password=pwd, quality=q)
                    return out_path, out_name
                elif tool_type == "pdf-to-word":
                    out_name = format_derived_filename(orig_name, "Word", "docx")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.pdf_to_word(sp, str(out_path), password=pwd)
                    return out_path, out_name
                elif tool_type == "pdf-to-excel":
                    out_name = format_derived_filename(orig_name, "Excel", "xlsx")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.pdf_text_to_excel(
                        sp, str(out_path), preserve_tables=True, password=pwd, ocr_max_pages=_ocr_page_limit(decision),
                    )
                    return out_path, out_name
                elif tool_type == "word-to-pdf":
                    out_name = format_derived_filename(orig_name, "PDF", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.word_to_pdf(sp, str(out_path))
                    return out_path, out_name
                elif tool_type == "excel-to-pdf":
                    out_name = format_derived_filename(orig_name, "PDF", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.excel_to_pdf(sp, str(out_path), number_locale=locale_from_accept_language(accept_language))
                    return out_path, out_name
                elif tool_type == "encrypt":
                    if not u_pwd:
                        raise ValueError("Şifrelemek için çıktı parolası gerekli.")
                    out_name = format_derived_filename(orig_name, "Şifreli", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    engine.encrypt_pdf(sp, str(out_path), user_password=u_pwd, input_password=i_pwd)
                    return out_path, out_name
                elif tool_type == "pdf-to-text":
                    out_name = format_derived_filename(orig_name, "Metin", "txt")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.pdf_to_text(sp, str(out_path), password=pwd)
                    return out_path, out_name
                elif tool_type == "repair-pdf":
                    out_name = format_derived_filename(orig_name, "Onarılmış", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.repair_pdf(sp, str(out_path), password=pwd)
                    return out_path, out_name
                elif tool_type == "page-numbers":
                    out_name = format_derived_filename(orig_name, "Numaralı", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    from app.api.tool_routes_extra import _hf_slotlari, _uygula_numara_ve_bilgi

                    _uygula_numara_ve_bilgi(
                        sp, str(out_path), orig_name, _hf_slotlari(header_footer_json),
                        start_at=int(page_start), position=page_pos, password=pwd, fmt=page_fmt,
                        font_size=pn_size, color=pn_color, from_page=pg_from, to_page=pg_to,
                    )
                    return out_path, out_name
                elif tool_type == "watermark":
                    out_name = format_derived_filename(orig_name, "Filigran", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.add_watermark_text(
                        sp, str(out_path), wm_text, opacity=float(wm_opacity), password=pwd,
                        font_name=wm_font, font_color=wm_color,
                        rotation=wm_rot, size_pct=wm_size, from_page=pg_from, to_page=pg_to,
                    )
                    return out_path, out_name
                elif tool_type == "image-to-pdf":
                    out_name = format_derived_filename(orig_name, "PDF", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.images_to_pdf([sp], str(out_path))
                    return out_path, out_name
                elif tool_type == "pdf-to-image":
                    # PDF çok sayfalı → sayfa başına görsel; her girdi bir ZIP olur (toplu çıktıda
                    # zip-içinde-zip). Tek-görsel motor fonksiyonu yok; pdf_to_images_zip kullanılır.
                    out_name = format_derived_filename(orig_name, "Görüntü", "zip")
                    sub = workdir / f"img_{idx:04d}"
                    sub.mkdir(parents=True, exist_ok=True)
                    zip_out = ptx.pdf_to_images_zip(
                        sp, str(sub), image_format=img_fmt, dpi=img_dpi, password=pwd, pages=img_pages,
                    )
                    # Benzersiz ada taşı — dış zip arcname=basename kullanıyor; sabit "sayfalar.zip"
                    # birden çok girdide çakışırdı.
                    dest = workdir / f"{idx:04d}_{out_name}"
                    Path(zip_out).replace(dest)
                    return dest, out_name
                elif tool_type == "ppt-to-pdf":
                    out_name = format_derived_filename(orig_name, "PDF", "pdf")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.pptx_to_pdf(sp, str(out_path))
                    return out_path, out_name
                elif tool_type == "pdf-to-ppt":
                    out_name = format_derived_filename(orig_name, "PowerPoint", "pptx")
                    out_path = workdir / f"{idx:04d}_{out_name}"
                    ptx.pdf_to_pptx(sp, str(out_path), password=pwd)
                    return out_path, out_name
                raise ValueError(f"Bilinmeyen araç: {tool_type}")

            result_path, result_name = await run_sandboxed(_process_one)
            output_paths.append((result_path, result_name))

        zip_name = f"toplu_{tool_type.replace('-', '_')}.zip"
        # ZIP içindeki adlar temiz çıktı adı olsun ("0003_belge.pdf" gibi sıra öneki görünmesin);
        # aynı ad iki kez çıkarsa " (2)" eklenir.
        zip_path = workdir / zip_name
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            kullanilan: set[str] = set()
            for out_file, shown_name in output_paths:
                arc = Path(shown_name).name or out_file.name
                stem, ext = Path(arc).stem, Path(arc).suffix
                sayac = 2
                while arc.lower() in kullanilan:
                    arc = f"{stem} ({sayac}){ext}"
                    sayac += 1
                kullanilan.add(arc.lower())
                archive.write(out_file, arcname=arc)

        def _store_zip():
            return save_result_from_file(
                zip_path,
                zip_path.name,
                "application/zip",
                user_id=user_id,
                thumbnail_png=None,
                tool=f"batch-{tool_type}",
            )

        handle = await run_sandboxed(_store_zip)
        # Her dosya bir işlem sayılır: ilki indirmede, kalanı burada düşülür.
        await charge_batch_extra(token, tool_type, len(output_paths))
        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": False,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


def _split_advanced_to_result_store(
    workdir: Path,
    sp: str,
    file_base_name: str,
    mode: str,
    password: str | None,
    user_id: str,
    *,
    every_n: int,
    max_mb: float,
    watermark_enabled: bool = False,
) -> Any:
    """Gelişmiş bölme (her N sayfa / boyuta göre / yer imine göre): parçaları ZIP'e koyar."""
    from pathlib import Path as P

    base = P(file_base_name).stem or "belge"
    klasor = workdir / "parcalar"
    sonuc = ptx.split_pdf_advanced(
        sp, str(klasor), mode, every_n=every_n, max_mb=max_mb, base_name=base, password=password,
    )
    yollar = [P(x) for x in sonuc["dosyalar"]]
    for y in yollar:
        _maybe_watermark_pdf(y, watermark_enabled)
    if sonuc.get("asan"):
        # Tek başına sınırı aşan sayfalar kendi dosyalarına konur ve kullanıcıya ZIP içinde bildirilir.
        uyari = klasor / "UYARI - sinir asan sayfalar.txt"
        uyari.write_text(
            f"Aşağıdaki sayfalar tek başına {max_mb:g} MB sınırını aştığı için kendi dosyalarına konuldu "
            "(dosya boyutu sınırdan büyüktür):\n\n"
            + "\n".join(f"- Sayfa {n}" for n in sonuc["asan"])
            + "\n\nBu sayfaları küçültmek için PDF Sıkıştır aracını kullanabilirsiniz.\n",
            encoding="utf-8",
        )
        yollar.append(uyari)
    zip_path = create_zip_archive(workdir / f"{base}_bolunmus.zip", yollar)
    try:
        thumb = generate_blurred_pdf_thumbnail_from_path(P(str(sp)))
    except OSError:
        thumb = None
    return save_result_from_file(
        zip_path, zip_path.name, "application/zip", user_id=user_id, thumbnail_png=thumb, tool="split",
    )


def _split_to_result_store(
    workdir: Path,
    sp: str,
    pages: list[int],
    file_base_name: str,
    mode: str,
    password: str | None,
    user_id: str,
    watermark_enabled: bool = False,
) -> Any:
    """CPU-bound: build split output bytes + blurred preview; returns ResultHandle."""
    from pathlib import Path as P

    if mode == "single":
        output_name = format_split_single_filename(file_base_name, pages)
        output_path = workdir / output_name
        engine.extract_pages(sp, pages, str(output_path), password=password)
        _maybe_watermark_pdf(output_path, watermark_enabled)
        thumb = generate_blurred_pdf_thumbnail_from_path(output_path)
        return save_result_from_file(
            output_path,
            output_path.name,
            "application/pdf",
            user_id=user_id,
            thumbnail_png=thumb,
            tool="split",
        )

    output_folder = workdir / "separate-pages"
    output_folder.mkdir(parents=True, exist_ok=True)
    generated_paths = engine.extract_pages_separate(sp, pages, str(output_folder), password=password)
    renamed_paths = []
    for page_number, raw_path in zip(pages, generated_paths):
        current_path = P(str(raw_path))
        renamed = current_path.with_name(format_split_page_filename(file_base_name, page_number))
        current_path.replace(renamed)
        renamed_paths.append(renamed)
    zip_name = format_split_zip_filename(file_base_name, pages)
    zip_path = create_zip_archive(workdir / zip_name, renamed_paths)
    try:
        thumb = generate_blurred_pdf_thumbnail_from_path(P(str(sp)))
    except OSError:
        thumb = None
    return save_result_from_file(
        zip_path,
        zip_path.name,
        "application/zip",
        user_id=user_id,
        thumbnail_png=thumb,
        tool="split",
    )


@router.post("/encrypt")
async def encrypt_pdf(
    token: Annotated[str, Depends(extract_pdf_access_token)],
    file: UploadFile = File(...),
    user_password: str = Form(...),
    input_password: str = Form(default=""),
):
    user_password = user_password.strip()
    if not user_password:
        raise HTTPException(status_code=400, detail="Cikti PDF icin parola girmek zorunludur.")

    decision = await entitlement_check(token, "encrypt")
    workdir = create_workdir()
    try:
        saved_file = await save_upload(file, workdir, max_bytes=max_bytes_from_decision(decision))
        validate_pdf_before_processing(saved_file, filename=getattr(file, "filename", None) or "<?>", client_ip="<from-route>")
        sp = str(saved_file)
        output_name = format_derived_filename(file.filename or saved_file.name, "Şifreli", "pdf")
        output_path = workdir / output_name
        await run_sandboxed(
            engine.encrypt_pdf,
            sp,
            str(output_path),
            user_password=user_password,
            input_password=input_password.strip() or None,
        )
        user_id = await saas_current_user_id(token)

        def _store():
            outp = Path(str(output_path))
            _maybe_watermark_pdf(outp, bool(decision.get("watermarkEnabled", False)))
            # ÖNİZLEME KAYNAK DOSYADAN ÜRETİLİR.
            #
            # Çıktı parola korumalı olduğu için açılamıyor; önizleme üreticisi
            # onu her denediğinde hata kaydı düşüyordu (Sentry: "document closed
            # or encrypted") ve kullanıcı da önizlemesiz kalıyordu. Şifrelenmemiş
            # kaynak zaten aynı belge; önizleme ondan üretilir (bulanık + filigranlı).
            thumb_png = None
            try:
                thumb_png = generate_blurred_pdf_thumbnail_from_path(Path(sp))
            except OSError:
                thumb_png = None
            return save_result_from_file(
                outp,
                outp.name,
                "application/pdf",
                user_id=user_id,
                thumbnail_png=thumb_png,
                tool="encrypt",
            )

        handle = await run_sandboxed(_store)

        return {
            "result_id": handle.result_id,
            "filename": handle.filename,
            "mime": handle.mime,
            "size_bytes": handle.size_bytes,
            "has_thumbnail": handle.has_thumbnail,
            "saasGating": _saas_gating_from_check(decision),
        }
    except Exception as error:
        cleanup_and_raise(workdir, error)
    finally:
        if workdir.exists():
            cleanup_path(workdir)


# ---------------------------------------------------------------------------
# Result store: preview (FREE) and download (access-gated).
# ---------------------------------------------------------------------------


@router.get("/pdf/result/{result_id}/preview")
@limiter.exempt
async def preview_result(
    result_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Preview metadata for a processed result. FREE — does NOT call
    ``saas_check_access``. Ownership is still enforced so one user cannot
    enumerate another user's results.
    """
    user_id = await saas_current_user_id(token)
    read = get_result(result_id, user_id)
    meta = read_meta_only(result_id)
    await _require_tool_unlocked(token, str(meta.get("tool") or "compress"))
    created = float(meta.get("created_at") or 0.0)
    created_iso: str | None = None
    if created > 0:
        created_iso = datetime.fromtimestamp(created, tz=timezone.utc).isoformat()
    thumbnail_url = (
        f"/api/pdf/result/{result_id}/preview/thumbnail" if read.thumbnail_path else None
    )
    return {
        "result_id": result_id,
        "filename": read.filename,
        "mime": read.mime,
        "size_bytes": read.size_bytes,
        "has_thumbnail": read.thumbnail_path is not None,
        "thumbnail_url": thumbnail_url,
        "created_at": created,
        "created_at_iso": created_iso,
    }


@router.get("/pdf/result/{result_id}/preview/thumbnail")
@limiter.exempt
async def preview_result_thumbnail(
    result_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Serve the blurred preview PNG. FREE — no ``saas_check_access``."""
    user_id = await saas_current_user_id(token)
    read = get_result(result_id, user_id)
    await _require_tool_unlocked(token, str(read_meta_only(result_id).get("tool") or "compress"))
    if read.thumbnail_path is None:
        raise HTTPException(status_code=404, detail="Thumbnail not available.")
    return FileResponse(path=str(read.thumbnail_path), media_type="image/png")


@router.get("/pdf/result/{result_id}/preview/hero")
@limiter.exempt
async def preview_result_hero(
    result_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Large watermarked first-page preview for gated-download modal (FREE, owner-only)."""
    user_id = await saas_current_user_id(token)
    read = get_result(result_id, user_id)
    await _require_tool_unlocked(token, str(read_meta_only(result_id).get("tool") or "compress"))
    async with _preview_source(result_id, read) as src:
        png = await _safe_preview(generate_hero_watermarked_preview_png_queued_from_path(src))
    if not png:
        raise HTTPException(status_code=404, detail="Preview could not be generated.")
    return Response(content=png, media_type="image/png")


@router.get("/pdf/result/{result_id}/preview/pdf")
@limiter.exempt
async def preview_result_pdf(
    result_id: str,
    token: Annotated[str, Depends(extract_bearer_header_only)],
):
    """Sahibine özel çok sayfalı önizleme (inline). FİLİGRANLI ve düşük
    çözünürlüklü bir kopya döner; kota düşmez, sonucu silmez. Ham çıktı burada
    servis edilmez — aksi halde önizleme penceresi indirme kapısını atlatıyordu."""
    await saas_session_ok(token)
    user_id = await saas_current_user_id(token)
    meta = read_meta_only(result_id)
    if str(meta.get("user_id")) != str(user_id):
        raise HTTPException(status_code=403, detail="Forbidden")
    mime_meta = str(meta.get("mime") or "").lower().strip()
    read = get_result(result_id, user_id)
    await _require_tool_unlocked(token, str(meta.get("tool") or "compress"))
    if not _result_payload_looks_like_pdf(mime_meta, read.filename, read.payload_path):
        raise HTTPException(status_code=404, detail="Bu çıktı için PDF önizlemesi yok.")
    async with _preview_source(result_id, read) as src:
        preview = await _safe_preview(generate_watermarked_preview_pdf_queued_from_path(src))
    if not preview:
        raise HTTPException(status_code=404, detail="Önizleme oluşturulamadı.")
    disp = {"Content-Disposition": content_disposition(read.filename, disposition="inline")}
    return Response(content=preview, media_type="application/pdf", headers=disp)


@router.get("/pdf/result/{result_id}/download")
async def download_result(
    result_id: str,
    background_tasks: BackgroundTasks,
    token: Annotated[str, Depends(extract_pdf_access_token)],
):
    """Limit kontrolü (``entitlement_check``) + dosya akışı. Kota indirme onayında
    (frontend ack) düşülür; bu sayede yarıda kalan indirmede hak yanmaz. Sonuç silinir."""

    user_id = await saas_current_user_id(token)
    meta = read_meta_only(result_id)
    if meta.get("user_id") != user_id:
        raise HTTPException(status_code=403, detail="Forbidden")

    tool = str(meta.get("tool") or "compress")
    # Kota (günlük/aylık hak) artık indirme ONAYINDA (frontend ack →
    # POST /api/entitlement/download-log/:id/ack) düşülür. Burada SADECE limitin
    # dolu olup olmadığı kontrol edilir; böylece indirme yarıda kalırsa hak yanmaz.
    decision = await entitlement_check(token, tool, reject_plan_locked=False)
    if not decision.get("allowed"):
        return JSONResponse(
            status_code=402,
            content={"error": "payment_required", "saasGating": _saas_gating_from_check(decision)},
        )

    read = get_result(result_id, user_id)
    # Parmak izi kaydı (non-fatal, arka plan) — silme görevinden ÖNCE çalışsın.
    background_tasks.add_task(
        record_output_proof,
        user_id,
        tool,
        result_id,
        sha256=meta.get("sha256"),
        size_bytes=meta.get("size_bytes"),
        produced_at=meta.get("created_at"),
        path=read.payload_path,
    )
    background_tasks.add_task(delete_result, result_id)
    # Kota: tarayıcı onayına güvenme; teslimden sonra sunucu da düşer (çift sayım yok).
    background_tasks.add_task(
        settle_download, token, result_id, tool, meta.get("size_bytes"), meta.get("page_count")
    )

    # S3 backend: download from S3 and stream to browser (avoids CORS issues).
    # Local backend: return local file path.
    if read.presigned_url:
        from fastapi.responses import StreamingResponse
        from app.core.result_store import _get_s3, _s3_bucket, _PAYLOAD_FILENAME

        try:
            s3 = _get_s3()
            resp = s3.get_object(Bucket=_s3_bucket(), Key=f"{result_id}/{_PAYLOAD_FILENAME}")
            return StreamingResponse(
                resp["Body"].iter_chunks(8192),
                media_type=read.mime,
                headers={
                    "Content-Disposition": content_disposition(read.filename),
                    **(build_pdf_download_headers(saas_gating=_saas_gating_from_check(decision)) or {}),
                },
            )
        except Exception as e:
            logger.error("download_result S3 fetch failed result_id=%s: %s", result_id, e)
            raise HTTPException(status_code=500, detail="Download failed.")

    return FileResponse(
        path=str(read.payload_path),
        filename=read.filename,
        media_type=read.mime,
        headers=build_pdf_download_headers(saas_gating=_saas_gating_from_check(decision)) or None,
    )
