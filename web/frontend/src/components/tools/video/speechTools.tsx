/** Konuşmayı yazıya çevirme: ses ya da videodaki konuşmayı cihazda metne döker. */
import { useEffect, useState } from "react";
import { AudioLines, Check, Clock, Copy, FileText, Gauge, Languages } from "lucide-react";
import { MediaShell } from "./MediaShell";
import { Note, Pick } from "./kit";
import { named, type ToolProps } from "./shared";
import { Button } from "../../ui/button";
import { MediaUserError } from "../../../lib/media/types";
import { SPEECH_MODELS, isModelCached, transcribe, type SpeechModelId } from "../../../lib/speech/transcribe";
import type { SpeechLang } from "../../../lib/speech/protocol";
import { shortStamp, toPlainText, toSrt, toVtt, type Segment } from "../../../lib/speech/format";

const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
};

async function toDocx(segs: Segment[]): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun } = await import("docx");
  const paras = toPlainText(segs).split("\n\n");
  const doc = new Document({ sections: [{ children: paras.map((p) => new Paragraph({ children: [new TextRun(p)], spacing: { after: 160 } })) }] });
  return Packer.toBlob(doc);
}

function Transcript({ segs, stem, tr }: { segs: Segment[]; stem: string; tr: boolean }) {
  const [times, setTimes] = useState(true);
  const [copied, setCopied] = useState(false);
  const text = toPlainText(segs, times);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      setCopied(true);
    }
  };
  return (
    <div className="mt-4 w-full text-left" data-transcript>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label={tr ? "Görünüm" : "View"} className="vt-chips">
          <button type="button" role="radio" aria-checked={times} className="vt-chip-btn" onClick={() => setTimes(true)}><Clock className="h-4 w-4" aria-hidden /><span>{tr ? "Zaman damgalı" : "With times"}</span></button>
          <button type="button" role="radio" aria-checked={!times} className="vt-chip-btn" onClick={() => setTimes(false)}><FileText className="h-4 w-4" aria-hidden /><span>{tr ? "Düz metin" : "Plain text"}</span></button>
        </div>
        <Button size="sm" icon={copied ? <Check /> : <Copy />} onClick={() => void copy()} data-copy>{copied ? (tr ? "Kopyalandı" : "Copied") : tr ? "Panoya kopyala" : "Copy"}</Button>
      </div>
      <div className="max-h-72 overflow-auto whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm leading-relaxed" tabIndex={0} aria-label={tr ? "Yazıya çevrilen konuşma" : "Transcript"}>
        {times
          ? segs.map((s, i) => (
              <p key={i} className="mb-1.5"><span className="mr-2 inline-block min-w-[3.2rem] font-mono text-xs opacity-60">{shortStamp(s.start)}</span>{s.text}</p>
            ))
          : text}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => saveBlob(new Blob([toSrt(segs)], { type: "application/x-subrip;charset=utf-8" }), `${stem}.srt`)} data-dl="srt">SRT {tr ? "indir" : "download"}</Button>
        <Button size="sm" onClick={() => saveBlob(new Blob([toVtt(segs)], { type: "text/vtt;charset=utf-8" }), `${stem}.vtt`)} data-dl="vtt">VTT {tr ? "indir" : "download"}</Button>
        <Button size="sm" onClick={() => void toDocx(segs).then((b) => saveBlob(b, `${stem}.docx`))} data-dl="docx">Word {tr ? "indir" : "download"}</Button>
      </div>
    </div>
  );
}

export function SpeechToTextTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [lang, setLang] = useState<SpeechLang>("auto");
  const [model, setModel] = useState<SpeechModelId>("accurate");
  const [cached, setCached] = useState<Record<SpeechModelId, boolean>>({ fast: false, accurate: false });
  const [phase, setPhase] = useState<"idle" | "download" | "load" | "work">("idle");
  const [dl, setDl] = useState<{ loaded: number; total: number } | null>(null);
  const [partial, setPartial] = useState(0);

  useEffect(() => {
    let alive = true;
    void Promise.all([isModelCached("fast"), isModelCached("accurate")]).then(([fast, accurate]) => alive && setCached({ fast, accurate }));
    return () => { alive = false; };
  }, [phase]);

  const mb = (id: SpeechModelId) => `~${SPEECH_MODELS[id].mb} MB`;
  return (
    <MediaShell
      toolId="ses-yaziya-cevirme"
      language={language}
      kind="av"
      audioOnly
      runLabel={{ tr: "Yazıya Çevir", en: "Transcribe" }}
      blocker={(ctx) => (ctx.info!.audio ? null : tr ? "Bu dosyada ses yok." : "This file has no audio.")}
      run={async (ctx, opts) => {
        setPartial(0);
        setDl(null);
        const downloading = !cached[model];
        const base = downloading ? 0.25 : 0;
        try {
          const segs = await transcribe(ctx.file, {
            model,
            language: lang,
            signal: opts.signal,
            duration: ctx.info!.duration,
            onPhase: (p) => setPhase(p),
            onDownload: (loaded, total) => {
              setDl({ loaded, total });
              opts.onProgress?.(base * (loaded / Math.max(1, total)));
            },
            onProgress: (p) => opts.onProgress?.(base + (1 - base) * p),
            onPartial: (s) => setPartial(s.length),
          });
          if (!segs.length) {
            throw new MediaUserError(
              "Bu kayıtta yazıya çevrilecek konuşma bulunamadı. Ses çok kısıksa ya da yalnız müzik varsa bu olabilir.",
              "No speech was found in this recording. This can happen if it is very quiet or only music.",
            );
          }
          const stem = named(ctx.file, tr ? "yazi" : "text", "txt").replace(/\.txt$/, "");
          return {
            blob: new Blob([toPlainText(segs)], { type: "text/plain;charset=utf-8" }),
            filename: `${stem}.txt`,
            note: tr ? `${segs.length} satır yazıya çevrildi. Gürültülü kayıtlarda hata olabilir; metni gözden geçirin.` : `${segs.length} lines transcribed. Noisy recordings can contain mistakes; please review the text.`,
            extra: <Transcript segs={segs} stem={stem} tr={tr} />,
          };
        } finally {
          setPhase("idle");
        }
      }}
    >
      {() => (
        <>
          <Pick lang={language} label={tr ? "Konuşma dili" : "Spoken language"} icon={<Languages className="h-6 w-6" />} value={lang} onChange={setLang}
            options={[
              { id: "auto", text: tr ? "Otomatik" : "Automatic", hint: tr ? "Dili modelin kendisi anlar. Kısa ya da gürültülü kayıtta dili elle seçmek daha iyidir." : "The model detects the language. For short or noisy audio, pick the language yourself." },
              { id: "turkish", text: tr ? "Türkçe" : "Turkish" },
              { id: "english", text: tr ? "İngilizce" : "English" },
            ]} />
          <Pick lang={language} label={tr ? "Doğruluk" : "Accuracy"} icon={<Gauge className="h-6 w-6" />} value={model} onChange={setModel}
            options={[
              { id: "accurate", text: `${tr ? "Daha doğru" : "More accurate"} (${mb("accurate")})`, hint: tr ? "Türkçe için önerilir; daha yavaş çalışır." : "Recommended for Turkish; slower." },
              { id: "fast", text: `${tr ? "Hızlı" : "Fast"} (${mb("fast")})`, hint: tr ? "Daha hızlı ve daha küçük; Türkçede daha çok hata yapar." : "Faster and smaller; makes more mistakes in Turkish." },
            ]} />
          {cached[model] ? (
            <p className="field--full vt-set__hint" data-model-state="ready"><AudioLines className="mr-1 inline h-4 w-4" aria-hidden />{tr ? "Model bu cihazda hazır, yeniden indirilmez." : "The model is already on this device and will not be downloaded again."}</p>
          ) : (
            <Note>{tr ? `Konuşma tanıma modeli ilk kullanımda ${mb(model)} bir kez indirilir ve bu tarayıcıda saklanır. Dosyanız hiçbir yere gönderilmez.` : `The speech model (${mb(model)}) is downloaded once on first use and kept in this browser. Your file is never sent anywhere.`}</Note>
          )}
          {phase === "download" && dl ? (
            <div className="field--full vt-progress" role="status" data-phase="download">
              <div className="vt-progress__head"><span>{tr ? "Model indiriliyor" : "Downloading the model"}</span><strong>{Math.round(dl.loaded / 1048576)} / {Math.round(dl.total / 1048576)} MB</strong></div>
              <div className="vt-progress__bar"><i style={{ width: `${(dl.loaded / Math.max(1, dl.total)) * 100}%` }} /></div>
            </div>
          ) : null}
          {phase === "load" ? <p className="field--full vt-set__hint" role="status">{tr ? "Model hazırlanıyor…" : "Preparing the model…"}</p> : null}
          {phase === "work" && partial > 0 ? <p className="field--full vt-set__hint" role="status">{tr ? `${partial} satır çözüldü…` : `${partial} lines so far…`}</p> : null}
          <Note>{tr ? "Gürültülü, çok kişinin üst üste konuştuğu ya da çok uzak kayıtlarda yazıya çevirme hata yapabilir." : "Transcription can make mistakes on noisy, overlapping or distant recordings."}</Note>
        </>
      )}
    </MediaShell>
  );
}
