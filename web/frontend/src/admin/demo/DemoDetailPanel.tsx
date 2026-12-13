/** Var olan demo: durum ve süre işlemleri, kullanım, ayarlar, hesap işlemleri. */
import { useCallback, useEffect, useState } from "react";
import { demoAdminApi, type DemoAction, type DemoCredentials, type DemoDetail, type DemoMeta } from "../../api/demoAdmin";
import type { DemoPlanName } from "../../api/demo";
import { AdminField, AdminSection, AdminToggle, ConfirmModal, adminInputClass } from "../mosaic/adminPrimitives";
import { SlideOver } from "../mosaic/SlideOver";
import { DemoCredentialsCard } from "./DemoCredentialsCard";
import { adminDate, marketingText, localToIso, PLAN_LABELS, STATUS_BADGE, toolName } from "./demoAdminModel";
import { AiSection, EndSection, optionClass, PackageSection, PaymentSection, SecuritySection, selectClass, ToolsSection } from "./DemoSettingsSections";

type Tab = "summary" | "settings" | "account";
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "summary", label: "Durum ve kullanım" },
  { id: "settings", label: "Ayarlar" },
  { id: "account", label: "Hesap işlemleri" },
];

const button = "rounded-xl border border-[var(--pv-cizgi)] px-3.5 py-2 text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)] disabled:opacity-50";
const primary = "rounded-xl bg-[var(--pv-dugme)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--pv-dugme)] disabled:opacity-60";
const danger = "rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3.5 py-2 text-sm font-semibold text-red-100 hover:bg-[var(--pv-kirmizi-z)] disabled:opacity-50";

function Meter({ label, used, total }: { label: string; used: number; total: number | null }) {
  const ratio = total ? Math.min(100, Math.round((used / total) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-[var(--pv-yazi)]">{label}</span>
        <span className="font-semibold text-[var(--pv-yazi)]">{used} / {total ?? "sınırsız"}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--pv-yuzey2)]">
        <div className={`h-full rounded-full ${ratio >= 90 ? "bg-amber-400" : "bg-[var(--pv-dugme)]"}`} style={{ width: `${ratio}%` }} />
      </div>
    </div>
  );
}

function Counts({ title, items, empty }: { title: string; items: Array<{ tool: string; count: number }>; empty: string }) {
  return (
    <AdminSection title={title}>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--pv-soluk)]">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((i) => (
            <li key={i.tool} className="flex justify-between gap-3 text-sm">
              <span className="text-[var(--pv-yazi)]">{toolName(i.tool)}</span>
              <span className="font-semibold text-[var(--pv-yazi)]">{i.count}</span>
            </li>
          ))}
        </ul>
      )}
    </AdminSection>
  );
}

export function DemoDetailPanel({
  accessToken,
  meta,
  id,
  onClose,
  onChanged,
  onClone,
}: {
  accessToken: string;
  meta: DemoMeta;
  id: string;
  onClose: () => void;
  onChanged: () => void;
  onClone: (source: DemoDetail) => void;
}) {
  const [detail, setDetail] = useState<DemoDetail | null>(null);
  const [tab, setTab] = useState<Tab>("summary");
  const [draft, setDraft] = useState<DemoDetail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [extendDays, setExtendDays] = useState(7);
  const [endAt, setEndAt] = useState("");
  const [forceChange, setForceChange] = useState(false);
  const [sendMail, setSendMail] = useState(true);
  const [credentials, setCredentials] = useState<DemoCredentials | null>(null);
  const [convertPlan, setConvertPlan] = useState<DemoPlanName>("PRO");
  const [confirm, setConfirm] = useState<{ title: string; message: string; run: () => Promise<void>; danger?: boolean } | null>(null);

  const accept = useCallback((next: DemoDetail) => {
    setDetail(next);
    setDraft(next);
    setConvertPlan(next.plan === "FREE" ? "PRO" : next.plan);
  }, []);

  useEffect(() => {
    let alive = true;
    demoAdminApi
      .detail(accessToken, id)
      .then((d) => alive && accept(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Demo bilgisi alınamadı."));
    return () => {
      alive = false;
    };
  }, [accessToken, id, accept]);

  // Açıkken durum bilgisi kendiliğinden yenilenir (ör. "ilk giriş bekleniyor" → kullanıcı girince güncellenir).
  // Yalnız gösterilen bilgi güncellenir; yöneticinin yazdığı taslağa dokunulmaz.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      demoAdminApi.detail(accessToken, id).then(setDetail).catch(() => undefined);
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [accessToken, id]);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "İşlem yapılamadı.");
    } finally {
      setBusy(false);
    }
  }
  /** Sonucu olan işlemde önce "emin misiniz" penceresi açılır; yanlış tıklama işlem yaptırmaz. */
  const askThenAct = (title: string, message: string, input: DemoAction) =>
    setConfirm({ title, message, run: async () => accept(await demoAdminApi.action(accessToken, id, input)) });

  const editable = !!detail && detail.status !== "CONVERTED" && detail.status !== "DELETED";
  const finished = detail?.status === "EXPIRED" || detail?.status === "ENDED";
  const badge = detail ? STATUS_BADGE[detail.status] : null;

  return (
    <SlideOver open title={detail?.name || detail?.email || "Demo hesabı"} description={detail ? `${detail.email}${detail.company ? ` · ${detail.company}` : ""}` : undefined} onClose={onClose} widthClassName="max-w-3xl">
      {error ? <p role="alert" className="mb-3 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-red-100">{error}</p> : null}
      {!detail || !draft || !badge ? (
        <p className="text-sm text-[var(--pv-soluk)]">{error ? "" : "Yükleniyor…"}</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-3 py-1 text-xs font-bold ${badge.className}`}>{badge.label}</span>
            <span className="text-sm text-[var(--pv-yazi)]">{PLAN_LABELS[detail.plan]}</span>
            {detail.endingSoon ? <span className="rounded-full border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-1 text-xs font-bold text-[var(--pv-sari)]">Yakında bitiyor</span> : null}
          </div>

          {editable ? (
            <nav className="flex flex-wrap gap-1.5" aria-label="Demo bölümleri">
              {TABS.map((t) => (
                <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${tab === t.id ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)] text-[var(--pv-yazi)]" : "border-[var(--pv-cizgi)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"}`}>
                  {t.label}
                </button>
              ))}
            </nav>
          ) : (
            <p className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-3 text-sm text-[var(--pv-yazi)]">
              {detail.status === "CONVERTED"
                ? `Bu kullanıcı ${adminDate(detail.convertedAt)} tarihinde gerçek müşteri oldu (${detail.convertedPlan ? PLAN_LABELS[detail.convertedPlan] : "—"}). Yönetimi "Kullanıcılar" ekranından yapılır.`
                : "Bu demo hesabı silinmiş. Yasal olarak saklanan kayıtlar “demo” işaretiyle ayrı arşivdedir."}
            </p>
          )}

          {tab === "summary" || !editable ? (
            <>
              <AdminSection title="Tarihler">
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {(
                    [
                      ["Oluşturma", adminDate(detail.createdAt)],
                      ["Oluşturan", detail.createdByEmail],
                      ["Başlangıç", detail.startsAt ? adminDate(detail.startsAt) : detail.startMode === "FIRST_LOGIN" ? "İlk girişte" : "—"],
                      ["Bitiş", detail.endsAt ? adminDate(detail.endsAt) : detail.durationHours ? `Girişten sonra ${Math.round((detail.durationHours / 24) * 10) / 10} gün` : "—"],
                      ["İlk giriş", adminDate(detail.firstLoginAt)],
                      ["Son giriş", adminDate(detail.lastLoginAt)],
                      ["Açık oturum", String(detail.openSessions)],
                      ["Davet e-postası", detail.emailStatus === "SENT" ? `Gönderildi · ${adminDate(detail.emailSentAt)}` : detail.emailStatus === "FAILED" ? "Gönderilemedi" : "Gönderilmedi"],
                      ["Bitiş hatırlatması", detail.reminderSentAt ? `Gönderildi · ${adminDate(detail.reminderSentAt)}` : detail.config.reminder.enabled ? "Zamanı gelince gönderilecek" : "Kapalı"],
                      ...(detail.trialGrantedAt ? ([["Hediye yapay zekâ hakkı", `Tanımlandı · ${adminDate(detail.trialGrantedAt)}`]] as Array<[string, string]>) : []),
                      ...(detail.releasedAt ? ([["Ücretsiz hesaba döndü", adminDate(detail.releasedAt)]] as Array<[string, string]>) : []),
                    ] as Array<[string, string]>
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs text-[var(--pv-soluk)]">{k}</dt>
                      <dd className="break-words text-[var(--pv-yazi)]">{v}</dd>
                    </div>
                  ))}
                </dl>
                {detail.emailError ? <p className="text-xs text-[var(--pv-kirmizi)]">{detail.emailError}</p> : null}
              </AdminSection>

              <AdminSection title="Onaylar ve izinler">
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[var(--pv-soluk)]">Şartlar ve KVKK onayı</dt>
                    <dd className="text-[var(--pv-yazi)]">{detail.consentAcceptedAt ? adminDate(detail.consentAcceptedAt) : "Henüz verilmedi (ilk girişte istenir)"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--pv-soluk)]">Ticari ileti izni ve İYS</dt>
                    <dd className="text-[var(--pv-yazi)]">{marketingText(detail.marketing)}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs text-[var(--pv-soluk)]">Çerez seçimi (ilk giriş)</dt>
                    <dd className="break-words text-[var(--pv-yazi)]">{detail.cookieChoice ?? "—"}</dd>
                  </div>
                </dl>
                {detail.marketing.iys === "pending" ? (
                  <p className="rounded-lg border border-[var(--pv-sari-c)] bg-amber-500/[0.08] px-3 py-2 text-xs text-[var(--pv-sari)]">Bu kayıt İYS yükleme listesinde. Yönetim paneli → "Onay kayıtları" ekranından dosyayı indirip İYS'ye yükleyin.</p>
                ) : null}
              </AdminSection>

              {editable ? (
                <AdminSection title="Süre işlemleri" description={finished ? "Uzatırsanız demo hemen yeniden açılır; süre şu andan itibaren eklenir." : undefined}>
                  <div className="flex flex-wrap items-center gap-2">
                    {[1, 3, 7].map((d) => (
                      <button key={d} type="button" disabled={busy} className={button} onClick={() => askThenAct(`Süre ${d} gün uzatılsın mı?`, finished ? "Demo hemen yeniden açılır; süre şu andan itibaren eklenir." : "Bitiş tarihi ileri alınır.", { action: "extend", hours: d * 24 })}>+{d} gün</button>
                    ))}
                    <input type="number" min={1} max={365} aria-label="Eklenecek gün" className={`${adminInputClass} !w-24`} value={extendDays} onChange={(e) => setExtendDays(Number(e.target.value))} />
                    <button type="button" disabled={busy || extendDays < 1} className={button} onClick={() => askThenAct(`Süre ${Math.round(extendDays)} gün uzatılsın mı?`, finished ? "Demo hemen yeniden açılır; süre şu andan itibaren eklenir." : "Bitiş tarihi ileri alınır.", { action: "extend", hours: Math.round(extendDays) * 24 })}>Gün ekle</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="datetime-local" aria-label="Yeni bitiş tarihi" className={`${adminInputClass} !w-auto [color-scheme:dark]`} value={endAt} onChange={(e) => setEndAt(e.target.value)} />
                    <button type="button" disabled={busy || !endAt} className={button} onClick={() => askThenAct("Bitiş tarihi değiştirilsin mi?", `Yeni bitiş: ${adminDate(localToIso(endAt))}. Tarih yakınsa ya da geçmişteyse demo hemen kapanabilir.`, { action: "set-end", endsAt: localToIso(endAt)! })}>Bitiş tarihini değiştir</button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {detail.status === "SUSPENDED" ? (
                      <button type="button" disabled={busy} className={primary} onClick={() => askThenAct("Demo devam ettirilsin mi?", "Kullanıcı demo araçlarını yeniden kullanabilir; durdurulan süre kadar bitiş tarihi ileri alınır.", { action: "resume" })}>Devam ettir</button>
                    ) : !finished ? (
                      <button type="button" disabled={busy} className={button} onClick={() => askThenAct("Demo geçici olarak durdurulsun mu?", "Kullanıcı durdurulduğu sürece demo araçlarını kullanamaz. \u201cDevam ettir\u201d ile yeniden açabilirsiniz.", { action: "suspend" })}>Geçici olarak durdur</button>
                    ) : null}
                    {detail.status !== "ENDED" ? (
                      <button type="button" disabled={busy} className={danger} onClick={() => setConfirm({ title: "Demo şimdi bitirilsin mi?", message: "Demo hakları hemen kapanır ve hesap ücretsiz hesaba döner. İsterseniz sonra süreyi uzatıp demoyu yeniden açabilirsiniz.", danger: true, run: async () => accept(await demoAdminApi.action(accessToken, id, { action: "end" })) })}>
                        Demoyu şimdi bitir
                      </button>
                    ) : null}
                  </div>
                </AdminSection>
              ) : null}

              <AdminSection title="Kayıt dökümü (JSON)" description="Bu demonun süre, durum, sınırlar, kullanım ve işlem geçmişini dosya olarak indirir. Şifre içermez; listeden kaldırılmış ya da silinmiş kayıtlar için de çalışır.">
                <button type="button" className={button} disabled={busy} onClick={() => void run(() => demoAdminApi.downloadRecord(accessToken, id))}>JSON olarak indir</button>
              </AdminSection>

              <AdminSection title="Kullanım">
                <Meter label="İşlem" used={detail.usage.ops} total={detail.usage.opsTotal} />
                {detail.config.ai.enabled ? <Meter label="Yapay zekâ hakkı" used={detail.usage.ai} total={detail.config.ai.totalCredits} /> : null}
                {detail.config.ai.contractDeep ? <Meter label="Detaylı denetim kredisi" used={detail.deepUsed} total={detail.config.ai.deepCredits} /> : null}
                <p className="text-xs text-[var(--pv-soluk)]">Yalnız sunucuda işlenen araçlar sayılır; cihazda çalışan araçlar bu sayılara girmez.</p>
              </AdminSection>
              <div className="grid gap-4 sm:grid-cols-2">
                <Counts title="Kullandığı araçlar" items={[...detail.toolUsage, ...detail.aiToolUsage]} empty="Henüz sunucu işlemi yok." />
                <Counts title="Kapalıyken denediği araçlar" items={detail.blockedAttempts} empty="Engellenen deneme yok." />
              </div>
              {detail.note ? (
                <AdminSection title="Özel notunuz">
                  <p className="whitespace-pre-wrap text-sm text-[var(--pv-yazi)]">{detail.note}</p>
                </AdminSection>
              ) : null}
            </>
          ) : null}

          {editable && tab === "settings" ? (
            <>
              <PackageSection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} onPlanChange={(plan, config) => setDraft({ ...draft, plan, config })} />
              <ToolsSection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} />
              <AiSection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} />
              <PaymentSection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} />
              <SecuritySection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} />
              <EndSection meta={meta} plan={draft.plan} config={draft.config} onChange={(config) => setDraft({ ...draft, config })} />
              <div className="sticky -bottom-5 -mx-5 flex justify-end gap-2 border-t border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-5 py-3">
                <button type="button" className={button} disabled={busy} onClick={() => setDraft(detail)}>Değişiklikleri geri al</button>
                <button type="button" className={primary} disabled={busy} onClick={() => setConfirm({ title: "Ayarlar kaydedilsin mi?", message: "Yeni paket ve sınırlar kullanıcıda hemen geçerli olur; ekranı en geç 1 dakika içinde yenilenir.", run: async () => accept(await demoAdminApi.update(accessToken, id, { plan: draft.plan, config: draft.config })) })}>
                  Ayarları kaydet
                </button>
              </div>
              <p className="text-xs text-[var(--pv-soluk)]">Kaydettiğiniz ayarlar sunucuda hemen geçerli olur; kullanıcının ekranı en geç 1 dakika içinde yenilenir.</p>
            </>
          ) : null}

          {editable && tab === "account" ? (
            <>
              <AdminSection title="Kişi bilgileri">
                <div className="grid gap-4 sm:grid-cols-2">
                  <AdminField label="Ad" htmlFor="demo-edit-first" description="Hesap sahibinin adı; yalnız listede ve e-postada görünür."><input id="demo-edit-first" className={adminInputClass} value={draft.firstName} onChange={(e) => setDraft({ ...draft, firstName: e.target.value })} /></AdminField>
                  <AdminField label="Soyad" htmlFor="demo-edit-last" description="Hesap sahibinin soyadı."><input id="demo-edit-last" className={adminInputClass} value={draft.lastName} onChange={(e) => setDraft({ ...draft, lastName: e.target.value })} /></AdminField>
                </div>
                <AdminField label="Şirket / kurum" htmlFor="demo-edit-company" description="Yalnız size görünen kurum adı."><input id="demo-edit-company" className={adminInputClass} value={draft.company ?? ""} onChange={(e) => setDraft({ ...draft, company: e.target.value })} /></AdminField>
                <AdminField label="Özel not" htmlFor="demo-edit-note" description="Müşteri görmez; kendi hatırlatmanız."><textarea id="demo-edit-note" rows={3} className={adminInputClass} value={draft.note ?? ""} onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></AdminField>
                <button type="button" className={primary} disabled={busy || !draft.firstName.trim()} onClick={() => void run(async () => accept(await demoAdminApi.update(accessToken, id, { firstName: draft.firstName, lastName: draft.lastName, company: draft.company ?? "", note: draft.note ?? "" })))}>Bilgileri kaydet</button>
              </AdminSection>

              <AdminSection title="Yeni şifre ve daveti yeniden gönderme" description="Şifreler saklanmadığı için davet yeniden gönderilirken YENİ şifre üretilir; eskisi geçersiz olur ve açık oturumlar kapanır.">
                <AdminToggle id="demo-reset-force" label="Girişte şifresini değiştirsin" checked={forceChange} onChange={setForceChange} />
                <AdminToggle id="demo-reset-mail" label="Yeni bilgiler e-postayla gönderilsin" checked={sendMail} onChange={setSendMail} />
                <button type="button" className={button} disabled={busy} onClick={() => setConfirm({ title: "Yeni şifre üretilsin mi?", message: "Eski şifre hemen geçersiz olur ve kullanıcının açık oturumları kapanır.", run: async () => { setCredentials(await demoAdminApi.resetPassword(accessToken, id, { password: null, forcePasswordChange: forceChange, sendEmail: sendMail })); accept(await demoAdminApi.detail(accessToken, id)); } })}>
                  Yeni şifre üret
                </button>
                {credentials ? <DemoCredentialsCard result={credentials} /> : null}
              </AdminSection>

              <AdminSection title="Benzer demo aç" description="Aynı paket ve ayarlarla yeni bir kişi için form açılır.">
                <button type="button" className={button} onClick={() => onClone(detail)}>Ayarları kopyala</button>
              </AdminSection>

              <AdminSection title="Gerçek müşteriye çevir" description="Ödemeyi site dışında aldıysanız kullanın. Demo kuralları kalkar ve paket süresiz tanımlanır; ödeme kaydı oluşmaz.">
                <div className="flex flex-wrap gap-2">
                  <select aria-label="Tanımlanacak paket" className={`${selectClass} !w-auto`} value={convertPlan} onChange={(e) => setConvertPlan(e.target.value as DemoPlanName)}>
                    {meta.plans.map((p) => <option key={p} value={p} className={optionClass}>{PLAN_LABELS[p]}</option>)}
                  </select>
                  <button type="button" className={button} disabled={busy} onClick={() => setConfirm({ title: "Gerçek müşteriye çevrilsin mi?", message: `${detail.email} hesabına ${PLAN_LABELS[convertPlan]} paketi süresiz tanımlanacak ve demo geri alınamaz şekilde bitecek.`, run: async () => accept(await demoAdminApi.convert(accessToken, id, convertPlan)) })}>
                    Müşteriye çevir
                  </button>
                </div>
              </AdminSection>

              <AdminSection title="Demo hesabını sil" variant="danger" description="Hesap ve verileri silinir. Yasal olarak saklanması gereken kayıtlar “demo” işaretiyle ayrı arşivde tutulur. Geri alınamaz.">
                <button type="button" className={danger} disabled={busy} onClick={() => setConfirm({ title: "Demo hesabı silinsin mi?", message: detail.releasedAt ? `${detail.email} artık ücretsiz bir kullanıcı hesabı ve kişi onu kullanıyor olabilir. Hesap kalıcı olarak silinecek.` : `${detail.email} hesabı kalıcı olarak silinecek.`, danger: true, run: async () => { await demoAdminApi.remove(accessToken, id); onClose(); } })}>
                  Hesabı sil
                </button>
              </AdminSection>
            </>
          ) : null}
        </div>
      )}
      <ConfirmModal
        open={confirm !== null}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        variant={confirm?.danger ? "danger" : "default"}
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          const pending = confirm;
          if (!pending) return;
          await run(pending.run);
          setConfirm(null);
        }}
      />
    </SlideOver>
  );
}
