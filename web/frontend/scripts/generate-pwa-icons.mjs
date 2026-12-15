// Marka görsellerinin tamamını scripts/icon-source.png'den (saydam zeminli yuvarlak simge) üretir.
// Çalıştır: node scripts/generate-pwa-icons.mjs   (yalnızca ikon/marka değişince gerekir)
//
// KURAL: Simgenin çevresinde beyaz kare, halka ya da kutu OLMAZ.
//   - Normal ikonlar, favicon, emblem.png: yalnız yuvarlak köşeli simge, dışı saydam.
//   - maskable / apple-touch / profil görseli: işletim sistemi ya da sosyal ağ köşeleri kendisi keser;
//     saydamlık iOS'ta siyah görünür. Bu yüzden zemin, simgenin kendi açık mavisiyle kenara kadar doldurulur.
//   - Yazılı logo: kutu yok, dışı saydam. logo.png = beyaz yazı (koyu/renkli zemin), logo-dark.png = koyu yazı (açık zemin).
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(here, "../public");
const SRC = path.join(here, "icon-source.png");
const OUT = path.join(pub, "icons");

const ANY_SIZES = [16, 32, 48, 72, 96, 128, 144, 152, 192, 256, 384, 512];
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** Kaynakta simgenin kapladığı dikdörtgen (çevredeki saydam pay ve soluk gölge hariç). */
async function tileBox() {
  const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 230) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

const box = await tileBox();
const tile = await sharp(SRC).extract(box).png().toBuffer();

/** Saydam zeminli kare simge. */
const square = (size) => sharp(tile).resize(size, size, { fit: "contain", background: CLEAR }).png().toBuffer();

/**
 * Kenara kadar dolu kare: zemin simgenin kendi açık mavisi, üstüne yalnız dört küçük kare (yumuşak kenarla).
 * `scale`: dört karenin tuvale oranı (maskable için Android güvenli alanı içinde kalmalı).
 */
async function fullBleed(size, scale) {
  const S = 1000;
  const base = await sharp(tile).resize(S, S, { fit: "fill" }).png().toBuffer();
  // Zemin rengi: simgenin üst kenarının hemen içi (kareler arasındaki düz alan).
  const px = await sharp(base).extract({ left: 495, top: 70, width: 10, height: 10 }).removeAlpha().raw().toBuffer();
  const color = { r: px[0], g: px[1], b: px[2], alpha: 1 };
  const R = { left: 65, top: 60, width: 870, height: 870 };
  const inner = await sharp(base).extract(R).removeAlpha().png().toBuffer();
  const feather = await sharp(
    Buffer.from(`<svg width="${R.width}" height="${R.height}"><rect x="22" y="22" width="${R.width - 44}" height="${R.height - 44}" rx="70" fill="#fff"/></svg>`),
  ).blur(9).extractChannel("alpha").toBuffer();
  const soft = await sharp(inner).joinChannel(feather).png().toBuffer();
  const side = Math.round(size * scale);
  const li = await sharp(soft).resize(side, side).png().toBuffer();
  const off = Math.round((size - side) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: color } })
    .composite([{ input: li, left: off, top: off }])
    .flatten({ background: color })
    .png()
    .toBuffer();
}

const write = (file, buf) => {
  fs.writeFileSync(file, buf);
  console.log("✓", path.relative(pub, file));
};

fs.mkdirSync(OUT, { recursive: true });
for (const s of ANY_SIZES) write(path.join(OUT, `icon-${s}.png`), await square(s));
write(path.join(OUT, "favicon-32.png"), await square(32));
// maskable ikon YOK: Android, saydam köşeli normal simgeyi kendi beyaz zemininde gösterir (eski küçük kareli maskable kötü görünüyordu).
write(path.join(OUT, "apple-touch-icon.png"), await fullBleed(180, 1.0));
write(path.join(pub, "emblem.png"), await square(128));
for (const s of [400, 800]) write(path.join(pub, `profile-${s}.png`), await fullBleed(s, 0.66));

// Yazılı logo: simge + beyaz yazı, saydam zemin (koyu ve renkli zeminler için).
const b64 = (p) => fs.readFileSync(path.join(pub, p)).toString("base64");
const faces = ["latin", "latin-ext"]
  .map((s) => `@font-face{font-family:PJS;font-weight:200 800;src:url(data:font/woff2;base64,${b64(`fonts/plus-jakarta-sans-${s}-wght-normal.woff2`)})}`)
  .join("");
const tileUri = `data:image/png;base64,${(await square(512)).toString("base64")}`;
const browser = await chromium.launch();
async function wordmark(width, height, file, [title, rule, sub] = ["#fff", "rgba(255,255,255,.4)", "#bfdbfe"]) {
  const page = await browser.newPage({ viewport: { width: 935, height: 320 }, deviceScaleFactor: width / 935 });
  await page.setContent(`<style>${faces}*{margin:0}body{width:935px;height:320px;display:flex;align-items:center;gap:36px;padding-left:6px;font-family:PJS;color:${title}}
    img{width:262px;height:262px}b{display:block;font-size:86px;font-weight:800;line-height:1.1;white-space:nowrap;letter-spacing:-1px}
    i{display:block;border-top:3px solid ${rule};margin-top:14px;padding-top:16px;font-style:normal;font-size:31px;font-weight:600;letter-spacing:8px;color:${sub};white-space:nowrap}</style>
    <img src="${tileUri}"><div><b>PDF Platform</b><i>DOCUMENT SUITE</i></div>`);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 935, height: 320 } });
  await page.close();
  const img = sharp(png).resize(width, height);
  write(path.join(pub, file), await (file.endsWith(".webp") ? img.webp({ quality: 90 }) : img.png()).toBuffer());
}
await wordmark(935, 320, "logo.png");
// Açık zeminli kapaklar için koyu yazılı sürüm.
await wordmark(935, 320, "logo-dark.png", ["#0b2457", "rgba(11,36,87,.3)", "#1e3a8a"]);
await wordmark(468, 160, "navbar-logo.png");
await wordmark(374, 128, "navbar-logo.webp");
await browser.close();
