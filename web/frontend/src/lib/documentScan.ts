/**
 * Cihaz-içi BELGE TARAMA motoru — Scanic (Rust→WebAssembly). Kamera karesinden
 * belgenin dört köşesini otomatik bulur ve perspektifi düzeltir. Scanic yalnız
 * WASM kullanır (CSP `wasm-unsafe-eval` yeterli; `unsafe-eval` GEREKMEZ) ve
 * ~100KB'dır — OpenCV.js'in 15MB'ı ve CSP `eval` sorunu yok. Görüntü SUNUCUYA
 * GİTMEZ; her şey cihazda işlenir.
 *
 * İyileştirme (gri/s-b/oto) Scanic'te olmadığından warp sonrası cihazda uygulanır.
 * Warp başarısız olursa CSP-safe CPU warp'a (perspectiveWarp) düşülür.
 */
import type { CornerPoints, Scanner as ScannerType } from "scanic";
import { quadGecerli, cekimSonucuGuvenilir } from "./quadGecerlilik";
import { warpPerspective, type WarpQuad } from "./perspectiveWarp";
import { dortgenIncelt, type RQuad } from "./quadRefine";
import { iyilestirCanvas } from "./documentEnhance";

export type Pt = { x: number; y: number };
/** Dört köşe SIRALI: sol-üst, sağ-üst, sağ-alt, sol-alt. */
export type Quad = [Pt, Pt, Pt, Pt];
export type EnhanceMode = "color" | "gray" | "bw" | "auto";

// Scanic'i DİNAMİK yükle → ayrı chunk (ana bundle şişmez; yalnız tarayıcı açılınca iner).
let scanicPromise: Promise<typeof import("scanic")> | null = null;
function loadScanic() {
  return (scanicPromise ??= import("scanic"));
}

// Kalıcı WASM örneği (canlı/tekrarlı tarama için yeniden init maliyeti yok).
let scanner: ScannerType | null = null;
/** Sinir ağı varlıkları KENDİ sunucumuzda (CDN'e gitmez, gizlilik + CSP). */
const ML_AYAR = { assetBaseUrl: "/scanic-ml/", wasmPaths: "/scanic-ml/" } as const;
async function getScanner(): Promise<ScannerType> {
  const m = await loadScanic();
  if (!scanner) scanner = new m.Scanner();
  return scanner;
}
/** Sinir ağı modeli inip hazır olduğunda true — canlı döngü buna göre yol seçer. */
let mlHazir = false;

function cornersToQuad(c: CornerPoints): Quad {
  return [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft];
}
function quadToCorners(q: Quad): CornerPoints {
  return { topLeft: q[0], topRight: q[1], bottomRight: q[2], bottomLeft: q[3] };
}

/** Görüntünün kenarına küçük pay bırakan tam-kare dörtgeni (tespit başarısız olursa). */
export function fullFrameQuad(w: number, h: number): Quad {
  const m = Math.round(Math.min(w, h) * 0.03);
  return [
    { x: m, y: m },
    { x: w - m, y: m },
    { x: w - m, y: h - m },
    { x: m, y: h - m },
  ];
}

/**
 * Bir görüntüden (canvas) belge dörtgenini otomatik tespit eder. Bulamazsa `null`.
 * Scanic WASM yoksa/başarısızsa hata fırlatır (çağıran taraf manuel moda düşer).
 */
/** Dörtgenin alanı (shoelace). Masa/çerçeve mi belge mi ayırmak için. */
function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    a += q[i]!.x * q[j]!.y - q[j]!.x * q[i]!.y;
  }
  return Math.abs(a) / 2;
}

async function classicalQuad(s: ScannerType, canvas: HTMLCanvasElement): Promise<Quad | null> {
  try {
    const r = await s.scan(canvas, { mode: "detect", maxProcessingDimension: 900 });
    if (r.success && r.corners) {
      const q = cornersToQuad(r.corners);
      if (cekimSonucuGuvenilir(q, canvas.width, canvas.height)) return q;
    }
  } catch {
    /* yoksay */
  }
  return null;
}

/** Klasik dedektörün sonucu + kendi güven değeri (0-1). */
async function klasikOlcum(s: ScannerType, canvas: HTMLCanvasElement): Promise<Olcum | null> {
  try {
    const r = await s.scan(canvas, { mode: "detect" });
    if (r.success && r.corners) {
      return { quad: cornersToQuad(r.corners), guven: typeof r.confidence === "number" ? r.confidence : 0.5 };
    }
  } catch {
    /* yoksay */
  }
  return null;
}

/**
 * KADRAJI DOLDURAN SAYFA — dedektör kadrajın kenarına yapışık köşelerde kararsız:
 * kâğıt kadrajı doldurunca (etrafta masa yok) canlı ölçümde köşeler her karede
 * onlarca-yüzlerce piksel zıplıyordu (ölçüldü); kâğıdın etrafında boşluk varken
 * aynı dedektör sabit kalıyordu. Çözüm: kareyi her kenardan %8 gri çerçeveyle
 * genişlet, dedektörü genişletilmiş karede çalıştır, köşeleri geri kaydır.
 */
const KADRAJ_DOLGUSU = 0.08;

function dolguluKare(canvas: HTMLCanvasElement): { kare: HTMLCanvasElement; dx: number; dy: number } {
  const dx = Math.round(canvas.width * KADRAJ_DOLGUSU);
  const dy = Math.round(canvas.height * KADRAJ_DOLGUSU);
  const kare = document.createElement("canvas");
  kare.width = canvas.width + 2 * dx;
  kare.height = canvas.height + 2 * dy;
  const g = kare.getContext("2d");
  if (g) {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, kare.width, kare.height);
    g.drawImage(canvas, dx, dy);
  }
  return { kare, dx, dy };
}

function dolguyuGeriAl(q: Quad, dx: number, dy: number, w: number, h: number): Quad {
  return q.map((p) => ({
    x: Math.min(w, Math.max(0, p.x - dx)),
    y: Math.min(h, Math.max(0, p.y - dy)),
  })) as Quad;
}

/**
 * CANLI kare için belge köşeleri — önce klasik, bulunamazsa YAPAY SİNİR AĞI.
 *
 * NEDEN DEĞİŞTİ: Canlı önizlemede yalnızca klasik (kenar/kontur) dedektör
 * çalışıyordu; sinir ağı yalnız deklanşör anında devreye giriyordu. Klasik
 * yöntem dağınık masa, desenli zemin, gölge ve düşük kontrastta belgeyi
 * bulamıyor — kullanıcı ekranda hiçbir çerçeve görmüyor, "sabit tut" göstergesi
 * hiç çıkmıyor ve otomatik çekim tetiklenmiyordu (kullanıcı bildirdi).
 *
 * Kütüphanenin kendi ölçümü: sinir ağı taraması kare başına ~7 ms (çok iş
 * parçacıklı) / ~13 ms (tek), yani canlı kullanım için uygun; önerilen kurulum
 * da "önce klasik, sonuç yoksa ya da güven düşükse ML" biçiminde.
 *
 * ML her karede değil, klasik başarısız olduğunda ve en fazla `mlAralikMs`'de
 * bir denenir: telefon ısınmasın, pil erimesin.
 */
/** Canlı karede bir ölçüm: dörtgen + o ölçüme ne kadar güvenildiği (0-1). */
export type Olcum = { quad: Quad; guven: number };

/** Kadrajın tamamını ya da bir kırıntısını seçen sonuç belge değildir. */
function makulBelge(q: Quad, w: number, h: number): boolean {
  const oran = quadArea(q) / (w * h);
  // Alan makul olsa bile çarpık/kendini kesen/ince şerit dörtgenler (kitap
  // kıvrımı, metin bloğu, gölge) belge sayılmaz.
  return oran > 0.04 && oran < 0.95 && quadGecerli(q, w, h);
}

/**
 * Klasik dedektörün "bu sonucu yeniden denemeye gerek yok" dediği güven eşiği.
 * Kütüphanenin kendi varsayılanı (ek geçişleri tetikleme eşiği) ile aynı: 0.68.
 * Bunun ALTINDAKİ sonuçlar canlı görüntüde belgeye oturmuyor, bir kare görünüp
 * ertesinde kayboluyordu — artık doğrudan sinir ağına geçiliyor.
 */
const KLASIK_GUVEN_ESIGI = 0.68;

/**
 * CANLI kare için belge ölçümü.
 *
 * Kütüphanenin resmî önerisi: "önce klasik, sonuç YOKSA **ya da güveni DÜŞÜKSE**
 * sinir ağına düş; bildiğin dağınık kamera sahnelerinde doğrudan sinir ağını
 * kullan." Önceki sürüm yalnızca "sonuç yoksa" durumunu ele alıyordu; elde
 * tutulan telefonun gördüğü sahne (masa, gölge, desenli zemin) tam da "dağınık"
 * tanımına giriyor. Bu yüzden:
 *   - model hazırsa DOĞRUDAN sinir ağı (kare başına ~13 ms),
 *   - model daha inmediyse klasik dedektör köprü görevi görür.
 * Sinir ağı bir kareyi kaçırırsa klasik sonuç yedek olarak değerlendirilir.
 */
async function olcumAlHam(canvas: HTMLCanvasElement): Promise<Olcum | null> {
  const s = await getScanner();
  const { width: w, height: h } = canvas;

  if (mlHazir) {
    const ml = await mlOlcum(s, canvas);
    if (ml && makulBelge(ml.quad, w, h)) return ml;
    const k = await klasikOlcum(s, canvas);
    if (k && k.guven >= KLASIK_GUVEN_ESIGI && makulBelge(k.quad, w, h)) return k;
    return null;
  }

  const k = await klasikOlcum(s, canvas);
  if (k && k.guven >= KLASIK_GUVEN_ESIGI && makulBelge(k.quad, w, h)) return k;
  return null;
}

/** Canlı kare ölçümü: kadrajı dolduran sayfada kararlı olsun diye dolgulu karede çalışır. */
export async function olcumAl(canvas: HTMLCanvasElement): Promise<Olcum | null> {
  const { kare, dx, dy } = dolguluKare(canvas);
  const o = await olcumAlHam(kare);
  if (!o) return null;
  const q = dolguyuGeriAl(o.quad, dx, dy, canvas.width, canvas.height);
  // Gri dolgu, kameranın kendi kadrajını "gri zemin üstünde dikdörtgen" yapar;
  // dedektör bunu belge sanıp (hiçbir şey yokken bile) kararlı bulur ve otomatik
  // çekim hemen tetiklenir. Köşeleri kadraj köşelerine yapışık sonuç belge DEĞİLDİR.
  const tx = canvas.width * 0.03;
  const ty = canvas.height * 0.03;
  const kadraj = [
    { x: 0, y: 0 },
    { x: canvas.width, y: 0 },
    { x: canvas.width, y: canvas.height },
    { x: 0, y: canvas.height },
  ];
  const koseYapisik = kadraj.filter((k) => q.some((p) => Math.abs(p.x - k.x) < tx && Math.abs(p.y - k.y) < ty)).length;
  if (koseYapisik >= 3) return null;
  return { quad: q, guven: o.guven };
}

/**
 * Sinir ağı yanıt vermezse (ör. worker betiği engellendi, model inmedi) sonsuza dek
 * beklemek yerine süre dolunca hata fırlatır; çağıranlar klasik dedektöre düşer.
 * (Telefon denetiminde "Kenarlar bulunuyor…" ekranı dakikalarca takılı kalmıştı.)
 */
export const ML_ZAMAN_ASIMI_MS = 10_000;
export function zamanAsimli<T>(is: Promise<T>, ms = ML_ZAMAN_ASIMI_MS): Promise<T> {
  return new Promise<T>((coz, red) => {
    const t = setTimeout(() => red(new Error("ml-zaman-asimi")), ms);
    is.then(
      (v) => { clearTimeout(t); coz(v); },
      (e) => { clearTimeout(t); red(e); },
    );
  });
}

async function mlOlcum(s: ScannerType, canvas: HTMLCanvasElement): Promise<Olcum | null> {
  try {
    const r = await zamanAsimli(s.scan(canvas, {
      mode: "detect",
      detector: "ml",
      // Canlı TAKİP için eşik düşük tutulur (çerçeveyi kaybetmemek için);
      // otomatik ÇEKİM kararı ayrıca skora bakar, zayıf ölçümle çekim yapılmaz.
      ml: { ...ML_AYAR, minScore: 0.3, threaded: true },
    }));
    if (r.success && r.corners) {
      return { quad: cornersToQuad(r.corners), guven: typeof r.score === "number" ? r.score : 0.5 };
    }
  } catch {
    mlHazir = false; // model düştü → klasik köprüye geri dön
  }
  return null;
}

/**
 * Sinir ağı modelini ÖNCEDEN yükler (kamera açılır açılmaz, arka planda).
 *
 * Model + çalışma zamanı ~2 MB. Önceden yüklenmezse ilk ihtiyaç anında inmesi
 * gerekir ve kullanıcı o sırada elinde telefonla belgeyi çerçeveye sığdırmaya
 * çalışıyordur; ilk saniyeler boş geçer. Hazır olana kadar klasik dedektör
 * çalışır, model inince canlı döngü kendiliğinden sinir ağına geçer.
 */
export async function isitScanner(): Promise<void> {
  try {
    const s = await getScanner();
    await s.initialize();
    const bos = document.createElement("canvas");
    bos.width = 256;
    bos.height = 256;
    await zamanAsimli(s.scan(bos, { mode: "detect", detector: "ml", ml: { ...ML_AYAR, threaded: true } }), 20_000);
    mlHazir = true;
  } catch {
    mlHazir = false; // ısıtma başarısızsa klasik dedektörle devam edilir
  }
}

async function detectDocumentQuadHam(
  canvas: HTMLCanvasElement,
  useMl = false,
): Promise<Quad | null> {
  const s = await getScanner();
  const imgArea = canvas.width * canvas.height;

  // ÖNCELİK: ML (nöral) dedektör — en isabetli. Model+ORT wasm self-host (gizli/CSP).
  // Canlıda kullanılmaz (yavaş); yalnız çekimde.
  if (useMl) {
    try {
      const r = await zamanAsimli(s.scan(canvas, {
        mode: "detect",
        detector: "ml",
        ml: { ...ML_AYAR, threaded: true },
      }));
      if (r.success && r.corners) {
        const q = cornersToQuad(r.corners);
        const mlGuvenilir = cekimSonucuGuvenilir(q, canvas.width, canvas.height);
        // ML sonucu makul (kadrajı doldurmuyor, geometri geçerli) → DOĞRUDAN kullan.
        if (mlGuvenilir && quadArea(q) < imgArea * 0.92) return q;
        // ML geçersiz ya da neredeyse tüm kadrajı seçmiş → classical'a danış.
        const qc = await classicalQuad(s, canvas);
        if (mlGuvenilir) return qc && quadArea(qc) < quadArea(q) ? qc : q;
        // ML saçmaladı (kitap/kenarsız sayfa): classical geçerliyse onu, değilse
        // null dön → çağıran tam kareye düşer, kullanıcı köşeleri ayarlar.
        return qc;
      }
    } catch {
      /* ML yok → classical'a düş */
    }
  }
  return classicalQuad(s, canvas);
}

/** Köşe inceltme için görüntüyü ≤800 px gri diziye çevirir. */
function griKucuk(canvas: HTMLCanvasElement): { gri: Float32Array; w: number; h: number; olcek: number } | null {
  const olcek = Math.min(1, 800 / Math.max(canvas.width, canvas.height));
  const w = Math.max(8, Math.round(canvas.width * olcek));
  const h = Math.max(8, Math.round(canvas.height * olcek));
  const t = document.createElement("canvas");
  t.width = w;
  t.height = h;
  const g = t.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(canvas, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const gri = new Float32Array(w * h);
  for (let i = 0; i < gri.length; i++) gri[i] = 0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!;
  return { gri, w, h, olcek: w / canvas.width };
}

/**
 * Bulunan köşeleri görüntüdeki GERÇEK kenarlara oturtur (sinir ağı köşeleri 50-150 px
 * kaçırabiliyordu). Kenar desteği zayıfsa klasik dedektörün dörtgeni de denenir ve
 * kenarlara daha iyi oturan seçilir (ör. kâğıt masayla aynı renkteyken sinir ağı şaşar).
 * Herhangi bir hata/geçersiz sonuçta özgün dörtgen aynen döner.
 */
async function kenarlaraOturt(canvas: HTMLCanvasElement, q: Quad): Promise<Quad> {
  try {
    const k = griKucuk(canvas);
    if (!k) return q;
    const kucult = (x: Quad): RQuad => x.map((p) => ({ x: p.x * k.olcek, y: p.y * k.olcek })) as RQuad;
    const buyut = (x: RQuad): Quad => x.map((p) => ({ x: p.x / k.olcek, y: p.y / k.olcek })) as Quad;
    const ilk = dortgenIncelt(k.gri, k.w, k.h, kucult(q));
    let secilen: Quad = buyut(ilk.quad);
    let destek = ilk.ortalamaDestek;
    if (ilk.ortalamaDestek < 0.8) {
      const s = await getScanner();
      const { kare, dx, dy } = dolguluKare(canvas);
      const qc0 = await classicalQuad(s, kare);
      if (qc0) {
        const qc = dolguyuGeriAl(qc0, dx, dy, canvas.width, canvas.height);
        const ikinci = dortgenIncelt(k.gri, k.w, k.h, kucult(qc));
        if (ikinci.ortalamaDestek > ilk.ortalamaDestek + KLASIK_USTUNLUK) {
          secilen = buyut(ikinci.quad);
          destek = ikinci.ortalamaDestek;
        }
      }
    }
    // Sonuç makul bir belge değilse (çökmüş/kendini kesen) özgün sonuç korunur.
    if (!cekimSonucuGuvenilir(secilen, canvas.width, canvas.height) && destek < 0.5) return q;
    if (!quadGecerli(secilen, canvas.width, canvas.height)) return q;
    return secilen;
  } catch {
    return q;
  }
}
/** Klasik dedektörün dörtgeni, sinir ağınınkinden en az bu kadar daha iyi kenara oturuyorsa seçilir. */
const KLASIK_USTUNLUK = 0.15;

/** Çekim anında belge köşeleri; kadrajı dolduran sayfada kararlı olsun diye dolgulu karede çalışır. */
export async function detectDocumentQuad(
  canvas: HTMLCanvasElement,
  useMl = false,
): Promise<Quad | null> {
  const { kare, dx, dy } = dolguluKare(canvas);
  const q = await detectDocumentQuadHam(kare, useMl);
  if (!q) return null;
  return kenarlaraOturt(canvas, dolguyuGeriAl(q, dx, dy, canvas.width, canvas.height));
}

/**
 * Verilen dörtgeni "dümdüz" bir belgeye çevirir (perspektif düzeltme) ve isteğe
 * göre gri/siyah-beyaz/otomatik iyileştirir. Önce Scanic (WASM, hızlı); başarısızsa
 * CSP-safe CPU warp'a düşer. Sonuç yeni bir <canvas>.
 */
export async function warpDocument(
  canvas: HTMLCanvasElement,
  quad: Quad,
  enhance: EnhanceMode = "color",
): Promise<HTMLCanvasElement> {
  try {
    const m = await loadScanic();
    const r = await m.extractDocument(canvas, quadToCorners(quad), {
      output: "canvas",
    });
    if (r.success && r.output instanceof HTMLCanvasElement) {
      iyilestirCanvas(r.output, enhance);
      return r.output;
    }
  } catch {
    /* WASM yoksa/başarısızsa aşağıdaki CPU warp'a düş */
  }
  const cpu = warpPerspective(canvas, quad as unknown as WarpQuad, "color");
  iyilestirCanvas(cpu, enhance);
  return cpu;
}

/**
 * YEDEK kırpma: dörtgenin sınırlayıcı kutusunu 2D canvas ile kırpar (perspektifsiz).
 * Warp bir şekilde başarısız olsa bile en azından belge kırpılır.
 */
export function cropQuadFallback(
  canvas: HTMLCanvasElement,
  quad: Quad,
  enhance: EnhanceMode = "color",
): HTMLCanvasElement {
  const xs = quad.map((p) => p.x);
  const ys = quad.map((p) => p.y);
  const minX = Math.max(0, Math.floor(Math.min(...xs)));
  const minY = Math.max(0, Math.floor(Math.min(...ys)));
  const maxX = Math.min(canvas.width, Math.ceil(Math.max(...xs)));
  const maxY = Math.min(canvas.height, Math.ceil(Math.max(...ys)));
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  if (ctx) ctx.drawImage(canvas, minX, minY, w, h, 0, 0, w, h);
  iyilestirCanvas(out, enhance);
  return out;
}

/** Canvas'ı JPEG Blob'a çevirir (imagesToPdf için). */
export function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Canvas boş."))),
      "image/jpeg",
      quality,
    );
  });
}
