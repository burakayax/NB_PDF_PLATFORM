import { useEffect, useState } from "react";
import { LayoutGrid, RectangleHorizontal } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { fileToCanvas, makeCanvas, drawFit, canvasToBlob } from "../../../lib/imageOps";
import { PhotoToolShell, type ShellCtx } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, ColorField, Slider, ShapeIcon } from "./fields";
import { currentTier, useCurrentTier } from "../../../lib/currentPlan";
import { COLLAGE_LAYOUT_LIMITS } from "../../../lib/planTiers";
import { PlanLimitNotice } from "../../common/PlanLimitNotice";

type Cell = [number, number, number, number];
type Layout = { id: string; tr: string; en: string; cells: Cell[] };

function grid(cols: number, rows: number, n: number): Cell[] {
  const out: Cell[] = [];
  for (let i = 0; i < n; i++) out.push([(i % cols) / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows]);
  return out;
}

/** n görsel için hazır yerleşimler (birim kare içinde x, y, w, h). */
export function collageLayouts(n: number): Layout[] {
  const L: Layout[] = [];
  const g = (id: string, tr: string, en: string, c: number, r: number) => L.push({ id, tr, en, cells: grid(c, r, n) });
  if (n === 1) L.push({ id: "one", tr: "Tek", en: "Single", cells: [[0, 0, 1, 1]] });
  if (n === 2) { g("2c", "Yan yana", "Side by side", 2, 1); g("2r", "Alt alta", "Stacked", 1, 2); L.push({ id: "2b", tr: "Biri büyük, biri küçük", en: "One big, one small", cells: [[0, 0, 0.65, 1], [0.65, 0, 0.35, 1]] }); }
  if (n === 3) {
    g("3c", "Üçü yan yana", "Three across", 3, 1); g("3r", "Üçü alt alta", "Three stacked", 1, 3);
    L.push({ id: "3a", tr: "Solda büyük", en: "Big left", cells: [[0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]] });
    L.push({ id: "3b", tr: "Üstte büyük", en: "Big top", cells: [[0, 0, 1, 0.6], [0, 0.6, 0.5, 0.4], [0.5, 0.6, 0.5, 0.4]] });
  }
  if (n === 4) {
    g("4g", "İkişer ikişer", "Two by two", 2, 2); g("4c", "Dördü yan yana", "Four across", 4, 1);
    L.push({ id: "4a", tr: "Üstte büyük, altta 3", en: "Big top, 3 below", cells: [[0, 0, 1, 0.55], [0, 0.55, 1 / 3, 0.45], [1 / 3, 0.55, 1 / 3, 0.45], [2 / 3, 0.55, 1 / 3, 0.45]] });
  }
  if (n === 5) {
    L.push({ id: "5a", tr: "Üstte 2, altta 3", en: "2 top, 3 bottom", cells: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 1 / 3, 0.5], [1 / 3, 0.5, 1 / 3, 0.5], [2 / 3, 0.5, 1 / 3, 0.5]] });
    L.push({ id: "5b", tr: "Solda büyük, sağda 4", en: "Big left, 4 right", cells: [[0, 0, 0.5, 1], [0.5, 0, 0.25, 0.5], [0.75, 0, 0.25, 0.5], [0.5, 0.5, 0.25, 0.5], [0.75, 0.5, 0.25, 0.5]] });
  }
  if (n === 6) { g("6a", "3 sütun, 2 sıra", "3 across, 2 down", 3, 2); g("6b", "2 sütun, 3 sıra", "2 across, 3 down", 2, 3); }
  if (n >= 7) { const c = Math.ceil(Math.sqrt(n)); g("ng", `Sırada ${c} fotoğraf`, `${c} per row`, c, Math.ceil(n / c)); }
  return L;
}

/** Plan merdiveni: ücretsiz 2 yerleşim, Başlangıç ve üstü hepsi (panelden değişir). */
const planLayouts = (n: number): Layout[] => collageLayouts(n).slice(0, COLLAGE_LAYOUT_LIMITS[currentTier()]);

/** Kolaj şekli: [ad tr, ad en, açıklama tr, açıklama en] */
const SHAPE_TEXT: Record<string, [string, string, string, string]> = {
  "1:1": ["Kare", "Square", "Instagram gönderisi", "Instagram post"],
  "4:5": ["Dikey", "Portrait", "Instagram'da daha çok yer kaplar", "Taller Instagram post"],
  "9:16": ["Telefon ekranı", "Phone screen", "Hikâye ve Reels", "Story and Reels"],
  "16:9": ["Geniş", "Wide", "Bilgisayar ve YouTube", "Computer and YouTube"],
  "3:2": ["Klasik yatay", "Classic landscape", "10 × 15 baskıya uyar", "Fits 10 × 15 prints"],
};

function LayoutIcon({ cells }: { cells: number[][] }) {
  return (
    <span className="relative block h-[34px] w-[34px]">
      {cells.map(([x, y, w, h], i) => (
        <span key={i} className="absolute rounded-[1px] bg-current opacity-70" style={{ left: `${x! * 100}%`, top: `${y! * 100}%`, width: `calc(${w! * 100}% - 2px)`, height: `calc(${h! * 100}% - 2px)` }} />
      ))}
    </span>
  );
}

const SHAPES = [
  { id: "1:1", w: 1, h: 1 },
  { id: "4:5", w: 4, h: 5 },
  { id: "9:16", w: 9, h: 16 },
  { id: "16:9", w: 16, h: 9 },
  { id: "3:2", w: 3, h: 2 },
] as const;

function paint(c: HTMLCanvasElement, imgs: HTMLCanvasElement[], cells: Cell[], gap: number, bg: string, radius: number) {
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  const g = (Math.min(c.width, c.height) * gap) / 100;
  cells.forEach((cell, i) => {
    const im = imgs[i];
    if (!im) return;
    const x = cell[0] * c.width + g / 2, y = cell[1] * c.height + g / 2;
    const w = cell[2] * c.width - g, h = cell[3] * c.height - g;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, (Math.min(w, h) * radius) / 100);
    ctx.clip();
    drawFit(ctx, im, im.width, im.height, x, y, w, h, "cover");
    ctx.restore();
  });
}

type St = { layout: string; shape: (typeof SHAPES)[number]["id"]; gap: number; bg: string; radius: number };

function CollageBody({ ctx, st, upd, tr }: { ctx: ShellCtx; st: St; upd: (p: Partial<St>) => void; tr: boolean }) {
  const [thumbs, setThumbs] = useState<HTMLCanvasElement[]>([]);
  const files = ctx.files.slice(0, 9);
  const n = files.length;
  const layouts = planLayouts(n);
  const tier = useCurrentTier();
  const hidden = collageLayouts(n).length - layouts.length;
  const active = layouts.find((l) => l.id === st.layout) ?? layouts[0];

  useEffect(() => {
    let alive = true;
    void Promise.all(files.map((f) => fileToCanvas(f, 700)))
      .then((c) => { if (alive) setThumbs(c); })
      .catch(() => ctx.setError(tr ? "Görseller açılamadı." : "Images could not be opened."));
    return () => { alive = false; };
  }, [files.length, ctx.files[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  const shape = SHAPES.find((s) => s.id === st.shape)!;
  const pw = 520, ph = Math.round((520 * shape.h) / shape.w);

  return (
    <>
      <PhotoPreview>
      <div className="field field--full">
        <span>{ctx.files.length > 9 ? (tr ? "İlk 9 görsel kullanılır" : "The first 9 images are used") : tr ? `${n} görsel` : `${n} images`}</span>
        <div className="rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-3">
          <canvas
            className="mx-auto block max-h-[360px] max-w-full rounded-lg"
            width={pw}
            height={ph}
            ref={(c) => { if (c && active && thumbs.length === n) paint(c, thumbs, active.cells, st.gap, st.bg, st.radius); }}
          />
        </div>
      </div>
      </PhotoPreview>
      {hidden > 0 && (
        <PlanLimitNotice className="field--full" language={tr ? "tr" : "en"} source="collage_layouts"
          text={tr ? `Bu pakette ${layouts.length} yerleşim açık; Başlangıç ve üstünde ${hidden} yerleşim daha var.` : `${layouts.length} layouts are open on this plan; Starter and above add ${hidden} more.`} />
      )}
      <Chips icon={LayoutGrid} label={tr ? "Fotoğraflar nasıl dizilsin?" : "How to arrange the photos?"} value={active?.id ?? ""} onChange={(v) => upd({ layout: v })} options={layouts.map((l) => ({ id: l.id, text: tr ? l.tr : l.en, visual: <LayoutIcon cells={l.cells} /> }))} />
      <Chips icon={RectangleHorizontal} label={tr ? "Kolajın şekli nasıl olsun?" : "What shape should the collage be?"} value={st.shape} onChange={(v) => upd({ shape: v })} options={SHAPES.map((x) => ({ id: x.id, text: SHAPE_TEXT[x.id]?.[tr ? 0 : 1] ?? x.id, hint: SHAPE_TEXT[x.id]?.[tr ? 2 : 3], visual: <ShapeIcon w={x.w} h={x.h} /> }))} />
      <div className="field--full grid gap-4 sm:grid-cols-3">
        <Slider label={tr ? "Fotoğraflar arası boşluk" : "Space between photos"} value={st.gap} min={0} max={10} unit="%" onChange={(v) => upd({ gap: v })} />
        <Slider label={tr ? "Köşeler ne kadar yuvarlak?" : "How round are the corners?"} value={st.radius} min={0} max={40} unit="%" onChange={(v) => upd({ radius: v })} />
        <ColorField label={tr ? "Boşlukların rengi" : "Colour of the gaps"} value={st.bg} onChange={(v) => upd({ bg: v })} />
      </div>
    </>
  );
}

/** KOLAJ YAP — 2–9 fotoğrafı hazır yerleşimlerle tek görselde birleştirin. */
export function ImageCollageTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [st, setSt] = useState<St>({ layout: "", shape: "1:1", gap: 2, bg: "#ffffff", radius: 0 });
  const upd = (p: Partial<St>) => setSt((o) => ({ ...o, ...p }));
  return (
    <PhotoToolShell
      toolId="fotograf-kolaji-yapma"
      language={language}
      multiple
      combine
      hidePreview
      note={{ tr: "2–9 fotoğraf ekleyin", en: "Add 2–9 photos" }}
      runLabel={{ tr: "Kolajı oluştur", en: "Create collage" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async (_f, ctx) => {
        const files = ctx.files.slice(0, 9);
        if (files.length < 2) throw new Error(tr ? "user:Kolaj için en az 2 fotoğraf ekleyin." : "user:Add at least 2 photos for a collage.");
        const imgs = await Promise.all(files.map((f) => fileToCanvas(f, 2400)));
        const layouts = planLayouts(files.length);
        const l = layouts.find((x) => x.id === st.layout) ?? layouts[0]!;
        const shape = SHAPES.find((x) => x.id === st.shape)!;
        const long = 2400;
        const W = shape.w >= shape.h ? long : Math.round((long * shape.w) / shape.h);
        const H = shape.w >= shape.h ? Math.round((long * shape.h) / shape.w) : long;
        const { c } = makeCanvas(W, H);
        paint(c, imgs, l.cells, st.gap, st.bg, st.radius);
        return { blob: await canvasToBlob(c, "image/jpeg", 0.93, st.bg), filename: "kolaj.jpg", note: `${W} × ${H} px` };
      }}
    >
      {(ctx) => <CollageBody ctx={ctx} st={st} upd={upd} tr={tr} />}
    </PhotoToolShell>
  );
}
