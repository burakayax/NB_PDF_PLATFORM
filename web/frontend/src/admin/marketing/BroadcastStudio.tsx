import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Gift, Lightbulb, Loader2, Mail, Megaphone, MessageSquare, Monitor, Moon, Send, Smartphone, Sparkles, Sun, Users, Wand2 } from "lucide-react";
import { fetchBroadcastAudience, postAdminMarketingBroadcast, type BroadcastAudience } from "../../api/admin";
import { adminInputClass } from "../mosaic/adminPrimitives";
import { CAMPAIGN_TEMPLATES, findUnfilledPlaceholders } from "./campaignTemplates";
import { buildEmailPreviewDoc } from "./emailPreviewDoc";
import { RichTextEditor } from "./RichTextEditor";
import { TargetPicker } from "../mosaic/TargetPicker";
import { applyCtaTarget, emailCtaHref, hasCtaButton, readCtaLabel } from "./emailCta";

/**
 * TOPLU E-POSTA — Patron'un elle yazıp gönderdiği tek seferlik duyuru.
 * Akış: 1) şablon seç  2) konu ve metni gör/düzenle (canlı önizleme yanında)  3) kontrol listesi + alıcı özeti  4) açık onayla gönder.
 * Kurallar (sunucuda da uygulanır): [KUPON KODU] gibi boş yer kalmışsa gitmez; yalnız pazarlama izni veren ve doğrulanmış
 * üyelere gider; hiçbir şey kendiliğinden gönderilmez.
 */

const TEMPLATE_ICON: Record<string, typeof Sparkles> = {
  "whats-new": Sparkles,
  "feature-announce": Wand2,
  "promo-discount": Gift,
  "winback-manual": Mail,
  "tips-newsletter": Lightbulb,
  "milestone-social-proof": Megaphone,
  "feedback-survey": MessageSquare,
};

const IDENTITY_LABEL: Record<string, string> = {
  legalName: "Ticari unvan / ad-soyad",
  entityType: "İşletme türü",
  mersisNo: "MERSİS no",
  taxNo: "Vergi no",
  phone: "Telefon",
  contactEmail: "İletişim e-postası",
  postalAddress: "Posta adresi",
};

const emptyBody = (h: string) => h.trim() === "" || h === "<br>";

function CheckRow({ ok, children, tone = "warn" }: { ok: boolean; children: React.ReactNode; tone?: "warn" | "bad" }) {
  return (
    <li className="flex items-start gap-2 text-[13px]">
      {ok ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pv-yesil)]" aria-hidden />
      ) : (
        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${tone === "bad" ? "text-[var(--pv-kirmizi)]" : "text-[var(--pv-sari)]"}`} aria-hidden />
      )}
      <span className={ok ? "text-[var(--pv-yazi)]" : tone === "bad" ? "text-[var(--pv-kirmizi)]" : "text-[var(--pv-sari)]"}>{children}</span>
    </li>
  );
}

function StepTitle({ n, title, hint }: { n: number; title: string; hint?: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--pv-ana-z)] text-[13px] font-bold text-[var(--pv-ana)]">{n}</span>
      <div>
        <h3 className="text-[15px] font-bold text-[var(--pv-yazi)]">{title}</h3>
        {hint ? <p className="text-[12px] text-[var(--pv-soluk)]">{hint}</p> : null}
      </div>
    </div>
  );
}

export function BroadcastStudio({ accessToken }: { accessToken: string }) {
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [syncKey, setSyncKey] = useState(0);
  const [ctaTarget, setCtaTarget] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [editorOpen, setEditorOpen] = useState(true);
  const [device, setDevice] = useState<"phone" | "desktop">("desktop");
  const [dark, setDark] = useState(false);
  const [batch, setBatch] = useState(40);
  const [audience, setAudience] = useState<BroadcastAudience | null>(null);
  const [audErr, setAudErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<string | null>(null);

  const loadAudience = useCallback(() => {
    setAudErr(null);
    fetchBroadcastAudience(accessToken)
      .then(setAudience)
      .catch((e: Error) => setAudErr(e.message || "Alıcı sayısı okunamadı."));
  }, [accessToken]);
  useEffect(loadAudience, [loadAudience]);

  const applyTemplate = (id: string) => {
    const tpl = CAMPAIGN_TEMPLATES.find((t) => t.id === id);
    if (!tpl) return;
    if ((subject.trim() !== "" || !emptyBody(html)) && !window.confirm("Konu ve metindeki mevcut yazının üzerine yazılacak. Devam edilsin mi?")) return;
    setTemplateId(id);
    setSubject(tpl.subject);
    setHtml(tpl.bodyHtml);
    setCtaTarget(tpl.ctaTarget ?? "");
    setCtaLabel(readCtaLabel(tpl.bodyHtml));
    setSyncKey((k) => k + 1);
    setEditorOpen(tpl.bodyHtml.length < 2500);
    setResult(null);
  };

  // Düğme hedefi/yazısı seçildiyse e-postadaki TÜM düğme bağlantılarına uygulanır (önizleme ve gönderim aynı metni kullanır).
  const showCta = useMemo(() => hasCtaButton(html), [html]);
  const finalHtml = useMemo(() => (showCta && ctaTarget ? applyCtaTarget(html, ctaTarget, ctaLabel) : html), [html, showCta, ctaTarget, ctaLabel]);
  const ctaUrl = ctaTarget ? emailCtaHref(ctaTarget) : null;

  const unfilled = useMemo(() => findUnfilledPlaceholders(subject, finalHtml), [subject, finalHtml]);
  const hasText = subject.trim() !== "" && !emptyBody(html);
  const identityOk = audience ? audience.missingIdentity.length === 0 : false;
  const hasRecipients = (audience?.recipients ?? 0) > 0;
  const canSend = hasText && unfilled.length === 0 && identityOk && hasRecipients && !busy;

  const previewDoc = useMemo(
    () => buildEmailPreviewDoc({ subject, html: finalHtml, dark, origin: typeof window === "undefined" ? "" : window.location.origin }),
    [subject, finalHtml, dark],
  );

  const openInTab = () => {
    const url = URL.createObjectURL(new Blob([previewDoc], { type: "text/html;charset=utf-8" }));
    window.open(url, "_blank", "noopener");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const send = () => {
    setBusy(true);
    setSendErr(null);
    setResult(null);
    void postAdminMarketingBroadcast(accessToken, { subject, html: finalHtml, batchSize: batch })
      .then((r) => {
        const skipped = r.skippedNoConsent ? ` · ${r.skippedNoConsent} kişi son anda listeden çıktığı için atlandı` : "";
        setResult(`Gönderildi: ${r.sent} kişi · hata: ${r.failedCount}${skipped}`);
        loadAudience();
      })
      .catch((e: Error) => setSendErr(e.message))
      .finally(() => {
        setBusy(false);
        setConfirming(false);
        setUnderstood(false);
      });
  };

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,440px)]">
      <div className="min-w-0 space-y-6">
        {/* 1 — şablon */}
        <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:p-5">
          <StepTitle n={1} title="Hazır bir şablon seçin" hint="Birine dokunun: konu ve metin dolar, sağda e-postanın nasıl görüneceğini hemen görürsünüz." />
          <div className="grid gap-2 sm:grid-cols-2">
            {CAMPAIGN_TEMPLATES.map((tpl) => {
              const Icon = TEMPLATE_ICON[tpl.id] ?? Mail;
              const active = templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  aria-pressed={active}
                  className={`flex items-start gap-3 rounded-xl border px-3 py-3 text-left transition ${
                    active ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] hover:border-[var(--pv-ana)]"
                  }`}
                >
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${active ? "bg-[var(--pv-ana)] text-white" : "bg-white/5 text-[var(--pv-soluk)]"}`}>
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-bold text-[var(--pv-yazi)]">{tpl.title}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--pv-soluk)]">{tpl.useCase}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2 — konu + metin */}
        <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:p-5">
          <StepTitle n={2} title="Konuyu ve metni gözden geçirin" hint="Konu, alıcının gelen kutusunda ilk gördüğü satırdır. Merhaba {{name}} yazısı her kişinin adıyla dolar." />
          <label className="block text-[12px] font-semibold text-[var(--pv-soluk)]">
            E-postanın konusu
            <input
              className={`${adminInputClass} mt-1`}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Örn. PDF'den fazlasını yapıyoruz artık"
            />
          </label>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => setEditorOpen((o) => !o)}
              className="text-[12.5px] font-semibold text-[var(--pv-ana)] hover:underline"
              aria-expanded={editorOpen}
            >
              {editorOpen ? "Metin kutusunu gizle" : "Metni değiştirmek istiyorum"}
            </button>
            {!editorOpen ? <p className="mt-1 text-[11.5px] text-[var(--pv-soluk)]">Bu şablonun düzeni hazır; yalnız yazıları değiştirmek isterseniz açın.</p> : null}
            {editorOpen ? (
              <div className="mt-2">
                <RichTextEditor html={html} onChange={setHtml} syncKey={syncKey} />
              </div>
            ) : null}
          </div>
        </section>

        {/* 2b — düğme hedefi */}
        {showCta ? (
          <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:p-5" data-testid="cta-section">
            <StepTitle n={3} title="Düğme nereye gitsin?" hint="E-postadaki büyük düğmeye basan kişi bu sayfaya gider. Seçtiğiniz yer önizlemeye hemen yansır." />
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-[12px] font-semibold text-[var(--pv-soluk)]">Gideceği yer</p>
                <TargetPicker value={ctaTarget} onChange={setCtaTarget} />
              </div>
              <label className="block text-[12px] font-semibold text-[var(--pv-soluk)]">
                Düğme yazısı
                <input className={`${adminInputClass} mt-1`} value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="Örn. Hemen deneyin" maxLength={40} />
              </label>
            </div>
            <p className="mt-2 break-all text-[12px] text-[var(--pv-soluk)]" data-testid="cta-url">
              Gerçek adres: {ctaUrl ? <span className="font-semibold text-[var(--pv-yazi)]">{ctaUrl}</span> : <span className="text-[var(--pv-sari)]">henüz seçilmedi, şablondaki adres kalır</span>}
            </p>
          </section>
        ) : null}

        {/* 3 — kontrol ve alıcılar */}
        <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:p-5">
          <StepTitle n={4} title="Kontrol edin ve gönderin" hint="Aşağıdakilerin hepsi yeşil olmadan Gönder düğmesi açılmaz." />

          <div className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3.5">
            <p className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">
              <Users className="h-3.5 w-3.5" aria-hidden /> Kime gidecek?
            </p>
            {audErr ? (
              <p className="mt-2 text-[13px] text-[var(--pv-kirmizi)]">{audErr}</p>
            ) : !audience ? (
              <p className="mt-2 flex items-center gap-2 text-[13px] text-[var(--pv-soluk)]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Alıcı sayısı hesaplanıyor…
              </p>
            ) : (
              <>
                <p className="mt-1.5 text-[26px] font-black leading-none text-[var(--pv-yazi)]">
                  {audience.recipients.toLocaleString("tr-TR")} <span className="text-[14px] font-semibold text-[var(--pv-soluk)]">kişi</span>
                </p>
                <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--pv-soluk)]">
                  Yalnız <strong className="text-[var(--pv-yazi)]">pazarlama e-postası izni veren ve e-postasını doğrulamış</strong> üyelere gider.
                  {audience.excluded > 0 ? (
                    <>
                      {" "}
                      Diğer {audience.excluded.toLocaleString("tr-TR")} üyeye <strong className="text-[var(--pv-yazi)]">gitmez</strong> (izin vermemiş, abonelikten çıkmış
                      {audience.unsubscribed > 0 ? ` — bunların ${audience.unsubscribed.toLocaleString("tr-TR")} kişisi çıkmış` : ""} ya da e-postası doğrulanmamış).
                    </>
                  ) : null}
                </p>
              </>
            )}
          </div>

          <ul className="mt-4 space-y-2" aria-label="Gönderim kontrol listesi">
            <CheckRow ok={subject.trim() !== ""} tone="bad">
              Konu yazıldı
            </CheckRow>
            <CheckRow ok={!emptyBody(html)} tone="bad">
              Metin yazıldı (önce bir şablon seçin ya da kendiniz yazın)
            </CheckRow>
            <CheckRow ok={unfilled.length === 0} tone="warn">
              {unfilled.length === 0
                ? "Doldurulmamış yer kalmadı"
                : `Doldurulmamış yer var: ${unfilled.join(", ")}. Gerçek kupon kodu ya da tarihle değiştirmeden gönderilemez.`}
            </CheckRow>
            <CheckRow ok={identityOk} tone="warn">
              {audience && !identityOk
                ? `Gönderen kimliği eksik: ${audience.missingIdentity.map((k) => IDENTITY_LABEL[k] ?? k).join(", ")}. Kampanya sayfasındaki “E-postalar” sekmesinde “Gönderen kimliği” bölümünü doldurun.`
                : "Gönderen kimliği (yasal zorunlu bilgiler) tam"}
            </CheckRow>
            <CheckRow ok={hasRecipients} tone="warn">
              {hasRecipients ? "Alıcı var" : "Şu an e-posta alabilecek (izinli ve doğrulanmış) üye yok"}
            </CheckRow>
          </ul>

          <details className="mt-4 text-[12.5px] text-[var(--pv-soluk)]">
            <summary className="cursor-pointer font-semibold">Gelişmiş: gönderim hızı</summary>
            <label className="mt-2 flex items-center gap-2">
              Her turda
              <input
                className={`${adminInputClass} w-24`}
                type="number"
                value={batch}
                onChange={(e) => setBatch(Math.min(80, Math.max(5, Number(e.target.value) || 40)))}
              />
              kişiye gönder (5–80). Bilmiyorsanız 40 bırakın.
            </label>
          </details>

          {sendErr ? <p className="mt-4 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-[13px] text-[var(--pv-kirmizi)]">{sendErr}</p> : null}
          {result ? (
            <p role="status" className="mt-4 rounded-lg border border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] px-3 py-2 text-[13px] text-[var(--pv-yesil)]">
              {result}
            </p>
          ) : null}

          <button
            type="button"
            disabled={!canSend}
            onClick={() => setConfirming(true)}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--pv-dugme)] px-5 py-3 text-[14px] font-bold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send className="h-4 w-4" aria-hidden /> {busy ? "Gönderiliyor…" : "Gönder"}
          </button>
          <p className="mt-2 text-center text-[11.5px] text-[var(--pv-soluk)]">Bu düğmeye siz basmadan hiçbir e-posta gitmez.</p>
        </section>
      </div>

      {/* Canlı önizleme */}
      <aside className="min-w-0 xl:sticky xl:top-4" aria-label="E-posta önizlemesi">
        <div className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-bold text-[var(--pv-yazi)]">Alıcı bunu görecek</p>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex overflow-hidden rounded-lg border border-[var(--pv-cizgi)]" role="group" aria-label="Cihaz">
                <button type="button" onClick={() => setDevice("phone")} aria-pressed={device === "phone"} title="Telefonda"
                  className={`px-2.5 py-1.5 ${device === "phone" ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}>
                  <Smartphone className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"} title="Bilgisayarda"
                  className={`px-2.5 py-1.5 ${device === "desktop" ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}>
                  <Monitor className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <button type="button" onClick={() => setDark((d) => !d)} aria-pressed={dark} title={dark ? "Açık temada gör" : "Koyu temada gör"}
                className="rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1.5 text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
                {dark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
              </button>
              <button type="button" onClick={openInTab} disabled={!hasText} title="Yeni sekmede aç"
                className="rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1.5 text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)] disabled:opacity-40">
                <ExternalLink className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>

          {subject.trim() ? (
            <p className="mb-2 truncate rounded-lg bg-[var(--pv-yuzey2)] px-3 py-1.5 text-[12px] text-[var(--pv-soluk)]">
              Konu: <span className="font-semibold text-[var(--pv-yazi)]">{subject}</span>
            </p>
          ) : null}

          {emptyBody(html) ? (
            <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--pv-cizgi)] px-6 py-10 text-center">
              <Mail className="h-8 w-8 text-[var(--pv-soluk)]" aria-hidden />
              <p className="mt-3 text-[13px] font-semibold text-[var(--pv-yazi)]">Önizleme burada görünecek</p>
              <p className="mt-1 text-[12px] text-[var(--pv-soluk)]">Soldan bir şablon seçin ya da metni kendiniz yazın.</p>
            </div>
          ) : (
            <div className="flex justify-center overflow-hidden rounded-xl border border-[var(--pv-cizgi)] bg-slate-200">
              <iframe
                title="E-posta önizlemesi"
                srcDoc={previewDoc}
                sandbox=""
                className="block h-[640px] max-h-[75vh] border-0 bg-white"
                style={{ width: device === "phone" ? 375 : "100%", maxWidth: "100%" }}
              />
            </div>
          )}
          <p className="mt-2 text-[11px] leading-snug text-[var(--pv-soluk)]">
            Üst bant ve alt bilgi (abonelikten çık, adres) gönderimde sistem tarafından eklenir; burada sadeleştirilmiş gösterilir.
          </p>
        </div>
      </aside>

      {confirming ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Gönderimi onayla">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[var(--pv-sari-c)] bg-slate-900 p-5 shadow-2xl">
            <h3 className="flex items-center gap-2 text-[16px] font-bold text-[var(--pv-yazi)]">
              <AlertTriangle className="h-5 w-5 text-[var(--pv-sari)]" aria-hidden /> Göndermeden önce son özet
            </h3>
            <dl className="mt-4 space-y-3 text-[13px]">
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">Konu</dt>
                <dd className="mt-0.5 break-words font-semibold text-[var(--pv-yazi)]">{subject}</dd>
              </div>
              <div>
                <dt className="text-[11px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">Kaç kişiye</dt>
                <dd className="mt-0.5 font-semibold text-[var(--pv-yazi)]">{audience?.recipients.toLocaleString("tr-TR")} kişi (yalnız izin verenler)</dd>
              </div>
            </dl>
            <ul className="mt-4 space-y-1.5 rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3.5 py-3 text-[12.5px] text-[var(--pv-sari)]">
              <li>Gönderim geri alınamaz.</li>
              <li>Aynı e-postayı tekrar göndermeniz, kişilere iki kez ulaşır.</li>
              <li>Metindeki resimler canlı sitede yayında olmalı; değilse e-postada boş kutu görünür.</li>
            </ul>
            <label className="mt-4 flex items-start gap-2.5 text-[13px] text-[var(--pv-yazi)]">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 accent-cyan-500" />
              Konuyu, metni ve kişi sayısını kontrol ettim.
            </label>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  setUnderstood(false);
                }}
                className="rounded-xl border border-[var(--pv-cizgi)] px-4 py-2.5 text-[13px] font-semibold text-[var(--pv-yazi)] hover:bg-white/5"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={!understood || busy}
                onClick={send}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--pv-dugme)] px-4 py-2.5 text-[13px] font-bold text-white disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                Evet, {audience?.recipients.toLocaleString("tr-TR")} kişiye gönder
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
