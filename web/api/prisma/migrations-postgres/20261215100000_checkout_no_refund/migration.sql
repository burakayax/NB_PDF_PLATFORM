-- Ödeme anındaki iade kuralı: Başlangıç ve 7 Günlük Geçiş (2026-12-15 sonrası) için 7 günlük iade garantisi yok. Eski kayıtlar false kalır.
ALTER TABLE "PaymentCheckout" ADD COLUMN IF NOT EXISTS "no_refund" BOOLEAN NOT NULL DEFAULT false;
