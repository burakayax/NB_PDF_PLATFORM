-- Yönetici ödeme listesinde "arşivle": yalnız görünürlük işareti, ödeme kaydına dokunmaz.
CREATE TABLE "payment_archives" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversation_id" TEXT NOT NULL,
    "archived_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_by_email" TEXT NOT NULL,
    "archived_by_user_id" TEXT
);
CREATE UNIQUE INDEX "payment_archives_conversation_id_key" ON "payment_archives"("conversation_id");
CREATE INDEX "payment_archives_archived_at_idx" ON "payment_archives"("archived_at");
