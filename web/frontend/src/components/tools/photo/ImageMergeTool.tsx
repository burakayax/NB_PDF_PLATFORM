import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, BetweenVerticalStart, Combine, FileImage } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { canvasToBlob, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell, type ShellCtx } from "./PhotoToolShell";
import { PopupSection } from "../../common/PopupSection";
import { Chips, ColorField } from "./fields";

type Dir = "v" | "h";
type Gap = 0 | 1 | 2;
type Kind = "image/jpeg" | "image/png";
type St = { dir: Dir; gap: Gap; bg: string; kind: Kind; order: string[] };

const keyOf = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
const MAX_SIDE = 16000;
const MAX_PIXELS = 100_000_000;

/** Eklenme sırasını kullanıcının verdiği sıraya çevirir (aynı dosya iki kez eklenirse anahtarlar sayılır). */
function orderedFiles(files: File[], order: string[]): File[] {
  const pool = new Map<string, File[]>();
  for (const f of files) pool.set(keyOf(f), [...(pool.get(keyOf(f)) ?? []), f]);
  const out: File[] = [];
  for (const k of order) {
    const arr = pool.get(k);
    if (arr?.length) out.push(arr.shift()!);
  }
  for (const arr of pool.values()) out.push(...arr);
  return out;
}

function median(nums: number[]): number {
  const s = [...nums].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

/** Görselleri yan yana ya da alt alta tek görselde birleştirir (ortak genişlik/yükseklik = ortanca). */
export async function mergeImages(files: File[], st: Pick<St, "dir" | "gap" | "bg" | "kind">): Promise<{ blob: Blob; w: number; h: number }> {
  const imgs = await Promise.all(files.map((f) => fileToCanvas(f)));
  const vertical = st.dir === "v";
  // Ortak ölçü: dikeyde genişlik, yatayda yükseklik (ortanca — küçükler bulanmasın, büyükler ezilmesin)
  const common = median(imgs.map((c) => (vertical ? c.width : c.height)));
  const gapPx = st.gap === 0 ? 0 : Math.max(4, Math.round(common * (st.gap === 1 ? 0.01 : 0.03)));
  const sizes = imgs.map((c) => {
    const k = common / (vertical ? c.width : c.height);
    return { w: Math.max(1, Math.round(c.width * k)), h: Math.max(1, Math.round(c.height * k)) };
  });
  const along = sizes.reduce((s, z) => s + (vertical ? z.h : z.w), 0) + gapPx * (imgs.length - 1);
  let W = vertical ? common : along;
  let H = vertical ? along : common;
  let k = Math.min(1, MAX_SIDE / Math.max(W, H), Math.sqrt(MAX_PIXELS / (W * H)));
  if (k < 1) { W = Math.floor(W * k); H = Math.floor(H * k); } else k = 1;
  const { c, ctx } = makeCanvas(W, H);
  ctx.fillStyle = st.bg;
  ctx.fillRect(0, 0, W, H);
  let pos = 0;
  imgs.forEach((im, i) => {
    const z = sizes[i]!;
    const w = Math.max(1, Math.round(z.w * k)), h = Math.max(1, Math.round(z.h * k));
    if (vertical) ctx.drawImage(im, 0, pos, w, h);
    else ctx.drawImage(im, pos, 0, w, h);
    pos += (vertical ? h : w) + Math.round(gapPx * k);
  });
  return { blob: await canvasToBlob(c, st.kind, 0.95, st.bg), w: W, h: H };
}

function OrderList({ ctx, st, upd, tr }: { ctx: ShellCtx; st: St; upd: (p: Partial<St>) => void; tr: boolean }) {
  const files = useMemo(() => orderedFiles(ctx.files, st.order), [ctx.files, st.order]);
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  // Yeni eklenen dosyaları sıranın sonuna al
  useEffect(() => {
    const keys = ctx.files.map(keyOf);
    const kept = st.order.filter((k) => keys.includes(k));
    const next = [...kept, ...keys.filter((k) => !kept.includes(k))];
    if (next.join("|") !== st.order.join("|")) upd({ order: next });
  }, [ctx.files]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = (i: number, d: number) => {
    const next = files.map(keyOf);
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    upd({ order: next });
  };
  return (
    <div className="field field--full">
      <span>{tr ? "Sıra (oklarla değiştirin)" : "Order (change with arrows)"}</span>
      <ol className="flex flex-col gap-1.5">
        {files.map((f, i) => (
          <li key={`${keyOf(f)}-${i}`} className="nb-file-card flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2">
            <span className="w-5 text-center text-[12px] font-bold opacity-60">{i + 1}</span>
            <img src={urls[i]} alt="" className="h-10 w-10 rounded-lg object-cover" />
            <span className="nb-file-name min-w-0 flex-1 truncate text-[13px]">{f.name}</span>
            <button type="button" className="ph-iconbtn" aria-label={tr ? "Yukarı al" : "Move up"} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className="ph-iconbtn" aria-label={tr ? "Aşağı al" : "Move down"} disabled={i === files.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** FOTOĞRAFLARI BİRLEŞTİR — yan yana ya da alt alta tek görsel (ekran görüntüleri, öncesi/sonrası). */
export function ImageMergeTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [st, setSt] = useState<St>({ dir: "v", gap: 0, bg: "#ffffff", kind: "image/jpeg", order: [] });
  const upd = (p: Partial<St>) => setSt((o) => ({ ...o, ...p }));
  return (
    <PhotoToolShell
      toolId="fotograflari-birlestirme"
      language={language}
      multiple
      combine
      plainResult
      hidePreview
      note={{ tr: "2 veya daha fazla fotoğraf ekleyin", en: "Add 2 or more photos" }}
      runLabel={{ tr: "Birleştir", en: "Merge" }}
      busyLabel={{ tr: "Birleştiriliyor…", en: "Merging…" }}
      run={async (_f, ctx) => {
        if (ctx.files.length < 2) throw new Error(tr ? "user:Birleştirmek için en az 2 fotoğraf ekleyin." : "user:Add at least 2 photos to merge.");
        const files = orderedFiles(ctx.files, st.order);
        const r = await mergeImages(files, st);
        return { blob: r.blob, filename: `birlestirilmis.${st.kind === "image/png" ? "png" : "jpg"}`, note: `${files.length} ${tr ? "fotoğraf" : "photos"} · ${r.w} × ${r.h} px` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Combine}
            label={tr ? "Nasıl birleşsin?" : "How should they join?"}
            value={st.dir}
            onChange={(v) => upd({ dir: v })}
            options={[
              { id: "v" as Dir, text: tr ? "Alt alta" : "Top to bottom", hint: tr ? "Ekran görüntüleri için" : "For screenshots" },
              { id: "h" as Dir, text: tr ? "Yan yana" : "Side by side", hint: tr ? "Öncesi / sonrası için" : "For before / after" },
            ]}
          />
          <OrderList ctx={ctx} st={st} upd={upd} tr={tr} />
          <PopupSection className="field--full" title={tr ? "Aradaki boşluk ve dosya türü (isteğe bağlı)" : "Spacing and file type (optional)"} summary={`${st.gap === 0 ? (tr ? "Boşluksuz" : "No space") : tr ? "Boşluklu" : "With space"} · ${st.kind === "image/png" ? "PNG" : "JPG"}`}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Chips icon={BetweenVerticalStart}
                label={tr ? "Aralarında boşluk" : "Space between"}
                value={st.gap}
                onChange={(v) => upd({ gap: v })}
                options={[
                  { id: 0 as Gap, text: tr ? "Yok" : "None" },
                  { id: 1 as Gap, text: tr ? "Az" : "Small" },
                  { id: 2 as Gap, text: tr ? "Orta" : "Medium" },
                ]}
              />
              <Chips icon={FileImage}
                label={tr ? "Dosya türü" : "File type"}
                value={st.kind}
                onChange={(v) => upd({ kind: v })}
                options={[
                  { id: "image/jpeg" as Kind, text: "JPG", hint: tr ? "Küçük dosya, her yerde açılır" : "Small file, opens everywhere" },
                  { id: "image/png" as Kind, text: "PNG", hint: tr ? "En net hâli; dosya büyür" : "Sharpest; bigger file" },
                ]}
              />
              {st.gap > 0 ? <ColorField label={tr ? "Boşluk rengi" : "Space colour"} value={st.bg} onChange={(v) => upd({ bg: v })} /> : null}
            </div>
          </PopupSection>
        </>
      )}
    </PhotoToolShell>
  );
}
