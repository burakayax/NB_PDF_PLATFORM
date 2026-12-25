"""Web katmanının dosya yükleme, geçici dosya ve çıktı adlandırma işlerini yönetir.

Bu dosya arayüz ile PDF motoru arasındaki düşük seviyeli yardımcıları toplar.
İndirme adı, geçici klasör veya ortak hata biçimi değişecekse ilk bakılacak yer burasıdır.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any, Iterable

from fastapi import BackgroundTasks, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.core import mem_gate
from app.core.tool_errors import public_message_for_exception

logger = logging.getLogger(__name__)

REPO_ROOT = Path(__file__).resolve().parents[4]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from src import pdf_engine  # noqa: E402


def get_engine():
    """UI'den bağımsız PDF motorunu tek noktadan döndürür."""
    return pdf_engine


def create_workdir(prefix: str = "nbpdf-web-") -> Path:
    """Her istek için ayrı bir geçici çalışma klasörü açar."""
    return Path(tempfile.mkdtemp(prefix=prefix))


_DEFAULT_MAX_UPLOAD_BYTES = 200 * 1024 * 1024  # 200 MB fallback (kimlik doğrulanmamış / plan bilinmiyor)

_UNSET: object = object()  # max_bytes parametresi verilmedi sentinel'i


def max_bytes_from_decision(decision: dict) -> int | None:
    """Entitlement check kararından izin verilen maksimum yükleme bayt sayısını döndürür.
    999999 veya belirtilmemişse None (sınırsız) döner; aksi hâlde bayt cinsinden limit.
    """
    mb = decision.get("fileSizeLimitMB") if isinstance(decision, dict) else None
    if mb is None or mb >= 999999:
        return None  # sınırsız
    return int(mb) * 1024 * 1024


_ALLOWED_CONTENT_TYPES = frozenset({
    "application/pdf",
    "application/x-pdf",
    "application/acrobat",
    "application/vnd.pdf",
    "text/pdf",
    "text/x-pdf",
    "application/octet-stream",
    "binary/octet-stream",
    "",  # Bazı tarayıcılar content-type göndermez; magic byte kontrolü devreye girer
})

_ALLOWED_OFFICE_CONTENT_TYPES = frozenset({
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/msword",
    "application/vnd.ms-excel",
    "application/octet-stream",
    "binary/octet-stream",
})

_PDF_MAGIC = b"%PDF-"

_OFFICE_EXTENSIONS = frozenset({
    # Word
    ".docx", ".doc", ".docm", ".dotx", ".dotm", ".odt", ".rtf",
    # Excel
    ".xlsx", ".xls", ".xlsm", ".xlsb", ".xltx", ".xltm", ".ods", ".csv",
    # PowerPoint
    ".pptx", ".ppt", ".pptm", ".potx", ".potm", ".odp",
})


def add_to_upload_total(total_bytes: int, saved: Path, max_bytes: int | None) -> int:
    """Çok dosyalı işlemlerde plan sınırı dosyaların TOPLAMI içindir. Yeni toplamı döndürür;
    sınır aşılırsa 413 verir (arayüzdeki toplam uyarısının sunucu karşılığı)."""
    from fastapi import HTTPException
    total = total_bytes + saved.stat().st_size
    if max_bytes is not None and total > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"Eklediğiniz dosyaların toplamı {limit_mb} MB'ı aşıyor. {limit_mb} MB sınırı her dosya için ayrı değil, tüm dosyaların toplamı içindir; listeden dosya çıkarıp tekrar deneyin.")
    return total


async def save_upload(upload: UploadFile, workdir: Path, filename: str | None = None, max_bytes: object = _UNSET) -> Path:
    """Tarayıcıdan gelen dosyayı diske yazar ve işlem motoruna uygun hale getirir.

    max_bytes=_UNSET (varsayılan) → 200 MB fallback
    max_bytes=None               → sınırsız (Business / sınırsız plan)
    max_bytes=<int>              → belirtilen bayt limiti
    """
    from fastapi import HTTPException
    content_type = (upload.content_type or "").split(";")[0].strip().lower()
    if content_type not in _ALLOWED_CONTENT_TYPES:
        raise HTTPException(status_code=415, detail=f"Yalnızca PDF dosyaları kabul edilmektedir. (content_type={content_type!r})")

    effective_max: int | None = _DEFAULT_MAX_UPLOAD_BYTES if max_bytes is _UNSET else max_bytes  # type: ignore[assignment]

    # Dosya adında path traversal koruması: yalnızca basename kullan.
    raw_name = filename or upload.filename or "upload.bin"
    safe_name = Path(raw_name).name or "upload.bin"
    target_path = workdir / safe_name

    written = 0
    first_chunk = True
    with target_path.open("wb") as output:
        while True:
            chunk = upload.file.read(256 * 1024)
            if not chunk:
                break
            if first_chunk:
                first_chunk = False
                # PDF spec: %PDF- ilk 1024 byte içinde olmalı (byte 0'da olmak zorunda değil).
                # Bazı PDF oluşturucular BOM veya boşluk karakteri ekler.
                if _PDF_MAGIC not in chunk[:1024]:
                    output.close()
                    target_path.unlink(missing_ok=True)
                    raise HTTPException(status_code=415, detail="Yalnızca PDF dosyaları kabul edilmektedir.")
            written += len(chunk)
            if effective_max is not None and written > effective_max:
                output.close()
                target_path.unlink(missing_ok=True)
                limit_mb = effective_max // (1024 * 1024)
                raise HTTPException(status_code=413, detail=f"Bu dosya {limit_mb} MB'tan büyük. Planınızda dosya başına en fazla {limit_mb} MB yüklenebilir; dosyayı sıkıştırıp ya da bölüp tekrar deneyin.")
            output.write(chunk)
    await upload.close()
    mem_gate.note_upload(target_path)
    return target_path


_IMAGE_EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".gif", ".bmp", ".tiff", ".tif", ".webp"})


async def save_any_upload(upload: UploadFile, workdir: Path, filename: str | None = None, max_bytes: object = _UNSET) -> Path:
    """Herhangi bir dosyayı tip kontrolü yapmadan diske yazar."""
    from fastapi import HTTPException
    effective_max: int | None = _DEFAULT_MAX_UPLOAD_BYTES if max_bytes is _UNSET else max_bytes  # type: ignore[assignment]
    raw_name = filename or upload.filename or "upload.bin"
    safe_name = Path(raw_name).name or "upload.bin"
    target_path = workdir / safe_name

    written = 0
    with target_path.open("wb") as output:
        while True:
            chunk = upload.file.read(256 * 1024)
            if not chunk:
                break
            written += len(chunk)
            if effective_max is not None and written > effective_max:
                output.close()
                target_path.unlink(missing_ok=True)
                limit_mb = effective_max // (1024 * 1024)
                raise HTTPException(status_code=413, detail=f"Bu dosya {limit_mb} MB'tan büyük. Planınızda dosya başına en fazla {limit_mb} MB yüklenebilir; dosyayı sıkıştırıp ya da bölüp tekrar deneyin.")
            output.write(chunk)
    await upload.close()
    mem_gate.note_upload(target_path)
    return target_path


async def save_office_upload(upload: UploadFile, workdir: Path, filename: str | None = None, max_bytes: object = _UNSET) -> Path:
    """Word veya Excel dosyasını diske yazar; PDF magic byte kontrolü yapılmaz."""
    from fastapi import HTTPException
    effective_max: int | None = _DEFAULT_MAX_UPLOAD_BYTES if max_bytes is _UNSET else max_bytes  # type: ignore[assignment]
    raw_name = filename or upload.filename or "upload.bin"
    safe_name = Path(raw_name).name or "upload.bin"
    ext = Path(safe_name).suffix.lower()
    if ext not in _OFFICE_EXTENSIONS:
        raise HTTPException(
            status_code=415,
            detail=f"Desteklenmeyen dosya türü. Kabul edilen: {', '.join(sorted(_OFFICE_EXTENSIONS))}",
        )
    target_path = workdir / safe_name

    written = 0
    with target_path.open("wb") as output:
        while True:
            chunk = upload.file.read(256 * 1024)
            if not chunk:
                break
            written += len(chunk)
            if effective_max is not None and written > effective_max:
                output.close()
                target_path.unlink(missing_ok=True)
                limit_mb = effective_max // (1024 * 1024)
                raise HTTPException(status_code=413, detail=f"Bu dosya {limit_mb} MB'tan büyük. Planınızda dosya başına en fazla {limit_mb} MB yüklenebilir; dosyayı sıkıştırıp ya da bölüp tekrar deneyin.")
            output.write(chunk)
    await upload.close()
    if mem_gate.office_too_big(str(target_path)):
        target_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=413,
            detail="Bu dosya tek seferde PDF'e çevrilemeyecek kadar büyük (çok fazla satır ya da sayfa). "
            "Dosyayı bölüp parça parça çevirin. Hakkınız düşülmedi.",
        )
    mem_gate.note_upload(target_path)
    return target_path


def cleanup_path(path: str | Path) -> None:
    """İndirme bittikten sonra geçici dosya veya klasörü siler."""
    target = Path(path).resolve()
    temp_root = Path(tempfile.gettempdir()).resolve()
    if not str(target).startswith(str(temp_root)):
        logger.error("cleanup_path: güvenlik sınırı dışı yol reddedildi: %s", target)
        return
    if not target.exists():
        return
    if target.is_dir():
        try:
            shutil.rmtree(target)
        except Exception as exc:
            logger.warning("cleanup_path: rmtree başarısız: %s — %s", target, exc)
    else:
        try:
            target.unlink()
        except FileNotFoundError:
            pass
        except Exception as exc:
            logger.warning("cleanup_path: unlink başarısız: %s — %s", target, exc)


# ---------------------------------------------------------------------------
# AĞIR DÖNÜŞÜMLERDE SAYFA SINIRI
#
# Word ve PowerPoint dönüşümü sayfa başına ~1 sn sürer ve belleği sayfa sayısıyla
# büyütür. Küçük sunucuda (512 MB bellek, yarım işlemci) 3000+ sayfalık bir belge
# dakikalarca çalışıp belleği doldurur, sunucu düşer ve sitedeki HERKES "PDF
# sunucusuna ulaşılamadı" hatası alır. Bu yüzden iş başlamadan, açık bir mesajla
# reddedilir. Sınırlar ortam değişkeniyle değiştirilebilir.
# ---------------------------------------------------------------------------
_AGIR_ISLEM_SAYFA_SINIRI = {
    "pdf-to-word": ("NB_WORD_MAX_PAGES", 150, "Word'e dönüştürme"),
    "pdf-to-ppt": ("NB_PPT_MAX_PAGES", 150, "PowerPoint'e dönüştürme"),
}


# Büyük sunucuda (bellek kapısı bütçesi bunun üstündeyse; 2 GB'ta ~1400 MB) sınır yükselir.
# 500 sayfalık, her sayfası farklı taranmış belgeyle ölçüldü (2026-12-01).
_BUYUK_SUNUCU_BUTCE_MB = 900
_BUYUK_SUNUCU_SAYFA_SINIRI = 500


def _sayfa_siniri(tool: str) -> int:
    env_adi, varsayilan, _ad = _AGIR_ISLEM_SAYFA_SINIRI[tool]
    if mem_gate.get_gate().budget >= _BUYUK_SUNUCU_BUTCE_MB:
        varsayilan = _BUYUK_SUNUCU_SAYFA_SINIRI
    try:
        return max(1, int(os.environ.get(env_adi, str(varsayilan))))
    except ValueError:
        return varsayilan


def page_limits() -> dict[str, int]:
    """Araç başına sayfa sınırları (arayüz, dosya yüklenirken uyarı göstersin diye)."""
    return {tool: _sayfa_siniri(tool) for tool in _AGIR_ISLEM_SAYFA_SINIRI}


def ensure_page_limit(pdf_path: str | os.PathLike, password: str | None, tool: str) -> None:
    """Belge sayfa sınırını aşıyorsa 413 ile açık bir mesaj verir (iş başlamadan).

    Sayfa sayısı okunamazsa (ör. parola eksik) sessizce geçer; sonraki adımlar
    kendi hatasını verir.
    """
    ad = _AGIR_ISLEM_SAYFA_SINIRI[tool][2]
    limit = _sayfa_siniri(tool)
    try:
        from src.pdfcore import pdfium_page_count

        sayfa = pdfium_page_count(str(pdf_path), (password or "").strip() or None)
    except Exception:
        return
    if sayfa > limit:
        raise HTTPException(
            status_code=413,
            detail=(
                f"Bu belge {sayfa} sayfa. {ad} en fazla {limit} sayfalık belgelerde yapılabiliyor. "
                f"Belgeyi «PDF Böl» aracıyla {limit} sayfalık parçalara ayırıp "
                f"her parçayı ayrı ayrı dönüştürebilirsiniz."
            ),
        )


def cleanup_and_raise(
    workdir: Path,
    error: Exception,
    *,
    filename: str = "<bilinmiyor>",
    file_size_bytes: int | None = None,
    client_ip: str = "<bilinmiyor>",
    operation: str = "<bilinmiyor>",
) -> None:
    """Endpoint hata aldığında geçici klasörü de temizleyip okunur hata döndürür.

    Tüm parametreler isteğe bağlıdır; verilirse loglara eklenir.
    """
    cleanup_path(workdir)
    if isinstance(error, HTTPException):
        raise error
    # Yapılandırılmış log: izleme sistemleri bu kaydı ayrıştırabilir.
    logger.warning(
        "pdf_tool_route_failed op=%s filename=%r file_size=%s ip=%s "
        "exc_type=%s exc=%s",
        operation,
        filename,
        file_size_bytes if file_size_bytes is not None else "<bilinmiyor>",
        client_ip,
        type(error).__name__,
        str(error)[:240],
        exc_info=error,
    )
    raise HTTPException(
        status_code=400,
        detail=public_message_for_exception(error, log_full=False),
    ) from error


def saas_gating_http_headers(gating: dict[str, Any] | None) -> dict[str, str] | None:
    """Expose the entitlement engine's decision on streaming responses.

    Non-JSON responses cannot carry the decision in the body. We serialise it
    as base64-encoded JSON in ``X-SaaS-Gating`` so browser clients can read
    it without reparsing the stream. JSON responses SHOULD embed the decision
    directly as ``saasGating`` and skip this header.
    """
    if not gating:
        return None
    raw = json.dumps(gating, ensure_ascii=False).encode("utf-8")
    payload = base64.b64encode(raw).decode("ascii")
    return {"X-SaaS-Gating": payload}


def build_pdf_download_headers(
    *,
    saas_gating: dict[str, Any] | None = None,
) -> dict[str, str] | None:
    """Extra headers to ship alongside streamed tool output.

    Note: ``FileResponse(..., filename=...)`` already emits
    ``Content-Disposition: attachment`` with a filename; we only add SaaS
    gating headers here.
    """
    headers: dict[str, str] = {}
    gating_headers = saas_gating_http_headers(saas_gating)
    if gating_headers:
        headers.update(gating_headers)
    return headers if headers else None


def content_disposition(filename: str, *, disposition: str = "attachment") -> str:
    """RFC 5987 uyumlu ``Content-Disposition`` değeri üretir.

    HTTP header'ları latin-1 ile kodlandığından, Türkçe karakter (ş, ı, ğ ...)
    içeren dosya adlarını ham olarak ``filename="..."`` içine koymak
    ``'latin-1' codec can't encode character`` hatasına yol açar. Bu helper
    ASCII fallback + UTF-8 percent-encoded ``filename*`` üreterek bunu önler.
    """
    from urllib.parse import quote

    name = filename or "download"
    # ASCII fallback: latin-1'e sığmayan karakterleri "_" ile değiştir
    ascii_name = name.encode("ascii", "replace").decode("ascii").replace("?", "_")
    quoted = quote(name, safe="")
    return f"{disposition}; filename=\"{ascii_name}\"; filename*=UTF-8''{quoted}"


def download_response(
    path: Path,
    filename: str,
    media_type: str,
    background_tasks: BackgroundTasks,
    cleanup_target: Path,
    *,
    saas_gating: dict[str, Any] | None = None,
):
    """Stream a single output file and clean up the temp dir when done."""
    background_tasks.add_task(cleanup_path, cleanup_target)
    # Content-Disposition'ı RFC 5987 helper ile elle kur (filename* + ASCII fallback);
    # Türkçe karakterli varsayılan adların ("çıktı.pdf" vb.) tarayıcıda mojibake
    # olmasını engeller. Bkz. content_disposition().
    hdrs = build_pdf_download_headers(saas_gating=saas_gating) or {}
    hdrs["Content-Disposition"] = content_disposition(filename)
    return FileResponse(path=path, media_type=media_type, headers=hdrs)


def parse_pages_text(pages_text: str, max_page: int | None = None) -> list[int]:
    """Masaüstü uygulamadaki mantığı biraz geliştirip aralıkları da destekler."""
    raw = (pages_text or "").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Lütfen sayfa numarası girin.")

    pages: set[int] = set()
    for chunk in raw.split(","):
        token = chunk.strip()
        if not token:
            continue
        if "-" in token:
            start_raw, end_raw = token.split("-", 1)
            if not start_raw.strip().isdigit() or not end_raw.strip().isdigit():
                raise HTTPException(status_code=400, detail=f"Geçersiz sayfa aralığı: {token}")
            start = int(start_raw)
            end = int(end_raw)
            if start > end:
                raise HTTPException(status_code=400, detail=f"Başlangıç bitişten büyük olamaz: {token}")
            pages.update(range(start, end + 1))
        else:
            if not token.isdigit():
                raise HTTPException(status_code=400, detail=f"Geçersiz sayfa numarası: {token}")
            pages.add(int(token))

    if not pages:
        raise HTTPException(status_code=400, detail="İşlenecek geçerli sayfa bulunamadı.")
    ordered = sorted(pages)
    if max_page is not None and max_page > 0:
        too_high = [p for p in ordered if p > max_page]
        if too_high:
            raise HTTPException(
                status_code=400,
                detail=f"PDF yalnızca {max_page} sayfa içeriyor; geçersiz: {', '.join(str(p) for p in too_high[:5])}"
                + (" …" if len(too_high) > 5 else ""),
            )
    return ordered


def parse_merge_passwords(raw_text: str, uploaded_files: Iterable[UploadFile]) -> dict[str, str]:
    """Birleştirme ekranindaki satir bazli parola metnini dosya adina gore cozer."""
    password_map: dict[str, str] = {}
    raw_text = (raw_text or "").strip()
    if raw_text:
        for line in raw_text.splitlines():
            line = line.strip()
            if not line:
                continue
            if "=" not in line:
                raise HTTPException(
                    status_code=400,
                    detail="Birleştirme parola listesinde her satir 'dosya_adi=parola' biciminde olmali.",
                )
            key, value = line.split("=", 1)
            password_map[key.strip()] = value.strip()

    resolved: dict[str, str] = {}
    for upload in uploaded_files:
        password = password_map.get(upload.filename or "", "").strip()
        if password:
            resolved[upload.filename or ""] = password
    return resolved


def create_zip_archive(output_zip: Path, files: list[Path]) -> Path:
    """Ayri kaydet modunda uretilen dosyalari tek indirme icin zip'e toplar."""
    with zipfile.ZipFile(output_zip, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for file_path in files:
            archive.write(file_path, arcname=file_path.name)
    return output_zip


_GIZLI_AD_KARAKTERLERI = frozenset(
    "\u061c\u200b\u200c\u200d\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2060\u2066\u2067\u2068\u2069\ufeff"
)


def get_safe_stem(filename: str) -> str:
    """Kullanici dosya adini indirilebilir cikti adlarinda kullanmak icin sadeleştirir."""
    stem = Path(filename or "dosya").stem.strip() or "dosya"
    invalid = '<>:"/\\|?*'
    temiz = "".join("_" if ch in invalid else ch for ch in stem)
    # Görünmez/yön değiştiren karakterler dosya adını sahteleştirir ("\u202egnp.fdp" → ekranda "pdf.png"
    # görünür): denetim karakterleri ve çift yönlü yazı denetimleri atılır; ad makul uzunlukta tutulur.
    temiz = "".join(ch for ch in temiz if ch not in _GIZLI_AD_KARAKTERLERI and ord(ch) >= 0x20 and not 0x7F <= ord(ch) <= 0x9F)
    while ".." in temiz:  # ardışık noktalar ("../" kalıntısı) tek noktaya indirilir
        temiz = temiz.replace("..", ".")
    return (temiz.strip().strip(".") or "dosya")[:120]


def format_split_single_filename(source_name: str, pages: list[int]) -> str:
    """Tek PDF cikti adini secilen sayfalari acikca gosterecek sekilde uretir."""
    stem = get_safe_stem(source_name)
    page_label = "-".join(str(page) for page in pages)
    label_word = "Sayfa" if len(pages) == 1 else "Sayfalar"
    return f"{stem}({page_label}. {label_word}).pdf"


def format_split_page_filename(source_name: str, page_number: int) -> str:
    """Ayrı kaydet modundaki her tekil sayfa icin ad uretir."""
    stem = get_safe_stem(source_name)
    return f"{stem}({page_number}. Sayfa).pdf"


def format_split_zip_filename(source_name: str, pages: list[int]) -> str:
    """Ayrı sayfalar zip dosyası için seçilen sayfaları da içeren ad üretir."""
    stem = get_safe_stem(source_name)
    page_label = "-".join(str(page) for page in pages)
    label_word = "Sayfa" if len(pages) == 1 else "Sayfalar"
    return f"{stem}({page_label}. {label_word}).zip"


def format_derived_filename(source_name: str, suffix: str, extension: str) -> str:
    """Kaynak dosya adına göre okunur bir çıktı adı üretir."""
    stem = get_safe_stem(source_name)
    return f"{stem}({suffix}).{extension.lstrip('.')}"


def operation_capabilities() -> dict:
    """Web arayuzunun hangi islemleri nasil gosterecegini belirler."""
    return {
        "brand": "PDF PLATFORM",
        "supports": {
            "merge": True,
            "split": True,
            "pdf_to_word": True,
            "word_to_pdf": True,
            "excel_to_pdf": True,
            "pdf_to_excel": True,
            "compress": True,
            "encrypt": True,
        },
        "notes": [
            "Word -> PDF ve Excel -> PDF en iyi sonucu Windows ve Office kurulu ortamlarda verir.",
            "PDF -> Word web sürümünde yalnızca düzenlenebilir dönüşüm kullanılır; görsele çeviren yedek akış yoktur.",
            "Büyük dosyalarda işlem süresi masaüstü sürüme göre daha uzun olabilir.",
        ],
        "environment": {
            "platform": sys.platform,
            "tesseract_cmd": getattr(pdf_engine.pytesseract.pytesseract, "tesseract_cmd", ""),
        },
    }


def parse_json_text(raw_text: str | None) -> dict:
    """Form-data icindeki JSON alanlarini guvenli sekilde cozer."""
    if not raw_text:
        return {}
    try:
        value = json.loads(raw_text)
        if isinstance(value, dict):
            return value
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail=f"Gecersiz JSON verisi: {exc}") from exc
    raise HTTPException(status_code=400, detail="JSON alani nesne biciminde olmali.")
