-- Robot kuralına yönetici cevabı ve site sayfası hedefi.
ALTER TABLE "assistant_misses" ADD COLUMN "answer" TEXT NOT NULL DEFAULT '';
ALTER TABLE "assistant_misses" ADD COLUMN "target" TEXT NOT NULL DEFAULT '';
