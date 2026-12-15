import { Monitor, RefreshCw, Smartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { postAdminPreviewDraft, postAdminPreviewHighlight, writeCmsPreviewDraft, CMS_PREVIEW_QUERY } from "../../lib/cmsPreview";
import { PvBtn, Segmented } from "../shell/ui";
import type { Cms, Lang } from "./cmsDraft";

/**
 * Canlı önizleme: sitenin KENDİ ana sayfası (ayrı kopya yok) bir çerçevede açılır; taslak her tuş vuruşunda
 * çerçeveye gönderilir (yeniden yükleme olmaz). Kaydetmeden sitede hiçbir şey değişmez.
 */
export function HomePreview({ draft, lang, anchor, nonce }: { draft: Cms; lang: Lang; anchor: string; nonce: number }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [reload, setReload] = useState(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // İlk açılışta taslak hazır olsun (çerçeve ilk boyamada taslağı okur).
  const src = `${window.location.origin}/?lang=${lang}&${CMS_PREVIEW_QUERY}=1`;
  useEffect(() => {
    writeCmsPreviewDraft(draftRef.current);
    setLoaded(false);
  }, [src, reload]);

  useEffect(() => {
    if (!loaded) return;
    const id = window.setTimeout(() => postAdminPreviewDraft(frame.current?.contentWindow, draft), 120);
    return () => window.clearTimeout(id);
  }, [draft, loaded]);

  useEffect(() => {
    if (!loaded || !anchor) return;
    const id = window.setTimeout(() => postAdminPreviewHighlight(frame.current?.contentWindow, anchor), 260);
    return () => window.clearTimeout(id);
  }, [anchor, nonce, loaded]);

  return (
    <div className="flex h-full min-h-[420px] flex-col rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-[var(--pv-yazi)]">Canlı önizleme</p>
          <p className="text-xs text-[var(--pv-soluk)]">Kaydetmediğiniz değişiklikler burada görünür; sitede değil.</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            label="Önizleme genişliği"
            value={device}
            onChange={setDevice}
            options={[
              { id: "desktop", label: "Bilgisayar" },
              { id: "phone", label: "Telefon" },
            ]}
          />
          <PvBtn aria-label="Önizlemeyi yenile" title="Önizlemeyi yenile" onClick={() => setReload((n) => n + 1)} className="w-10 px-0">
            <RefreshCw className="h-4 w-4" aria-hidden />
          </PvBtn>
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-[var(--pv-cizgi)] bg-slate-950">
        {!loaded ? <p className="absolute inset-0 flex items-center justify-center text-sm text-[var(--pv-soluk)]">Önizleme yükleniyor…</p> : null}
        <div className={`mx-auto h-full ${device === "phone" ? "w-[390px] max-w-full border-x border-[var(--pv-cizgi)]" : "w-full"}`}>
          <iframe
            key={`${src}-${reload}`}
            ref={frame}
            title="Ana sayfa önizlemesi"
            src={src}
            onLoad={() => setLoaded(true)}
            className="h-full min-h-[380px] w-full bg-slate-950"
          />
        </div>
      </div>
      <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--pv-soluk)]">
        {device === "phone" ? <Smartphone className="h-3.5 w-3.5" aria-hidden /> : <Monitor className="h-3.5 w-3.5" aria-hidden />}
        {lang === "tr" ? "Türkçe sayfa gösteriliyor" : "İngilizce sayfa gösteriliyor"}
      </p>
    </div>
  );
}
