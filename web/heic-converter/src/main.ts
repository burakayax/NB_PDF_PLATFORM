/**
 * HEIC -> JPEG izole çevirici. Ana site (yalnız izinli kaynak) ArrayBuffer yollar, JPEG ArrayBuffer geri alır.
 * Protokol:  ana -> burası { t: "ping" } | { t: "heic", id, buf, q }
 *            burası -> ana { t: "ready" } | { t: "ok", id, buf } | { t: "err", id, msg }
 */
import { heicTo } from "heic-to";

// Yalnız bu kaynaklardan gelen mesaj işlenir (derleme zamanında VITE_PARENT_ORIGINS ile ek izin verilebilir: yerel deneme).
const IZINLI = new Set<string>(["https://www.pdfplatform.app", "https://pdfplatform.app"]);
const EK = (import.meta.env.VITE_PARENT_ORIGINS as string | undefined) ?? "";
for (const o of EK.split(",").map((s) => s.trim()).filter(Boolean)) IZINLI.add(o);

const MAX_GIRDI = 120 * 1024 * 1024;

window.addEventListener("message", async (ev: MessageEvent) => {
  if (!IZINLI.has(ev.origin) || ev.source !== window.parent) return;
  const d = ev.data as { t?: string; id?: number; buf?: ArrayBuffer; q?: number } | null;
  if (d && d.t === "ping") {
    window.parent.postMessage({ t: "ready" }, ev.origin);
    return;
  }
  if (!d || d.t !== "heic" || typeof d.id !== "number" || !(d.buf instanceof ArrayBuffer)) return;
  const reply = (m: object, tr?: Transferable[]) => window.parent.postMessage(m, ev.origin, tr);
  try {
    if (d.buf.byteLength === 0 || d.buf.byteLength > MAX_GIRDI) throw new Error("boyut");
    const q = typeof d.q === "number" && d.q > 0 && d.q <= 1 ? d.q : 0.92;
    const out = await heicTo({ blob: new Blob([d.buf]), type: "image/jpeg", quality: q });
    const buf = await out.arrayBuffer();
    reply({ t: "ok", id: d.id, buf }, [buf]);
  } catch (e) {
    reply({ t: "err", id: d.id, msg: String((e as Error)?.message ?? e).slice(0, 200) });
  }
});
