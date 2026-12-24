"""PDF işleme güvenlik katmanı.

Bu modül üç sorumluluk taşır:

1. **İşlem öncesi doğrulama** — Bir PDF sunucuya kaydedildikten sonra,
   herhangi bir kütüphane onu açmadan önce hızlı kontroller yapılır:
   sayfa sayısı, dosya boyutu ve magic-byte doğrulaması.

2. **Savunmacı try/except sarmalayıcı** — Her PDF işlemi bu modülün
   ``safe_run_pdf_op`` yardımcısından geçer. Hata olursa sunucu süreci
   asla çökmez; yalnızca ilgili istek başarısız olur.

3. **Şüpheli dosya loglama** — Sıfır sayfa, anormal boyut/sayfa oranı,
   kütüphane istisnaları — hepsi IP adresiyle birlikte yapılandırılmış
   log olarak kaydedilir.

Tüm Public API'ler type-hint'lidir ve None döndürmez (hata → HTTPException).
"""

from __future__ import annotations

import logging
import time
from pathlib import Path
from typing import Any, Callable, TypeVar

from fastapi import HTTPException

logger = logging.getLogger(__name__)

# ─── Sabitler ────────────────────────────────────────────────────────────────

MAX_PDF_PAGES: int = 5_000
"""Tek bir PDF'de izin verilen maksimum sayfa sayısı."""

MAX_SAFE_RATIO_BYTES_PER_PAGE: int = 500 * 1024 * 1024  # 500 MB / sayfa — aşırı üst sınır
MIN_SUSPICIOUS_RATIO_BYTES_PER_PAGE: int = 100
"""Sayfa başına düşen bayt sayısı bu değerin altındaysa dosya şüpheli kabul edilir."""

_PDF_MAGIC = b"%PDF-"

MAX_IMAGE_DECODED_BYTES: int = 400 * 1024 * 1024
"""Tek bir görselin AÇILMIŞ (sıkıştırması çözülmüş) boyutu bu sınırı aşarsa PDF reddedilir.

Neden: PDF'teki görsel akışları sıkıştırılmıştır; 3,5 MB'lık bir dosya "60000×60000 piksel gri" bir görseli
(3,6 GB) tanımlayabilir. Sunucu bunu işlerken tek istekte ~20 GB bellek ayırıyordu (ölçüldü) → süreç öldürülür,
tüm kullanıcılar etkilenir. Boyutlar dosyada AÇIKÇA yazılıdır; görsel çözülmeden okunur (ucuz)."""
IMAGE_SCAN_MAX_OBJECTS: int = 400_000
IMAGE_SCAN_MAX_SECONDS: float = 4.0

R = TypeVar("R")


# ─── 1. İşlem öncesi doğrulama ───────────────────────────────────────────────

def validate_pdf_before_processing(
    path: Path,
    *,
    filename: str = "<bilinmiyor>",
    expected_max_bytes: int | None = None,
    client_ip: str = "<bilinmiyor>",
    allow_damaged: bool = False,
) -> None:
    """İşlem başlamadan önce PDF dosyasını doğrula.

    Sırasıyla şu kontrolleri yapar:
    1. Dosya var mı ve okunabilir mi?
    2. Dosya boyutu beklenenle uyuşuyor mu (çift kontrol)?
    3. Magic-byte doğrulaması: gerçekten PDF mi?
    4. Sayfa sayısı 5 000'i aşıyor mu?
    5. Şüpheli boyut/sayfa oranı var mı?

    Herhangi bir kontrol başarısız olursa açık bir HTTPException fırlatılır.
    Şüpheli ama geçerli dosyalar loglanır.
    """
    _tag = f"filename={filename!r} ip={client_ip}"

    if not path.exists():
        logger.error("pdf_validate missing_file %s", _tag)
        raise HTTPException(status_code=400, detail="Dosya işleme hazırlanamadı. Lütfen tekrar deneyin.")

    actual_bytes = path.stat().st_size

    if actual_bytes == 0:
        logger.warning("pdf_validate zero_size %s", _tag)
        raise HTTPException(status_code=400, detail="Yüklenen dosya boş (0 bayt).")

    # Çift boyut kontrolü — yükleme sırasında sınır aşılmış olabilir.
    if expected_max_bytes is not None and actual_bytes > expected_max_bytes:
        logger.warning(
            "pdf_validate size_exceeded actual_bytes=%d limit_bytes=%d %s",
            actual_bytes, expected_max_bytes, _tag,
        )
        raise HTTPException(
            status_code=413,
            detail=f"Dosya boyutu izin verilen sınırı ({expected_max_bytes // 1024 // 1024} MB) aşıyor.",
        )

    # Magic-byte kontrolü — content-type veya uzantıya güvenme.
    try:
        with path.open("rb") as fh:
            header = fh.read(1024)
    except OSError as exc:
        logger.error("pdf_validate read_error %s exc=%s", _tag, exc)
        raise HTTPException(status_code=400, detail="Dosya okunamadı.") from exc

    if _PDF_MAGIC not in header:
        logger.warning(
            "pdf_validate not_pdf magic_missing actual_bytes=%d %s",
            actual_bytes, _tag,
        )
        raise HTTPException(
            status_code=415,
            detail="Yüklenen dosya geçerli bir PDF değil (%PDF başlığı bulunamadı).",
        )

    # Bozuk/yarım dosya: bazı kitaplıklar bunu "boş sayfa" olarak açıp BAŞARILI sayıyordu;
    # kullanıcı bomboş bir çıktı alıyordu. Onarım aracı bu kontrolün dışındadır.
    if not allow_damaged and _is_damaged(path):
        logger.warning("pdf_validate damaged actual_bytes=%d %s", actual_bytes, _tag)
        raise HTTPException(status_code=400, detail=DAMAGED_PDF_TR)

    # Sıkıştırma bombası: küçük dosya, açılınca onlarca GB'lık görsel (bkz. MAX_IMAGE_DECODED_BYTES).
    check_image_bombs(path, filename=filename, client_ip=client_ip)

    # Sayfa sayısı kontrolü — PyMuPDF kullanılabiliyorsa.
    page_count: int | None = _fast_page_count(path, filename=filename, client_ip=client_ip)

    if page_count is not None:
        if page_count == 0:
            logger.warning(
                "pdf_validate zero_pages actual_bytes=%d %s",
                actual_bytes, _tag,
            )
            # 0 sayfalı PDF geçersizdir ama tamamen reddetme; uyarıyı logla.
            # Bazı PDF araçları boş belgeler oluşturabilir — işlemi dene.

        elif page_count > MAX_PDF_PAGES:
            logger.warning(
                "pdf_validate page_count_exceeded pages=%d max=%d actual_bytes=%d %s",
                page_count, MAX_PDF_PAGES, actual_bytes, _tag,
            )
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Bu belge {page_count:,} sayfa. Bir belgede en fazla {MAX_PDF_PAGES:,} sayfa "
                    f"işleyebiliyoruz. Belgeyi «PDF Böl» aracıyla parçalara ayırıp tekrar deneyin."
                ),
            )

        # Boyut/sayfa oranı şüphe kontrolü.
        if page_count > 0:
            ratio = actual_bytes / page_count
            if ratio < MIN_SUSPICIOUS_RATIO_BYTES_PER_PAGE:
                logger.warning(
                    "pdf_validate suspicious_ratio bytes_per_page=%.1f pages=%d "
                    "actual_bytes=%d %s",
                    ratio, page_count, actual_bytes, _tag,
                )


IMAGE_BOMB_TR = (
    "Bu PDF'in içinde aşırı büyük bir görsel var ({w}×{h} piksel); sunucuyu korumak için işlenemiyor. "
    "Görseli küçülterek belgeyi yeniden kaydedin ve tekrar deneyin."
)


def _image_components(img: Any) -> int:
    """Görselin renk kanalı sayısı (belirsizse 4: en kötü durum). Maske/bit düzeyi tek kanaldır."""
    try:
        if bool(img.get("/ImageMask", False)):
            return 1
        cs = img.get("/ColorSpace")
        if cs is None:
            return 4
        name = str(cs[0]) if hasattr(cs, "__len__") and not isinstance(cs, (str, bytes)) and len(cs) else str(cs)
        if name in ("/DeviceGray", "/CalGray", "/G", "/Indexed", "/I"):
            return 1
        if name in ("/DeviceRGB", "/CalRGB", "/RGB", "/Lab"):
            return 3
    except Exception:  # noqa: BLE001 — bozuk renk uzayı: en kötü varsayım
        return 4
    return 4


def check_image_bombs(path: Path, *, filename: str = "<bilinmiyor>", client_ip: str = "<bilinmiyor>") -> None:
    """Açıldığında aşırı bellek tutacak görseller (sıkıştırma bombası) varsa HTTPException(400).

    Görselin içeriği AÇILMAZ; yalnız sözlükteki Width/Height/BitsPerComponent okunur. Parola isteyen
    dosyada (açılamayan) ve kitaplık yoksa atlanır; tarama süre/nesne sınırlıdır (çok büyük dosya yavaşlatmaz).
    """
    try:
        import pikepdf
    except ImportError:
        return
    import time

    try:
        pdf = pikepdf.open(str(path), suppress_warnings=True)
    except Exception:  # noqa: BLE001 — parolalı/bozuk: ayrı kontroller ilgilenir
        return
    try:
        t0 = time.monotonic()
        for n, obj in enumerate(pdf.objects):
            if n >= IMAGE_SCAN_MAX_OBJECTS or (n % 512 == 0 and time.monotonic() - t0 > IMAGE_SCAN_MAX_SECONDS):
                break
            try:
                if not isinstance(obj, pikepdf.Stream) or obj.get("/Subtype") != "/Image":
                    continue
                w = int(obj.get("/Width", 0))
                h = int(obj.get("/Height", 0))
                bpc = int(obj.get("/BitsPerComponent", 8) or 8)
            except Exception:  # noqa: BLE001 — okunamayan sözlük: atla
                continue
            if w <= 0 or h <= 0:
                continue
            decoded = w * h * _image_components(obj) * max(bpc, 1) // 8
            if decoded > MAX_IMAGE_DECODED_BYTES:
                logger.warning(
                    "pdf_validate image_bomb width=%d height=%d decoded_mb=%d filename=%r ip=%s",
                    w, h, decoded // 1048576, filename, client_ip,
                )
                raise HTTPException(status_code=400, detail=IMAGE_BOMB_TR.format(w=w, h=h))
    finally:
        pdf.close()


DAMAGED_PDF_TR = (
    "Bu PDF dosyası bozuk ya da yarım inmiş görünüyor, açılamadı. «PDF Onar» aracını deneyin "
    "ya da dosyayı yeniden indirip tekrar yükleyin."
)


def _is_damaged(path: Path) -> bool:
    """PDFium (tarayıcıların da kullandığı okuyucu) dosya yapısını hiç açamıyorsa True.

    Parola isteyen dosya bozuk SAYILMAZ.
    """
    try:
        from src.pdfcore import PdfiumReader
        PdfiumReader(str(path)).close()
    except ImportError:
        return False
    except Exception as exc:
        return "data format error" in str(exc).lower()
    return False


def _fast_page_count(path: Path, *, filename: str, client_ip: str) -> int | None:
    """pdfium ile sayfa sayısını döndürür. Kitaplık yoksa veya hata olursa None."""
    try:
        from src.pdfcore import PdfiumReader
        doc = PdfiumReader(str(path))
        try:
            return len(doc)
        finally:
            doc.close()
    except ImportError:
        return None
    except Exception as exc:
        logger.warning(
            "pdf_validate page_count_error filename=%r ip=%s exc_type=%s exc=%s",
            filename, client_ip, type(exc).__name__, exc,
        )
        return None


# ─── 2. Savunmacı işlem sarmalayıcı ──────────────────────────────────────────

def log_pdf_operation_error(
    *,
    operation: str,
    filename: str,
    file_size_bytes: int | None,
    client_ip: str,
    error: Exception,
) -> None:
    """Tüm PDF işleme hatalarını yapılandırılmış formatta loglar.

    Ham yığın izi izleme sistemine gönderilir; istemciye sızdırılmaz.
    """
    logger.error(
        "pdf_op_error op=%s filename=%r file_size=%s ip=%s exc_type=%s exc=%s",
        operation,
        filename,
        file_size_bytes if file_size_bytes is not None else "<bilinmiyor>",
        client_ip,
        type(error).__name__,
        str(error)[:240],  # stack trace'i kırp, tam hatayı Sentry/logs'a logla
        exc_info=error,
    )


def log_suspicious_pdf(
    *,
    reason: str,
    filename: str,
    file_size_bytes: int | None,
    client_ip: str,
    extra: dict[str, Any] | None = None,
) -> None:
    """Şüpheli PDF özelliklerini (istisna olmayan) loglar."""
    logger.warning(
        "pdf_suspicious reason=%s filename=%r file_size=%s ip=%s extra=%s",
        reason,
        filename,
        file_size_bytes if file_size_bytes is not None else "<bilinmiyor>",
        client_ip,
        extra or {},
    )


# ─── 3. Başlangıç kitaplık versiyonu kontrolü ────────────────────────────────

def log_pdf_library_versions() -> dict[str, str]:
    """Yüklü PDF kütüphanelerinin versiyonlarını loglar ve dict döndürür.

    main.py lifespan başlangıcından çağrılır.
    """
    versions: dict[str, str] = {}

    _libs: list[tuple[str, str, str]] = [
        ("pypdfium2",     "pypdfium2", "pypdfium2"),
        ("pikepdf",       "pikepdf",   "pikepdf"),
        ("pypdf",         "pypdf",     "pypdf"),
        ("reportlab",     "reportlab", "ReportLab"),
        ("pdfplumber",    "pdfplumber","pdfplumber"),
        ("PIL",           "Pillow",    "Pillow"),
        ("pptx",          "python-pptx","python-pptx"),
        ("xhtml2pdf",     "xhtml2pdf", "xhtml2pdf"),
    ]
    _critical = {"pypdfium2", "pikepdf", "PIL"}

    for import_name, pkg_name, display in _libs:
        try:
            mod = __import__(import_name)
            ver = getattr(mod, "__version__", None) or getattr(mod, "version", None) or "?"
            versions[pkg_name] = str(ver)
            logger.info("pdf_lib_ok lib=%s version=%s", display, ver)
        except ImportError:
            versions[pkg_name] = "NOT_INSTALLED"
            level = logging.CRITICAL if import_name in _critical else logging.WARNING
            logger.log(level, "pdf_lib_missing lib=%s pkg=%s", display, pkg_name)

    return versions


def get_library_versions() -> dict[str, str]:
    """Mevcut PDF kütüphanesi versiyonlarını döndürür (health endpoint için)."""
    versions: dict[str, str] = {}
    _libs = [
        ("pypdfium2",  "pypdfium2"),
        ("pikepdf",    "pikepdf"),
        ("pypdf",      "pypdf"),
        ("reportlab",  "reportlab"),
        ("PIL",        "Pillow"),
        ("pptx",       "python-pptx"),
        ("xhtml2pdf",  "xhtml2pdf"),
    ]
    for import_name, pkg_name in _libs:
        try:
            mod = __import__(import_name)
            versions[pkg_name] = str(
                getattr(mod, "__version__", None) or
                getattr(mod, "version", None) or "installed"
            )
        except ImportError:
            versions[pkg_name] = "not_installed"
    return versions
