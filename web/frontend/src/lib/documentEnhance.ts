/**
 * BELGE İYİLEŞTİRME — gölge giderme + kâğıdı beyazlatma (cihazda, saf CPU, eval/WASM yok).
 *
 * Yöntem ("arka plan tahmini ile bölme"): kâğıdın ışık haritası (arka plan) küçültülmüş
 * görüntüde "gri kapama" (en büyük değer süzgeci = mürekkebi siler) + yumuşatma ile
 * bulunur; sonra her piksel bu haritaya bölünür. Gölge/ışık eğimi/vinyet kâğıtla birlikte
 * silinir, mürekkep (haritadan çok daha koyu) olduğu gibi kalır.
 *
 * Eski yöntem yalnız CSS "kontrast+parlaklık" süzgeciydi: gölgeyi gidermez, sadece
 * onu da koyulaştırırdı.
 *
 * Koruma: büyük koyu bloklar (fotoğraf, damga) kâğıt gölgesi sanılıp aydınlatılmasın diye
 * haritanın çok koyu kesimleri "düzeltme yok"a yumuşakça geri çekilir.
 */

export type EnhanceKind = "color" | "gray" | "bw" | "auto";

const BEYAZ = 250; // kâğıt bu değere oturtulur (saf 255 değil: JPEG'de taşma/halka olmasın)
const KUCUK_BOY = 256; // ışık haritası bu boyda hesaplanır
/** Harita bu orandan koyuysa (referans beyaza göre) kâğıt değil içerik sayılır. */
const ICERIK_ALT = 0.38;
const ICERIK_UST = 0.5;
/** Kenara değen koyu bölge (gölge): daha derin gölgeler de düzeltilir. */
const GOLGE_ADAY_ESIGI = 0.55;
const GOLGE_ALT = 0.12;
const GOLGE_UST = 0.22;
/** Ton eğrisi üsleri: mürekkep koyulaşır, kâğıt (250) yerinde kalır. */
const GAMA: Record<EnhanceKind, number> = { color: 1.3, gray: 1.4, bw: 1, auto: 1.8 };

/** Alan ortalamasıyla küçültme: tek kanal Float32 (sırası: 0=R,1=G,2=B,3=parlaklık). */
function kucult(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  lw: number,
  lh: number,
): Float32Array[] {
  const kanal = [0, 1, 2, 3].map(() => new Float32Array(lw * lh));
  const say = new Float32Array(lw * lh);
  // Büyük görüntüde her pikseli okumak gereksiz: ışık haritası için seyrek örnek yeter.
  const adim = Math.max(1, Math.floor(Math.max(w, h) / 1100));
  for (let y = 0; y < h; y += adim) {
    const ly = Math.min(lh - 1, Math.floor((y * lh) / h));
    for (let x = 0; x < w; x += adim) {
      const lx = Math.min(lw - 1, Math.floor((x * lw) / w));
      const i = (y * w + x) * 4;
      const o = ly * lw + lx;
      const r = px[i]!;
      const g = px[i + 1]!;
      const b = px[i + 2]!;
      kanal[0]![o]! += r;
      kanal[1]![o]! += g;
      kanal[2]![o]! += b;
      kanal[3]![o]! += 0.299 * r + 0.587 * g + 0.114 * b;
      say[o]! += 1;
    }
  }
  for (let o = 0; o < lw * lh; o++) {
    const n = say[o] || 1;
    for (let c = 0; c < 4; c++) kanal[c]![o]! /= n;
  }
  return kanal;
}

/** Ayrılabilir en-büyük (`buyuk`) ya da en-küçük süzgeç: genişletme / aşındırma. */
function siralaSuzgec(src: Float32Array, w: number, h: number, r: number, buyuk: boolean): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const ilk = buyuk ? -Infinity : Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let m = ilk;
      const a = Math.max(0, x - r);
      const b = Math.min(w - 1, x + r);
      for (let k = a; k <= b; k++) {
        const v = src[y * w + k]!;
        if (buyuk ? v > m : v < m) m = v;
      }
      tmp[y * w + x] = m;
    }
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r);
    const b = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) {
      let m = ilk;
      for (let k = a; k <= b; k++) {
        const v = tmp[k * w + x]!;
        if (buyuk ? v > m : v < m) m = v;
      }
      out[y * w + x] = m;
    }
  }
  return out;
}

/**
 * Gri KAPAMA = genişlet + aşındır. Genişletme tek başına mürekkebi siler ama gölge ve
 * koyu blokların kenarını `r` kadar dışarı taşırdı (kenarda koyu şerit / blokta parlak
 * halka); aşındırma kenarları yerine geri koyar, yalnız `r`'den ince çizgiler yok kalır.
 */
function kapama(src: Float32Array, w: number, h: number, r: number): Float32Array {
  return siralaSuzgec(siralaSuzgec(src, w, h, r, true), w, h, r, false);
}

/** Kutu bulanıklaştırma (kenarlarda çevresindekilerle ortalama), `gecis` kez. */
function bulaniklastir(src: Float32Array, w: number, h: number, r: number, gecis: number): Float32Array {
  let cur = src;
  for (let g = 0; g < gecis; g++) {
    const tmp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = Math.max(0, x - r);
        const b = Math.min(w - 1, x + r);
        let s = 0;
        for (let k = a; k <= b; k++) s += cur[y * w + k]!;
        tmp[y * w + x] = s / (b - a + 1);
      }
    }
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - r);
      const b = Math.min(h - 1, y + r);
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let k = a; k <= b; k++) s += tmp[k * w + x]!;
        out[y * w + x] = s / (b - a + 1);
      }
    }
    cur = out;
  }
  return cur;
}

function yuzdelik(a: Float32Array, p: number): number {
  const s = Float32Array.from(a).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
}

function purus(x: number, a: number, b: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Haritanın koyu (gölge ya da içerik) bölgelerini bulur; çerçeve kenarına DEĞEN bölge
 * gölgedir (el/telefon/kitap sırtı gölgesi sayfanın kenarından girer), kenara değmeyip
 * içeride kapalı kalan bölge ise fotoğraf/damga/koyu bloktur. `true` = kenara değen.
 */
function kenaraDegenKoyu(oran: Float32Array, lw: number, lh: number, esik: number): Uint8Array {
  const kenar = new Uint8Array(lw * lh);
  const kuyruk: number[] = [];
  const koyu = (i: number) => oran[i]! < esik;
  const ekle = (i: number) => {
    if (koyu(i) && !kenar[i]) {
      kenar[i] = 1;
      kuyruk.push(i);
    }
  };
  for (let x = 0; x < lw; x++) {
    ekle(x);
    ekle((lh - 1) * lw + x);
  }
  for (let y = 0; y < lh; y++) {
    ekle(y * lw);
    ekle(y * lw + lw - 1);
  }
  while (kuyruk.length) {
    const i = kuyruk.pop()!;
    const x = i % lw;
    const y = (i - x) / lw;
    if (x > 0) ekle(i - 1);
    if (x < lw - 1) ekle(i + 1);
    if (y > 0) ekle(i - lw);
    if (y < lh - 1) ekle(i + lw);
  }
  return kenar;
}

/** Işık haritası (küçük boyda): kapama + yumuşatma + "içerik" geri çekilmesi. */
function isikHaritasi(kanal: Float32Array, lw: number, lh: number): Float32Array {
  const r = Math.max(2, Math.round(Math.max(lw, lh) * 0.03));
  const kapali = kapama(kanal, lw, lh, r);
  const yumusak = bulaniklastir(kapali, lw, lh, Math.max(1, Math.round(r / 4)), 2);
  const ref = Math.max(8, yuzdelik(yumusak, 0.92));
  const oran = new Float32Array(yumusak.length);
  for (let i = 0; i < oran.length; i++) oran[i] = yumusak[i]! / ref;
  const golgeAdayi = kenaraDegenKoyu(oran, lw, lh, GOLGE_ADAY_ESIGI);
  const out = new Float32Array(yumusak.length);
  for (let i = 0; i < yumusak.length; i++) {
    const golge = golgeAdayi[i] === 1;
    const agirlik = golge
      ? purus(oran[i]!, GOLGE_ALT, GOLGE_UST)
      : purus(oran[i]!, ICERIK_ALT, ICERIK_UST);
    out[i] = Math.max(8, agirlik * yumusak[i]! + (1 - agirlik) * ref);
  }
  return out;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Ton eğrisi: kâğıt beyazı (250) sabit, ara tonlar koyulaşır → yazı daha keskin/siyah. */
function egri(v: number, gama: number): number {
  if (v <= 0) return 0;
  if (v >= BEYAZ) return clamp(v);
  return BEYAZ * Math.pow(v / BEYAZ, gama);
}

/**
 * RGBA piksel dizisini YERİNDE iyileştirir. `color` kâğıt tonunu korur (yalnız gölge/ışık
 * eğimi gider), `auto` kanal başına bölerek renk sapmasını da giderir (kâğıt beyaz olur),
 * `gray` gri, `bw` yüksek kontrastlı siyah-beyaz.
 */
export function iyilestirPikseller(px: Uint8ClampedArray, w: number, h: number, mod: EnhanceKind): void {
  if (w < 8 || h < 8) return;
  const olcek = Math.min(1, KUCUK_BOY / Math.max(w, h));
  const lw = Math.max(4, Math.round(w * olcek));
  const lh = Math.max(4, Math.round(h * olcek));
  const kanallar = kucult(px, w, h, lw, lh);

  const harita = isikHaritasi(kanallar[3]!, lw, lh);
  // `auto`: kâğıt renk sapmasını (sarı ışık vb.) tek sabit çarpanla nötrler — kanal başına
  // YEREL bölme koyu renkli bölgeleri (mavi damga) parlatıp renk bozduğu için kullanılmaz.
  let dr = 1;
  let dg = 1;
  let db = 1;
  if (mod === "auto") {
    const pr = yuzdelik(kanallar[0]!, 0.9);
    const pg = yuzdelik(kanallar[1]!, 0.9);
    const pb = yuzdelik(kanallar[2]!, 0.9);
    const m = Math.max(pr, pg, pb, 1);
    dr = Math.min(1.35, m / Math.max(pr, 1));
    dg = Math.min(1.35, m / Math.max(pg, 1));
    db = Math.min(1.35, m / Math.max(pb, 1));
  }

  // Hız: sütun ağırlıkları ve ton eğrisi tablosu önceden hesaplanır (12 MP'de ana iş parçacığı kısa tutulur).
  const gm = GAMA[mod];
  const tablo = new Float32Array(BEYAZ);
  for (let v = 0; v < BEYAZ; v++) tablo[v] = egri(v, gm);
  const egriHizli = (v: number) => (v <= 0 ? 0 : v >= BEYAZ ? v : tablo[v | 0]!);
  const sx0 = new Int32Array(w);
  const sx1 = new Int32Array(w);
  const stx = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const fx = Math.min(lw - 1, Math.max(0, ((x + 0.5) * lw) / w - 0.5));
    sx0[x] = Math.floor(fx);
    sx1[x] = Math.min(lw - 1, sx0[x]! + 1);
    stx[x] = fx - sx0[x]!;
  }
  for (let y = 0; y < h; y++) {
    const fy = Math.min(lh - 1, Math.max(0, ((y + 0.5) * lh) / h - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(lh - 1, y0 + 1);
    const ty = fy - y0;
    const s0 = y0 * lw;
    const s1 = y1 * lw;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const tx = stx[x]!;
      const u = (harita[s0 + sx0[x]!]! * (1 - tx) + harita[s0 + sx1[x]!]! * tx) * (1 - ty) +
        (harita[s1 + sx0[x]!]! * (1 - tx) + harita[s1 + sx1[x]!]! * tx) * ty;
      const k = BEYAZ / u;
      let r = egriHizli(px[i]! * k * dr);
      let g = egriHizli(px[i + 1]! * k * dg);
      let b = egriHizli(px[i + 2]! * k * db);
      if (mod === "gray" || mod === "bw") {
        let l = 0.299 * r + 0.587 * g + 0.114 * b;
        if (mod === "bw") l = purus(l, 0.5 * BEYAZ, 0.78 * BEYAZ) * 255;
        r = g = b = l;
      }
      // Taşan renkte tonu koru (mavi damga turkuaza kaymasın): üçünü birlikte küçült.
      const en = Math.max(r, g, b);
      if (en > 255) {
        const o = 255 / en;
        r *= o;
        g *= o;
        b *= o;
      }
      px[i] = clamp(r);
      px[i + 1] = clamp(g);
      px[i + 2] = clamp(b);
    }
  }
}

/** Canvas'ı yerinde iyileştirir. */
export function iyilestirCanvas(canvas: HTMLCanvasElement, mod: EnhanceKind): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx || canvas.width < 8 || canvas.height < 8) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  iyilestirPikseller(img.data, canvas.width, canvas.height, mod);
  ctx.putImageData(img, 0, 0);
}
