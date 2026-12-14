/** Demo ayar bölümleri — hem "yeni demo" formunda hem de mevcut demonun ayarlarında kullanılır. */
import { useMemo, useState } from "react";
import type { DemoConfig, DemoMeta } from "../../api/demoAdmin";
import type { DemoPlanName } from "../../api/demo";
import { AdminField, AdminSection, AdminToggle, adminInputClass } from "../mosaic/adminPrimitives";
import {
  buildToolRows,
  CATEGORY_LABELS,
  configForPlan,
  isRowOpen,
  PLAN_LABELS,
  setRowsOpen,
  type ToolRow,
} from "./demoAdminModel";

export const selectClass = `${adminInputClass} [color-scheme:dark]`;
export const optionClass = "bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]";

type Props = {
  meta: DemoMeta;
  plan: DemoPlanName;
  config: DemoConfig;
  onChange: (config: DemoConfig) => void;
};

const toInt = (value: string, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(value) || min)));

/** Boş bırakılınca "sınır yok" (null) sayılan sayı alanı. */
function LimitInput({ id, value, onChange, placeholder }: { id: string; value: number | null; onChange: (v: number | null) => void; placeholder: string }) {
  return (
    <input
      id={id}
      type="number"
      min={1}
      className={adminInputClass}
      value={value ?? ""}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value === "" ? null : toInt(e.target.value, 1, 1_000_000))}
    />
  );
}

export function PackageSection({
  meta,
  plan,
  config,
  onChange,
  onPlanChange,
}: Props & { onPlanChange: (plan: DemoPlanName, config: DemoConfig) => void }) {
  return (
    <AdminSection title="Paket ve sınırlar" description="Paket seçince alttaki sınırlar ve araçlar o paketin değerleriyle dolar; sonra istediğinizi değiştirebilirsiniz.">
      <AdminField label="Temel paket" htmlFor="demo-plan" description="Demo hesabının hangi paketin sınırlarıyla çalışacağını belirler; araç ve hak ayarları bunun üstüne uygulanır.">
        <select
          id="demo-plan"
          className={selectClass}
          value={plan}
          onChange={(e) => {
            const next = e.target.value as DemoPlanName;
            const base = configForPlan(meta, next);
            // Ödeme ve güvenlik seçimleri paketten bağımsızdır: korunur.
            onPlanChange(next, { ...base, payments: config.payments, security: config.security });
          }}
        >
          {meta.plans.map((p) => (
            <option key={p} value={p} className={optionClass}>
              {PLAN_LABELS[p]}
            </option>
          ))}
        </select>
      </AdminField>
      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Toplam işlem hakkı" description="Demo boyunca. Boş = sınırsız." htmlFor="demo-ops-total">
          <LimitInput id="demo-ops-total" placeholder="Sınırsız" value={config.ops.total} onChange={(total) => onChange({ ...config, ops: { ...config.ops, total } })} />
        </AdminField>
        <AdminField label="Günlük işlem sınırı" description="Boş = sınır yok." htmlFor="demo-ops-daily">
          <LimitInput id="demo-ops-daily" placeholder="Sınır yok" value={config.ops.daily} onChange={(daily) => onChange({ ...config, ops: { ...config.ops, daily } })} />
        </AdminField>
        <AdminField label="Dosya boyutu sınırı (MB)" htmlFor="demo-size" description="Demo kullanıcısının yükleyebileceği en büyük dosya. Düşürürseniz büyük dosyalar reddedilir.">
          <input id="demo-size" type="number" min={1} max={2000} className={adminInputClass} value={config.fileSizeLimitMB} onChange={(e) => onChange({ ...config, fileSizeLimitMB: toInt(e.target.value, 1, 2000) })} />
        </AdminField>
        <AdminField label="Tek seferde dosya sayısı" description="0 = toplu işlem kapalı." htmlFor="demo-batch">
          <input id="demo-batch" type="number" min={0} max={50} className={adminInputClass} value={config.batchLimit} onChange={(e) => onChange({ ...config, batchLimit: toInt(e.target.value, 0, 50) })} />
        </AdminField>
      </div>
    </AdminSection>
  );
}

type ToolFilter = "all" | "open" | "closed";

export function ToolsSection({ meta, config, onChange }: Props) {
  const rows = useMemo(() => buildToolRows(meta), [meta]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ToolFilter>("all");
  const needle = search.trim().toLocaleLowerCase("tr");
  const visible = rows.filter(
    (r) =>
      (!needle || r.label.toLocaleLowerCase("tr").includes(needle)) &&
      (filter === "all" || (filter === "open") === isRowOpen(config, r)),
  );
  const usable = rows.filter((r) => !r.closed);
  const openCount = usable.filter((r) => isRowOpen(config, r)).length;
  const byCategory = new Map<ToolRow["cat"], ToolRow[]>();
  for (const r of visible) byCategory.set(r.cat, [...(byCategory.get(r.cat) ?? []), r]);
  const setAll = (list: ToolRow[], open: boolean) => onChange(setRowsOpen(config, list.filter((r) => !r.closed), open));

  const setToolLimit = (id: string, value: string) => {
    const perToolLimits = { ...config.tools.perToolLimits };
    if (value === "") delete perToolLimits[id];
    else perToolLimits[id] = toInt(value, 1, 100000);
    onChange({ ...config, tools: { ...config.tools, perToolLimits } });
  };

  const small = "rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]";

  return (
    <AdminSection title="Araçlar" description={`${openCount} / ${usable.length} araç açık. Herkese kapalı araçlar demoda da açılmaz.`}>
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${adminInputClass} sm:max-w-xs`} placeholder="Araç ara…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Araç ara" />
        <select className={`${selectClass} sm:max-w-[11rem]`} value={filter} onChange={(e) => setFilter(e.target.value as ToolFilter)} aria-label="Araç süzgeci">
          <option value="all" className={optionClass}>Hepsi</option>
          <option value="open" className={optionClass}>Yalnız açıklar</option>
          <option value="closed" className={optionClass}>Yalnız kapalılar</option>
        </select>
        <button type="button" className={small} onClick={() => setAll(visible, true)}>Görünenleri aç</button>
        <button type="button" className={small} onClick={() => setAll(visible, false)}>Görünenleri kapat</button>
      </div>

      {[...byCategory.entries()].map(([cat, list]) => (
        <div key={cat} className="overflow-hidden rounded-xl border border-[var(--pv-cizgi)]">
          <div className="flex items-center justify-between gap-2 bg-[var(--pv-yuzey2)] px-3 py-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--pv-yazi)]">{CATEGORY_LABELS[cat]}</p>
            <div className="flex gap-1.5">
              <button type="button" className={small} onClick={() => setAll(list, true)}>Tümünü aç</button>
              <button type="button" className={small} onClick={() => setAll(list, false)}>Tümünü kapat</button>
            </div>
          </div>
          <ul className="divide-y divide-slate-800">
            {list.map((row) => {
              const open = !row.closed && isRowOpen(config, row);
              return (
                <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                  <label className={`flex min-w-0 flex-1 items-center gap-2.5 ${row.closed ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                    <input type="checkbox" className="h-4 w-4 shrink-0 accent-cyan-500" checked={open} disabled={row.closed} onChange={(e) => onChange(setRowsOpen(config, [row], e.target.checked))} />
                    <span className="min-w-0 text-sm text-[var(--pv-yazi)]">{row.label}</span>
                  </label>
                  {row.closed ? (
                    <span className="rounded-full border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pv-sari)]">Herkese kapalı</span>
                  ) : !row.server ? (
                    <span className="text-[11px] text-[var(--pv-soluk)]" title="Bu araç kullanıcının tarayıcısında çalışır; dosya sunucuya gitmediği için kilit yalnız ekrandadır ve işlem sayılmaz.">Cihazda çalışır</span>
                  ) : open && row.ids.length === 1 && row.ids[0] !== "pdf-duzenle" ? (
                    <input
                      type="number"
                      min={1}
                      className="w-28 rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1 text-xs text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)]"
                      placeholder="Sınır yok"
                      aria-label={`${row.label} için işlem sınırı`}
                      value={config.tools.perToolLimits[row.ids[0]!] ?? ""}
                      onChange={(e) => setToolLimit(row.ids[0]!, e.target.value)}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {visible.length === 0 ? <p className="text-sm text-[var(--pv-soluk)]">Aramaya uyan araç yok.</p> : null}

      <p className="rounded-xl border border-[var(--pv-sari-c)] bg-amber-500/[0.08] px-3 py-2 text-xs leading-relaxed text-[var(--pv-sari)]">
        "Cihazda çalışır" yazan araçlar kullanıcının tarayıcısında işlem yapar: kilit yalnız ekrandadır ve bu işlemler işlem hakkından düşmez.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <AdminField label="Kapalı araçlar menüde" htmlFor="demo-locked-display" description="Kapalı araçların menüde kilitli mi görüneceğini yoksa tamamen gizlenip gizlenmeyeceğini seçer.">
          <select id="demo-locked-display" className={selectClass} value={config.tools.lockedDisplay} onChange={(e) => onChange({ ...config, tools: { ...config.tools, lockedDisplay: e.target.value as "locked" | "hidden" } })}>
            <option value="locked" className={optionClass}>Kilitli görünsün</option>
            <option value="hidden" className={optionClass}>Gizlensin</option>
          </select>
        </AdminField>
        <AdminField label="Kilitli araç mesajı (isteğe bağlı)" htmlFor="demo-locked-message" description="Demo kullanıcı kapalı bir araca tıklayınca görünen yazı; boşsa genel bir kilit mesajı çıkar.">
          <input id="demo-locked-message" maxLength={200} className={adminInputClass} placeholder="Örn. Bu araç İşletme paketinde açılır." value={config.tools.lockedMessage} onChange={(e) => onChange({ ...config, tools: { ...config.tools, lockedMessage: e.target.value } })} />
        </AdminField>
      </div>
    </AdminSection>
  );
}

export function AiSection({ meta, config, onChange }: Props) {
  const ai = config.ai;
  const set = (patch: Partial<DemoConfig["ai"]>) => onChange({ ...config, ai: { ...ai, ...patch } });
  const toggleTool = (id: string, on: boolean) =>
    set({
      tools: on ? [...ai.tools, id] : ai.tools.filter((t) => t !== id),
      // Sözleşme Denetçisi seçilip iki türü de kapalı kalırsa araç açılmazdı: hızlı tarama açık gelir.
      ...(on && id === "sozlesme-denetci" && !ai.contractDeep ? { contractQuick: true } : {}),
    });
  const setLimit = (id: string, value: string) => {
    const perToolLimits = { ...ai.perToolLimits };
    if (value === "") delete perToolLimits[id];
    else perToolLimits[id] = toInt(value, 1, 100000);
    set({ perToolLimits });
  };
  const contract = ai.tools.includes("sozlesme-denetci");

  return (
    <AdminSection title="Yapay zekâ" description="Her yapay zekâ kullanımı size maliyet yazar; hakları buradan sınırlarsınız. Haklar ay başında yenilenmez.">
      <p className="rounded-xl border border-[var(--pv-ana)] bg-sky-500/[0.08] px-3 py-2 text-xs leading-relaxed text-[var(--pv-ana)]">
        Bu demoda yapay zekâyı yalnız buradaki ayar belirler: sitede herkese kapalı olsa bile burada açtığınız araç bu kullanıcıda çalışır, burada kapattığınız araç sitede açık olsa bile çalışmaz.
        {meta.aiDisabledSitewide ? " Şu an yapay zekâ site genelinde kapalı." : ""}
      </p>
      {!meta.aiConfigured ? (
        <p className="rounded-xl border border-[var(--pv-sari-c)] bg-amber-500/[0.08] px-3 py-2 text-xs text-[var(--pv-sari)]">Sunucuda yapay zekâ anahtarı tanımlı değil: bu ortamda hiçbir yapay zekâ aracı çalışmaz.</p>
      ) : null}
      <AdminToggle id="demo-ai-enabled" label="Yapay zekâ araçları kullanılabilsin" checked={ai.enabled} onChange={(enabled) => set({ enabled })} />
      {ai.enabled ? (
        <>
          <AdminField label="Toplam yapay zekâ hakkı" description="Demo boyunca tüm yapay zekâ araçlarının ortak hakkı." htmlFor="demo-ai-total">
            <input id="demo-ai-total" type="number" min={0} className={`${adminInputClass} sm:max-w-[12rem]`} value={ai.totalCredits} onChange={(e) => set({ totalCredits: toInt(e.target.value, 0, 100000) })} />
          </AdminField>
          <ul className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-[var(--pv-cizgi)]">
            {meta.aiTools.map((tool) => {
              const on = ai.tools.includes(tool.id);
              return (
                <li key={tool.id} className="flex items-center gap-3 px-3 py-2">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                    <input type="checkbox" className="h-4 w-4 shrink-0 accent-cyan-500" checked={on} onChange={(e) => toggleTool(tool.id, e.target.checked)} />
                    <span className="text-sm text-[var(--pv-yazi)]">{tool.label}</span>
                    {tool.closedSitewide ? <span className="shrink-0 rounded-full border border-[var(--pv-cizgi)] px-2 py-0.5 text-[10px] font-bold text-[var(--pv-yazi)]">sitede kapalı</span> : null}
                  </label>
                  {on ? (
                    <input type="number" min={1} className="w-28 rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1 text-xs text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)]" placeholder="Ortak haktan" aria-label={`${tool.label} için hak sınırı`} value={ai.perToolLimits[tool.id] ?? ""} onChange={(e) => setLimit(tool.id, e.target.value)} />
                  ) : null}
                </li>
              );
            })}
          </ul>
          {contract ? (
            <div className="space-y-3 rounded-xl border border-[var(--pv-sari-c)] bg-amber-500/[0.08] p-4">
              <p className="text-xs leading-relaxed text-[var(--pv-sari)]">
                Sözleşme Denetçisi en pahalı araçtır. Açılması için aşağıdaki iki denetim türünden en az biri açık olmalı.
              </p>
              <AdminToggle id="demo-ai-quick" label="Hızlı tarama" description="Ortak yapay zekâ hakkından düşer." checked={ai.contractQuick} onChange={(contractQuick) => set({ contractQuick })} />
              <AdminToggle id="demo-ai-deep" label="Detaylı denetim" description="Aşağıdaki ayrı krediden düşer." checked={ai.contractDeep} onChange={(contractDeep) => set({ contractDeep })} />
              {ai.contractDeep ? (
                <AdminField label="Detaylı denetim kredisi" htmlFor="demo-ai-deepcredits" description="Sözleşme Denetçisi için verilen hak sayısı; bitince kullanıcı bu aracı çalıştıramaz.">
                  <input id="demo-ai-deepcredits" type="number" min={0} className={`${adminInputClass} sm:max-w-[12rem]`} value={ai.deepCredits} onChange={(e) => set({ deepCredits: toInt(e.target.value, 0, 100000) })} />
                </AdminField>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </AdminSection>
  );
}

export function PaymentSection({ meta, config, onChange }: Props) {
  const pay = config.payments;
  const set = (patch: Partial<DemoConfig["payments"]>) => onChange({ ...config, payments: { ...pay, ...patch } });
  const paid = meta.plans.filter((p) => p !== "FREE");
  return (
    <AdminSection title="Ödeme" description="Yükselt düğmesi her demoda görünür. Ödeme tamamlanınca demo biter ve satın alınan paket hemen başlar.">
      <AdminToggle id="demo-pay" label="Bu kullanıcı çevrim içi ödeme yapabilsin" description={pay.enabled ? undefined : "Yükselt düğmesi \"bize ulaşın\" penceresini açar."} checked={pay.enabled} onChange={(enabled) => set({ enabled })} />
      {!meta.paymentsEnabledSitewide ? (
        <p className="rounded-xl border border-[var(--pv-sari-c)] bg-amber-500/[0.08] px-3 py-2 text-xs text-[var(--pv-sari)]">Site genelinde ödemeler şu an kapalı: açık seçseniz de kullanıcı ödeme yapamaz.</p>
      ) : null}
      {pay.enabled ? (
        <AdminField label="Satın alabileceği paketler" description="Hiçbirini işaretlemezseniz tüm paketleri alabilir.">
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {paid.map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-2 text-sm text-[var(--pv-yazi)]">
                <input type="checkbox" className="h-4 w-4 accent-cyan-500" checked={pay.plans.includes(p)} onChange={(e) => set({ plans: e.target.checked ? [...pay.plans, p] : pay.plans.filter((x) => x !== p) })} />
                {PLAN_LABELS[p]}
              </label>
            ))}
          </div>
        </AdminField>
      ) : null}
    </AdminSection>
  );
}

export function EndSection({ config, onChange }: Props) {
  const reminder = config.reminder;
  const set = (patch: Partial<DemoConfig["reminder"]>) => onChange({ ...config, reminder: { ...reminder, ...patch } });
  const days = Math.max(1, Math.round(reminder.hoursBefore / 24));
  return (
    <AdminSection title="Süre bitimi" description="Süre bitince hesap silinmez; kendiliğinden ücretsiz hesaba döner ve kullanıcıya bunu anlatan ekran gösterilir.">
      <AdminToggle id="demo-reminder" label="Bitişe yakın hatırlatma e-postası gönderilsin" checked={reminder.enabled} onChange={(enabled) => set({ enabled })} />
      {reminder.enabled ? (
        <AdminField label="Bitişten kaç gün önce" description="Demo kısaysa (bu sürenin iki katından az) hatırlatma sürenin ortasında gider. Süreyi uzatırsanız yeni tarih için yeniden gider." htmlFor="demo-reminder-days">
          <input id="demo-reminder-days" type="number" min={1} max={30} className={`${adminInputClass} sm:max-w-[12rem]`} value={days} onChange={(e) => set({ hoursBefore: toInt(e.target.value, 1, 30) * 24 })} />
        </AdminField>
      ) : null}
    </AdminSection>
  );
}

export function SecuritySection({ config, onChange }: Props) {
  const sec = config.security;
  const set = (patch: Partial<DemoConfig["security"]>) => onChange({ ...config, security: { ...sec, ...patch } });
  return (
    <AdminSection title="Güvenlik" description="Demo hesabı ekip daveti gönderemez.">
      <AdminField label="Aynı anda açık oturum sayısı" htmlFor="demo-sessions" description="Demo hesabıyla aynı anda kaç cihazda oturum açılabileceği; fazlası çıkış yaptırılır.">
        <input id="demo-sessions" type="number" min={1} max={10} className={`${adminInputClass} sm:max-w-[12rem]`} value={sec.maxSessions} onChange={(e) => set({ maxSessions: toInt(e.target.value, 1, 10) })} />
      </AdminField>
      <AdminToggle id="demo-sec-password" label="Şifresini değiştirebilsin" checked={sec.canChangePassword} onChange={(canChangePassword) => set({ canChangePassword })} />
      <AdminToggle id="demo-sec-delete" label="Hesabını silebilsin" checked={sec.canDeleteAccount} onChange={(canDeleteAccount) => set({ canDeleteAccount })} />
      <AdminToggle id="demo-sec-sign" label="Başkasına imza isteği gönderebilsin" description="Açıkken demo hesabından dış adreslere e-posta gider." checked={sec.canSignatureRequest} onChange={(canSignatureRequest) => set({ canSignatureRequest })} />
      <AdminToggle id="demo-sec-api" label="API anahtarı oluşturabilsin" checked={sec.canApiKeys} onChange={(canApiKeys) => set({ canApiKeys })} />
    </AdminSection>
  );
}
