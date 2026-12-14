import { useEffect, useState } from "react";
import { fetchAdminTOOLS } from "../../api/admin";
import { pdfToolLabelTr } from "../lib/pdfToolLabels";
import { BolumBasligi, KirilimGrafigi } from "./AdminAnalytics";

type Period = "today" | "week" | "allTime";
type Usage = Record<string, { today: number; week: number; allTime: number; distinctUsers90d: number }>;

/**
 * Araç kullanım özeti — ESKİDEN "Araçlar ve haklar" ekranındaydı; kullanım/istatistik ekranına taşındı.
 * Veri aynı uçtan gelir (üyelerin sunucuya uğrayan işlemleri); hiçbir ayar içermez.
 */
export function ToolUsageSummary({ accessToken }: { accessToken: string }) {
  const [period, setPeriod] = useState<Period>("week");
  const [catalog, setCatalog] = useState<string[]>([]);
  const [usage, setUsage] = useState<Usage>({});
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const d = (await fetchAdminTOOLS(accessToken)) as { catalog?: string[]; usageByTool?: Usage };
        if (!alive) return;
        setCatalog(Array.isArray(d.catalog) ? d.catalog : []);
        setUsage(d.usageByTool && typeof d.usageByTool === "object" ? d.usageByTool : {});
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "Yüklenemedi");
      }
    })();
    return () => {
      alive = false;
    };
  }, [accessToken]);

  return (
    <section data-testid="tool-usage-summary">
      <BolumBasligi ustBaslik="Araç kullanımı" baslik="Hangi araç ne kadar kullanılıyor" />
      <p className="mb-3 text-[12px] text-[var(--pv-soluk)]">
        Yalnız <strong className="text-[var(--pv-yazi)]">giriş yapmış üyelerin</strong> sunucuya uğrayan işlemleri sayılır. Misafirin cihazda çalışan araçları burada yoktur; onlar Yolculuk ve satışlar ekranındadır. Bu bölüm yalnız rapordur, buradan hiçbir ayar değişmez.
      </p>
      <div className="mb-3 flex w-fit rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-1">
        {(["today", "week", "allTime"] as Period[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPeriod(p)}
            className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold transition ${period === p ? "bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)]" : "text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]"}`}
          >
            {p === "today" ? "Bugün" : p === "week" ? "Bu hafta" : "Tüm zaman"}
          </button>
        ))}
      </div>
      {err ? <p className="text-sm text-[var(--pv-kirmizi)]">{err}</p> : null}
      <KirilimGrafigi
        baslik={period === "today" ? "Bugün · işlem sayısı" : period === "week" ? "Son 7 gün · işlem sayısı" : "Tüm zaman · işlem sayısı"}
        veri={catalog.map((fk) => ({ ad: pdfToolLabelTr(fk), deger: usage[fk]?.[period] ?? 0 }))}
        renk="#38bdf8"
        bosMetin="Bu dönemde üye tarafında kaydedilmiş bir işlem yok."
      />
    </section>
  );
}
