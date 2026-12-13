import { useEffect, useState } from "react";
import { CalendarDays, PencilLine } from "lucide-react";
import { readExif } from "../../../lib/exif";
import type { Language } from "../../../i18n/landing";
import { PhotoToolShell, type ShellCtx } from "./PhotoToolShell";
import { Chips, Warn } from "./fields";

const extOf = (n: string) => (/\.[^.]+$/.exec(n)?.[0] ?? "").toLowerCase();
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").trim();

type DateSrc = "none" | "today" | "shot";
type DateFmt = "iso" | "compact" | "dmy";
type Opts = { base: string; start: number; pad: number; mode: string; dateSrc: DateSrc; dateFmt: DateFmt; lower: boolean };

/** "2026:08:14 18:30:00" ya da bugün → seçilen biçimde tarih; bulunamazsa boş. */
function fmtDate(raw: string | undefined, f: DateFmt): string {
  const m = raw ? /(\d{4})[:\-](\d{2})[:\-](\d{2})/.exec(raw) : null;
  if (!m) return "";
  const [, y, mo, d] = m;
  return f === "compact" ? `${y}${mo}${d}` : f === "dmy" ? `${d}-${mo}-${y}` : `${y}-${mo}-${d}`;
}
const todayRaw = () => new Date().toISOString().slice(0, 10);

/** JPEG/HEIC'ten çekim tarihini okur (yalnız ilk 256 KB yeterli: EXIF dosyanın başındadır). */
async function shotDate(f: File): Promise<string | undefined> {
  try {
    const buf = new Uint8Array(await f.slice(0, 262144).arrayBuffer());
    const x = readExif(buf);
    return x.dateOriginal || x.dateTime;
  } catch {
    return undefined;
  }
}

function nameFor(i: number, orig: string, o: Opts, dateRaw?: string): string {
  const n = String(o.start + i).padStart(o.pad, "0");
  const stem = o.mode === "keep" ? orig.replace(/\.[^.]+$/, "") : o.base || "foto";
  const parts = o.mode === "keep" ? [o.base, stem].filter(Boolean) : [stem];
  const d = o.dateSrc === "none" ? "" : fmtDate(o.dateSrc === "today" ? todayRaw() : dateRaw, o.dateFmt);
  const core = [d, ...parts, n].filter(Boolean).join("_");
  const out = safe(core) + extOf(orig);
  return o.lower ? out.toLowerCase() : out;
}

/** TOPLU YENİDEN ADLANDIR — dosyalara sıralı ad verir. Görüntüye dokunulmaz (kalite kaybı yok), ZIP olarak iner. */
export function BatchRenameTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [base, setBase] = useState("tatil");
  const [start, setStart] = useState(1);
  const [pad, setPad] = useState(3);
  const [mode, setMode] = useState<"new" | "keep">("new");
  const [dateSrc, setDateSrc] = useState<DateSrc>("none");
  const [dateFmt, setDateFmt] = useState<DateFmt>("iso");
  const [lower, setLower] = useState(false);
  const o: Opts = { base, start, pad, mode, dateSrc, dateFmt, lower };
  const [shots, setShots] = useState<Record<string, string | undefined>>({});
  const key = (f: File) => `${f.name}:${f.size}`;
  const preview = (ctx: ShellCtx) => ctx.files.slice(0, 5).map((f, i) => [f.name, nameFor(i, f.name, o, shots[key(f)])]);
  const [watch, setWatch] = useState<File[]>([]);
  useEffect(() => {
    if (dateSrc !== "shot") return;
    let dead = false;
    void (async () => {
      const next: Record<string, string | undefined> = {};
      for (const f of watch.slice(0, 5)) next[key(f)] = await shotDate(f);
      if (!dead) setShots(next);
    })();
    return () => { dead = true; };
  }, [dateSrc, watch]);

  return (
    <PhotoToolShell
      toolId="toplu-dosya-adi-degistirme"
      language={language}
      multiple
      hidePreview
      skipProbe
      filter={() => true}
      accept="*/*"
      note={{ tr: "Her tür dosya olur · adlar sıralı verilir", en: "Any file type · names are numbered in order" }}
      runLabel={{ tr: "Yeniden adlandır (ZIP)", en: "Rename (ZIP)" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (file, _ctx, i) => ({ blob: file!, filename: nameFor(i, file!.name, o, dateSrc === "shot" ? await shotDate(file!) : undefined) })}
    >
      {(ctx) => (
        <>
          <WatchFiles files={ctx.files} onChange={setWatch} />
          <Chips icon={PencilLine} label={tr ? "Nasıl adlandırılsın?" : "How to name?"} value={mode} onChange={setMode} options={[{ id: "new", text: tr ? "Yepyeni ad ver" : "Give a brand new name", hint: tr ? "Örnek: tatil_001, tatil_002" : "Example: trip_001, trip_002" }, { id: "keep", text: tr ? "Eski ad kalsın, başına ekle" : "Keep the old name, add in front", hint: tr ? "Örnek: tatil_IMG4821_001" : "Example: trip_IMG4821_001" }]} />
          <div className="field--full grid gap-4 sm:grid-cols-3">
            <label className="field"><span>{mode === "new" ? (tr ? "Ad" : "Name") : tr ? "Başına eklenecek kelime" : "Word to put in front"}</span><input value={base} onChange={(e) => setBase(e.target.value)} maxLength={40} /></label>
            <label className="field"><span>{tr ? "Başlangıç numarası" : "Start number"}</span><input type="number" min={0} max={99999} value={start} onChange={(e) => setStart(Number(e.target.value) || 0)} /></label>
            <label className="field"><span>{tr ? "Numara kaç haneli?" : "How many digits?"}</span><input type="number" min={1} max={6} value={pad} onChange={(e) => setPad(Math.min(6, Math.max(1, Number(e.target.value) || 1)))} /></label>
          </div>
          <Chips icon={CalendarDays}
            label={tr ? "Ada tarih eklensin mi?" : "Add a date to the name?"}
            value={dateSrc}
            onChange={setDateSrc}
            options={[
              { id: "none", text: tr ? "Hayır" : "No" },
              { id: "shot", text: tr ? "Fotoğrafın çekildiği gün" : "The day it was taken", hint: tr ? "Fotoğrafın içinde kayıtlıysa" : "If recorded inside the photo" },
              { id: "today", text: tr ? "Bugünün tarihi" : "Today's date" },
            ]}
          />
          {dateSrc !== "none" && (
            <Chips icon={CalendarDays}
              label={tr ? "Tarih biçimi" : "Date format"}
              value={dateFmt}
              onChange={setDateFmt}
              options={[
                { id: "iso", text: "2026-08-14", hint: tr ? "Yıl-ay-gün" : "Year-month-day" },
                { id: "compact", text: "20260814", hint: tr ? "Bitişik yazılır" : "No dashes" },
                { id: "dmy", text: "14-08-2026", hint: tr ? "Gün-ay-yıl" : "Day-month-year" },
              ]}
            />
          )}
          {dateSrc === "shot" && <Warn>{tr ? "Çekim tarihi yalnızca kameradan gelen JPG ve HEIC dosyalarda bulunur. Tarihi okunamayan dosyaların adına tarih eklenmez." : "The shot date exists only in JPG and HEIC files straight from a camera. Files without a readable date get no date in the name."}</Warn>}
          <label className="field--full flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={lower} onChange={(e) => setLower(e.target.checked)} style={{ width: "1rem" }} />{tr ? "Hepsi küçük harf olsun" : "Make everything lower case"}</label>
          <div className="field field--full">
            <span>{tr ? "Örnek (ilk 5 dosya)" : "Preview (first 5 files)"}</span>
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-[13px]">
              {preview(ctx).map(([a, b]) => (<div key={a} className="flex justify-between gap-3 border-b border-white/[0.05] py-1"><span className="truncate text-slate-400">{a}</span><span className="font-medium text-slate-100">→ {b}</span></div>))}
            </div>
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}

/** Dosya listesi değişince üst bileşene bildirir (önizleme için çekim tarihlerini okumak). */
function WatchFiles({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  useEffect(() => { onChange(files); }, [files, onChange]);
  return null;
}
