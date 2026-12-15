-- Robot kuralına yönetici cevabı ve site sayfası hedefi.
ALTER TABLE "assistant_misses" ADD COLUMN IF NOT EXISTS "answer" TEXT NOT NULL DEFAULT '';
ALTER TABLE "assistant_misses" ADD COLUMN IF NOT EXISTS "target" TEXT NOT NULL DEFAULT '';
