/** Küçült, dönüştür, boyutlandır, kare hızı, bilgi, üstveri. */
import { Compare, fitDraw, identity } from "./stage";
import { useState } from "react";
import { Gauge, Minimize2, PaintBucket, Scaling } from "lucide-react";
import { MediaShell, type ShellCtx } from "./MediaShell";
import { Keys, Note, Pick, fmtSize, fmtTime, type Opt } from "./kit";
import { FormatText, VideoFormatPick, named, sameFormat, type ToolProps } from "./shared";
import { convert } from "../../../lib/media/convert";
import { even, videoBitrateFor } from "../../../lib/media/core";
import { obscure } from "../../../lib/media/draw";
import { MediaUserError, type RunOpts, type VideoFormat } from "../../../lib/media/types";

/** Kısa kenarı `cap` pikseli geçmeyecek çift sayılı ölçü. */
function capShort(w: number, h: number, cap: number) {
  const s = Math.min(1, cap / Math.min(w, h));
  return { width: even(w * s), height: even(h * s) };
}

type Level = "high" | "mid" | "small" | "whatsapp" | "email";
const LEVELS: Record<Exclude<Level, "whatsapp" | "email">, { bpp: number; cap: number; audio: number }> = {
  high: { bpp: 0.085, cap: 2160, audio: 160_000 },
  mid: { bpp: 0.06, cap: 720, audio: 128_000 },
  small: { bpp: 0.05, cap: 480, audio: 96_000 },
};
const TARGETS = { whatsapp: 16 * 1000 * 1000, email: 25 * 1000 * 1000 };

/** Tarayıcı kodlayıcıları yalnız belirli ses hızlarını kabul eder. */
const standardRate = (b: number) => [192_000, 160_000, 128_000, 96_000, 64_000].find((s) => s <= b) ?? 64_000;


async function compress(ctx: ShellCtx, level: Level, opts: RunOpts) {
  const v = ctx.info!.video!;
  const dur = ctx.info!.duration;
  const src = (v.bitrate ?? (ctx.file.size * 8) / dur) || 0;
  const fps = Math.min(30, v.fps || 30);
  const lowerFps = v.fps > 31 ? 30 : undefined;
  if (level === "whatsapp" || level === "email") {
    const target = TARGETS[level];
    if (ctx.file.size <= target) {
      return { blob: ctx.file as Blob, filename: ctx.file.name, note: ctx.tr ? "Videonuz zaten bu sınırın altında; olduğu gibi kullanabilirsiniz." : "Your video is already under this limit; use it as it is." };
    }
    const audio = dur > 240 ? 64_000 : 96_000;
    let video = (target * 8 * 0.93) / dur - (ctx.info!.audio ? audio : 0);
    if (video < 80_000) throw new MediaUserError(`Bu video ${fmtSize(target)} sınırına sığmayacak kadar uzun. Önce Video Kes ile kısaltın.`, `This video is too long to fit ${fmtSize(target)}. Trim it first.`);
    // Eldeki bit hızına yetecek en büyük kısa kenar.
    const cap = [1080, 720, 480, 360, 240].find((c) => {
      const s = capShort(v.width, v.height, c);
      return video >= videoBitrateFor(s.width, s.height, fps, 0.045);
    }) ?? 240;
    const size = capShort(v.width, v.height, cap);
    let blob: Blob | null = null;
    for (let i = 0; i < 3; i++) {
      blob = await convert(ctx.file, { format: "mp4", size: { ...size, fit: "fill" }, fps: lowerFps, forceVideo: true, videoBitrate: Math.round(video), audioBitrate: audio }, opts);
      if (blob.size <= target) break;
      video *= (target / blob.size) * 0.92;
    }
    if (blob!.size > target) throw new MediaUserError("Video bu sınırın altına inmedi. Önce kısaltıp yeniden deneyin.", "The video did not fit under the limit. Trim it and try again.");
    return { blob: blob!, filename: named(ctx.file, ctx.tr ? "sikistirilmis" : "compressed", "mp4"), note: `${size.width}×${size.height}` };
  }
  const cfg = LEVELS[level];
  const size = capShort(v.width, v.height, cfg.cap);
  const wanted = videoBitrateFor(size.width, size.height, fps, cfg.bpp);
  const bitrate = Math.round(src ? Math.min(wanted, src * (level === "high" ? 0.8 : level === "mid" ? 0.65 : 0.5)) : wanted);
  const blob = await convert(ctx.file, { format: "mp4", size: { ...size, fit: "fill" }, fps: lowerFps, forceVideo: true, videoBitrate: bitrate, audioBitrate: standardRate(Math.min(cfg.audio, ctx.info!.audio?.bitrate ? Math.max(96_000, ctx.info!.audio.bitrate) : cfg.audio)) }, opts);
  if (blob.size >= ctx.file.size) {
    return { blob: ctx.file as Blob, filename: ctx.file.name, note: ctx.tr ? "Bu video zaten iyi sıkıştırılmış; daha küçük bir sürüm çıkmadı, aslı korundu. Daha küçük bir ayar deneyin." : "This video is already well compressed; the original is kept. Try a smaller setting." };
  }
  return { blob, filename: named(ctx.file, ctx.tr ? "sikistirilmis" : "compressed", "mp4"), note: `${size.width}×${size.height}` };
}

export function CompressVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [level, setLevel] = useState<Level>("mid");
  const bars = (n: number) => <span className="vt-bars" aria-hidden>{[1, 2, 3].map((i) => <i key={i} data-on={i <= n ? "1" : undefined} style={{ height: 8 + i * 7 }} />)}</span>;
  return (
    <MediaShell toolId="video-sikistirma" language={language} kind="video" onFiles={(files) => setLevel((l) => ((l === "whatsapp" || l === "email") && files[0] && files[0].size <= TARGETS[l] ? "mid" : l))} runLabel={{ tr: "Videoyu Sıkıştır", en: "Compress Video" }} run={(ctx, o) => compress(ctx, level, o)}>
      {(ctx) => (
        <Keys>
          <Pick
            lang={language}
            label={tr ? "Boyut hedefi" : "Size target"}
            icon={<Minimize2 className="h-6 w-6" />}
            value={level}
            onChange={setLevel}
            options={[
              { id: "high", text: tr ? "Kaliteli" : "High quality", hint: tr ? "Çözünürlük aynı kalır" : "Keeps resolution", visual: bars(3) },
              { id: "mid", text: tr ? "Dengeli" : "Balanced", hint: tr ? "En çok 720p, belirgin küçülme" : "Up to 720p, much smaller", visual: bars(2) },
              { id: "small", text: tr ? "En küçük" : "Smallest", hint: tr ? "En çok 480p" : "Up to 480p", visual: bars(1) },
              { id: "whatsapp", text: "WhatsApp (16 MB)", hint: tr ? "Sınırın altında kalır" : "Stays under the limit", visual: <FormatText t="16 MB" /> },
              { id: "email", text: tr ? "E-posta (25 MB)" : "Email (25 MB)", hint: tr ? "Ek olarak gönderilebilir" : "Fits as an attachment", visual: <FormatText t="25 MB" /> },
            // Dosya zaten sınırın altındaysa o seçenek bir işe yaramaz.
            ].filter((o) => !(o.id === "whatsapp" || o.id === "email") || ctx.file.size > TARGETS[o.id]) as Opt<Level>[]}
          />
        </Keys>
      )}
    </MediaShell>
  );
}

function ConvertShell({ language, toolId, fixed, accept, filter, runLabel }: ToolProps & { toolId: string; fixed?: VideoFormat; accept?: string; filter?: (f: File) => boolean; runLabel: { tr: string; en: string } }) {
  const [format, setFormat] = useState<VideoFormat>(fixed ?? "mp4");
  const own = (name: string) => (/\.m4v$/i.test(name) ? "mp4" : /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "");
  return (
    <MediaShell
      toolId={toolId}
      language={language}
      kind="video"
      accept={accept}
      filter={filter}
      onFiles={(files) => !fixed && files[0] && setFormat((f) => (f === own(files[0]!.name) ? (f === "mp4" ? "webm" : "mp4") : f))}
      runLabel={runLabel}
      run={async (ctx, opts) => {
        const blob = await convert(ctx.file, { format }, opts);
        return { blob, filename: `${ctx.file.name.replace(/\.[^.]+$/, "")}.${format}` };
      }}
    >
      {fixed ? undefined : (ctx) => <Keys><VideoFormatPick value={format} onChange={setFormat} lang={language} hide={own(ctx.file.name)} /></Keys>}
    </MediaShell>
  );
}

export const VideoConverterTool = ({ language }: ToolProps) => <ConvertShell language={language} toolId="video-donusturucu" runLabel={{ tr: "Videoyu Dönüştür", en: "Convert Video" }} />;

const only = (ext: RegExp) => (f: File) => ext.test(f.name);
export const MovToMp4Tool = ({ language }: ToolProps) => <ConvertShell language={language} toolId="mov-mp4-cevirme" fixed="mp4" accept=".mov,.m4v,video/quicktime" filter={only(/\.(mov|m4v|qt)$/i)} runLabel={{ tr: "MP4'e Çevir", en: "Convert to MP4" }} />;
export const WebmToMp4Tool = ({ language }: ToolProps) => <ConvertShell language={language} toolId="webm-mp4-cevirme" fixed="mp4" accept=".webm,video/webm" filter={only(/\.webm$/i)} runLabel={{ tr: "MP4'e Çevir", en: "Convert to MP4" }} />;
export const MkvToMp4Tool = ({ language }: ToolProps) => <ConvertShell language={language} toolId="mkv-mp4-cevirme" fixed="mp4" accept=".mkv,video/x-matroska" filter={only(/\.mkv$/i)} runLabel={{ tr: "MP4'e Çevir", en: "Convert to MP4" }} />;

type SizeId = "v" | "s" | "w" | "p45" | "1080" | "720" | "480" | "360";
type Fill = "blur" | "black" | "crop";
const FRAMES: Partial<Record<SizeId, [number, number]>> = { v: [1080, 1920], s: [1080, 1080], w: [1920, 1080], p45: [1080, 1350] };

const shape = (w: number, h: number) => <span className="vt-shape" style={{ width: w, height: h }} />;

export function ResizeVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [size, setSize] = useState<SizeId>("v");
  const [fill, setFill] = useState<Fill>("blur");
  const frame = FRAMES[size];
  return (
    <MediaShell
      toolId="video-boyutlandirma"
      language={language}
      kind="video"
      runLabel={{ tr: "Videoyu Boyutlandır", en: "Resize Video" }}
      onFiles={(_, infos) => {
        // Varsayılan kaynağın oranını korur ve dosyayı büyütmez.
        const v = infos[0]?.video;
        if (!v) return;
        const short = Math.min(v.width, v.height);
        const smaller = (["720", "480", "360"] as const).find((s) => Number(s) < short);
        const ratio = v.width / v.height;
        setSize(smaller ?? (ratio < 0.9 ? "v" : ratio > 1.1 ? "w" : "s"));
      }}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const filename = named(ctx.file, tr ? "boyutlandirilmis" : "resized", "mp4");
        if (!frame) {
          const dim = capShort(v.width, v.height, Number(size));
          if (dim.width >= v.width && dim.height >= v.height) throw new MediaUserError(`Videonuz zaten ${v.width}×${v.height}; bu ayar büyütmez. Daha küçük bir değer seçin.`, `Your video is already ${v.width}×${v.height}; pick a smaller value.`);
          return { blob: await convert(ctx.file, { format: "mp4", size: { ...dim, fit: "fill" } }, opts), filename, note: `${dim.width}×${dim.height}` };
        }
        const [W, H] = frame;
        const blob = await convert(ctx.file, {
          format: "mp4",
          overlay: {
            width: W,
            height: H,
            draw: (c, sample) => {
              c.fillStyle = "#000";
              c.fillRect(0, 0, W, H);
              if (fill === "crop") return sample.drawWithFit(c, { fit: "cover" });
              if (fill === "blur") {
                sample.drawWithFit(c, { fit: "cover" });
                obscure(c, c.canvas, 0, 0, W, H, "blur", 1.6);
                c.fillStyle = "rgba(0,0,0,0.25)";
                c.fillRect(0, 0, W, H);
              }
              const s = Math.min(W / sample.displayWidth, H / sample.displayHeight);
              const w = sample.displayWidth * s;
              const h = sample.displayHeight * s;
              sample.draw(c, (W - w) / 2, (H - h) / 2, w, h);
            },
          },
        }, opts);
        return { blob, filename, note: `${W}×${H}` };
      }}
      stage={(ctx) => {
        const v = ctx.info!.video!;
        const dim = frame ? { width: frame[0], height: frame[1] } : capShort(v.width, v.height, Number(size));
        const W = dim.width;
        const H = dim.height;
        return (
          <Compare file={ctx.file} url={ctx.url} lang={language} view={{ w: W, h: H, draw: (g, src, sw, sh) => {
            g.fillStyle = "#000";
            g.fillRect(0, 0, W, H);
            if (!frame) return g.drawImage(src, 0, 0, W, H);
            if (fill === "crop") return fitDraw(g, src, sw, sh, W, H, "cover");
            if (fill === "blur") {
              fitDraw(g, src, sw, sh, W, H, "cover");
              obscure(g, g.canvas, 0, 0, W, H, "blur", 1.6);
              g.fillStyle = "rgba(0,0,0,0.25)";
              g.fillRect(0, 0, W, H);
            }
            fitDraw(g, src, sw, sh, W, H, "contain");
          } }} />
        );
      }}
    >
      {(ctx) => (
        <Keys>
          <Pick
            lang={language}
            label={tr ? "Yeni ölçü" : "New size"}
            icon={<Scaling className="h-6 w-6" />}
            value={size}
            onChange={setSize}
            options={[
              { id: "v", text: tr ? "Dikey 9:16" : "Vertical 9:16", hint: "Reels, Shorts, TikTok · 1080×1920", visual: shape(18, 32) },
              { id: "s", text: tr ? "Kare 1:1" : "Square 1:1", hint: "1080×1080", visual: shape(28, 28) },
              { id: "w", text: tr ? "Yatay 16:9" : "Wide 16:9", hint: "YouTube · 1920×1080", visual: shape(36, 20) },
              { id: "p45", text: tr ? "Gönderi 4:5" : "Post 4:5", hint: "1080×1350", visual: shape(24, 30) },
              { id: "1080", text: "1080p", hint: tr ? "Oran aynı, küçült" : "Same ratio, smaller", visual: <FormatText t="1080" /> },
              { id: "720", text: "720p", hint: tr ? "Oran aynı, küçült" : "Same ratio, smaller", visual: <FormatText t="720" /> },
              { id: "480", text: "480p", hint: tr ? "Oran aynı, küçült" : "Same ratio, smaller", visual: <FormatText t="480" /> },
              { id: "360", text: "360p", hint: tr ? "Oran aynı, küçült" : "Same ratio, smaller", visual: <FormatText t="360" /> },
            // Küçültme seçenekleri yalnız videodan gerçekten küçükse.
            ].filter((o) => !/^\d+$/.test(o.id) || Number(o.id) < Math.min(ctx.info?.video?.width ?? 0, ctx.info?.video?.height ?? 0)) as Opt<SizeId>[]}
          />
          {frame && ctx.info?.video && Math.abs(frame[0] / frame[1] - ctx.info.video.width / ctx.info.video.height) > 0.02 ? (
            <Pick
              lang={language}
              label={tr ? "Boş kalan yer" : "Empty space"}
              icon={<PaintBucket className="h-6 w-6" />}
              value={fill}
              onChange={setFill}
              options={[
                { id: "blur", text: tr ? "Bulanık arka plan" : "Blurred background", hint: tr ? "Görüntünün tamamı görünür" : "Whole picture stays", visual: <span className="vt-fill vt-fill--blur"><i /></span> },
                { id: "black", text: tr ? "Siyah kenar" : "Black bars", hint: tr ? "Görüntünün tamamı görünür" : "Whole picture stays", visual: <span className="vt-fill"><i /></span> },
                { id: "crop", text: tr ? "Kırparak doldur" : "Crop to fill", hint: tr ? "Kenarlar kesilir" : "Edges are cut", visual: <span className="vt-fill vt-fill--crop"><i /></span> },
              ]}
            />
          ) : null}
        </Keys>
      )}
    </MediaShell>
  );
}

export function VideoFpsTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [fps, setFps] = useState(30);
  return (
    <MediaShell
      toolId="video-fps-degistirme"
      language={language}
      kind="video"
      onFiles={(_, infos) => setFps((n) => (n === Math.round(infos[0]?.video?.fps ?? 0) ? 24 : n))}
      runLabel={{ tr: "Kare Hızını Değiştir", en: "Change Frame Rate" }}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const format = sameFormat(ctx.file.name);
        const rate = v.bitrate ? Math.round(v.bitrate * Math.min(1.2, Math.sqrt(fps / (v.fps || fps)))) : undefined;
        const blob = await convert(ctx.file, { format, fps, videoBitrate: rate }, opts);
        return { blob, filename: named(ctx.file, `${fps}fps`, format), note: `${fps} FPS` };
      }}
      stage={(ctx) => <Compare file={ctx.file} url={ctx.url} lang={language} view={identity(even(ctx.info!.video!.width), even(ctx.info!.video!.height))} fps={fps} />}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick
              lang={language}
              label={tr ? "Kare hızı" : "Frame rate"}
              icon={<Gauge className="h-6 w-6" />}
              value={fps}
              onChange={setFps}
              options={[15, 24, 25, 30, 50, 60].filter((n) => n !== Math.round(ctx.info?.video?.fps ?? 0)).map((n) => ({ id: n, text: `${n} FPS`, hint: n === 24 ? (tr ? "Sinema" : "Cinema") : n === 30 ? (tr ? "Yaygın" : "Common") : n === 15 ? (tr ? "Küçük dosya" : "Small file") : undefined, visual: <FormatText t={String(n)} /> }))}
            />
          </Keys>
          {ctx.info?.video && fps > ctx.info.video.fps + 1 ? <Note>{tr ? `Videonuz ${ctx.info.video.fps} FPS. Yükseltmek yeni ara kare üretmez; görüntü daha akıcı olmaz.` : `Your video is ${ctx.info.video.fps} FPS. Raising it does not invent new frames.`}</Note> : null}
        </>
      )}
    </MediaShell>
  );
}

const CODEC_NAMES: Record<string, string> = { avc: "H.264", hevc: "H.265 (HEVC)", vp8: "VP8", vp9: "VP9", av1: "AV1", aac: "AAC", mp3: "MP3", opus: "Opus", vorbis: "Vorbis", flac: "FLAC", "pcm-s16": "PCM 16-bit", "pcm-s24": "PCM 24-bit", "pcm-f32": "PCM 32-bit" };

function infoRows(ctx: ShellCtx): [string, string][] {
  const i = ctx.info!;
  const tr = ctx.tr;
  const rows: [string, string][] = [
    [tr ? "Dosya adı" : "File name", ctx.file.name],
    [tr ? "Boyut" : "Size", fmtSize(i.bytes)],
    [tr ? "Kap biçimi" : "Container", i.container],
    [tr ? "Süre" : "Length", fmtTime(i.duration)],
  ];
  if (i.video) {
    const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
    const d = g(i.video.width, i.video.height) || 1;
    rows.push(
      [tr ? "Çözünürlük" : "Resolution", `${i.video.width}×${i.video.height}`],
      [tr ? "En-boy oranı" : "Aspect ratio", i.video.width / d <= 40 ? `${i.video.width / d}:${i.video.height / d}` : (i.video.width / i.video.height).toFixed(2)],
      [tr ? "Kare hızı" : "Frame rate", `${i.video.fps} FPS`],
      [tr ? "Görüntü codec" : "Video codec", CODEC_NAMES[i.video.codec] ?? i.video.codec],
      [tr ? "Görüntü bit hızı" : "Video bitrate", i.video.bitrate ? `${(i.video.bitrate / 1000).toFixed(0)} kbps` : "-"],
      [tr ? "Dönüklük" : "Rotation", `${i.video.rotation}°`],
    );
  }
  if (i.audio) {
    rows.push(
      [tr ? "Ses codec" : "Audio codec", CODEC_NAMES[i.audio.codec] ?? i.audio.codec],
      [tr ? "Örnekleme" : "Sample rate", `${i.audio.sampleRate} Hz`],
      [tr ? "Kanal" : "Channels", String(i.audio.channels)],
      [tr ? "Ses bit hızı" : "Audio bitrate", i.audio.bitrate ? `${(i.audio.bitrate / 1000).toFixed(0)} kbps` : "-"],
    );
  } else rows.push([tr ? "Ses" : "Audio", tr ? "Yok" : "None"]);
  return rows;
}

const InfoTable = ({ rows }: { rows: [string, string][] }) => (
  <dl className="field--full vt-info">
    {rows.map(([k, v]) => (
      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
    ))}
  </dl>
);

export function VideoInfoTool({ language }: ToolProps) {
  return (
    <MediaShell
      toolId="video-bilgisi"
      language={language}
      kind="av"
      runLabel={{ tr: "Raporu Kaydet", en: "Save Report" }}
      run={async (ctx) => {
        const rows = [...infoRows(ctx), ...readableTags(ctx.info!.tags, ctx.tr)];
        return { blob: new Blob([`\uFEFF${rows.map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n`], { type: "text/plain" }), filename: named(ctx.file, language === "tr" ? "bilgi" : "info", "txt") };
      }}
    >
      {(ctx) => (ctx.info ? <InfoTable rows={infoRows(ctx)} /> : null)}
    </MediaShell>
  );
}

const LOCATION = /(loc|xyz|gps|©xyz)/i;

const TAG_NAMES: [RegExp, string, string][] = [
  [LOCATION, "Konum", "Location"],
  [/title|©nam/i, "Başlık", "Title"],
  [/artist|author|©ART|©aut/i, "Kişi", "Person"],
  [/date|©day|creation/i, "Tarih", "Date"],
  [/make|model|device|©mak|©mod/i, "Cihaz", "Device"],
  [/software|encoder|©too|©swr/i, "Program", "Software"],
  [/comment|description|©cmt|desc/i, "Açıklama", "Description"],
];

/** Kaplardaki ham etiket adları okunur adlara çevrilir; aynı bilgi iki kez yazılmaz. */
export function readableTags(tags: Record<string, string>, tr: boolean): [string, string][] {
  const out = new Map<string, [string, string]>();
  for (const [k, v] of Object.entries(tags)) {
    const hit = TAG_NAMES.find(([re]) => re.test(k));
    if (hit && v) out.set(`${hit[1]}:${v}`, [tr ? hit[1] : hit[2], v]);
  }
  return [...out.values()];
}

export function RemoveMetadataTool({ language }: ToolProps) {
  const tr = language === "tr";
  return (
    <MediaShell
      toolId="video-bilgi-silme"
      language={language}
      kind="video"
      runLabel={{ tr: "Bilgileri Sil", en: "Remove Details" }}
      run={async (ctx, opts) => {
        const format = sameFormat(ctx.file.name);
        const blob = await convert(ctx.file, { format, stripTags: true }, opts);
        return { blob, filename: named(ctx.file, tr ? "temiz" : "clean", format), note: tr ? "Konum, tarih ve cihaz bilgileri silindi; görüntü ve ses aynen kopyalandı." : "Location, date and device details removed; picture and sound copied as they were." };
      }}
    >
      {(ctx) => {
        const tags = readableTags(ctx.info?.tags ?? {}, tr);
        return tags.length ? (
          <>
            {Object.keys(ctx.info?.tags ?? {}).some((k) => LOCATION.test(k)) ? <Note>{tr ? "Bu videoda konum bilgisi var." : "This video contains location data."}</Note> : null}
            <InfoTable rows={tags} />
          </>
        ) : (
          <p className="field--full field-hint">{tr ? "Bu videoda silinecek bir bilgi görünmüyor." : "This video has no details to remove."}</p>
        );
      }}
    </MediaShell>
  );
}
