import { FileText, ImagePlus, Lock, Search, UploadCloud } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchAdminCms, fetchAdminMediaList, putAdminCms, uploadAdminMedia, type AdminMediaItem } from "../../api/admin";
import { getSaasApiBase } from "../../api/saasBase";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { ConfirmModal } from "../mosaic/adminPrimitives";
import { EmptyState } from "../mosaic/EmptyState";
import { SlideOver } from "../mosaic/SlideOver";
import { ErrorBox, Pill, PvBtn, PvInput, PvKpi, Segmented, SkeletonRows } from "../shell/ui";
import { setAt } from "./cmsDraft";
import { fetchCmsVersions, fetchMediaMeta, saveMediaMeta, type CmsVersion, type MediaMeta } from "./contentApi";
import { HelpBox } from "./HelpBox";
import { ACCEPT_LABEL, LOGO_SOFT_BYTES, MAX_UPLOAD_BYTES, SHRINK_MAX_SIDE, STATIC_SLOTS, checkFile, formatBytes, hasOpaqueWhiteCorners, shrinkImage, usageOf } from "./mediaTools";

type Cms = Record<string, unknown>;
type Filter = "all" | "used" | "unused";

const CHECKER =
  "bg-[length:14px_14px] bg-[position:0_0,7px_7px] bg-[linear-gradient(45deg,#2a3350_25%,transparent_25%,transparent_75%,#2a3350_75%),linear-gradient(45deg,#2a3350_25%,#1a2138_25%,#1a2138_75%,#2a3350_75%)]";

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return iso;
  }
}

/** Logo olarak uygulamadan önce önizleme: koyu çubukta görünüşü + uyarılar. */
function LogoApplyDialog({ item, url, alt, onClose, onApply, busy }: { item: { name: string; bytes?: number } | null; url: string; alt: string; onClose: () => void; onApply: () => void; busy: boolean }) {
  const [warn, setWarn] = useState<string[]>([]);
  const [dim, setDim] = useState<{ w: number; h: number } | null>(null);
  if (!item) return null;
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const w: string[] = [];
    setDim({ w: img.naturalWidth, h: img.naturalHeight });
    if (hasOpaqueWhiteCorners(img)) w.push("Arka planı beyaz görünüyor; koyu üst çubukta beyaz kutu gibi durur. Şeffaf arka planlı PNG ya da WebP kullanın.");
    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    if (ratio < 1.8 || ratio > 5) w.push("Oranı önerilen yatay logoya (yaklaşık 3:1) uymuyor; çubukta ezik ya da çok küçük görünebilir.");
    if (img.naturalWidth < 240) w.push("Çözünürlüğü düşük (240 pikselden dar); bulanık görünebilir.");
    if ((item.bytes ?? 0) > LOGO_SOFT_BYTES) w.push(`Dosya ${formatBytes(item.bytes ?? 0)}; logo için 500 KB altı önerilir, sayfa geç açılabilir.`);
    setWarn(w);
  };
  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Logoyu uygula">
      <button type="button" className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" aria-label="Kapat" onClick={busy ? undefined : onClose} />
      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-5 shadow-2xl">
        <h2 className="text-lg font-bold text-[var(--pv-yazi)]">Bu logo sitede şöyle görünecek</h2>
        <p className="mt-1 text-sm text-[var(--pv-soluk)]">Giriş yapmış üyelerin üst çubuğunda, yalnız bilgisayar genişliğinde. Telefonda amblem görünmeye devam eder.</p>
        <div className="mt-4 overflow-hidden rounded-xl border border-white/10 bg-[#0b1020] px-4 py-2" aria-label="Önizleme: koyu üst çubuk">
          <div className="flex h-14 items-center">
            <img src={url} alt={alt || item.name} onLoad={onLoad} className="h-12 w-auto object-contain" />
          </div>
        </div>
        {dim ? <p className="mt-2 text-xs text-[var(--pv-soluk)]">Görsel: {dim.w}×{dim.h} piksel · {item.bytes ? formatBytes(item.bytes) : ""}</p> : null}
        {warn.length > 0 ? (
          <ul className="mt-3 space-y-1.5 rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] p-3 text-sm text-[var(--pv-sari)]">
            {warn.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 text-xs text-[var(--pv-soluk)]">Uygulayınca hemen yayına girer. Beğenmezseniz "Önceki logolar" bölümünden eskisine dönebilirsiniz.</p>
        <div className="mt-5 flex justify-end gap-2">
          <PvBtn disabled={busy} onClick={onClose}>
            Vazgeç
          </PvBtn>
          <PvBtn tone="primary" disabled={busy} onClick={onApply}>
            {busy ? "Uygulanıyor…" : "Logo olarak uygula"}
          </PvBtn>
        </div>
      </div>
    </div>
  );
}

export function MediaLibrary({ accessToken }: { accessToken: string }) {
  const base = getSaasApiBase().replace(/\/$/, "");
  const abs = useCallback((u: string) => (u.startsWith("http") ? u : `${base}${u}`), [base]);
  const [items, setItems] = useState<AdminMediaItem[] | null>(null);
  const [meta, setMeta] = useState<Record<string, MediaMeta>>({});
  const [cms, setCms] = useState<Cms | null>(null);
  const [versions, setVersions] = useState<CmsVersion[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [dims, setDims] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<AdminMediaItem | null>(null);
  const [altDraft, setAltDraft] = useState("");
  const [labelDraft, setLabelDraft] = useState("");
  const [metaBusy, setMetaBusy] = useState(false);
  const [uploadMsgs, setUploadMsgs] = useState<Array<{ tone: "green" | "amber" | "red"; text: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [auto, setAuto] = useState(true);
  const [drag, setDrag] = useState(false);
  const [logoTarget, setLogoTarget] = useState<{ url: string; name: string; alt: string; bytes?: number } | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [clearLogo, setClearLogo] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [list, m, c, v] = await Promise.all([fetchAdminMediaList(accessToken), fetchMediaMeta(accessToken).catch(() => ({})), fetchAdminCms(accessToken), fetchCmsVersions(accessToken, 30).catch(() => [])]);
      setItems(list.items);
      setMeta(m);
      setCms(c as Cms);
      setVersions(v);
    } catch {
      setErr("Görseller alınamadı. Bağlantınızı kontrol edip yeniden deneyin.");
    }
  }, [accessToken]);
  useEffect(() => {
    void load();
  }, [load]);

  const used = useMemo(() => new Map((items ?? []).map((i) => [i.id, usageOf(cms, i.storageKey)])), [items, cms]);
  const usedCount = (items ?? []).filter((i) => (used.get(i.id) ?? []).length > 0).length;
  const totalBytes = (items ?? []).reduce((a, i) => a + i.byteSize, 0);
  const shown = (items ?? []).filter((i) => {
    const isUsed = (used.get(i.id) ?? []).length > 0;
    if (filter === "used" && !isUsed) return false;
    if (filter === "unused" && isUsed) return false;
    const name = `${meta[i.id]?.label ?? ""} ${i.originalName}`.toLocaleLowerCase("tr");
    return !q.trim() || name.includes(q.trim().toLocaleLowerCase("tr"));
  });

  const logoUrl = typeof (cms?.assets as Record<string, unknown> | undefined)?.logoUrl === "string" ? ((cms?.assets as Record<string, string>).logoUrl ?? "") : "";
  const currentLogoItem = (items ?? []).find((i) => logoUrl && logoUrl.includes(i.storageKey));
  const legacyUsed = [["heroImageUrl", "Karşılama görseli"], ["screenshot1Url", "Ekran görüntüsü 1"], ["screenshot2Url", "Ekran görüntüsü 2"]].filter(([k]) => typeof (cms?.assets as Record<string, unknown> | undefined)?.[k] === "string" && ((cms?.assets as Record<string, string>)[k] ?? "").trim());

  // Önceki logolar: geçmiş sürümlerdeki farklı logo adresleri
  const pastLogos = useMemo(() => {
    const seen = new Set<string>(logoUrl ? [logoUrl] : []);
    const out: Array<{ url: string; when: string }> = [];
    for (const v of versions) {
      const u = (v.content.assets as Record<string, unknown> | undefined)?.logoUrl;
      if (typeof u === "string" && u.trim() && !seen.has(u)) {
        seen.add(u);
        out.push({ url: u, when: v.createdAt });
      }
    }
    return out.slice(0, 6);
  }, [versions, logoUrl]);

  const openItem = (i: AdminMediaItem) => {
    setSel(i);
    setAltDraft(meta[i.id]?.alt ?? "");
    setLabelDraft(meta[i.id]?.label ?? "");
  };

  const upload = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const notes: Array<{ tone: "green" | "amber" | "red"; text: string }> = [];
    for (const f of list) {
      const c = checkFile(f, auto);
      if (!c.ok) {
        notes.push({ tone: "red", text: `${f.name}: ${c.error}` });
        continue;
      }
      let toSend = f;
      if (auto) {
        const r = await shrinkImage(f);
        toSend = r.file;
        if (r.shrunk) notes.push({ tone: "amber", text: `${f.name}: büyük olduğu için küçültüldü (${formatBytes(r.before)} → ${formatBytes(r.after)}, en çok ${SHRINK_MAX_SIDE} piksel).` });
      }
      if (toSend.size > MAX_UPLOAD_BYTES) {
        notes.push({ tone: "red", text: `${f.name}: küçültülse de ${formatBytes(toSend.size)}; en çok ${formatBytes(MAX_UPLOAD_BYTES)} yüklenebilir.` });
        continue;
      }
      try {
        await uploadAdminMedia(accessToken, toSend);
        notes.push({ tone: "green", text: `${f.name}: yüklendi.` });
      } catch {
        notes.push({ tone: "red", text: `${f.name}: yüklenemedi. Dosyayı kontrol edip yeniden deneyin.` });
      }
    }
    setUploadMsgs(notes);
    setUploading(false);
    await load();
  };

  const applyLogo = async () => {
    if (!logoTarget) return;
    setLogoBusy(true);
    try {
      // En güncel kaydı çek, yalnız logoyu değiştir (başka sekmede yapılan değişiklik ezilmesin).
      const fresh = (await fetchAdminCms(accessToken)) as Cms;
      let next = setAt(fresh, ["assets", "logoUrl"], logoTarget.url);
      next = setAt(next, ["assets", "logoAlt"], logoTarget.alt);
      await putAdminCms(accessToken, next);
      notifyRuntimeRefresh();
      setLogoTarget(null);
      setMsg({ tone: "green", text: "Logo güncellendi. Giriş yapmış üyelerin üst çubuğunda görünür." });
      await load();
    } catch {
      setMsg({ tone: "red", text: "Logo uygulanamadı. Yeniden deneyin." });
    } finally {
      setLogoBusy(false);
    }
  };

  const removeLogo = async () => {
    setLogoBusy(true);
    try {
      const fresh = (await fetchAdminCms(accessToken)) as Cms;
      let next = setAt(fresh, ["assets", "logoUrl"], "");
      next = setAt(next, ["assets", "logoAlt"], "");
      await putAdminCms(accessToken, next);
      notifyRuntimeRefresh();
      setClearLogo(false);
      setMsg({ tone: "green", text: "Özel logo kaldırıldı; sitenin kendi logosu görünüyor." });
      await load();
    } catch {
      setMsg({ tone: "red", text: "Logo kaldırılamadı. Yeniden deneyin." });
    } finally {
      setLogoBusy(false);
    }
  };

  const clearLegacy = async () => {
    try {
      const fresh = (await fetchAdminCms(accessToken)) as Cms;
      let next = fresh;
      for (const [k] of legacyUsed) next = setAt(next, ["assets", k], "");
      await putAdminCms(accessToken, next);
      setMsg({ tone: "green", text: "Eski görsel kayıtları temizlendi." });
      await load();
    } catch {
      setMsg({ tone: "red", text: "Temizlenemedi. Yeniden deneyin." });
    }
  };

  const saveMeta = async () => {
    if (!sel) return;
    setMetaBusy(true);
    try {
      const m = await saveMediaMeta(accessToken, sel.id, { alt: altDraft, label: labelDraft });
      setMeta((all) => {
        const n = { ...all };
        if (Object.keys(m).length) n[sel.id] = m;
        else delete n[sel.id];
        return n;
      });
      // Bu görsel şu an logoysa alt metin sitede de güncellensin.
      if (currentLogoItem?.id === sel.id) {
        const fresh = (await fetchAdminCms(accessToken)) as Cms;
        await putAdminCms(accessToken, setAt(fresh, ["assets", "logoAlt"], altDraft));
        notifyRuntimeRefresh();
      }
    } catch {
      setMsg({ tone: "red", text: "Kaydedilemedi. Yeniden deneyin." });
    } finally {
      setMetaBusy(false);
    }
  };

  if (err && !items) return <ErrorBox title="Görseller alınamadı" text={err} onRetry={() => void load()} />;
  if (!items) return <SkeletonRows n={6} />;

  return (
    <div className="space-y-6">
      <HelpBox
        storageKey="nb.panel.help.media"
        steps={[
          "Üstteki kutuya görseli sürükleyin ya da tıklayıp seçin; boyut ve tür kuralları orada yazar.",
          "Yüklenen görsele tıklayın: adını, alt metnini yazın ve nerede kullanıldığını görün.",
          "Logo için 'Logo olarak kullan'ı seçin; uygulamadan önce nasıl görüneceğini gösteririz.",
        ]}
      />

      {msg ? (
        <p className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${msg.tone === "green" ? "border-[var(--pv-yesil)] bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)]"}`} role="status">
          {msg.text}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <PvKpi label="Yüklenen görsel" value={String(items.length)} sub={formatBytes(totalBytes)} />
        <PvKpi label="Sitede kullanılan" value={String(usedCount)} sub="içerik kaydında bağlantısı olan" />
        <PvKpi label="Kullanılmayan" value={String(items.length - usedCount)} sub="hiçbir yerde bağlı değil" />
      </div>

      <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4">
        <h2 className="text-base font-bold text-[var(--pv-yazi)]">Sitedeki görsel yerleri</h2>
        <p className="mt-1 text-sm text-[var(--pv-soluk)]">Hangi görsel nerede görünür. Yalnız logo buradan değişir; diğerleri sitenin kendi dosyasıdır.</p>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <article className="rounded-xl border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-[var(--pv-yazi)]">Logo</h3>
                <p className="mt-0.5 text-sm text-[var(--pv-soluk)]">Giriş yapmış üyelerin üst çubuğunda, yalnız bilgisayar genişliğinde (telefonda amblem çıkar).</p>
              </div>
              <Pill tone="green">Değiştirilebilir</Pill>
            </div>
            <div className="mt-3 flex min-h-[64px] items-center rounded-lg bg-[#0b1020] px-3 py-2">
              {logoUrl ? <img src={abs(logoUrl)} alt="Şu anki logo" className="h-12 w-auto max-w-full object-contain" /> : <p className="text-sm text-slate-300">Özel logo yok; sitenin kendi logosu görünüyor.</p>}
            </div>
            <p className="mt-2 text-xs text-[var(--pv-soluk)]">Önerilen: yatay logo, yaklaşık 470×160 piksel (3:1), şeffaf arka planlı PNG ya da WebP, 500 KB altı. Beyaz kutu ya da halka olmasın.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <PvBtn onClick={() => fileInput.current?.click()}>
                <ImagePlus className="h-4 w-4" aria-hidden /> Yeni logo yükle
              </PvBtn>
              {logoUrl ? (
                <PvBtn tone="danger" onClick={() => setClearLogo(true)}>
                  Sitenin kendi logosuna dön
                </PvBtn>
              ) : null}
            </div>
            {pastLogos.length > 0 ? (
              <div className="mt-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[var(--pv-soluk)]">Önceki logolar (eskiye dön)</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {pastLogos.map((p) => (
                    <li key={p.url}>
                      <button
                        type="button"
                        onClick={() => setLogoTarget({ url: p.url, name: "Önceki logo", alt: "" })}
                        className="flex flex-col items-start gap-1 rounded-lg border border-[var(--pv-cizgi)] bg-[#0b1020] p-2 hover:border-[var(--pv-ana)]"
                        aria-label={`${fmtDate(p.when)} tarihine kadar kullanılan logoyu geri getir`}
                      >
                        <img src={abs(p.url)} alt="" className="h-8 w-auto max-w-[120px] object-contain" />
                        <span className="text-[10px] text-slate-300">{fmtDate(p.when)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </article>

          {STATIC_SLOTS.map((s) => (
            <article key={s.id} className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[var(--pv-yazi)]">{s.title}</h3>
                  <p className="mt-0.5 text-sm text-[var(--pv-soluk)]">{s.where}</p>
                </div>
                <Pill tone="gray" dot={false}>
                  <Lock className="mr-1 inline h-3 w-3" aria-hidden />
                  Sabit
                </Pill>
              </div>
              <div className={`mt-3 flex h-16 items-center justify-center rounded-lg ${CHECKER}`}>
                <img src={s.src} alt={s.title} className="max-h-14 max-w-full object-contain" />
              </div>
              <p className="mt-2 text-xs text-[var(--pv-soluk)]">Bu görsel sitenin dosyasında sabittir; buradan değişmez. Ölçü: {s.rec}.</p>
            </article>
          ))}
        </div>
        {legacyUsed.length > 0 ? (
          <div className="mt-4 rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] p-3 text-sm text-[var(--pv-sari)]">
            Eski kayıtta {legacyUsed.map(([, n]) => n).join(", ")} bağlı görünüyor; bunlar sitede artık gösterilmiyor.{" "}
            <button type="button" className="font-semibold underline" onClick={() => void clearLegacy()}>
              Eski kayıtları temizle
            </button>
          </div>
        ) : null}
      </section>

      <section aria-label="Görsel yükle">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void upload(e.dataTransfer.files);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${drag ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]"}`}
        >
          <UploadCloud className="mx-auto h-8 w-8 text-[var(--pv-ana)]" aria-hidden />
          <p className="mt-2 font-bold text-[var(--pv-yazi)]">{uploading ? "Yükleniyor…" : "Görseli buraya sürükleyin"}</p>
          <PvBtn className="mt-3" disabled={uploading} onClick={() => fileInput.current?.click()}>
            Ya da bilgisayardan seçin
          </PvBtn>
          <input ref={fileInput} type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" className="sr-only" aria-label="Görsel seç" onChange={(e) => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
          <ul className="mx-auto mt-4 max-w-xl space-y-1 text-left text-xs text-[var(--pv-soluk)]">
            <li>Türler: {ACCEPT_LABEL}. SVG güvenlik nedeniyle kabul edilmez.</li>
            <li>En çok {formatBytes(MAX_UPLOAD_BYTES)}. Yükleme anında tür ve boyut denetlenir.</li>
            <li>Blog ve ana sayfa için önerilen: en çok {SHRINK_MAX_SIDE} piksel genişlik, 2 MB altı.</li>
          </ul>
          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--pv-yazi)]">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} className="h-4 w-4" />
            Büyük görselleri otomatik küçült (şeffaflık korunur)
          </label>
        </div>
        {uploadMsgs.length > 0 ? (
          <ul className="mt-3 space-y-1.5" aria-live="polite">
            {uploadMsgs.map((m, i) => (
              <li key={i} className={`rounded-lg px-3 py-2 text-sm ${m.tone === "green" ? "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : m.tone === "amber" ? "bg-[var(--pv-sari-z)] text-[var(--pv-sari)]" : "bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)]"}`}>
                {m.text}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold text-[var(--pv-yazi)]">Yüklenen görseller</h2>
          <Segmented<Filter>
            label="Süz"
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all", label: `Tümü (${items.length})` },
              { id: "used", label: `Kullanılan (${usedCount})` },
              { id: "unused", label: `Kullanılmayan (${items.length - usedCount})` },
            ]}
          />
          <label className="relative block min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pv-soluk)]" aria-hidden />
            <PvInput aria-label="Görsel ara" placeholder="Ad ile ara" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </label>
        </div>
        {items.length === 0 ? (
          <EmptyState title="Henüz görsel yüklemediniz" description="Yukarıdaki kutuya bir görsel sürükleyin. Logonuzu da buradan yükleyip değiştirebilirsiniz." ctaLabel="Görsel seç" onCta={() => fileInput.current?.click()} />
        ) : shown.length === 0 ? (
          <EmptyState title="Bu süzgece uyan görsel yok" description="Süzgeci ya da arama yazısını değiştirin." />
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            {shown.map((i) => {
              const u = used.get(i.id) ?? [];
              const isImg = i.mimeType.startsWith("image/");
              return (
                <li key={i.id}>
                  <button type="button" onClick={() => openItem(i)} className="group block w-full overflow-hidden rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] text-left transition hover:border-[var(--pv-ana)]">
                    <span className={`flex aspect-[4/3] items-center justify-center ${CHECKER}`}>
                      {isImg ? (
                        <img
                          src={abs(i.url)}
                          alt={meta[i.id]?.alt ?? ""}
                          loading="lazy"
                          onLoad={(e) => {
                            const el = e.currentTarget;
                            const size = `${el.naturalWidth}×${el.naturalHeight}`;
                            setDims((d) => ({ ...d, [i.id]: size }));
                          }}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <FileText className="h-10 w-10 text-[var(--pv-soluk)]" aria-hidden />
                      )}
                    </span>
                    <span className="block space-y-1 p-2.5">
                      <span className="block truncate text-sm font-semibold text-[var(--pv-yazi)]">{meta[i.id]?.label || i.originalName}</span>
                      <span className="block text-xs text-[var(--pv-soluk)]">
                        {formatBytes(i.byteSize)}
                        {dims[i.id] ? ` · ${dims[i.id]}` : ""}
                      </span>
                      <span className="flex flex-wrap gap-1">
                        {u.length > 0 ? u.map((x) => <Pill key={x.label} tone={x.live ? "green" : "amber"}>{x.label.split(" (")[0]}</Pill>) : <Pill tone="gray">Kullanılmıyor</Pill>}
                        {isImg && !meta[i.id]?.alt ? <Pill tone="amber" dot={false}>Alt metin yok</Pill> : null}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <SlideOver open={!!sel} onClose={() => setSel(null)} title={sel ? meta[sel.id]?.label || sel.originalName : ""} description="Görselin ayrıntıları" widthClassName="max-w-lg">
        {sel ? (
          <div className="space-y-4">
            <div className={`flex min-h-[200px] items-center justify-center rounded-xl p-2 ${CHECKER}`}>
              {sel.mimeType.startsWith("image/") ? <img src={abs(sel.url)} alt={altDraft || sel.originalName} className="max-h-[320px] max-w-full object-contain" /> : <FileText className="h-14 w-14 text-[var(--pv-soluk)]" aria-hidden />}
            </div>
            <dl className="grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-xs text-[var(--pv-soluk)]">Dosya adı</dt><dd className="break-all text-[var(--pv-yazi)]">{sel.originalName}</dd></div>
              <div><dt className="text-xs text-[var(--pv-soluk)]">Boyut</dt><dd className="text-[var(--pv-yazi)]">{formatBytes(sel.byteSize)}{dims[sel.id] ? ` · ${dims[sel.id]} px` : ""}</dd></div>
              <div><dt className="text-xs text-[var(--pv-soluk)]">Yüklenme</dt><dd className="text-[var(--pv-yazi)]">{fmtDate(sel.createdAt)}</dd></div>
              <div>
                <dt className="text-xs text-[var(--pv-soluk)]">Nerede kullanılıyor</dt>
                <dd className="text-[var(--pv-yazi)]">{(used.get(sel.id) ?? []).length ? (used.get(sel.id) ?? []).map((x) => x.label).join(", ") : "Hiçbir yerde (kullanılmıyor)"}</dd>
              </div>
            </dl>
            {sel.byteSize > 2 * 1024 * 1024 ? <p className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-sm text-[var(--pv-sari)]">Bu dosya büyük ({formatBytes(sel.byteSize)}); sayfayı yavaşlatabilir. Küçültülmüş halini yüklemeniz önerilir.</p> : null}
            <div className="space-y-1.5">
              <label htmlFor="m-label" className="text-sm font-semibold text-[var(--pv-yazi)]">Panelde görünen ad</label>
              <PvInput id="m-label" maxLength={80} value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)} placeholder="Örn. 2026 yaz kampanyası görseli" />
            </div>
            {sel.mimeType.startsWith("image/") ? (
              <div className="space-y-1.5">
                <label htmlFor="m-alt" className="text-sm font-semibold text-[var(--pv-yazi)]">Alt metin (görseli göremeyenler için)</label>
                <PvInput id="m-alt" maxLength={200} value={altDraft} onChange={(e) => setAltDraft(e.target.value)} placeholder="Örn. PDF PLATFORM logosu" />
                <p className="text-xs text-[var(--pv-soluk)]">Görsel yüklenmezse ya da ekran okuyucuyla gezen biri için okunacak kısa tanım. Logoda sitede de kullanılır.</p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <PvBtn tone="primary" disabled={metaBusy} onClick={() => void saveMeta()}>
                {metaBusy ? "Kaydediliyor…" : "Adı ve alt metni kaydet"}
              </PvBtn>
              <PvBtn onClick={() => void navigator.clipboard.writeText(abs(sel.url))}>Bağlantıyı kopyala</PvBtn>
              {sel.mimeType.startsWith("image/") && sel.mimeType !== "image/gif" ? (
                <PvBtn
                  onClick={() => {
                    setLogoTarget({ url: abs(sel.url), name: sel.originalName, alt: altDraft || meta[sel.id]?.alt || "", bytes: sel.byteSize });
                    setSel(null);
                  }}
                >
                  Logo olarak kullan
                </PvBtn>
              ) : null}
            </div>
          </div>
        ) : null}
      </SlideOver>

      <LogoApplyDialog item={logoTarget ? { name: logoTarget.name, bytes: logoTarget.bytes } : null} url={logoTarget ? abs(logoTarget.url) : ""} alt={logoTarget?.alt ?? ""} busy={logoBusy} onClose={() => setLogoTarget(null)} onApply={() => void applyLogo()} />
      <ConfirmModal
        open={clearLogo}
        title="Sitenin kendi logosuna dönülsün mü?"
        message="Yüklediğiniz özel logo kaldırılır; yüklenen dosya kütüphanede durur, istediğiniz zaman yeniden seçebilirsiniz."
        confirmLabel="Evet, döndür"
        busy={logoBusy}
        onClose={() => setClearLogo(false)}
        onConfirm={() => void removeLogo()}
      />
    </div>
  );
}
