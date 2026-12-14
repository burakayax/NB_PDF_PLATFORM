/**
 * Ses Yazıya Çevirme — çalışma-zamanı (WASM) dosyalarını public/photo-ai/stt-ort/ altına kopyalar.
 *
 * Konuşma tanıma modelinin KENDİSİ (onlarca MB) sitemizden sunulmaz: modelin barındırıldığı yerden
 * (Hugging Face) tarayıcıya bir kez iner. Burada yalnız ~14 MB'lık (sıkıştırılmış ~2,4 MB) çalışma-zamanı
 * bulunur; "/photo-ai/*" önbellek kuralının altında durmasının nedeni budur (render.yaml'a dokunmadan 7 gün önbellek).
 * predev/prebuild'de çalışır; klasör gitignore'dadır (public/photo-ai/).
 */
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "photo-ai", "stt-ort");
mkdirSync(out, { recursive: true });
// transformers.js kendi sabitlenmiş onnxruntime-web sürümünü getirir; dosyalar ONUNLA uyumlu olmalı.
const candidates = [
  join(root, "node_modules", "@huggingface", "transformers", "node_modules", "onnxruntime-web", "dist"),
  join(root, "node_modules", "onnxruntime-web", "dist"),
];
const dist = candidates.find((d) => existsSync(join(d, "ort-wasm-simd-threaded.wasm")));
if (!dist) {
  console.warn("[stt-ort] onnxruntime-web bulunamadı (node_modules?)");
} else {
  for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) copyFileSync(join(dist, f), join(out, f));
  console.log(`[stt-ort] kopyalandı: ${dist}`);
}
