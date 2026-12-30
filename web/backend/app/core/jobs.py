"""Uzun süren web işlemleri için bellek içi job kaydı ve ilerleme durumu."""

from __future__ import annotations

import os
import threading
import time
import uuid
from pathlib import Path

from fastapi import HTTPException

from app.core import mem_gate
from app.core.operations import cleanup_path, get_engine

engine = get_engine()
_jobs: dict[str, dict] = {}
_lock = threading.Lock()


def _now() -> float:
    return time.time()


def _orphan_seconds() -> float:
    """Ekran kopup durum sorgusu kesilen işin sunucuda kaç sn sonra bırakılacağı."""
    try:
        return max(30.0, float(os.environ.get("NB_JOB_ORPHAN_SECONDS", "180")))
    except ValueError:
        return 180.0


def _mark_orphan(job: dict) -> None:
    """Kilit altında çağrılır. Kimse durumu sormuyorsa işi iptale çevirir (sahipsiz iş
    dakikalarca tek işlemciyi tutmasın). Tamamlanmış işe dokunmaz."""
    if job.get("cancelled") or job.get("status") not in ("queued", "running"):
        return
    if _now() - float(job.get("last_seen") or job.get("started_at") or 0) > _orphan_seconds():
        job["cancelled"] = True


_BUSY_MESSAGE = "Sunucu şu an çok yoğun, işlem başlatılamadı. Lütfen birkaç dakika sonra tekrar deneyin."


def _reserve_memory(
    job: dict,
    files: tuple[str, ...],
    *,
    page_heavy: bool,
    rank: int,
    per_file: float = mem_gate.PER_FILE_MB,
    scan_look: bool = False,
) -> tuple[bool, int]:
    """Bellekte yer açılana kadar sessizce bekler (iş "çalışıyor" görünür).

    Dönüş: (devam edilsin mi, bırakılacak ağırlık). İlki False → beklerken iptal edildi.
    """
    cost = (
        mem_gate.estimate_cost_mb(files, page_heavy=page_heavy, per_file=per_file, scan_look=scan_look)
        if files
        else 0
    )

    def cancelled() -> bool:
        with _lock:
            _mark_orphan(job)
            return bool(job.get("cancelled"))

    try:
        reserved = mem_gate.acquire_blocking(
            cost,
            timeout=mem_gate.queue_wait_sec("PDF_MEM_JOB_WAIT_SEC", 1800.0),
            rank=rank,
            cancelled=cancelled,
        )
    except mem_gate.GateTimeout:
        raise Exception(_BUSY_MESSAGE) from None
    return reserved is not None, reserved or 0


def _serialize(job: dict) -> dict:
    elapsed = int((job.get("finished_at") or _now()) - job["started_at"])
    total = max(1, int(job.get("total") or 1))
    current = max(0, int(job.get("current") or 0))
    percent = int(min(100, max(0, round((current / total) * 100)))) if total else 0
    return {
        "id": job["id"],
        "status": job["status"],
        "message": job.get("message", ""),
        "where": job.get("where", ""),
        "current": current,
        "total": total,
        "percent": percent,
        "elapsed_seconds": elapsed,
        "error": job.get("error"),
        "ready": job["status"] == "completed",
        # Dönüştürme işleri bittiğinde çıktının kimliği burada döner; istemci
        # bunu mevcut indirme akışına verir (birleştirmede bu alanlar boştur).
        "result_id": job.get("result_id"),
        "filename": job.get("result_filename"),
        "mime": job.get("result_mime"),
        "size_bytes": job.get("result_size_bytes"),
        "saas_gating": job.get("saas_gating"),
        # İş sırasında motorun doldurduğu ek bilgi (ör. plan sınırı yüzünden atlanan OCR sayfaları).
        "extra": dict(job["extra"]) if isinstance(job.get("extra"), dict) else None,
    }


def create_merge_job(
    saved_paths: list[Path],
    passwords: dict[str, str],
    workdir: Path,
    output_name: str,
    watermark_enabled: bool = False,
    owner_id: str | None = None,
) -> str:
    """PDF birlestirmeyi arka planda calistirip ilerleme bilgisini hafizada tutar.

    ``watermark_enabled`` → FREE/Starter planda çıktıya görünür marka damgası
    eklenir; marka metadata'sı her planda gömülür (bkz. ``branding``).
    """
    job_id = uuid.uuid4().hex
    output_path = workdir / output_name
    job = {
        "id": job_id,
        # İşi başlatan kullanıcı. Durum/iptal/önizleme/indirme uçları bu kimliği
        # doğrular; aksi halde işin kimliğini ele geçiren başka bir oturum
        # sahibinin çıktısını indirebilir ve KENDİ hakkını harcatabilirdi.
        "owner_id": owner_id,
        "status": "queued",
        "message": "Hazırlanıyor...",
        "where": "",
        "current": 0,
        "total": 1,
        "error": None,
        "started_at": _now(),
        "finished_at": None,
        "workdir": workdir,
        "output_path": output_path,
        "output_name": output_name,
        "cancelled": False,
        "last_seen": _now(),
    }
    with _lock:
        _jobs[job_id] = job

    files = tuple(str(p) for p in saved_paths)
    rank = mem_gate.current_rank()

    def worker():
        workdir_path = workdir
        reserved = 0
        try:
            with _lock:
                if job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["finished_at"] = _now()
                else:
                    job["status"] = "running"
                    job["message"] = "PDF dosyaları birleştiriliyor..."

            with _lock:
                if job["status"] == "cancelled":
                    cleanup_path(workdir_path)
                    return

            def progress_cb(current: int, total: int, where_text: str):
                with _lock:
                    _mark_orphan(job)
                    if job.get("cancelled"):
                        return False
                    job["current"] = current
                    job["total"] = total
                    job["where"] = where_text
                    job["message"] = "İşlem sürüyor..."
                return True

            go, reserved = _reserve_memory(job, files, page_heavy=False, rank=rank)
            if not go:
                with _lock:
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["finished_at"] = _now()
                return

            engine.merge_pdfs([str(p) for p in saved_paths], str(output_path), progress_callback=progress_cb, passwords=passwords)
            # Markalama (non-fatal): iptal edilmediyse görünür filigran (sadece
            # ücretsiz/Starter) + görünmez metadata (her plan) çıktıya işlenir.
            with _lock:
                cancelled_now = bool(job.get("cancelled"))
            if not cancelled_now:
                from app.core.branding import brand_pdf_output
                brand_pdf_output(output_path, watermark_enabled=watermark_enabled)
            with _lock:
                if job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                else:
                    job["status"] = "completed"
                    job["message"] = "Birleştirme tamamlandı."
                job["current"] = job["total"]
                job["finished_at"] = _now()
        except Exception as exc:
            err_t = str(exc)
            is_cancel = "iptal" in err_t.lower() or "cancel" in err_t.lower() or "İşlem iptal" in err_t
            with _lock:
                if is_cancel or job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["error"] = None
                else:
                    job["status"] = "failed"
                    job["error"] = err_t
                    job["message"] = "Birleştirme başarısız oldu."
                job["finished_at"] = _now()
        finally:
            mem_gate.release(reserved)
            with _lock:
                st = job.get("status")
            if st in ("cancelled", "failed"):
                cleanup_path(workdir_path)

    threading.Thread(target=worker, daemon=True).start()
    return job_id


def _assert_owner(job: dict, owner_id: str | None) -> None:
    """İş başkasına aitse 404 (varlığını sızdırmamak için 403 değil)."""
    if owner_id is None:
        return
    job_owner = job.get("owner_id")
    if job_owner is not None and job_owner != owner_id:
        raise HTTPException(status_code=404, detail="İşlem bulunamadı.")


def create_conversion_job(
    *,
    run,
    store_result,
    workdir: Path,
    owner_id: str | None,
    saas_gating: dict | None = None,
    extra: dict | None = None,
    running_message: str = "Dönüştürülüyor...",
    done_message: str = "Dönüştürme tamamlandı.",
    fail_message: str = "Dönüştürme başarısız oldu.",
) -> str:
    """Uzun süren bir dönüştürmeyi ARKA PLANDA çalıştırır.

    NEDEN GEREKLİ: Bu işlemler dakikalar sürebiliyor. İstek-yanıt yöntemiyle
    tarayıcının bağlantıyı o kadar uzun süre açık tutması gerekiyordu; bağlantı
    koptuğunda (mobil ağ, ara sunucu zaman aşımı, sekme uykuya geçmesi) yapılan
    tüm iş boşa gidiyor ve kullanıcı ilerleme çubuğunun sonunda takılı kalıyordu.

    Arka plan işinde istek hemen yanıtlanır, işlem sunucuda sürer ve istemci
    durumu ayrı ayrı sorar. Bağlantı kopsa bile iş devam eder.

    ``run`` : ilerleme geri çağrısını alıp çıktı dosyasının yolunu döndürür.
    ``store_result`` : çıktı yolunu alıp sonuç deposuna yazar ve tanıtıcı döner.
    """
    job_id = uuid.uuid4().hex
    job = {
        "id": job_id,
        "owner_id": owner_id,
        "status": "queued",
        "message": "Hazırlanıyor...",
        "where": "",
        "current": 0,
        "total": 1,
        "error": None,
        "started_at": _now(),
        "finished_at": None,
        "workdir": workdir,
        "output_path": None,
        "output_name": "",
        "cancelled": False,
        "last_seen": _now(),
        "saas_gating": saas_gating,
        "extra": extra,
    }
    with _lock:
        _jobs[job_id] = job
    # İsteğin yüklediği dosyalar iş parçacığına elle taşınır (bağlam değişkeni geçmez).
    files = mem_gate.current_uploads()
    rank = mem_gate.current_rank()
    per_file = mem_gate.per_file_mb()
    scan_look = mem_gate.scan_look_requested()

    def worker():
        reserved = 0
        try:
            with _lock:
                if job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["finished_at"] = _now()
                    return
                job["status"] = "running"
                job["message"] = running_message

            def progress_cb(current: int, total: int, where_text: str):
                with _lock:
                    _mark_orphan(job)
                    if job.get("cancelled"):
                        return False
                    job["current"] = current
                    job["total"] = max(1, total)
                    job["where"] = where_text
                    job["message"] = running_message
                return True

            go, reserved = _reserve_memory(
                job, files, page_heavy=True, rank=rank, per_file=per_file, scan_look=scan_look
            )
            if not go:
                with _lock:
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["finished_at"] = _now()
                return

            output_path = run(progress_cb)

            with _lock:
                if job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["finished_at"] = _now()
                    return

            handle = store_result(Path(str(output_path)))

            with _lock:
                job["result_id"] = handle.result_id
                job["result_filename"] = handle.filename
                job["result_mime"] = handle.mime
                job["result_size_bytes"] = handle.size_bytes
                job["output_path"] = Path(str(output_path))
                job["output_name"] = handle.filename
                job["status"] = "completed"
                job["message"] = done_message
                job["current"] = job["total"]
                job["finished_at"] = _now()
        except Exception as exc:
            err_t = str(exc)
            is_cancel = "iptal" in err_t.lower() or "cancel" in err_t.lower()
            with _lock:
                if is_cancel or job.get("cancelled"):
                    job["status"] = "cancelled"
                    job["message"] = "İptal edildi."
                    job["error"] = None
                else:
                    job["status"] = "failed"
                    job["error"] = err_t
                    job["message"] = fail_message
                job["finished_at"] = _now()
        finally:
            mem_gate.release(reserved)
            # Çıktı sonuç deposuna kopyalandığı için geçici klasör her durumda
            # temizlenebilir; disk dolmasın.
            cleanup_path(Path(str(workdir)))
            from app.core.mem_release import release_memory
            release_memory()

    threading.Thread(target=worker, daemon=True).start()
    return job_id


def get_job(job_id: str, owner_id: str | None = None) -> dict:
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            raise HTTPException(status_code=404, detail="İşlem bulunamadı.")
        _assert_owner(job, owner_id)
        job["last_seen"] = _now()
        return job


def get_job_status(job_id: str, owner_id: str | None = None) -> dict:
    return _serialize(get_job(job_id, owner_id))


def request_cancel_merge_job(job_id: str, owner_id: str | None = None) -> bool:
    """Request cooperative cancellation. Returns False if job is missing or already terminal."""
    with _lock:
        job = _jobs.get(job_id)
        if not job:
            return False
        _assert_owner(job, owner_id)
        if job["status"] in ("completed", "failed", "cancelled"):
            return False
        job["cancelled"] = True
        return True


def get_job_download(job_id: str, owner_id: str | None = None) -> tuple[Path, str, Path]:
    job = get_job(job_id, owner_id)
    if job["status"] == "cancelled":
        raise HTTPException(status_code=409, detail="Birleştirme işlemi iptal edildi.")
    if job["status"] != "completed":
        raise HTTPException(status_code=409, detail="İndirme için işlem henüz tamamlanmadı.")
    output_path = Path(job["output_path"])
    if not output_path.exists():
        raise HTTPException(status_code=404, detail="Çıktı dosyası bulunamadı.")
    return output_path, job["output_name"], Path(job["workdir"])


def cleanup_job(job_id: str) -> None:
    with _lock:
        job = _jobs.pop(job_id, None)
    if not job:
        return
    cleanup_path(job["workdir"])


def sweep_finished_jobs(ttl_seconds: float) -> int:
    """Biteli ``ttl_seconds`` geçmiş işleri ve geçici klasörlerini siler; silinen sayıyı döndürür.

    Birleştirme çıktısı yalnız indirilince siliniyordu: indirilmeden kapatılan her işin yüklenen dosyaları ve
    çıktısı sunucu yeniden başlayana kadar diskte kalıyordu. Çalışan işe dokunulmaz.
    """
    limit = _now() - ttl_seconds
    with _lock:
        old = [
            job_id
            for job_id, job in _jobs.items()
            if job.get("finished_at")
            and max(float(job["finished_at"]), float(job.get("last_seen") or 0)) < limit
        ]
    for job_id in old:
        cleanup_job(job_id)
    return len(old)
