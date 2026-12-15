import type { ReactNode } from "react";
import type { AdminTabId } from "../shell/panelNav";

/** Her sekmenin başındaki kısa "bu sayfa ne işe yarar" kutusu (2 cümle). */
export function TabIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-5 py-4">
      <p className="text-sm font-bold text-[var(--pv-yazi)]">{title}</p>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-[var(--pv-soluk)]">{children}</p>
    </div>
  );
}

/** Uyarı / ipucu kutusu: amber. */
export function WarnBox({ children }: { children: ReactNode }) {
  return (
    <div role="note" className="rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-4 py-2.5 text-xs leading-relaxed text-[var(--pv-sari)]">
      {children}
    </div>
  );
}

/** Başka bir sekmeye giden kısa bağlantı kartı (aynı ayarı iki yerde yönetmemek için). */
export function GoLinkCard({
  title,
  text,
  action,
  onGo,
}: {
  title: string;
  text: string;
  action: string;
  onGo: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-3">
      <div className="min-w-[14rem] flex-1">
        <p className="text-sm font-semibold text-[var(--pv-yazi)]">{title}</p>
        <p className="mt-0.5 text-xs text-[var(--pv-soluk)]">{text}</p>
      </div>
      <button
        type="button"
        onClick={onGo}
        className="shrink-0 rounded-xl border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:border-[var(--pv-ana)]"
      >
        {action}
      </button>
    </div>
  );
}

export type GoTab = (tab: AdminTabId) => void;

/**
 * Kaydet / Vazgeç çubuğu. Değişiklik yokken Kaydet pasif; değişiklik varsa amber "Kaydedilmedi" uyarısı çıkar.
 * Sonuç mesajı: yeşil = kaydedildi, kırmızı = hata.
 */
export function SaveBar({
  dirty,
  busy,
  onSave,
  onDiscard,
  message,
  saveLabel = "Kaydet",
  disabledReason,
}: {
  dirty: boolean;
  busy: boolean;
  onSave: () => void;
  onDiscard: () => void;
  message?: { tone: "ok" | "err"; text: string } | null;
  saveLabel?: string;
  /** Doluysa Kaydet pasif olur ve bu neden gösterilir (hatalı giriş). */
  disabledReason?: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-4 py-3">
      <button
        type="button"
        disabled={busy || !dirty || Boolean(disabledReason)}
        onClick={onSave}
        className="rounded-xl bg-[var(--pv-dugme)] px-5 py-2 text-sm font-semibold text-white transition disabled:opacity-40"
      >
        {busy ? "Kaydediliyor…" : saveLabel}
      </button>
      {dirty ? (
        <button type="button" disabled={busy} onClick={onDiscard} className="text-xs font-semibold text-[var(--pv-soluk)] underline hover:text-[var(--pv-yazi)]">
          Vazgeç (değişiklikleri sil)
        </button>
      ) : null}
      {dirty ? (
        <span className="rounded-full bg-[var(--pv-sari-z)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pv-sari)]">
          Kaydedilmedi: değişiklikler siteye henüz yansımadı
        </span>
      ) : (
        <span className="text-xs text-[var(--pv-soluk)]">Tüm değişiklikler kayıtlı.</span>
      )}
      {disabledReason ? <span className="text-xs font-semibold text-[var(--pv-sari)]">{disabledReason}</span> : null}
      {message ? (
        <span role="status" className={`text-xs font-semibold ${message.tone === "ok" ? "text-[var(--pv-yesil)]" : "text-[var(--pv-kirmizi)]"}`}>
          {message.text}
        </span>
      ) : null}
    </div>
  );
}

/** Açık/kapalı anahtar satırı: adı + açıkken / kapalıyken ne olur. */
export function SwitchRow({
  id,
  label,
  on,
  onChange,
  whenOn,
  whenOff,
  changed,
  badgeOn = "Açık",
  badgeOff = "Kapalı",
  children,
}: {
  id: string;
  label: string;
  on: boolean;
  onChange: (next: boolean) => void;
  whenOn: string;
  whenOff: string;
  changed?: boolean;
  badgeOn?: string;
  badgeOff?: string;
  children?: ReactNode;
}) {
  return (
    <li
      className={`flex items-start gap-3 rounded-2xl border p-4 transition ${
        on ? "border-[var(--pv-yesil)]/50 bg-[var(--pv-yesil-z)]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
      }`}
    >
      <div className="min-w-[14rem] flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--pv-yazi)]">{label}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
              on ? "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "bg-[var(--pv-yuzey)] text-[var(--pv-soluk)]"
            }`}
          >
            {on ? badgeOn : badgeOff}
          </span>
          {changed ? <span className="rounded-full bg-[var(--pv-sari-z)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pv-sari)]">Kaydedilmedi</span> : null}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[var(--pv-soluk)]">
          <span className="font-semibold text-[var(--pv-yazi)]">Açıkken: </span>
          {whenOn}
        </p>
        <p className="text-xs leading-relaxed text-[var(--pv-soluk)]">
          <span className="font-semibold text-[var(--pv-yazi)]">Kapalıyken: </span>
          {whenOff}
        </p>
        {children}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${label}: ${on ? "açık" : "kapalı"}`}
        onClick={() => onChange(!on)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full border border-[var(--pv-cizgi)] transition ${on ? "bg-[var(--pv-yesil)]" : "bg-[var(--pv-yuzey)]"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </li>
  );
}
