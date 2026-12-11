/** Yazı, logo/filigran, altyazı gömme ve altyazı dönüştürme. */
import { useRef, useState } from "react";
import { Captions, Droplet, FileText, ImagePlus, Palette, Plus, Stamp, Trash2, Type, Clock } from "lucide-react";
import { MediaShell, type ShellCtx } from "./MediaShell";
import { Compare, identity, type View } from "./stage";
import { Key, Keys, Panel, Pick, PositionPick, Range, fmtTime, parseClock, type Position, SecondsRange } from "./kit";
import { FormatText, named, type ToolProps } from "./shared";
import { convert } from "../../../lib/media/convert";
import { even } from "../../../lib/media/core";
import { drawText, type Ctx } from "../../../lib/media/draw";
import { cueAt, decodeSubtitleBytes, parseSubtitles, shiftCues, toPlainText, toSrt, toVtt, type Cue } from "../../../lib/media/subtitles";
import { MediaUserError, type RunOpts } from "../../../lib/media/types";

const COLORS = [
  { id: "#ffffff", tr: "Beyaz", en: "White" },
  { id: "#ffe600", tr: "Sarı", en: "Yellow" },
  { id: "#111111", tr: "Siyah", en: "Black" },
  { id: "#ff4d4f", tr: "Kırmızı", en: "Red" },
  { id: "#3ddc84", tr: "Yeşil", en: "Green" },
  { id: "#4da3ff", tr: "Mavi", en: "Blue" },
];

function ColorPick({ value, onChange, language }: { value: string; onChange: (c: string) => void } & ToolProps) {
  const tr = language === "tr";
  return (
    <Pick lang={language} label={tr ? "Yazı rengi" : "Text colour"} icon={<Palette className="h-6 w-6" style={{ color: value }} />} value={value} onChange={onChange}
      options={COLORS.map((c) => ({ id: c.id, text: tr ? c.tr : c.en, visual: <span className="vt-dot" style={{ background: c.id }} /> }))} />
  );
}

const burn = (ctx: ShellCtx, paint: (c: Ctx, W: number, H: number, t: number) => void, opts: RunOpts) => {
  const v = ctx.info!.video!;
  const W = even(v.width);
  const H = even(v.height);
  return convert(ctx.file, {
    format: "mp4",
    overlay: {
      width: W,
      height: H,
      draw: (c, sample, t) => {
        sample.draw(c, 0, 0, W, H);
        paint(c, W, H, t);
      },
    },
  }, opts);
};

/** Yazı/logo çizimini canlı gösteren sahne. */
const overlayStage = (ctx: ShellCtx, language: ToolProps["language"], paint: (c: Ctx, W: number, H: number, t: number) => void, onPlace?: (x: number, y: number) => void, onTime?: (t: number) => void) => {
  const v = ctx.info!.video!;
  const W = even(v.width);
  const H = even(v.height);
  const view = { ...identity(W, H), draw: (c: Ctx, src: CanvasImageSource, _sw: number, _sh: number, t: number) => { c.drawImage(src, 0, 0, W, H); paint(c, W, H, t); } };
  const hint = onPlace ? (language === "tr" ? "Yerini değiştirmek için sağdaki görüntüde sürükleyin." : "Drag on the result to move it.") : undefined;
  return <Compare file={ctx.file} url={ctx.url} lang={language} view={view as View} onPlace={onPlace} onTime={onTime} hint={hint} />;
};

export function AddTextTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [text, setText] = useState("");
  const [pos, setPos] = useState<Position>("bc");
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [timed, setTimed] = useState(false);
  const [size, setSize] = useState(6);
  const [color, setColor] = useState("#ffffff");
  const [box, setBox] = useState(true);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(0);
  const paint = (c: Ctx, W: number, H: number) => drawText(c, text, W, H, pos, { size: (Math.min(W, H) * size) / 100, color, box, at });
  const shown = (t: number) => t >= from - 0.001 && t <= to + 0.001;
  return (
    <MediaShell
      toolId="videoya-yazi-ekleme"
      language={language}
      kind="video"
      onFiles={(_, infos) => { setTimed(false); setFrom(0); setTo(infos[0]?.duration ?? 0); }}
      stage={(ctx) => overlayStage(ctx, language, (c, W, H, t) => { if (shown(t)) paint(c, W, H); }, (x, y) => setAt({ x, y }))}
      runLabel={{ tr: "Yazıyı Videoya Ekle", en: "Add Text" }}
      blocker={() => (!text.trim() ? (tr ? "Videoya eklenecek yazıyı girin." : "Type the text to add.") : null)}
      run={async (ctx, opts) => {
        const blob = await burn(ctx, (c, W, H, t) => { if (shown(t)) paint(c, W, H); }, opts);
        return { blob, filename: named(ctx.file, tr ? "yazili" : "text", "mp4") };
      }}
    >
      {(ctx) => (
        <>
          <label className="field field--full">
            <span>{tr ? "Yazınız" : "Your text"}</span>
            <textarea rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr ? "Örn. Yeni sezon başladı" : "e.g. New season is here"} />
          </label>
          <Keys>
            <Panel lang={language} label={tr ? "Boyut ve arka plan" : "Size and background"} icon={<Type className="h-6 w-6" />} value={`%${size}${box ? (tr ? " · kutulu" : " · boxed") : ""}`}>
              <Range label={tr ? "Yazı boyutu" : "Text size"} value={size} min={3} max={16} onChange={setSize} show={`%${size}`} />
              <label className="vt-check"><input type="checkbox" checked={box} onChange={(e) => setBox(e.target.checked)} /> {tr ? "Yazının arkasına koyu kutu" : "Dark box behind text"}</label>
            </Panel>
            <ColorPick language={language} value={color} onChange={setColor} />
            <PositionPick lang={language} value={at ? null : pos} onChange={(p) => { setPos(p); setAt(null); }} />
            <Pick lang={language} label={tr ? "Ne zaman görünsün" : "When it shows"} icon={<Clock className="h-6 w-6" />} value={timed ? "part" : "all"} onChange={(v) => { setTimed(v === "part"); setFrom(0); setTo(ctx.info!.duration); }}
              options={[{ id: "all", text: tr ? "Video boyunca" : "Whole video" }, { id: "part", text: tr ? "Yalnız bir aralıkta" : "Only in a range" }]} />
            {timed ? <SecondsRange lang={language} start={from} end={to} duration={ctx.info!.duration} onChange={(start, end) => { setFrom(start); setTo(end); }} /> : null}
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

export function WatermarkVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [kind, setKind] = useState<"logo" | "text">("logo");
  const [logo, setLogo] = useState<{ img: ImageBitmap; name: string } | null>(null);
  const [text, setText] = useState("");
  const [pos, setPos] = useState<Position>("br");
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState(18);
  const [opacity, setOpacity] = useState(80);
  const [color, setColor] = useState("#ffffff");
  const input = useRef<HTMLInputElement>(null);
  const paint = (c: Ctx, W: number, H: number) => {
    c.save();
    c.globalAlpha = opacity / 100;
    const pad = Math.round(Math.min(W, H) * 0.04);
    if (kind === "logo" && logo) {
      const w = (W * size) / 100;
      const h = (w * logo.img.height) / logo.img.width;
      const x = at ? Math.min(Math.max(0, at.x * W - w / 2), W - w) : pos[1] === "l" ? pad : pos[1] === "r" ? W - w - pad : (W - w) / 2;
      const y = at ? Math.min(Math.max(0, at.y * H - h / 2), H - h) : pos[0] === "t" ? pad : pos[0] === "b" ? H - h - pad : (H - h) / 2;
      c.drawImage(logo.img, x, y, w, h);
    } else if (kind === "text") {
      drawText(c, text, W, H, pos, { size: Math.min(W, H) * size * 0.004, color, box: false, at });
    }
    c.restore();
  };
  return (
    <MediaShell
      toolId="videoya-filigran-ekleme"
      language={language}
      kind="video"
      runLabel={{ tr: "Filigranı Ekle", en: "Add Watermark" }}
      blocker={() => (kind === "logo" && !logo ? (tr ? "Logonuzu seçin." : "Choose your logo.") : kind === "text" && !text.trim() ? (tr ? "Filigran yazısını girin." : "Type the watermark text.") : null)}
      run={async (ctx, opts) => ({ blob: await burn(ctx, paint, opts), filename: named(ctx.file, tr ? "logolu" : "watermarked", "mp4") })}
      stage={(ctx) => overlayStage(ctx, language, paint, (x, y) => setAt({ x, y }))}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Ne eklensin" : "What to add"} icon={<Stamp className="h-6 w-6" />} value={kind} onChange={setKind}
              options={[
                { id: "logo", text: tr ? "Logo (görsel)" : "Logo (image)", visual: <ImagePlus className="h-6 w-6" /> },
                { id: "text", text: tr ? "Yazı (ad, adres)" : "Text (name, address)", visual: <Type className="h-6 w-6" /> },
              ]} />
            {kind === "logo" ? <Key icon={<ImagePlus className="h-6 w-6" />} label={tr ? "Logo dosyası" : "Logo file"} value={logo?.name ?? (tr ? "Seçin" : "Choose")} onClick={() => input.current?.click()} /> : <ColorPick language={language} value={color} onChange={setColor} />}
          </Keys>
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="vt-hidden" aria-label={tr ? "Logo dosyası" : "Logo file"}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                setLogo({ img: await createImageBitmap(f), name: f.name });
              } catch {
                setLogo(null);
              }
            }} />
          {kind === "text" ? (
            <label className="field field--full">
              <span>{tr ? "Filigran yazısı" : "Watermark text"}</span>
              <input maxLength={80} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr ? "Adınız ya da site adresiniz" : "Your name or website"} />
            </label>
          ) : null}
          <Keys>
            <Panel lang={language} label={tr ? "Büyüklük ve saydamlık" : "Size and opacity"} icon={<Droplet className="h-6 w-6" />} value={`%${size} · %${opacity}`}>
              <Range label={tr ? "Büyüklük" : "Size"} value={size} min={5} max={60} onChange={setSize} show={`%${size}`} />
              <Range label={tr ? "Görünürlük" : "Opacity"} value={opacity} min={10} max={100} onChange={setOpacity} show={`%${opacity}`} />
            </Panel>
            <PositionPick lang={language} value={at ? null : pos} onChange={(p) => { setPos(p); setAt(null); }} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

type Row = { id: number; from: string; to: string; text: string };
let rowId = 1;

const rowsToCues = (rows: Row[]): Cue[] =>
  rows
    .map((r) => ({ start: parseClock(r.from), end: parseClock(r.to), text: r.text.trim() }))
    .filter((c): c is Cue => c.start != null && c.end != null && c.end > c.start && !!c.text)
    .sort((a, b) => a.start - b.start);

export function AddSubtitleTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [rows, setRows] = useState<Row[]>([]);
  const [size, setSize] = useState(5);
  const [color, setColor] = useState("#ffffff");
  const [box, setBox] = useState(true);
  const [time, setTime] = useState(0);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const cues = rowsToCues(rows);
  const paint = (c: Ctx, W: number, H: number, t: number) => {
    const cue = cueAt(cues, t);
    if (cue) drawText(c, cue.text, W, H, "bc", { size: (Math.min(W, H) * size) / 100, color, box, at });
  };
  const load = async (f: File) => {
    const parsed = parseSubtitles(decodeSubtitleBytes(await f.arrayBuffer()));
    setFileError(parsed.length ? null : tr ? "Bu dosyada altyazı satırı bulunamadı (SRT ya da VTT olmalı)." : "No subtitle lines found (SRT or VTT).");
    if (parsed.length) {
      setRows(parsed.map((c) => ({ id: rowId++, from: fmtTime(c.start), to: fmtTime(c.end), text: c.text })));
      setTime(parsed[0]!.start + 0.05);
    }
  };
  const addRow = (at: number, dur: number) =>
    setRows((r) => {
      const last = rowsToCues(r).at(-1);
      const start = Math.max(at, last?.end ?? 0);
      return [...r, { id: rowId++, from: fmtTime(Math.min(start, dur)), to: fmtTime(Math.min(dur, start + 3)), text: "" }];
    });
  const edit = (id: number, p: Partial<Row>) => setRows((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const saveSrt = (name: string) => {
    const u = URL.createObjectURL(new Blob([toSrt(cues)], { type: "application/x-subrip" }));
    const a = document.createElement("a");
    a.href = u;
    a.download = named({ name }, tr ? "altyazi" : "subtitles", "srt");
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 10000);
  };
  return (
    <MediaShell
      toolId="videoya-altyazi-ekleme"
      language={language}
      kind="video"
      runLabel={{ tr: "Altyazıyı Videoya Göm", en: "Burn Subtitles" }}
      stage={(ctx) => overlayStage(ctx, language, paint, (x, y) => setAt({ x, y }), setTime)}
      blocker={() => (!cues.length ? (tr ? "Altyazı dosyası ekleyin ya da en az bir satır yazın." : "Load a subtitle file or write at least one line.") : null)}
      run={async (ctx, opts) => ({ blob: await burn(ctx, paint, opts), filename: named(ctx.file, tr ? "altyazili" : "subtitled", "mp4"), note: tr ? `${cues.length} altyazı satırı gömüldü` : `${cues.length} subtitle lines burned in` })}
    >
      {(ctx) => (
        <>
          <Keys>
            <Key icon={<FileText className="h-6 w-6" />} label={tr ? "Altyazı dosyası yükle" : "Load subtitle file"} value="SRT / VTT" onClick={() => input.current?.click()} />
            <Key icon={<Plus className="h-6 w-6" />} label={tr ? "Satır ekle" : "Add a line"} value={tr ? "Ön izleme anından başlar" : "Starts at preview time"} onClick={() => addRow(time, ctx.info!.duration)} />
          </Keys>
          <input ref={input} type="file" accept=".srt,.vtt,text/vtt" className="vt-hidden" aria-label={tr ? "Altyazı dosyası" : "Subtitle file"} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void load(f); }} />
          {fileError ? <p role="alert" className="field--full ph-alert ph-alert--error">{fileError}</p> : null}
          {rows.length > 0 && (
            <ol className="field--full vt-cues">
              {rows.slice(0, 200).map((r, i) => (
                <li key={r.id}>
                  <input aria-label={`${tr ? "Başlangıç" : "Start"} ${i + 1}`} value={r.from} onChange={(e) => edit(r.id, { from: e.target.value })} />
                  <input aria-label={`${tr ? "Bitiş" : "End"} ${i + 1}`} value={r.to} onChange={(e) => edit(r.id, { to: e.target.value })} />
                  <input aria-label={`${tr ? "Yazı" : "Text"} ${i + 1}`} className="vt-cues__text" value={r.text} placeholder={tr ? "Altyazı metni" : "Subtitle text"} onChange={(e) => edit(r.id, { text: e.target.value })} />
                  <button type="button" className="ph-iconbtn ph-iconbtn--danger" aria-label={tr ? "Satırı sil" : "Delete line"} onClick={() => setRows((x) => x.filter((y) => y.id !== r.id))}><Trash2 className="h-4 w-4" aria-hidden /></button>
                </li>
              ))}
            </ol>
          )}
          {rows.length > 200 ? <p className="field--full field-hint">{tr ? `İlk 200 satır gösteriliyor; ${rows.length} satırın tamamı videoya gömülür.` : `Showing the first 200 of ${rows.length} lines; all are burned in.`}</p> : null}
          <Keys>
            <Panel lang={language} label={tr ? "Altyazı görünümü" : "Subtitle look"} icon={<Captions className="h-6 w-6" />} value={`%${size}`}>
              <Range label={tr ? "Yazı boyutu" : "Text size"} value={size} min={3} max={10} onChange={setSize} show={`%${size}`} />
              <label className="vt-check"><input type="checkbox" checked={box} onChange={(e) => setBox(e.target.checked)} /> {tr ? "Arkasına koyu kutu" : "Dark box behind"}</label>
            </Panel>
            <ColorPick language={language} value={color} onChange={setColor} />
            {cues.length ? <Key icon={<FileText className="h-6 w-6" />} label={tr ? "SRT olarak indir" : "Download as SRT"} value={tr ? `${cues.length} satır` : `${cues.length} lines`} onClick={() => saveSrt(ctx.file.name)} /> : null}
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

export function SubtitleConvertTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [cues, setCues] = useState<Cue[]>([]);
  const [format, setFormat] = useState<"srt" | "vtt" | "txt">("srt");
  const [shift, setShift] = useState("0");
  const seconds = Number(shift.replace(",", ".")) || 0;
  const shifted = shiftCues(cues, seconds);
  return (
    <MediaShell
      toolId="altyazi-donusturucu"
      language={language}
      kind="any"
      noProbe
      accept=".srt,.vtt,text/vtt"
      filter={(f) => /\.(srt|vtt)$/i.test(f.name)}
      dropText={{ tr: "Altyazı dosyasını buraya sürükle (SRT, VTT)", en: "Drag your subtitle file here (SRT, VTT)" }}
      onFiles={async (files) => setCues(files[0] ? parseSubtitles(decodeSubtitleBytes(await files[0].arrayBuffer())) : [])}
      runLabel={{ tr: "Altyazıyı Dönüştür", en: "Convert Subtitles" }}
      run={async (ctx) => {
        if (!shifted.length) throw new MediaUserError("Bu dosyada altyazı satırı kalmadı.", "No subtitle lines in this file.");
        const body = format === "srt" ? toSrt(shifted) : format === "vtt" ? toVtt(shifted) : toPlainText(shifted);
        return { blob: new Blob([body], { type: "text/plain" }), filename: named(ctx.file, tr ? "yeni" : "new", format), note: tr ? `${shifted.length} satır` : `${shifted.length} lines` };
      }}
    >
      {() => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Hedef biçim" : "Target format"} icon={<FileText className="h-6 w-6" />} value={format} onChange={setFormat}
              options={[
                { id: "srt", text: "SRT", hint: tr ? "En yaygın altyazı biçimi" : "Most common", visual: <FormatText t="SRT" /> },
                { id: "vtt", text: "VTT", hint: tr ? "İnternet oynatıcıları" : "Web players", visual: <FormatText t="VTT" /> },
                { id: "txt", text: tr ? "Düz metin" : "Plain text", hint: tr ? "Yalnız yazılar" : "Text only", visual: <FormatText t="TXT" /> },
              ]} />
            <Panel lang={language} label={tr ? "Zaman kaydır" : "Shift timing"} icon={<Clock className="h-6 w-6" />} value={seconds ? `${seconds > 0 ? "+" : ""}${seconds} ${tr ? "sn" : "s"}` : tr ? "Yok" : "None"}>
              <label className="field">
                <span>{tr ? "Saniye (eksi: daha erken)" : "Seconds (negative: earlier)"}</span>
                <input inputMode="text" value={shift} onChange={(e) => setShift(e.target.value)} />
              </label>
            </Panel>
          </Keys>
          {!cues.length ? <p className="field--full ph-alert ph-alert--error">{tr ? "Bu dosyada altyazı satırı bulunamadı." : "No subtitle lines found."}</p> : seconds ? <pre className="field--full vt-pre">{toSrt(shifted.slice(0, 5))}</pre> : null}
        </>
      )}
    </MediaShell>
  );
}
