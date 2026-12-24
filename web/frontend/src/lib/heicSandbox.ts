/**
 * HEIC çevirme "kulübesi": HEIC kütüphanesi `new Function` kullanır, sitenin güvenlik kuralı (CSP) bunu yasaklar.
 * Bu yüzden çeviri AYRI bir adreste (heic.pdfplatform.app, kendi kuralı olan izole sayfa) yapılır; ana site
 * gizli bir iframe ile onunla mesajlaşır. Dosya internete çıkmaz: iframe kullanıcının kendi tarayıcısında çalışır.
 *
 * Kulübeden gelen veri eve girmeden dört kontrolden geçer (bkz. `guvenliJpeg`):
 * gönderen kaynak, JPEG imzası, boyut/piksel sınırı, tuvale yeniden çizip yeniden kodlama (gömülü her şey düşer).
 */
export const HEIC_ORIGIN: string =
  (import.meta.env.VITE_HEIC_ORIGIN as string | undefined)?.replace(/\/+$/, "") || "https://heic.pdfplatform.app";

const MAX_CIKTI_BAYT = 60 * 1024 * 1024;
const MAX_PIKSEL = 120_000_000;
const ZAMAN_ASIMI_MS = 90_000;

let cerceve: Promise<HTMLIFrameElement> | null = null;
let sayac = 0;

function cerceveyiHazirla(): Promise<HTMLIFrameElement> {
  if (cerceve) return cerceve;
  cerceve = new Promise<HTMLIFrameElement>((coz, reddet) => {
    const f = document.createElement("iframe");
    f.src = `${HEIC_ORIGIN}/`;
    f.title = "HEIC";
    f.setAttribute("aria-hidden", "true");
    f.tabIndex = -1;
    // Farklı bir alt adres olduğu için tarayıcı onu ana siteden ayrı sayar: ana sitenin sayfasına, depolamasına,
    // oturumuna erişemez. Ayrıca kendi sayfasının güvenlik kuralı ağa çıkışı kapatır (connect-src yalnız kendisi).
    f.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-9999px";
    const bitti = (hata?: Error) => {
      window.removeEventListener("message", dinle);
      clearInterval(tekrar);
      clearTimeout(zaman);
      if (hata) {
        cerceve = null;
        f.remove();
        reddet(hata);
      } else coz(f);
    };
    const dinle = (ev: MessageEvent) => {
      if (ev.source !== f.contentWindow || ev.origin !== HEIC_ORIGIN) return;
      if ((ev.data as { t?: string } | null)?.t === "ready") bitti();
    };
    window.addEventListener("message", dinle);
    const ping = () => f.contentWindow?.postMessage({ t: "ping" }, HEIC_ORIGIN);
    const tekrar = setInterval(ping, 400);
    const zaman = setTimeout(() => bitti(new Error("HEIC_CERCEVE_ZAMAN_ASIMI")), 20_000);
    f.addEventListener("load", ping);
    document.body.appendChild(f);
  });
  return cerceve;
}

/** JPEG imzası (FF D8 FF) var mı? */
function jpegMi(b: ArrayBuffer): boolean {
  const u = new Uint8Array(b, 0, Math.min(3, b.byteLength));
  return u.length === 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
}

/** Kulübeden gelen baytları eve almadan önce: imza + boyut + tuvale yeniden çizip yeniden kodla. */
export async function guvenliJpeg(buf: ArrayBuffer, quality: number): Promise<Blob> {
  if (buf.byteLength === 0 || buf.byteLength > MAX_CIKTI_BAYT) throw new Error("HEIC_CIKTI_BOYUT");
  if (!jpegMi(buf)) throw new Error("HEIC_CIKTI_TUR");
  const bmp = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }));
  try {
    if (bmp.width < 1 || bmp.height < 1 || bmp.width * bmp.height > MAX_PIKSEL) throw new Error("HEIC_CIKTI_PIKSEL");
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("HEIC_TUVAL");
    ctx.drawImage(bmp, 0, 0);
    const out = await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), "image/jpeg", quality));
    if (!out) throw new Error("HEIC_TUVAL");
    return out;
  } finally {
    bmp.close();
  }
}

export async function heicKulubedeCevir(file: Blob, quality: number): Promise<Blob> {
  const f = await cerceveyiHazirla();
  const win = f.contentWindow;
  if (!win) throw new Error("HEIC_CERCEVE");
  const id = ++sayac;
  const buf = await file.arrayBuffer();
  const sonuc = await new Promise<ArrayBuffer>((coz, reddet) => {
    const zaman = setTimeout(() => {
      window.removeEventListener("message", dinle);
      reddet(new Error("HEIC_ZAMAN_ASIMI"));
    }, ZAMAN_ASIMI_MS);
    const dinle = (ev: MessageEvent) => {
      if (ev.source !== win || ev.origin !== HEIC_ORIGIN) return;
      const d = ev.data as { t?: string; id?: number; buf?: unknown; msg?: string } | null;
      if (!d || d.id !== id) return;
      clearTimeout(zaman);
      window.removeEventListener("message", dinle);
      if (d.t === "ok" && d.buf instanceof ArrayBuffer) coz(d.buf);
      else reddet(new Error(`HEIC_KULUBE:${String(d.msg ?? "hata").slice(0, 120)}`));
    };
    window.addEventListener("message", dinle);
    win.postMessage({ t: "heic", id, buf, q: quality }, HEIC_ORIGIN, [buf]);
  });
  return guvenliJpeg(sonuc, quality);
}
