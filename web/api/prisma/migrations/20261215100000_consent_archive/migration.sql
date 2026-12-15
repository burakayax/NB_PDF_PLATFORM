-- Onay defteri satırlarını yönetici listesinde gizlemek için işaret tablosu (kanıt satırı değişmez).
CREATE TABLE "marketing_consent_archives" (
    "log_id" TEXT NOT NULL PRIMARY KEY,
    "archived_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_by_email" TEXT NOT NULL,
    CONSTRAINT "marketing_consent_archives_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "marketing_consent_logs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "marketing_consent_archives_archived_at_idx" ON "marketing_consent_archives"("archived_at");
