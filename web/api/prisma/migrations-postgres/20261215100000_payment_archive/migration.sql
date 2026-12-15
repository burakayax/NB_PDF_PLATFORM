-- Yönetici ödeme listesinde "arşivle": yalnız görünürlük işareti, ödeme kaydına dokunmaz.
CREATE TABLE IF NOT EXISTS "payment_archives" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "archived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_by_email" TEXT NOT NULL,
    "archived_by_user_id" TEXT,
    CONSTRAINT "payment_archives_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "payment_archives_conversation_id_key" ON "payment_archives"("conversation_id");
CREATE INDEX IF NOT EXISTS "payment_archives_archived_at_idx" ON "payment_archives"("archived_at");
