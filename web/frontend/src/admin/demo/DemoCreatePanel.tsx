/** Yeni demo hesabı: bölümlere ayrılmış form, e-posta önizlemesi ve oluşturma sonucu. */
import { useState } from "react";
import { Eye, X } from "lucide-react";
import { demoAdminApi, type DemoCredentials, type DemoMeta, type DemoStartMode } from "../../api/demoAdmin";
import { AdminField, AdminSection, AdminToggle, adminInputClass } from "../mosaic/adminPrimitives";
import { SlideOver } from "../mosaic/SlideOver";
import { DemoCredentialsCard } from "./DemoCredentialsCard";
import { DEMO_PRESETS, firstFormProblem, PLAN_LABELS, toDraftInput, type DemoForm, type SectionId } from "./demoAdminModel";
import { AiSection, EndSection, optionClass, PackageSection, PaymentSection, SecuritySection, selectClass, ToolsSection } from "./DemoSettingsSections";

const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: "person", label: "1. Kişi" },
  { id: "time", label: "2. Süre" },
  { id: "package", label: "3. Paket" },
  { id: "tools", label: "4. Araçlar" },
  { id: "ai", label: "5. Yapay zekâ" },
  { id: "payment", label: "6. Ödeme" },
  { id: "security", label: "7. Güvenlik" },
];

const START_MODES: Array<{ value: DemoStartMode; title: string; hint: string }> = [
  { value: "FIRST_LOGIN", title: "İlk girişte başlasın", hint: "Süre, kullanıcı ilk kez giriş yapınca işlemeye başlar." },
  { value: "NOW", title: "Hemen başlasın", hint: "Süre şu andan itibaren işler." },
  { value: "SCHEDULED", title: "Seçtiğim tarihte başlasın", hint: "O tarihe kadar araçlar kapalı kalır." },
];

function PersonSection({ form, set }: { form: DemoForm; set: (patch: Partial<DemoForm>) => void }) {
  return (
    <AdminSection title="Kişi ve giriş bilgileri" description="Demo yalnız sitede hesabı olmayan bir e-posta adresine açılır. E-posta onayı istenmez.">
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Ad" htmlFor="demo-first" description="Hesap sahibinin adı; demo e-postasında ve listede görünür.">
          <input id="demo-first" className={adminInputClass} value={form.firstName} onChange={(e) => set({ firstName: e.target.value })} />
        </AdminField>
        <AdminField label="Soyad" htmlFor="demo-last" description="Hesap sahibinin soyadı; listede aramak için kullanılır.">
          <input id="demo-last" className={adminInputClass} value={form.lastName} onChange={(e) => set({ lastName: e.target.value })} />
        </AdminField>
      </div>
      <AdminField label="E-posta" htmlFor="demo-email" description="Demo hesabının giriş adresi ve davet e-postasının gideceği yer. Daha önce kayıtlı bir adres olamaz.">
        <input id="demo-email" type="email" autoComplete="off" className={adminInputClass} value={form.email} onChange={(e) => set({ email: e.target.value })} />
      </AdminField>
      <AdminField label="Şirket / kurum (isteğe bağlı)" htmlFor="demo-company" description="Yalnız listede görünür; müşteriyi ayırt etmenize yarar.">
        <input id="demo-company" className={adminInputClass} value={form.company} onChange={(e) => set({ company: e.target.value })} />
      </AdminField>
      <AdminField label="Özel not (yalnız siz görürsünüz)" htmlFor="demo-note" description="Müşteri bu notu hiçbir yerde görmez; kendi hatırlatmanız içindir.">
        <textarea id="demo-note" rows={2} className={adminInputClass} value={form.note} onChange={(e) => set({ note: e.target.value })} />
      </AdminField>
      <AdminField label="Şifre" htmlFor="demo-password-mode" description="Şifrenin nasıl verileceğini seçer; seçtiğiniz yola göre müşteri e-postayla giriş bilgisi alır.">
        <select id="demo-password-mode" className={selectClass} value={form.passwordMode} onChange={(e) => set({ passwordMode: e.target.value as DemoForm["passwordMode"] })}>
          <option value="auto" className={optionClass}>Güçlü şifre otomatik üretilsin</option>
          <option value="manual" className={optionClass}>Şifreyi ben yazacağım</option>
        </select>
        {form.passwordMode === "manual" ? (
          <>
            <input className={`${adminInputClass} mt-2 font-mono`} autoComplete="off" aria-label="Şifre" value={form.password} onChange={(e) => set({ password: e.target.value })} />
            <p className="mt-1 text-xs text-[var(--pv-soluk)]">En az 10 karakter; büyük harf, küçük harf, rakam ve işaret.</p>
          </>
        ) : null}
      </AdminField>
      <AdminField label="E-posta dili" htmlFor="demo-email-language" description="Müşteriye giden demo e-postasının dili.">
        <select id="demo-email-language" className={selectClass} value={form.emailLanguage} onChange={(e) => set({ emailLanguage: e.target.value as DemoForm["emailLanguage"] })}>
          <option value="tr" className={optionClass}>Türkçe</option>
          <option value="en" className={optionClass}>English</option>
        </select>
        <p className="mt-1 text-xs text-[var(--pv-soluk)]">Davet, hatırlatma e-postaları ve kullanıcının uygulama dili bu dilde olur.</p>
      </AdminField>
      <AdminToggle id="demo-force-password" label="İlk girişte şifresini değiştirsin" checked={form.forcePasswordChange} onChange={(forcePasswordChange) => set({ forcePasswordChange })} />
      <AdminToggle id="demo-send-email" label="Davet e-postası gönderilsin" description="Giriş bilgileri ve adım adım kullanım anlatımı gider." checked={form.sendEmail} onChange={(sendEmail) => set({ sendEmail })} />
    </AdminSection>
  );
}

function TimeSection({ form, set }: { form: DemoForm; set: (patch: Partial<DemoForm>) => void }) {
  const dateInput = `${adminInputClass} [color-scheme:dark]`;
  const byDate = form.startMode !== "FIRST_LOGIN" && form.endMode === "date";
  return (
    <AdminSection title="Süre" description="Sürenin ne zaman işlemeye başlayacağını siz seçersiniz.">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium text-[var(--pv-yazi)]">Başlangıç</legend>
        {START_MODES.map((m) => (
          <label key={m.value} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${form.startMode === m.value ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)]" : "border-[var(--pv-cizgi)] hover:bg-[var(--pv-yuzey2)]"}`}>
            <input type="radio" name="demo-start" className="mt-0.5 h-4 w-4 accent-cyan-500" checked={form.startMode === m.value} onChange={() => set({ startMode: m.value })} />
            <span>
              <span className="block text-sm font-semibold text-[var(--pv-yazi)]">{m.title}</span>
              <span className="block text-xs text-[var(--pv-soluk)]">{m.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {form.startMode === "SCHEDULED" ? (
        <AdminField label="Başlangıç tarihi" htmlFor="demo-starts" description="Demo bu tarihte başlar; o zamana kadar müşteri araçları kullanamaz.">
          <input id="demo-starts" type="datetime-local" className={dateInput} value={form.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
        </AdminField>
      ) : null}
      {form.startMode !== "FIRST_LOGIN" ? (
        <AdminField label="Bitiş nasıl belirlensin?" htmlFor="demo-end-mode" description="Demonun bitişini sabit bir tarih ya da başlangıçtan itibaren bir süre olarak verirsiniz.">
          <select id="demo-end-mode" className={selectClass} value={form.endMode} onChange={(e) => set({ endMode: e.target.value as DemoForm["endMode"] })}>
            <option value="duration" className={optionClass}>Süre yazacağım</option>
            <option value="date" className={optionClass}>Kesin bitiş tarihi seçeceğim</option>
          </select>
        </AdminField>
      ) : null}
      {byDate ? (
        <AdminField label="Bitiş tarihi" htmlFor="demo-ends" description="Bu tarihten sonra demo biter ve hesap sıradan ücretsiz hesaba döner.">
          <input id="demo-ends" type="datetime-local" className={dateInput} value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
        </AdminField>
      ) : (
        <AdminField label="Süre" htmlFor="demo-duration" description="Başlangıçtan itibaren kaç gün sürecek; süre dolunca demo biter.">
          <div className="flex gap-2">
            <input id="demo-duration" type="number" min={1} className={`${adminInputClass} max-w-[8rem]`} value={form.duration} onChange={(e) => set({ duration: Number(e.target.value) })} />
            <select className={`${selectClass} max-w-[8rem]`} aria-label="Süre birimi" value={form.unit} onChange={(e) => set({ unit: e.target.value as DemoForm["unit"] })}>
              <option value="day" className={optionClass}>gün</option>
              <option value="hour" className={optionClass}>saat</option>
            </select>
          </div>
        </AdminField>
      )}
      {form.startMode === "FIRST_LOGIN" ? (
        <AdminField label="Son ilk giriş tarihi (isteğe bağlı)" description="Bu tarihe kadar hiç giriş yapılmazsa demo kendiliğinden kapanır." htmlFor="demo-deadline">
          <input id="demo-deadline" type="datetime-local" className={dateInput} value={form.firstLoginDeadline} onChange={(e) => set({ firstLoginDeadline: e.target.value })} />
        </AdminField>
      ) : null}
    </AdminSection>
  );
}

export function DemoCreatePanel({
  accessToken,
  meta,
  initialForm,
  onClose,
  onCreated,
}: {
  accessToken: string;
  meta: DemoMeta;
  initialForm: DemoForm;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState<DemoForm>(initialForm);
  const [section, setSection] = useState<SectionId>("person");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [result, setResult] = useState<DemoCredentials | null>(null);
  const set = (patch: Partial<DemoForm>) => {
    setError("");
    setForm((f) => ({ ...f, ...patch }));
  };

  async function create() {
    const problem = firstFormProblem(form);
    if (problem) {
      setSection(problem.section);
      setError(problem.message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const created = await demoAdminApi.create(accessToken, {
        ...toDraftInput(form),
        company: form.company.trim(),
        note: form.note.trim(),
        sendEmail: form.sendEmail,
      });
      setResult(created);
      onCreated();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hesap oluşturulamadı.");
    } finally {
      setBusy(false);
    }
  }

  async function showPreview() {
    setError("");
    try {
      setPreview(await demoAdminApi.previewEmail(accessToken, toDraftInput(form)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Önizleme alınamadı.");
    }
  }

  const index = SECTIONS.findIndex((s) => s.id === section);
  const shared = { meta, plan: form.plan, config: form.config, onChange: (config: DemoForm["config"]) => set({ config }) };
  const draft = toDraftInput(form);
  const durationText =
    draft.durationHours === null || draft.durationHours === undefined
      ? "kesin bitiş tarihli"
      : draft.durationHours % 24 === 0
        ? `${draft.durationHours / 24} gün`
        : `${draft.durationHours} saat`;
  const secondary = "rounded-xl border border-[var(--pv-cizgi)] px-3.5 py-2 text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]";

  return (
    <SlideOver open title={result ? "Demo hesabı hazır" : "Yeni demo hesabı"} description={result ? result.email : "Bölümleri sırayla ya da istediğiniz sırada doldurabilirsiniz."} onClose={onClose} widthClassName="max-w-3xl">
      {result ? (
        <div className="space-y-4">
          <DemoCredentialsCard result={result} />
          <button type="button" onClick={onClose} className="rounded-xl bg-[var(--pv-dugme)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--pv-dugme)]">Listeye dön</button>
        </div>
      ) : (
        <div className="flex min-h-full flex-col gap-4">
          <div className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
            <p className="text-xs font-semibold text-[var(--pv-yazi)]">Hazır şablonlar (bütün ayarları doldurur)</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DEMO_PRESETS.map((p) => (
                <button key={p.key} type="button" title={p.hint} onClick={() => setForm((f) => p.apply(meta, f))} className="rounded-lg border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-ana)] hover:bg-[var(--pv-ana-z)]">
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <nav className="flex flex-wrap gap-1.5" aria-label="Form bölümleri">
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" aria-current={section === s.id ? "step" : undefined} onClick={() => setSection(s.id)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${section === s.id ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)] text-[var(--pv-yazi)]" : "border-[var(--pv-cizgi)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"}`}>
                {s.label}
              </button>
            ))}
          </nav>

          {section === "person" ? <PersonSection form={form} set={set} /> : null}
          {section === "time" ? (
            <>
              <TimeSection form={form} set={set} />
              <EndSection {...shared} />
            </>
          ) : null}
          {section === "package" ? <PackageSection {...shared} onPlanChange={(plan, config) => set({ plan, config })} /> : null}
          {section === "tools" ? <ToolsSection {...shared} /> : null}
          {section === "ai" ? <AiSection {...shared} /> : null}
          {section === "payment" ? <PaymentSection {...shared} /> : null}
          {section === "security" ? <SecuritySection {...shared} /> : null}

          <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 mt-auto border-t border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-5 py-3">
            {error ? <p role="alert" className="mb-2 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-red-100">{error}</p> : null}
            <p className="mb-2 text-xs text-[var(--pv-soluk)]">
              {PLAN_LABELS[form.plan]} · {durationText} · işlem {form.config.ops.total ?? "sınırsız"} · yapay zekâ {form.config.ai.enabled ? form.config.ai.totalCredits : "kapalı"} · ödeme {form.config.payments.enabled ? "açık" : "kapalı"}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className={`${secondary} inline-flex items-center gap-1.5`} onClick={() => void showPreview()}>
                <Eye className="h-4 w-4" aria-hidden /> E-postayı önizle
              </button>
              <div className="flex gap-2">
                {index < SECTIONS.length - 1 ? (
                  <button type="button" className={secondary} onClick={() => setSection(SECTIONS[index + 1]!.id)}>Sonraki bölüm</button>
                ) : null}
                <button type="button" disabled={busy} onClick={() => void create()} className="rounded-xl bg-[var(--pv-dugme)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--pv-dugme)] disabled:opacity-60">
                  {busy ? "Oluşturuluyor…" : "Demo hesabı oluştur"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {preview ? (
        <div className="fixed inset-0 z-[300] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="E-posta önizlemesi">
          <button type="button" className="absolute inset-0 bg-[var(--pv-yuzey)]" aria-label="Önizlemeyi kapat" onClick={() => setPreview(null)} />
          <div className="relative flex h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--pv-cizgi)] px-4 py-3">
              <p className="min-w-0 text-sm text-[var(--pv-yazi)]">Konu: <b className="text-[var(--pv-yazi)]">{preview.subject}</b></p>
              <button type="button" onClick={() => setPreview(null)} aria-label="Kapat" className="rounded-lg p-1.5 text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"><X className="h-5 w-5" /></button>
            </div>
            <iframe title="Davet e-postası" sandbox="" srcDoc={preview.html} className="w-full flex-1 bg-white" />
          </div>
        </div>
      ) : null}
    </SlideOver>
  );
}
