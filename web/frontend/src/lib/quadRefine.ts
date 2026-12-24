/**
 * KÖŞE İNCELTME — sinir ağının/dedektörün bulduğu belge dörtgenini gerçek KENARLARA oturtur.
 *
 * Sorun: sinir ağı belgenin yerini doğru bulur ama köşeleri 50-150 px (1600 px genişlikte)
 * kaçırabilir; kırpmada ya kâğıdın bir kısmı kesilir ya masa görünür. Çözüm: dörtgenin her
 * kenarı boyunca ince taramalar yapıp gerçek parlaklık geçişini bulur, bunlara sağlam
 * (RANSAC) bir doğru uydurur, komşu doğruların kesişimini yeni köşe yapar.
 *
 * Aynı hesap bir "kenar desteği" de verir: dörtgenin kenarlarının ne kadarı gerçekten
 * bir görüntü kenarına denk geliyor (0-1). Düşük destek = dedektör kenarsız yere
 * köşe koymuş; çağıran başka adaya geçebilir.
 *
 * Saf hesap: DOM/WASM/eval yok. Girdi gri görüntü (Float32Array / Uint8ClampedArray).
 */

export type RPt = { x: number; y: number };
export type RQuad = [RPt, RPt, RPt, RPt];

export type IncelmeSonucu = {
  quad: RQuad;
  /** Her kenar için 0-1: örnek noktaların kaçında gerçek kenar bulundu (üst, sağ, alt, sol). */
  destek: [number, number, number, number];
  /** Dört kenarın ortalama desteği. */
  ortalamaDestek: number;
  /** En az bir kenar yeniden uydurulabildi mi. */
  degisti: boolean;
};

const ORNEK_SAYISI = 48;
const KENAR_ESIGI = 5; // 3 px üzerinden en az bu kadar parlaklık farkı
const RANSAC_TUR = 220;
const ICERI_MESAFE = 1.8;

/** Çift doğrusal parlaklık örneği (sınır dışı → kenara sıkıştırılır). */
function ornek(g: ArrayLike<number>, w: number, h: number, x: number, y: number): number {
  const cx = Math.min(w - 1.001, Math.max(0, x));
  const cy = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const fx = cx - x0;
  const fy = cy - y0;
  const i = y0 * w + x0;
  const a = g[i]! * (1 - fx) + g[i + 1]! * fx;
  const b = g[i + w]! * (1 - fx) + g[i + w + 1]! * fx;
  return a * (1 - fy) + b * fy;
}

/** Basit, deterministik rastgele sayı üreteci (testlerin tekrarlanabilir olması için). */
function tohum(n: number): () => number {
  let s = n >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Aday = { x: number; y: number; guc: number; isaret: number; ornekNo: number };

type Dogru = { px: number; py: number; dx: number; dy: number }; // nokta + birim yön

function dogruIki(a: Aday, b: Aday): Dogru | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const n = Math.hypot(dx, dy);
  if (n < 8) return null;
  return { px: a.x, py: a.y, dx: dx / n, dy: dy / n };
}

function mesafe(d: Dogru, x: number, y: number): number {
  return Math.abs((x - d.px) * d.dy - (y - d.py) * d.dx);
}

/** İç noktalardan en küçük kareler (dikey sapma) doğrusu: ağırlık merkezi + temel eksen. */
function dogruUydur(p: Aday[]): Dogru {
  let mx = 0;
  let my = 0;
  for (const a of p) {
    mx += a.x;
    my += a.y;
  }
  mx /= p.length;
  my /= p.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const a of p) {
    sxx += (a.x - mx) ** 2;
    syy += (a.y - my) ** 2;
    sxy += (a.x - mx) * (a.y - my);
  }
  const t = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { px: mx, py: my, dx: Math.cos(t), dy: Math.sin(t) };
}

function kesisim(a: Dogru, b: Dogru): RPt | null {
  const det = a.dx * -b.dy - a.dy * -b.dx;
  if (Math.abs(det) < 1e-6) return null;
  const rx = b.px - a.px;
  const ry = b.py - a.py;
  const t = (rx * -b.dy - ry * -b.dx) / det;
  return { x: a.px + t * a.dx, y: a.py + t * a.dy };
}

/** Tek kenarı (a→b) inceltir: uydurulan doğru + destek (0-1), bulunamazsa doğru=null. */
function kenarIncelt(
  g: ArrayLike<number>,
  w: number,
  h: number,
  a: RPt,
  b: RPt,
  icYonX: number,
  icYonY: number,
  rastgele: () => number,
): { dogru: Dogru | null; destek: number } {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 30) return { dogru: null, destek: 0 };
  const tx = (b.x - a.x) / len;
  const ty = (b.y - a.y) / len;
  // Normal: dörtgenin İÇİNE bakan yön.
  let nx = -ty;
  let ny = tx;
  if (nx * icYonX + ny * icYonY < 0) {
    nx = -nx;
    ny = -ny;
  }
  const menzil = Math.min(90, Math.max(12, Math.round(len * 0.1)));
  const adaylar: Aday[] = [];
  let gecerliOrnek = 0;
  for (let k = 0; k < ORNEK_SAYISI; k++) {
    const u = 0.06 + (0.88 * k) / (ORNEK_SAYISI - 1);
    const cx = a.x + (b.x - a.x) * u;
    const cy = a.y + (b.y - a.y) * u;
    // Kare dışında kalan örneği atla (kenarı kesik belge).
    if (cx < 2 || cy < 2 || cx > w - 3 || cy > h - 3) continue;
    gecerliOrnek++;
    // Normal boyunca gradyan profili (teğet yönünde 5 noktadan ortalama).
    const prof: number[] = [];
    for (let t = -menzil; t <= menzil; t++) {
      let s = 0;
      for (let j = -2; j <= 2; j++) {
        const ox = cx + tx * j * 2 + nx * t;
        const oy = cy + ty * j * 2 + ny * t;
        s += ornek(g, w, h, ox + nx * 1.5, oy + ny * 1.5) - ornek(g, w, h, ox - nx * 1.5, oy - ny * 1.5);
      }
      prof.push(s / 5); // + : içeri doğru parlaklaşıyor (kâğıt masadan parlak)
    }
    // Yerel tepeler (en güçlü 3 tanesi).
    const tepeler: { i: number; v: number }[] = [];
    for (let i = 1; i < prof.length - 1; i++) {
      const v = Math.abs(prof[i]!);
      if (v >= KENAR_ESIGI && v >= Math.abs(prof[i - 1]!) && v > Math.abs(prof[i + 1]!)) tepeler.push({ i, v });
    }
    tepeler.sort((p, q) => q.v - p.v);
    for (const tp of tepeler.slice(0, 3)) {
      // Parabolik alt-piksel düzeltmesi.
      const y0 = Math.abs(prof[tp.i - 1]!);
      const y1 = tp.v;
      const y2 = Math.abs(prof[tp.i + 1]!);
      const den = y0 - 2 * y1 + y2;
      const dl = den !== 0 ? (0.5 * (y0 - y2)) / den : 0;
      const tt = tp.i - menzil + dl;
      adaylar.push({
        x: cx + nx * tt,
        y: cy + ny * tt,
        guc: tp.v,
        isaret: Math.sign(prof[tp.i]!),
        ornekNo: k,
      });
    }
  }
  if (gecerliOrnek < 12 || adaylar.length < 8) return { dogru: null, destek: 0 };

  let enIyi: { dogru: Dogru; ic: Aday[]; skor: number } | null = null;
  const ilkAci = Math.atan2(ty, tx);
  for (const isaret of [1, -1]) {
    const havuz = adaylar.filter((p) => p.isaret === isaret);
    if (havuz.length < 8) continue;
    for (let tur = 0; tur < RANSAC_TUR; tur++) {
      const p1 = havuz[Math.floor(rastgele() * havuz.length)]!;
      const p2 = havuz[Math.floor(rastgele() * havuz.length)]!;
      if (p1.ornekNo === p2.ornekNo) continue;
      const d = dogruIki(p1, p2);
      if (!d) continue;
      // Açı özgün kenardan ≤ 9° sapabilir.
      let da = Math.atan2(d.dy, d.dx) - ilkAci;
      while (da > Math.PI / 2) da -= Math.PI;
      while (da < -Math.PI / 2) da += Math.PI;
      if (Math.abs(da) > (9 * Math.PI) / 180) continue;
      const ornekler = new Map<number, Aday>();
      for (const p of havuz) {
        if (mesafe(d, p.x, p.y) <= ICERI_MESAFE) {
          const onceki = ornekler.get(p.ornekNo);
          if (!onceki || p.guc > onceki.guc) ornekler.set(p.ornekNo, p);
        }
      }
      let skor = 0;
      for (const p of ornekler.values()) skor += 1 + Math.min(1, p.guc / 40);
      if (!enIyi || skor > enIyi.skor) enIyi = { dogru: d, ic: [...ornekler.values()], skor };
    }
  }
  if (!enIyi || enIyi.ic.length < Math.max(8, gecerliOrnek * 0.3)) return { dogru: null, destek: 0 };
  // Sağlam yeniden uydurma: iç noktalar üzerinde en küçük kareler + bir kez aykırı atma.
  let ic = enIyi.ic;
  let d = dogruUydur(ic);
  const kalan = ic.filter((p) => mesafe(d, p.x, p.y) <= 2.2);
  if (kalan.length >= 8) {
    ic = kalan;
    d = dogruUydur(ic);
  }
  // Yön: özgün kenarla aynı yöne bak.
  if (d.dx * tx + d.dy * ty < 0) {
    d.dx = -d.dx;
    d.dy = -d.dy;
  }
  return { dogru: d, destek: Math.min(1, ic.length / gecerliOrnek) };
}

/**
 * Dörtgeni (sıra: sol-üst, sağ-üst, sağ-alt, sol-alt) gerçek kenarlara oturtur.
 * Yeni köşe, özgün köşeden çok uzaklaşırsa ya da sonuç geçersizse o köşe değiştirilmez.
 */
export function dortgenIncelt(
  gri: ArrayLike<number>,
  w: number,
  h: number,
  quad: RQuad,
  tohumDegeri = 12345,
): IncelmeSonucu {
  const rastgele = tohum(tohumDegeri);
  let simdi = quad.map((p) => ({ ...p })) as RQuad;
  let degisti = false;
  let destek: [number, number, number, number] = [0, 0, 0, 0];
  // Birkaç tur: ilk turda köşeler kenara yaklaşır, sonraki turlarda daha önce menzil dışı
  // kalan kenarlar da yakalanır.
  for (let tur = 0; tur < 3; tur++) {
    const mx = (simdi[0].x + simdi[1].x + simdi[2].x + simdi[3].x) / 4;
    const my = (simdi[0].y + simdi[1].y + simdi[2].y + simdi[3].y) / 4;
    const sonuc: { dogru: Dogru | null; destek: number }[] = [];
    for (let i = 0; i < 4; i++) {
      const a = simdi[i]!;
      const b = simdi[(i + 1) % 4]!;
      sonuc.push(kenarIncelt(gri, w, h, a, b, mx - (a.x + b.x) / 2, my - (a.y + b.y) / 2, rastgele));
    }
    destek = sonuc.map((s) => s.destek) as [number, number, number, number];
    // Bulunamayan kenar için özgün doğru yedek olarak kullanılır.
    const dogrular = sonuc.map((s, i) => {
      if (s.dogru) return s.dogru;
      const a = simdi[i]!;
      const b = simdi[(i + 1) % 4]!;
      const n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { px: a.x, py: a.y, dx: (b.x - a.x) / n, dy: (b.y - a.y) / n };
    });
    const yeni = simdi.map((p) => ({ ...p })) as RQuad;
    let buTurDegisti = false;
    for (let i = 0; i < 4; i++) {
      // Köşe i = kenar (i-1) ile kenar i kesişimi; ikisi de yedekse dokunma.
      if (!sonuc[(i + 3) % 4]!.dogru && !sonuc[i]!.dogru) continue;
      const k = kesisim(dogrular[(i + 3) % 4]!, dogrular[i]!);
      if (!k) continue;
      const sapma = Math.hypot(k.x - simdi[i]!.x, k.y - simdi[i]!.y);
      if (sapma > Math.max(w, h) * 0.2 || sapma < 0.3) continue;
      yeni[i] = { x: Math.min(w, Math.max(0, k.x)), y: Math.min(h, Math.max(0, k.y)) };
      buTurDegisti = true;
    }
    if (!buTurDegisti) break;
    degisti = true;
    simdi = yeni;
  }
  return { quad: simdi, destek, ortalamaDestek: (destek[0] + destek[1] + destek[2] + destek[3]) / 4, degisti };
}

/** Bir dörtgenin kenar desteğini (incelme yapmadan çıkan değer) ölçer. */
export function kenarDestegi(gri: ArrayLike<number>, w: number, h: number, quad: RQuad): number {
  return dortgenIncelt(gri, w, h, quad).ortalamaDestek;
}
