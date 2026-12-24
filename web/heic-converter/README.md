# HEIC çevirici ("kulübe")

HEIC → JPEG çevirisi için ana siteden AYRI, izole bir sayfa. Ana sitenin güvenlik kuralı (CSP) "yazıdan kod çalıştırma"yı
(`unsafe-eval`) yasaklar; HEIC kütüphanesi (`heic-to`/libheif) ise `new Function` kullanır. Bu yüzden kütüphane burada, kendi
adresinde (`https://heic.pdfplatform.app`) ve kendi kuralıyla çalışır. Ana site gizli bir iframe ile mesajlaşır
(`web/frontend/src/lib/heicSandbox.ts`). Dosya internete çıkmaz: iframe kullanıcının tarayıcısında çalışır, sayfanın
`connect-src` kuralı ağa çıkışı kapatır.

## Yerelde deneme
```
cd web/heic-converter && npm install
VITE_PARENT_ORIGINS=http://127.0.0.1:5173 npx vite --port 5190 --host 127.0.0.1
# web/frontend/.env içine:  VITE_HEIC_ORIGIN=http://127.0.0.1:5190
```

## Yayına alma (Render statik site — ayrı hizmet)
- Kök: `web/heic-converter`, derleme: `npm ci && npm run build`, yayın klasörü: `dist`.
- Özel alan adı: `heic.pdfplatform.app` (Cloudflare DNS: CNAME, Render'ın verdiği adrese). Render'da ilk ek alan adları ücretsiz sayılabilir; fazlası ayda ~0,25 $ (Render fiyat sayfasından teyit et).
- Yanıt başlıkları (Render > Headers):
  - `Content-Security-Policy: frame-ancestors https://www.pdfplatform.app https://pdfplatform.app`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Cache-Control: public, max-age=300` (güncelleme gecikmesin)
- Ana sitenin CSP'sinde `frame-src` içinde `https://heic.pdfplatform.app` olmalı (render.yaml'da eklendi; canlı başlıklar `render-routes-sync.mjs` ile Render'a işlenmiyorsa panelden de eklenmeli).
- Ana siteye mesaj yalnız `https://www.pdfplatform.app` / `https://pdfplatform.app` kaynaklarından işlenir (`src/main.ts`).

## Güvenlik notu
Kulübeden dönen JPEG ana sitede doğrudan kullanılmaz: gönderen kaynak + JPEG imzası + boyut/piksel sınırı kontrol edilir ve
resim tuvale yeniden çizilip yeniden kodlanır (gömülü her şey düşer).
