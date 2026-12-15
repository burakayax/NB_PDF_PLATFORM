-- Onay defteri satırlarını yönetici listesinde gizlemek için işaret tablosu (kanıt satırı değişmez).
CREATE TABLE IF NOT EXISTS "marketing_consent_archives" (
    "log_id" TEXT NOT NULL,
    "archived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_by_email" TEXT NOT NULL,
    CONSTRAINT "marketing_consent_archives_pkey" PRIMARY KEY ("log_id")
);
CREATE INDEX IF NOT EXISTS "marketing_consent_archives_archived_at_idx" ON "marketing_consent_archives"("archived_at");
DO $$ BEGIN
  ALTER TABLE "marketing_consent_archives" ADD CONSTRAINT "marketing_consent_archives_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "marketing_consent_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
