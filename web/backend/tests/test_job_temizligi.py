"""Biten işlerin geçici dosyaları diskte kalmaz."""

import time


from app.core import jobs


def _wait(job_id: str) -> dict:
    for _ in range(200):
        job = jobs._jobs[job_id]
        if job["finished_at"]:
            time.sleep(0.05)
            return job
        time.sleep(0.02)
    raise AssertionError("iş bitmedi")


def test_indirilmeyen_birlestirme_suresi_dolunca_silinir(tmp_path, monkeypatch):
    workdir = tmp_path / "is"
    workdir.mkdir()
    src = workdir / "a.pdf"
    src.write_bytes(b"x")
    monkeypatch.setattr(jobs.engine, "merge_pdfs", lambda paths, out, **kw: open(out, "wb").write(b"%PDF-"))
    job_id = jobs.create_merge_job([src], {}, workdir, "cikti.pdf")
    job = _wait(job_id)
    assert job["status"] == "completed"
    jobs.sweep_finished_jobs(60)
    assert job_id in jobs._jobs and workdir.exists()  # süresi dolmadı
    job["finished_at"] = job["last_seen"] = time.time() - 120
    assert jobs.sweep_finished_jobs(60) >= 1
    assert job_id not in jobs._jobs and not workdir.exists()


def test_basarisiz_birlestirme_dosyalari_hemen_siler(tmp_path, monkeypatch):
    workdir = tmp_path / "is"
    workdir.mkdir()

    def boom(*a, **kw):
        raise RuntimeError("bozuk dosya")

    monkeypatch.setattr(jobs.engine, "merge_pdfs", boom)
    job_id = jobs.create_merge_job([workdir / "a.pdf"], {}, workdir, "cikti.pdf")
    assert _wait(job_id)["status"] == "failed"
    assert not workdir.exists()
    jobs.cleanup_job(job_id)


def test_calisan_is_silinmez(tmp_path):
    jobs._jobs["calisan"] = {"finished_at": None, "last_seen": 0, "workdir": tmp_path}
    try:
        jobs.sweep_finished_jobs(1)
        assert "calisan" in jobs._jobs
    finally:
        jobs._jobs.pop("calisan")
