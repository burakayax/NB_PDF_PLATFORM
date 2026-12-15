import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  fetchAdminAppSettings,
  fetchAdminAuditLog,
  fetchAdminCoupons,
  fetchAdminMarketing,
  fetchAdminOverview,
  fetchAdminSettings,
  fetchAdminTOOLS,
  downloadAdminDownloadLogProof,
  fetchAdminDownloadLogs,
  fetchAdminUsageSeries,
  type AdminAuditRow,
  type AdminDownloadLogRow,
  postAdminMarketingBroadcast,
  putAdminAppSettings,
  putAdminEmailAutomation,
  putAdminSettingsPatches,
  putAdminTOOLSConfig,
  type AdminCouponRow,
  type AdminMediaItem,
  type AdminOverview,
  type EmailAutomationConfig,
} from "../api/admin";
import { saasAuthorizedFetch } from "../api/subscription";
import { AUTH_ACCESS_TOKEN_STORAGE_KEY } from "../api/auth";
import { getSaasApiBase } from "../api/saasBase";
import { WORKSPACE_TOOL_IDS } from "../lib/workspaceFeatures";
import { TOOLS as TOOL_CATALOG } from "../lib/toolCatalog";
import { TOOLS } from "../lib/toolCatalog";

import { notifyRuntimeRefresh } from "../lib/runtimeRefreshEvents";
import { buildToolAccessRows, groupRows } from "./lib/toolAccessRegistry";
import { ToolUsageSummary } from "./analytics/ToolUsageSummary";
import { AdminDashboardHome } from "./dashboard/AdminDashboardHome";
import { AdminCouponManager } from "./coupons/AdminCouponManager";
import { EmailCampaignManager } from "./emails/EmailCampaignManager";
import { SocialAutomationManager } from "./social/SocialAutomationManager";
import { SectionIntro } from "./mosaic/SectionIntro";
import { HomeTextEditor } from "./icerik/HomeTextEditor";
import { MediaLibrary } from "./icerik/MediaLibrary";
import { AdminUserManagement } from "./users/AdminUserManagement";
import { pdfToolLabelTr } from "./lib/pdfToolLabels";
import { CampaignEditor } from "./marketing/CampaignEditor";
import { findUnfilledPlaceholders } from "./marketing/campaignTemplates";
import { DisputeAdminSection } from "./DisputeAdminSection";
import { ServiceStatusSection } from "./ServiceStatusSection";
import { ToolCallsSection } from "./ToolCallsSection";
import { ContractReviewAdminSection } from "./ContractReviewAdminSection";
import {
  BolumBasligi,
  BosDurum,
  donemKarsilastir,
  EgilimGrafigi,
  gunEtiketi,
  gunluktToplaMap,
  Huni,
  Katlanir,
  KirilimGrafigi,
  OlcuKarti,
  seriHizala,
} from "./analytics/AdminAnalytics";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, BarChart2, CreditCard, UserPlus } from "lucide-react";
import type { AdminUiMode } from "./adminTypes";
export type { AdminUiMode } from "./adminTypes";
import {
  AdminField,
  AdminMutedBox,
  AdminSaveStrip,
  AdminSection,
  AdminToggle,
  adminInputClass,
  type AdminSaveStripState,
} from "./mosaic/adminPrimitives";
import { describeAction } from "./activityText";
import { ConfirmDialog } from "./payments/ConfirmDialog";
import { BlockedEmailsTab } from "./users/BlockedEmailsTab";
import { PanelShell } from "./shell/PanelShell";
import { PanelSearch } from "./search/PanelSearch";
import { requestPanelFocus } from "./search/panelFocus";
import type { SearchTarget } from "./search/searchIndex";
import { SubTabs } from "./shell/SubTabs";
import { MarketingKpis } from "./shell/MarketingKpis";
import { TodayHome } from "./dashboard/TodayHome";
import {
  firstTabOfPage,
  pageById,
  pageOfTab,
  type AdminTabId,
  type PanelPageId,
} from "./shell/panelNav";
import { AssistantMissesTab } from "./assistant/AssistantMissesTab";
import { ToolRatingsTab } from "./ratings/ToolRatingsTab";
import { UserJourneyTab } from "./journey/UserJourneyTab";
import { ConsentLogTab } from "./compliance/ConsentLogTab";
import { SystemControlTab } from "./SystemControlTab";
import { AutoHealTab } from "./AutoHealTab";
import { PaymentsTab } from "./payments/PaymentsTab";
import { PackagesTab } from "./packages/PackagesTab";
import { AdminToaster } from "./AdminToaster";
import { DemoAccountsTab } from "./demo/DemoAccountsTab";
import { readAccessToken } from "../lib/accessTokenStore";

const ADMIN_UI_MODE_STORAGE_KEY = "nb-admin-ui-mode";

function readStoredAdminUiMode(): AdminUiMode {
  if (typeof window === "undefined") {
    return "simple";
  }
  try {
    return window.localStorage.getItem(ADMIN_UI_MODE_STORAGE_KEY) === "advanced" ? "advanced" : "simple";
  } catch {
    return "simple";
  }
}

function readToken(fallback: string) {
  if (typeof window === "undefined") return fallback;
  return readAccessToken() ?? fallback;
}

async function downloadUsageExport(accessToken: string, from: string, to: string) {
  const token = readToken(accessToken);
  const url = `${getSaasApiBase()}/api/admin/reports/usage-export?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const r = await saasAuthorizedFetch(token, (t) =>
    fetch(url, { headers: { Authorization: `Bearer ${t}` }, credentials: "include" }),
  );
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const blob = await r.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `usage-${from}-${to}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function BarTrend({ data, h = 100 }: { data: { date: string; totalOperations: number }[]; h?: number }) {
  const max = Math.max(1, ...data.map((d) => d.totalOperations));
  return (
    <div className="flex items-end gap-0.5 overflow-x-auto pb-8 pt-2" style={{ minHeight: h + 28 }}>
      {data.map((d) => (
        <div key={d.date} className="flex w-7 shrink-0 flex-col items-center gap-1">
          <div
            className="w-full rounded-t bg-[var(--pv-ana-z)]"
            style={{
              height: `${Math.max(2, (d.totalOperations / max) * h)}px`,
            }}
            title={`${d.date}: ${d.totalOperations} işlem`}
          />
          <span className="max-w-[4.5rem] rotate-45 whitespace-nowrap origin-top-left translate-y-3 text-[10px] font-semibold tracking-tight text-[var(--pv-yazi)]">
            {d.date.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

function PageViewBarTrend({ data, h = 90 }: { data: { date: string; count: number }[]; h?: number }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex items-end gap-0.5 overflow-x-auto pb-8 pt-2" style={{ minHeight: h + 28 }}>
      {data.map((d) => (
        <div key={d.date} className="flex w-7 shrink-0 flex-col items-center gap-1">
          <div
            className="w-full rounded-t bg-[var(--pv-yesil-z)]"
            style={{ height: `${Math.max(2, (d.count / max) * h)}px` }}
            title={`${d.date}: ${d.count} görüntüleme`}
          />
          <span className="max-w-[4.5rem] rotate-45 whitespace-nowrap origin-top-left translate-y-3 text-[10px] font-semibold tracking-tight text-emerald-100/95">
            {d.date.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

function HourBarTrend({ data, h = 72 }: { data: { hour: number; count: number }[]; h?: number }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex items-end gap-0.5 overflow-x-auto pb-6 pt-2" style={{ minHeight: h + 22 }}>
      {data.map((d) => (
        <div key={d.hour} className="flex w-5 shrink-0 flex-col items-center gap-1">
          <div
            className="w-full rounded-t bg-[var(--pv-ana-z)]"
            style={{ height: `${Math.max(2, (d.count / max) * h)}px` }}
            title={`${d.hour}:00 UTC — ${d.count} görüntüleme`}
          />
          <span className="text-[9px] font-bold tabular-nums text-[var(--pv-ana)]">{d.hour}</span>
        </div>
      ))}
    </div>
  );
}

const DEFAULT_SITE_SETTINGS = {
  theme: "dark",
  defaultLanguage: "en",
  analyticsEnabled: true,
  freeDailyLimitDisplay: 5,
  betaFeatures: {} as Record<string, boolean>,
};

type AdminPanelProps = {
  accessToken: string;
  onExit: () => void;
  onLogout: () => void;
  userEmail: string;
  viewerRole?: "ADMIN" | "STAFF";
};

export function AdminPanel({
  accessToken,
  onExit,
  onLogout,
  userEmail,
  viewerRole = "ADMIN",
}: AdminPanelProps) {
  const [tab, setTabRaw] = useState<AdminTabId>("dashboard");
  /** Eski "Ayarlar menüsü" kimliği artık yok: oraya giden her bağlantı Site ayarlarına açılır. */
  const setTab = useCallback((t: AdminTabId) => setTabRaw(t === "settings-hub" ? "settings" : t), []);
  const uiMode: AdminUiMode = "advanced";
  const activePage = pageOfTab(tab);
  const page = pageById(activePage);
  const subTabs = page.tabs;
  const goPage = useCallback((id: PanelPageId) => setTab(firstTabOfPage(id)), []);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [cmdMkt, setCmdMkt] = useState<EmailAutomationConfig | null>(null);
  const [cmdCoupons, setCmdCoupons] = useState<AdminCouponRow[] | null>(null);
  const [bSubj, setBSubj] = useState("");
  const [bHtml, setBHtml] = useState("");
  const [bBatch, setBBatch] = useState(40);
  const [bBusy, setBBusy] = useState(false);
  const [bConfirm, setBConfirm] = useState(false);
  const [bResult, setBResult] = useState<string | null>(null);
  const [cBusy, setCBusy] = useState(false);
  const [cmdErr, setCmdErr] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      setLoadErr(null);
      setOverview(await fetchAdminOverview(accessToken));
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Yükleme başarısız");
    }
  }, [accessToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (tab !== "dashboard" && tab !== "analytics") {
      return;
    }
    const id = window.setInterval(() => {
      void loadOverview();
    }, 12_000);
    return () => window.clearInterval(id);
  }, [tab, loadOverview]);

  useEffect(() => {
    if (tab !== "cmd-mkt") {
      return;
    }
    setCmdErr(null);
    void (async () => {
      try {
        const r = await fetchAdminMarketing(accessToken);
        setCmdMkt(r.automation);
      } catch (e) {
        setCmdErr(e instanceof Error ? e.message : "Yüklenemedi");
      }
    })();
  }, [tab, accessToken]);

  useEffect(() => {
    if (tab !== "cmd-coupons") {
      return;
    }
    setCmdErr(null);
    void (async () => {
      try {
        const r = await fetchAdminCoupons(accessToken);
        setCmdCoupons(r.items);
      } catch (e) {
        setCmdErr(e instanceof Error ? e.message : "Yüklenemedi");
      }
    })();
  }, [tab, accessToken]);

  const goSearch = (t: SearchTarget) => {
    if (t.sub || t.query) requestPanelFocus({ tab: t.tab, sub: t.sub, query: t.query });
    setTab(t.tab);
  };

  return (
    <PanelShell
      activePage={activePage}
      onNavigate={goPage}
      title={page.label}
      subtitle={page.subtitle}
      userEmail={userEmail}
      onExit={onExit}
      onLogout={onLogout}
      searchSlot={<PanelSearch accessToken={accessToken} onGo={goSearch} />}
    >
      <SubTabs tabs={subTabs} active={tab} onChange={setTab} />
      <div className="px-4 py-6 md:px-8">
        {tab !== "dashboard" ? <SectionIntro tab={tab} /> : null}
        {cmdErr && ["cmd-mkt", "cmd-coupons"].includes(tab) ? (
          <p className="mb-4 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-[var(--pv-kirmizi)]">{cmdErr}</p>
        ) : null}
        {loadErr && tab === "dashboard" ? (
          <p className="mb-4 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-[var(--pv-kirmizi)]">{loadErr}</p>
        ) : null}

        {activePage === "kampanya" ? <MarketingKpis accessToken={accessToken} /> : null}
        {tab === "dashboard" ? (
          overview ? (
            <TodayHome
              overview={overview}
              accessToken={accessToken}
              onGo={setTab}
              legacy={<AdminDashboardHome overview={overview} uiMode={uiMode} />}
            />
          ) : (
            <p className="text-[var(--pv-soluk)]">Özet yükleniyor…</p>
          )
        ) : null}
        {tab === "users" ? <AdminUserManagement accessToken={accessToken} uiMode={uiMode} /> : null}
        {tab === "payments" ? <PaymentsTab accessToken={accessToken} /> : null}
        {tab === "demo" ? <DemoAccountsTab accessToken={accessToken} /> : null}

        {tab === "cmd-mkt" && cmdMkt ? (
          <div className="max-w-5xl space-y-6">
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                <h2 className="text-sm font-semibold tracking-tight text-[var(--pv-yazi)]">E-posta otomasyonu</h2>
                <p className="mt-1 text-xs text-[var(--pv-soluk)]">Kullanıcıya kendiliğinden, tetikleyici bir olay üzerine giden e-postalar — siz göndermezsiniz, sistem otomatik gönderir.</p>
                <div className="mt-5 space-y-4">
                  <AdminToggle
                    id="mkt-welcome"
                    label="Hoş geldin e-postası"
                    description="Bir kişi kayıt olduğu AN, otomatik olarak gönderilir."
                    checked={cmdMkt.welcomeEnabled}
                    onChange={(welcomeEnabled) => setCmdMkt({ ...cmdMkt, welcomeEnabled })}
                  />
                  <AdminToggle
                    id="mkt-lifecycle"
                    label="Otomatik hatırlatma serisi"
                    description="Ücretsiz planda kalıp yükseltme yapmayan kullanıcılara, kayıttan sonraki 1., 4., 9., 13., 21. ve 30. günlerde otomatik gönderilen 6 e-postalık dizi (aynı kişiye haftada en çok 2 pazarlama e-postası gider) (metinleri E-postalar sekmesinden düzenlenir; yalnız pazarlama izni verenlere gider)."
                    checked={cmdMkt.lifecycleEnabled}
                    onChange={(lifecycleEnabled) => setCmdMkt({ ...cmdMkt, lifecycleEnabled })}
                  />
                  <AdminToggle
                    id="mkt-plan-upsell"
                    label="Başlangıç → Plus önerisi"
                    description="Başlangıç planındaki bir kullanıcı o ayki işlem hakkının %80'ine ulaşınca, Plus'ta neyin değiştiğini sayılarla anlatan tek e-posta (ayda bir). Pazarlama izni olmayana gitmez. Yeni e-posta: siz açana kadar kapalıdır."
                    checked={cmdMkt.planUpsellEnabled}
                    onChange={(planUpsellEnabled) => setCmdMkt({ ...cmdMkt, planUpsellEnabled })}
                  />
                  <AdminToggle
                    id="mkt-paid-winback"
                    label="Ücretli planı biten kullanıcıya geri dönüş e-postası"
                    description="Ücretli planı sona erip ücretsize dönen kullanıcıya 7 gün sonra, kişi başına bir kez gider. Yukarıdaki indirim kodu doluysa e-postada kod ve otomatik uygulanan bağlantı olur. Yeni e-posta: siz açana kadar kapalıdır."
                    checked={cmdMkt.paidWinbackEnabled}
                    onChange={(paidWinbackEnabled) => setCmdMkt({ ...cmdMkt, paidWinbackEnabled })}
                  />
                  <AdminToggle
                    id="mkt-reengage"
                    label="Uzun süredir girmeyene geri çağırma"
                    description="45 gündür giriş yapmayan ücretsiz kullanıcıya, kişi başına bir kez, cihazda çalışan araçları hatırlatan e-posta. Yeni e-posta: siz açana kadar kapalıdır."
                    checked={cmdMkt.reengageEnabled}
                    onChange={(reengageEnabled) => setCmdMkt({ ...cmdMkt, reengageEnabled })}
                  />
                </div>
                <div className="mt-5">
                  <AdminField
                    label="Yükselt düğmesi bağlantısı"
                    description="'Aylık hak doldu' ve 'Başlangıç → Plus' e-postalarındaki düğmeye basınca kullanıcının gideceği adres. Boş bırakılırsa plan seçim ekranı açılır. Seri e-postalarının düğmeleri E-postalar sekmesinden ayrı ayrı ayarlanır."
                  >
                    <input
                      className={adminInputClass}
                      value={cmdMkt.upgradeCtaUrl}
                      onChange={(e) => setCmdMkt({ ...cmdMkt, upgradeCtaUrl: e.target.value })}
                      placeholder="https://pdfplatform.app/#pricing"
                    />
                  </AdminField>
                </div>
                <div className="mt-3">
                  <AdminField
                    label="Geri kazanım indirim kodu"
                    description="Panelde tanımlı gerçek bir kupon kodu. Doluysa, ücretli planı biten kullanıcıya giden geri dönüş e-postasında gösterilir ve butondan ödeme ekranında kendiliğinden uygulanır. Boşsa e-posta indirim önermez."
                  >
                    <input
                      className={adminInputClass}
                      value={cmdMkt.winbackCouponCode}
                      onChange={(e) => setCmdMkt({ ...cmdMkt, winbackCouponCode: e.target.value.toUpperCase() })}
                      placeholder="Örn. WELCOME20"
                    />
                  </AdminField>
                </div>
                <p className="mt-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2.5 text-[11px] leading-relaxed text-[var(--pv-soluk)]">
                  ℹ️ <strong className="text-[var(--pv-yazi)]">Ödeme ekranından çıkan kullanıcıya gösterilen %15 indirim</strong> bundan tamamen AYRI, kendi başına çalışan bir sistemdir —
                  sabittir, yalnızca ilk satışta geçerlidir, burada değiştirilemez.
                </p>
                <button
                  type="button"
                  className="mt-4 w-full rounded-xl bg-[var(--pv-dugme)] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--pv-dugme)]"
                  onClick={() =>
                    void putAdminEmailAutomation(accessToken, cmdMkt)
                      .then((r) => setCmdMkt(r.automation))
                      .catch((e: Error) => setCmdErr(e.message))
                  }
                >
                  Otomasyonu kaydet
                </button>
              </div>
              <div className="rounded-2xl border border-[var(--pv-sari-c)] bg-gradient-to-b from-amber-950/40 to-slate-900/30 p-5 shadow-[inset_0_1px_0_rgba(252,211,77,0.12)]">
                <h2 className="text-sm font-semibold text-[var(--pv-sari)]">Kampanya yayını</h2>
                <p className="mt-1 text-xs text-[var(--pv-sari)]">Sizin elle yazıp gönderdiğiniz, tek seferlik toplu e-posta — dikkatli kullanın, tüm üyelere gider.</p>
                <div className="mt-4">
                  <CampaignEditor subject={bSubj} onSubjectChange={setBSubj} html={bHtml} onHtmlChange={setBHtml} />
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="text-xs text-[var(--pv-sari)]">Parti boyutu</span>
                  <input
                    className={`${adminInputClass} w-24`}
                    type="number"
                    value={bBatch}
                    onChange={(e) => setBBatch(Math.min(80, Math.max(5, Number(e.target.value) || 40)))}
                  />
                </div>
                <button
                  type="button"
                  disabled={bBusy || bSubj.trim() === "" || bHtml.trim() === "" || bHtml === "<br>" || findUnfilledPlaceholders(bSubj, bHtml).length > 0}
                  className="mt-4 w-full rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-4 py-2.5 text-sm font-semibold text-amber-50 shadow-sm transition hover:bg-[var(--pv-sari-z)] disabled:opacity-40"
                  onClick={() => setBConfirm(true)}
                >
                  {bBusy ? "Gönderiliyor…" : "Gönder"}
                </button>
                {bResult ? (
                  <p role="status" className="mt-3 rounded-lg border border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] px-3 py-2 text-sm text-[var(--pv-yesil)]">{bResult}</p>
                ) : null}
                {bConfirm ? (
                  <ConfirmDialog
                    tone="danger"
                    title="Tüm kullanıcılara gönderilsin mi?"
                    subtitle={bSubj}
                    points={["E-posta izin veren tüm üyelere gider.", "Gönderim geri alınamaz."]}
                    confirmLabel="Evet, gönder"
                    busy={bBusy}
                    onCancel={() => setBConfirm(false)}
                    onConfirm={() => {
                      setBBusy(true);
                      setCmdErr(null);
                      setBResult(null);
                      void postAdminMarketingBroadcast(accessToken, { subject: bSubj, html: bHtml, batchSize: bBatch })
                        .then((r) => setBResult(`Gönderildi: ${r.sent}, hata: ${r.failedCount}`))
                        .catch((e: Error) => setCmdErr(e.message))
                        .finally(() => {
                          setBBusy(false);
                          setBConfirm(false);
                        });
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : tab === "cmd-mkt" ? (
          <p className="text-[var(--pv-soluk)]">Yükleniyor…</p>
        ) : null}

        {tab === "cmd-coupons" ? (
          <AdminCouponManager
            accessToken={accessToken}
            items={cmdCoupons}
            onUpdateList={setCmdCoupons}
            onError={setCmdErr}
            busy={cBusy}
            onBusy={setCBusy}
          />
        ) : null}

        {tab === "cmd-emails" ? <EmailCampaignManager accessToken={accessToken} /> : null}
        {tab === "cmd-social" ? <SocialAutomationManager accessToken={accessToken} /> : null}

        {tab === "packages" ? <PackagesTab accessToken={accessToken} /> : null}
        {tab === "TOOLS" ? <TOOLSTab accessToken={accessToken} uiMode={uiMode} /> : null}
        {tab === "content" ? <HomeTextEditor accessToken={accessToken} /> : null}
        {tab === "media" ? <MediaLibrary accessToken={accessToken} /> : null}
        {tab === "settings" || tab === "settings-advanced" ? (
          <SettingsTab accessToken={accessToken} uiMode={uiMode} part={tab === "settings" ? "site" : "advanced"} showSystemTOOLS={viewerRole === "ADMIN"} />
        ) : null}
        {tab === "blocked" ? <BlockedEmailsTab accessToken={accessToken} /> : null}
        {tab === "analytics" ? <AnalyticsTab accessToken={accessToken} overview={overview} uiMode={uiMode} /> : null}
        {tab === "ratings" ? <ToolRatingsTab accessToken={accessToken} /> : null}
        {tab === "assistant" ? <AssistantMissesTab accessToken={accessToken} /> : null}
        {tab === "journeys" ? <UserJourneyTab accessToken={accessToken} /> : null}
        {tab === "consents" ? <ConsentLogTab accessToken={accessToken} /> : null}
        {tab === "autoheal" ? (
          <div className="space-y-6">
            <ServiceStatusSection accessToken={accessToken} />
            <ToolCallsSection accessToken={accessToken} />
            <AutoHealTab accessToken={accessToken} />
          </div>
        ) : null}
        {tab === "audit" ? <AuditLogTab accessToken={accessToken} /> : null}
      </div>
      <AdminToaster />
    </PanelShell>
  );
}

// ── Araç kategorisine göre grupla (Araçlar sekmesindeki liste için). ──
const PACKAGE_TOOL_CATEGORY_LABEL: Record<string, string> = {
  ai: "Yapay Zekâ",
  edit: "Düzenle",
  scan: "Tara & Metin Tanıma",
  convert: "Dönüştür",
  legal: "Hukuk / UYAP",
  security: "Güvenlik",
  photo: "Fotoğraf",
  video: "Video ve ses",
  other: "Diğer",
};
const PACKAGE_TOOL_CATEGORY_ORDER = ["ai", "edit", "scan", "convert", "legal", "security", "photo", "video", "other"];
const PACKAGE_TOOL_CATEGORY_BY_ID = new Map(TOOL_CATALOG.map((t) => [t.id, t.cat] as const));

function groupFeatureKeysByCategory(
  keys: string[],
): Array<{ cat: string; label: string; keys: string[] }> {
  const buckets = new Map<string, string[]>();
  for (const k of keys) {
    const cat = PACKAGE_TOOL_CATEGORY_BY_ID.get(k) ?? "other";
    if (!buckets.has(cat)) buckets.set(cat, []);
    buckets.get(cat)!.push(k);
  }
  return PACKAGE_TOOL_CATEGORY_ORDER.filter((c) => buckets.has(c)).map((c) => ({
    cat: c,
    label: PACKAGE_TOOL_CATEGORY_LABEL[c] ?? "Diğer",
    keys: buckets.get(c)!,
  }));
}

function cmsDeepClone(obj: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(obj)) as Record<string, unknown>;
}

const cmsInputClass = adminInputClass;

type AdminTOOLSApiPayload = {
  catalog?: string[];
  overrides?: Record<string, unknown> | null;
};

/** `buildUpgradeCta` (web/api conversion-upgrade.ts) ile birebir aynı varsayılan — admin alanı boş bırakırsa gerçekte gösterilecek metin budur. */
const DEFAULT_UPGRADE_CTA_LABEL = "Continue without waiting";
const DEFAULT_UPGRADE_CTA_SUBTITLE =
  "Upgrade to Pro for instant processing, full quality, and no daily limit.";

function readConversion(obj: Record<string, unknown>): Record<string, unknown> {
  const c = obj.conversion;
  if (c != null && typeof c === "object" && !Array.isArray(c)) {
    return { ...(c as Record<string, unknown>) };
  }
  return {};
}

function mergeTOOLSQuickForm(
  base: Record<string, unknown>,
  notes: string,
  upgradeCtaLabel: string,
  upgradeCtaSubtitle: string,
): Record<string, unknown> {
  const conv = readConversion(base);
  return {
    ...base,
    notes,
    conversion: {
      ...conv,
      upgradeCtaLabel,
      upgradeCtaSubtitle,
    },
  };
}

/** Persisted config may contain legacy FREE delay tiers; we always disable server-side throttling on save. */
function disableLegacyFreeThrottleInTOOLSConfig(base: Record<string, unknown>): Record<string, unknown> {
  const prevPlt =
    base.postLimitThrottle != null && typeof base.postLimitThrottle === "object" && !Array.isArray(base.postLimitThrottle)
      ? { ...(base.postLimitThrottle as Record<string, unknown>) }
      : {};
  return {
    ...base,
    postLimitThrottle: {
      ...prevPlt,
      delaysEnabled: false,
    },
  };
}

function TOOLSTab({ accessToken, uiMode }: { accessToken: string; uiMode: AdminUiMode }) {
  const [full, setFull] = useState<Record<string, unknown>>({ notes: "" });
  const [notes, setNotes] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaSubtitle, setCtaSubtitle] = useState("");
  const [catalog, setCatalog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoadErr(null);
    try {
      const d = (await fetchAdminTOOLS(accessToken)) as AdminTOOLSApiPayload;
      const o = d.overrides && typeof d.overrides === "object" ? { ...(d.overrides as Record<string, unknown>) } : { notes: "" };
      setFull(o);
      setNotes(String(o.notes ?? ""));
      const conv = readConversion(o);
      setCtaLabel(String(conv.upgradeCtaLabel ?? ""));
      setCtaSubtitle(String(conv.upgradeCtaSubtitle ?? ""));
      setCatalog(Array.isArray(d.catalog) ? d.catalog : []);
      setMsg(null);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Yükleme başarısız");
    }
  }, [accessToken]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const advanced = uiMode === "advanced";
  const allToolRows = useMemo(() => buildToolAccessRows(catalog), [catalog]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--pv-yazi)]">Araç kapatma ve bakım</h2>
          <p className="mt-1 max-w-2xl text-sm text-[var(--pv-soluk)]">
            Bir aracı herkes için geçici kapatın (bakım) ya da yalnız yöneticiye açık tutun (deneme). Tüm araçlar listededir. Kaydedince site birkaç saniyede güncellenir; işareti kaldırınca araç eski haline döner.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="rounded-xl border border-[var(--pv-cizgi)] px-3 py-2 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
        >
          Sunucudan yenile
        </button>
      </div>

      <AdminMutedBox>
        Hangi aracın hangi pakette ve misafirde açık olduğu <strong className="text-[var(--pv-yazi)]">Paketler ve haklar &gt; Fiyat, limit ve araç erişimi &gt; Araç erişimi</strong> tablosundadır. Araç kullanım sayıları <strong className="text-[var(--pv-yazi)]">İstatistikler &gt; İstatistikler</strong> sayfasındadır. Burada yalnız geçici kapatma ve masaüstü yükseltme mesajı vardır.
      </AdminMutedBox>

      {loadErr ? <p className="rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-[var(--pv-kirmizi)]">{loadErr}</p> : null}

      {advanced ? (
      <AdminSection
        title="Yalnız yönetici görsün"
        description="İşaretlediğiniz araç yalnızca yönetici hesabında görünür ve çalışır; diğer kullanıcılara listede hiç gösterilmez, istek gelirse sunucu reddeder. Yeni bir aracı herkese açmadan önce denemek için kullanın. Kaydedince etkili olur; işareti kaldırınca araç herkese açılır."
        variant="amber"
      >
        <div className="space-y-4">
          {groupRows(allToolRows).map((group) => (
            <div key={group.cat}>
              <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--pv-sari)]">{group.label}</p>
              <div className="flex flex-wrap gap-2">
          {group.rows.map((row) => {
            const fk = row.id;
            const only = Array.isArray(full.adminOnlyFeatures) ? full.adminOnlyFeatures : [];
            const on = only.includes(fk);
            return (
              <label
                key={fk}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[12px] ${
                  on ? "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const set = new Set(only);
                    if (on) set.delete(fk);
                    else set.add(fk);
                    setFull({ ...full, adminOnlyFeatures: [...set] });
                  }}
                  className="h-3.5 w-3.5 rounded border-[var(--pv-cizgi)]"
                />
                {row.name}
              </label>
            );
          })}
              </div>
            </div>
          ))}
        </div>
      </AdminSection>
      ) : null}

      {advanced ? (
      <AdminSection
        title="Herkese kapatılacak araçlar"
        description="İşaretlediğiniz araç web ve masaüstünde geçici olarak kullanılamaz (bakım veya pilot için). Paket bazlı izinler «Plan ve fiyatlandırma» sekmesindedir."
        variant="amber"
      >
        <div className="space-y-4">
          {groupRows(allToolRows).map((group) => (
            <div key={group.cat}>
              <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--pv-sari)]">{group.label}</p>
              <div className="flex flex-wrap gap-2">
                {group.rows.map((row) => {
                  const fk = row.id;
                  const dis = Array.isArray(full.disabledFeatures) ? full.disabledFeatures : [];
                  const off = dis.includes(fk);
                  return (
                    <label
                      key={fk}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[12px] ${
                        off ? "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={off}
                        onChange={() => {
                          const set = new Set(dis);
                          if (off) set.delete(fk);
                          else set.add(fk);
                          setFull({ ...full, disabledFeatures: [...set] });
                        }}
                        className="h-3.5 w-3.5 rounded border-[var(--pv-cizgi)]"
                      />
                      {row.name}
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </AdminSection>
      ) : null}

      <AdminSection
        title="Masaüstü uygulaması: bekleme ekranındaki yükseltme mesajı"
        description="Yalnız MASAÜSTÜ programında, ücretsiz kullanıcı günlük hakkını bitirip bekleme ekranına düştüğünde görünür (lisans uçları bu metni programa gönderir). Web sitesinde gösterilmez; değiştirirseniz yalnız masaüstü kullanıcıları etkilenir. Sağdaki kutu, ekranın nasıl görüneceğinin önizlemesidir."
        variant="violet"
      >
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            {advanced ? (
              <div className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
                <AdminField
                  label="İç not (yalnız yönetici)"
                  description="Yalnız bu ekranda görünür — hiçbir kullanıcıya, web sitesine veya masaüstü uygulamasına asla gitmez."
                >
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} className={adminInputClass} />
                </AdminField>
              </div>
            ) : null}
            <AdminField label="Yükselt düğmesi etiketi" description="Boş bırakılırsa varsayılan İngilizce metin kullanılır (sağdaki önizlemede görürsünüz).">
              <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className={adminInputClass} placeholder={DEFAULT_UPGRADE_CTA_LABEL} />
            </AdminField>
            <AdminField label="Kısa açıklama (alt satır)" description="Hız, kalite veya sınırsız kullanım vurgusu.">
              <textarea
                value={ctaSubtitle}
                onChange={(e) => setCtaSubtitle(e.target.value)}
                rows={2}
                className={adminInputClass}
                placeholder={DEFAULT_UPGRADE_CTA_SUBTITLE}
              />
            </AdminField>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setMsg(null);
                try {
                  const next = disableLegacyFreeThrottleInTOOLSConfig(
                    mergeTOOLSQuickForm(full, notes, ctaLabel, ctaSubtitle),
                  );
                  await putAdminTOOLSConfig(accessToken, next);
                  setFull(next);
                  setMsg("Araç ayarları kaydedildi. Birkaç saniye içinde canlıya yansır.");
                  notifyRuntimeRefresh();
                  void reload();
                } catch (e) {
                  setMsg(e instanceof Error ? e.message : "Kayıt başarısız");
                } finally {
                  setBusy(false);
                }
              }}
              className="rounded-xl bg-violet-600/70 px-5 py-2.5 text-sm font-semibold text-[var(--pv-yazi)] disabled:opacity-40"
            >
              {busy ? "Kaydediliyor…" : "Araç ayarlarını kaydet"}
            </button>
          </div>

          {/* Canlı önizleme — admin yazarken anlık güncellenir. */}
          <div className="rounded-2xl border border-[var(--pv-ana)] bg-gradient-to-br from-violet-500/[0.10] to-transparent p-5">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--pv-ana)]">Canlı önizleme</p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--pv-soluk)]">
              Masaüstü uygulamasında bekleme ekranı böyle görünür.{" "}
              <strong className="text-[var(--pv-sari)]">Web sitesinde şu an bu metin hiçbir yerde gösterilmiyor.</strong>
            </p>
            <div className="mt-4 rounded-2xl border border-[var(--pv-cizgi)] bg-[#0b1220] p-4">
              <p className="text-[13px] leading-snug text-[var(--pv-yazi)]">{ctaSubtitle.trim() || DEFAULT_UPGRADE_CTA_SUBTITLE}</p>
              <button
                type="button"
                disabled
                className="mt-3 w-full rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-[13px] font-bold text-white opacity-90"
              >
                {ctaLabel.trim() || DEFAULT_UPGRADE_CTA_LABEL}
              </button>
            </div>
            {!ctaLabel.trim() && !ctaSubtitle.trim() ? (
              <p className="mt-2.5 text-[10.5px] text-[var(--pv-soluk)]">Henüz özelleştirilmedi — varsayılan metin gösteriliyor.</p>
            ) : null}
          </div>
        </div>
      </AdminSection>

      {msg ? <p className="text-sm text-[var(--pv-soluk)]">{msg}</p> : null}
    </div>
  );
}

function SettingsTab({
  accessToken,
  showSystemTOOLS = false,
  uiMode,
  part,
}: {
  accessToken: string;
  /** "site": bakım modu, görünüm, genel metinler. "advanced": hız sınırı ve sistem kontrolü. */
  part: "site" | "advanced";
  showSystemTOOLS?: boolean;
  uiMode: AdminUiMode;
}) {
  const fullRef = useRef<Record<string, unknown>>({ ...DEFAULT_SITE_SETTINGS });
  const flagsRef = useRef<Record<string, unknown>>({});
  const tooltipsRef = useRef<Record<string, unknown>>({});
  const [theme, setTheme] = useState("dark");
  const [defaultLanguage, setDefaultLanguage] = useState("en");
  const [analyticsEnabled, setAnalyticsEnabled] = useState(true);
  const [freeDailyLimitDisplay, setFreeDailyLimitDisplay] = useState(5);
  const [apiDefaultPerMin, setApiDefaultPerMin] = useState(60);
  const [apiAbuseThreshold, setApiAbuseThreshold] = useState(5);
  const [apiAbuseBlockMin, setApiAbuseBlockMin] = useState(60);
  const [headerTagline, setHeaderTagline] = useState("");
  const [footerNote, setFooterNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [saveStrip, setSaveStrip] = useState<AdminSaveStripState>("idle");
  const [saveDetail, setSaveDetail] = useState<string | null>(null);
  // Bakım modu — kendi başına, ANLIK kaydolan acil durum anahtarı. Diğer
  // ayarlarla aynı toplu "Ayarları kaydet" düğmesine bağlanmadı: bir site
  // bakıma alınmak istendiğinde diğer alanların doğru dolu olmasını beklemek
  // yanlış olur.
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceForcedByEnv, setMaintenanceForcedByEnv] = useState(false);
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceErr, setMaintenanceErr] = useState<string | null>(null);
  const advanced = uiMode === "advanced";

  const reload = useCallback(async () => {
    setLoadErr(null);
    setSaveStrip("idle");
    setSaveDetail(null);
    try {
      const appSettings = await fetchAdminAppSettings(accessToken);
      setMaintenanceMode(appSettings.globalMaintenanceMode);
      setMaintenanceForcedByEnv(appSettings.maintenanceForcedByEnv === true);
      const all = await fetchAdminSettings(accessToken);
      const fr = all["global.flags"];
      flagsRef.current =
        fr && typeof fr === "object" && fr !== null && !Array.isArray(fr) ? { ...(fr as Record<string, unknown>) } : {};

      const cur = all["site.settings"];
      const merged: Record<string, unknown> =
        cur && typeof cur === "object"
          ? { ...DEFAULT_SITE_SETTINGS, ...(cur as Record<string, unknown>) }
          : { ...DEFAULT_SITE_SETTINGS };
      fullRef.current = merged;
      setTheme(String(merged.theme ?? "dark"));
      setDefaultLanguage(String(merged.defaultLanguage ?? "en"));
      setAnalyticsEnabled(merged.analyticsEnabled !== false);
      setFreeDailyLimitDisplay(Number(merged.freeDailyLimitDisplay ?? 5));
      const api = merged.apiSecurity;
      if (api && typeof api === "object" && api !== null && !Array.isArray(api)) {
        const a = api as Record<string, unknown>;
        setApiDefaultPerMin(Number(a.defaultPerMinute ?? 60));
        setApiAbuseThreshold(Number(a.abuseThreshold ?? 5));
        setApiAbuseBlockMin(Number(a.abuseBlockMinutes ?? 60));
      } else {
        setApiDefaultPerMin(60);
        setApiAbuseThreshold(5);
        setApiAbuseBlockMin(60);
      }

      const g = all["global.elements"];
      const o =
        g && typeof g === "object"
          ? (g as { headerTagline?: string; footerNote?: string; tooltips?: unknown })
          : { headerTagline: "", footerNote: "", tooltips: {} };
      setHeaderTagline(String(o.headerTagline ?? ""));
      setFooterNote(String(o.footerNote ?? ""));
      const tt = o.tooltips;
      tooltipsRef.current =
        tt != null && typeof tt === "object" && !Array.isArray(tt) ? { ...(tt as Record<string, unknown>) } : {};
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Ayarlar yüklenemedi");
    }
  }, [accessToken]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setMaintenance = useCallback(
    async (next: boolean) => {
      // Zaten o durumdaysa tekrar sorup istek atmaya gerek yok.
      if (next === maintenanceMode) return;
      const confirmMsg = next
        ? "Bakım modunu AÇMAK üzeresiniz. Site anında ziyaretçilere bakım sayfası gösterecek. Emin misiniz?"
        : "Bakım modunu KAPATMAK üzeresiniz. Site anında normale dönecek. Emin misiniz?";
      if (!window.confirm(confirmMsg)) return;

      const prev = maintenanceMode;
      setMaintenanceMode(next);
      setMaintenanceBusy(true);
      setMaintenanceErr(null);
      try {
        const updated = await putAdminAppSettings(accessToken, { globalMaintenanceMode: next });
        setMaintenanceMode(updated.globalMaintenanceMode);
        setMaintenanceForcedByEnv(updated.maintenanceForcedByEnv === true);
        notifyRuntimeRefresh();
      } catch (e) {
        setMaintenanceMode(prev);
        setMaintenanceErr(e instanceof Error ? e.message : "Kayıt başarısız");
      } finally {
        setMaintenanceBusy(false);
      }
    },
    [accessToken, maintenanceMode],
  );

  return (
    <div className="space-y-6">
      {loadErr ? (
        <p className="rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-4 py-3 text-sm text-rose-100">{loadErr}</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void reload()}
          className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-2 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
        >
          Canlı veriyi geri yükle
        </button>
      </div>

      <AdminSaveStrip state={saveStrip} detail={saveDetail} />

      {part === "site" ? (
      <>
      {/* Bakım modu — bilinçli olarak toplu kaydetme akışının DIŞINDA:
          bu düğmeye basınca site AYNI ANDA bakıma girer/çıkar, "Ayarları
          kaydet"i beklemez. Acil durum anahtarı budur. */}
      <div className="rounded-2xl border border-[var(--pv-sari-c)] bg-amber-500/[0.05] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>
            <span className="font-semibold text-[var(--pv-yazi)]">Bakım modu</span>
            <span className="mt-0.5 block text-xs text-[var(--pv-soluk)]">
              Değiştirdiğiniz an ziyaretçilere yansır — kaydetmeye gerek yok, anında etkili. Her iki düğme de
              onay ister.
            </span>
          </span>
          <div className="flex overflow-hidden rounded-xl border border-[var(--pv-cizgi)]">
            <button
              type="button"
              disabled={maintenanceBusy}
              onClick={() => void setMaintenance(true)}
              aria-pressed={maintenanceMode}
              className={`px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                maintenanceMode ? "bg-amber-500 text-black" : "bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
              }`}
            >
              Bakım Modu Açık
            </button>
            <button
              type="button"
              disabled={maintenanceBusy}
              onClick={() => void setMaintenance(false)}
              aria-pressed={!maintenanceMode}
              className={`px-4 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                !maintenanceMode ? "bg-emerald-500 text-black" : "bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
              }`}
            >
              Bakım Modu Kapalı
            </button>
          </div>
        </div>
        {maintenanceForcedByEnv ? (
          <p className="mt-2 rounded bg-[var(--pv-sari-z)] px-2 py-1.5 text-xs text-[var(--pv-sari)]">
            ⚠ Sunucudaki acil-durum anahtarı (<code className="rounded bg-[var(--pv-yuzey2)] px-1">MAINTENANCE_MODE</code>) açık —
            bunu kapatsanız bile site bakımda kalır. Normal kullanıma dönmek için bu anahtarı Render panelinden kapatın; bu env yalnızca acil durum içindir.
          </p>
        ) : null}
        {maintenanceErr ? <p className="mt-2 text-xs text-[var(--pv-kirmizi)]">{maintenanceErr}</p> : null}
      </div>

      <AdminMutedBox>
        {advanced
          ? "Analitik, güvenlik sınırları ve genel metinler burada; kaydettiğinizde birkaç saniye içinde uygulanır."
          : "Analitik ve bakım modu. API hız limitleri ve sistem araçları Gelişmiş moddadır."}
      </AdminMutedBox>

      <AdminSection title="Analitik" description="Sayfa görüntüleme raporlamasını açar veya kapatır.">
        <div className="grid gap-5 sm:grid-cols-2">
          <AdminField label="Sayfa analitiği" description="Açıksa oturum açmış kullanıcıların sayfa görüntülemeleri raporlanır (çerez onayı gerekir).">
            <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--pv-yazi)]">
              <input
                type="checkbox"
                checked={analyticsEnabled}
                onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
              />
              Analitiği etkinleştir
            </label>
          </AdminField>
        </div>
      </AdminSection>

      <AdminSection
        title="Bakım modu"
        description="Site genel bakımı artık yalnızca API ana bilgisayarındaki ortam değişkeni ile açılır: MAINTENANCE_MODE=true ve yeniden dağıtım. Yerelde yalnızca makineniz için VITE_MAINTENANCE_MODE=true kullanın (frontend .env)."
        variant="amber"
      >
        <p className="text-sm leading-relaxed text-amber-50/95">
          Veritabanındaki eski &quot;Bakım modu&quot; bayrağı kaldırıldı. Üretimde Vercel / barındırıcı panelinde API için{" "}
          <code className="rounded bg-[var(--pv-yuzey2)] px-1.5 py-0.5 text-xs">MAINTENANCE_MODE=true</code> ayarlayıp yeniden dağıtın.
        </p>
      </AdminSection>

      </>
      ) : null}

      {advanced && part === "advanced" ? (
      <AdminSection
        title="API güvenliği (hız sınırı)"
        description="Aynı IP’den dakikada izin verilen istek sayısı ve tekrarlı ihlalde geçici engel. Çok düşük değerler normal kullanıcıları etkileyebilir."
        variant="sky"
      >
        <div className="grid gap-5 sm:grid-cols-3">
          <AdminField label="Varsayılan (dakika başına)" description="Çoğu API yolu için üst sınır.">
            <input
              type="number"
              min={1}
              className={adminInputClass}
              value={apiDefaultPerMin}
              onChange={(e) => setApiDefaultPerMin(Math.max(1, Number(e.target.value) || 1))}
            />
          </AdminField>
          <AdminField label="İhlal eşiği" description="Kaç kez 429 sonrası IP geçici bloklansın.">
            <input
              type="number"
              min={1}
              className={adminInputClass}
              value={apiAbuseThreshold}
              onChange={(e) => setApiAbuseThreshold(Math.max(1, Number(e.target.value) || 1))}
            />
          </AdminField>
          <AdminField label="Blok süresi (dakika)" description="Geçici IP engelinin süresi.">
            <input
              type="number"
              min={1}
              className={adminInputClass}
              value={apiAbuseBlockMin}
              onChange={(e) => setApiAbuseBlockMin(Math.max(1, Number(e.target.value) || 1))}
            />
          </AdminField>
        </div>
      </AdminSection>
      ) : null}

      {advanced && part === "site" ? (
      <AdminSection
        title="Genel site metinleri"
        description="Üst ve alt bilgide veya ortak bileşenlerde kullanılabilecek kısa metinler (tema destekliyorsa görünür)."
        variant="violet"
      >
        <AdminField label="Üst slogan" description="Ürününüzü tek satırda tanıtan kısa ifade." hint="Örn. Güvenli PDF iş akışı">
          <input
            className={cmsInputClass}
            placeholder="Örn. Belgelerinizi güvenle işleyin"
            value={headerTagline}
            onChange={(e) => setHeaderTagline(e.target.value)}
          />
        </AdminField>
        <AdminField label="Alt bilgi notu" description="Yasal uyarı veya ek bilgi için kısa paragraf.">
          <textarea
            className={`${cmsInputClass} min-h-[72px]`}
            placeholder="Örn. © 2026 Şirket Adı — Tüm hakları saklıdır."
            value={footerNote}
            onChange={(e) => setFooterNote(e.target.value)}
          />
        </AdminField>
      </AdminSection>
      ) : null}

      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setSaveStrip("saving");
          setSaveDetail(null);
          const prevApi =
            fullRef.current.apiSecurity && typeof fullRef.current.apiSecurity === "object" && !Array.isArray(fullRef.current.apiSecurity)
              ? { ...(fullRef.current.apiSecurity as Record<string, unknown>) }
              : {};
          const payload = {
            ...fullRef.current,
            theme,
            defaultLanguage,
            analyticsEnabled,
            freeDailyLimitDisplay,
            apiSecurity: {
              ...prevApi,
              defaultPerMinute: apiDefaultPerMin,
              abuseThreshold: apiAbuseThreshold,
              abuseBlockMinutes: apiAbuseBlockMin,
            },
          };
          const { maintenanceMode: _omitMm, ...flagsWithoutMaint } =
            flagsRef.current as Record<string, unknown>;
          void _omitMm;
          const nextFlags = { ...flagsWithoutMaint };
          const globalElements = {
            headerTagline,
            footerNote,
            tooltips: tooltipsRef.current,
          };
          try {
            await putAdminSettingsPatches(accessToken, {
              "site.settings": payload,
              "global.flags": nextFlags,
              "global.elements": globalElements,
            });
            fullRef.current = payload;
            flagsRef.current = nextFlags;
            setSaveStrip("saved");
            setLoadErr(null);
            notifyRuntimeRefresh();
            window.setTimeout(() => {
              setSaveStrip("idle");
              setSaveDetail(null);
            }, 2800);
          } catch (e) {
            setSaveStrip("error");
            setSaveDetail(e instanceof Error ? e.message : "Kayıt başarısız");
          } finally {
            setBusy(false);
          }
        }}
        className="rounded-xl bg-[var(--pv-dugme)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
      >
        {busy ? "Kaydediliyor…" : "Ayarları kaydet"}
      </button>

      {part === "advanced" ? (
      <>
      {showSystemTOOLS && advanced ? (
        <div className="space-y-3 border-t border-[var(--pv-cizgi)] pt-8">
          <h3 className="text-sm font-semibold text-[var(--pv-yazi)]">Sistem kontrolü</h3>
          <p className="text-[12px] text-[var(--pv-soluk)]">Yedek sürümler, denetim kaydı ve teknik bayraklar — yalnız tam yönetici.</p>
          <SystemControlTab accessToken={accessToken} />
        </div>
      ) : showSystemTOOLS && !advanced ? (
        <AdminMutedBox>Sistem kontrolü (geri alma, denetim) Gelişmiş modda ve yalnız tam yönetici hesabında açılır.</AdminMutedBox>
      ) : (
        <AdminMutedBox>Gelişmiş sistem araçları yalnız tam yönetici hesabında gösterilir.</AdminMutedBox>
      )}
      </>
      ) : null}
    </div>
  );
}

function AnalyticsTab({
  accessToken,
  overview,
  uiMode,
}: {
  accessToken: string;
  overview: AdminOverview | null;
  uiMode: AdminUiMode;
}) {
  const [series, setSeries] = useState<{ date: string; totalOperations: number }[]>([]);
  const [downloadLogs, setDownloadLogs] = useState<AdminDownloadLogRow[]>([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const advanced = uiMode === "advanced";

  useEffect(() => {
    const t = new Date();
    const f = new Date(t);
    f.setUTCDate(f.getUTCDate() - 30);
    setTo(t.toISOString().slice(0, 10));
    setFrom(f.toISOString().slice(0, 10));
  }, []);

  useEffect(() => {
    if (!advanced) {
      return;
    }
    void (async () => {
      const { series: s } = await fetchAdminUsageSeries(accessToken, 30);
      setSeries(s);
    })();
  }, [accessToken, advanced]);

  useEffect(() => {
    void (async () => {
      try {
        const { items } = await fetchAdminDownloadLogs(accessToken, 200);
        setDownloadLogs(items);
      } catch {
        setDownloadLogs([]);
      }
    })();
  }, [accessToken]);

  const pvDay = overview?.pageViewsByDay ?? [];
  const pvHour = overview?.pageViewsTodayByHourUtc ?? [];
  const funnel = overview?.conversionFunnel;

  const [pencere, setPencere] = useState(14);
  const [seciliSeri, setSeciliSeri] = useState("islem");

  /**
   * Grafik verisi tek bir tarih ekseninde birleştirilir. Kaynak diziler farklı
   * uzunlukta gelebiliyor (hiç kayıt olmayan gün satır üretmiyor); eksik günler
   * sıfırla doldurulmazsa grafik yanıltıcı biçimde "delikli" görünür.
   */
  const grafik = useMemo(() => {
    const tarihSet = new Set<string>();
    for (const r of overview?.usageByDay ?? []) tarihSet.add(r.date);
    for (const r of pvDay) tarihSet.add(r.date);
    for (const r of overview?.registrationsByDay ?? []) tarihSet.add(r.date);
    for (const r of overview?.subscriptionSalesByDay ?? []) tarihSet.add(r.date);
    const tarihler = [...tarihSet].sort();

    const islemH = new Map((overview?.usageByDay ?? []).map((r) => [r.date, r.totalOperations]));
    const pvH = new Map(pvDay.map((r) => [r.date, r.count]));
    const kayitH = new Map((overview?.registrationsByDay ?? []).map((r) => [r.date, r.count]));
    const satisH = gunluktToplaMap(
      (overview?.subscriptionSalesByDay ?? []).map((r) => ({ date: r.date, count: r.count })),
    );

    return {
      satirlar: tarihler.map((t) => ({
        etiket: gunEtiketi(t),
        islem: islemH.get(t) ?? 0,
        goruntuleme: pvH.get(t) ?? 0,
        kayit: kayitH.get(t) ?? 0,
        satis: satisH.get(t) ?? 0,
      })),
      islemSerisi: seriHizala(tarihler, islemH),
      pvSerisi: seriHizala(tarihler, pvH),
      kayitSerisi: seriHizala(tarihler, kayitH),
      satisSerisi: seriHizala(tarihler, satisH),
    };
  }, [overview, pvDay]);

  const kIslem = donemKarsilastir(grafik.islemSerisi, 7);
  const kPv = donemKarsilastir(grafik.pvSerisi, 7);
  const kKayit = donemKarsilastir(grafik.kayitSerisi, 7);
  const kSatis = donemKarsilastir(grafik.satisSerisi, 7);

  const araclar = (overview?.mostUsedTOOLS ?? []).map((t) => ({
    ad: pdfToolLabelTr(t.featureKey),
    deger: t.operationsAttributed,
  }));

  return (
    <div className="space-y-8">
      {/* ── 1. KADEME: değeri kanıtlayan ölçüler ───────────────────────── */}
      <section>
        <BolumBasligi ustBaslik="Son 7 gün" baslik="Genel durum" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <OlcuKarti
            etiket="İşlem"
            deger={kIslem.simdi}
            degisimYuzde={kIslem.degisimYuzde}
            karsilastirmaMetni="önceki 7 güne göre"
            egilim={grafik.islemSerisi}
            Simge={Activity}
            bosMetin="Son 7 günde araç kullanımı kaydedilmedi."
          />
          <OlcuKarti
            etiket="Sayfa görüntüleme"
            deger={kPv.simdi}
            degisimYuzde={kPv.degisimYuzde}
            karsilastirmaMetni="önceki 7 güne göre"
            egilim={grafik.pvSerisi}
            Simge={BarChart2}
            bosMetin="Ziyaret kaydı henüz oluşmadı."
          />
          <OlcuKarti
            etiket="Yeni kayıt"
            deger={kKayit.simdi}
            degisimYuzde={kKayit.degisimYuzde}
            karsilastirmaMetni="önceki 7 güne göre"
            egilim={grafik.kayitSerisi}
            Simge={UserPlus}
            bosMetin="Bu dönemde yeni üye kaydı yok."
          />
          <OlcuKarti
            etiket="Tamamlanan ödeme"
            deger={kSatis.simdi}
            degisimYuzde={kSatis.degisimYuzde}
            karsilastirmaMetni="önceki 7 güne göre"
            egilim={grafik.satisSerisi}
            Simge={CreditCard}
            vurgu={kSatis.simdi > 0 ? "basari" : "normal"}
            bosMetin="Bu dönemde tamamlanmış ödeme yok."
          />
        </div>
      </section>

      {/* ── 2. KADEME: seyir ve dönüşüm ─────────────────────────────────── */}
      <section>
        <BolumBasligi ustBaslik="Zaman içinde" baslik="Seyir ve dönüşüm" />
        <div className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
          <EgilimGrafigi
            baslik="Eğilim"
            veri={grafik.satirlar}
            seriler={[
              { id: "islem", etiket: "İşlem", renk: "#22d3ee" },
              { id: "goruntuleme", etiket: "Ziyaret", renk: "#a78bfa" },
              { id: "kayit", etiket: "Kayıt", renk: "#34d399" },
              { id: "satis", etiket: "Ödeme", renk: "#fbbf24" },
            ]}
            seciliSeri={seciliSeri}
            onSeriDegis={setSeciliSeri}
            pencere={pencere}
            onPencereDegis={setPencere}
            bosMetin="Seçilen ölçü için bu aralıkta veri yok. Başka bir ölçü ya da daha geniş bir aralık seçin."
          />
          {funnel ? (
            <Huni
              toplamOran={funnel.rates?.signupToPaid ?? 0}
              basamaklar={[
                {
                  ad: "Kayıtlı kullanıcı",
                  deger: funnel.totalUsers,
                  aciklama: "Huninin girişi",
                },
                {
                  ad: "Değeri yaşadı",
                  deger: funnel.activatedUsers,
                  oran: funnel.rates?.signupToActivation,
                  aciklama: "En az bir işlem yapmış — ödemenin ön koşulu",
                },
                {
                  ad: "Kota duvarına çarptı",
                  deger: funnel.freeTierEverHitLimit,
                  oran: funnel.rates?.activationToWall,
                  aciklama: "Ücretsiz sınırı en az bir kez aşmış",
                },
                {
                  ad: "Ödeme yaptı",
                  deger: funnel.usersWithCompletedCheckout,
                  oran: funnel.rates?.wallToPaid,
                  aciklama: "Ödemesi tamamlanmış kullanıcı",
                },
              ]}
            />
          ) : (
            <BosDurum metin="Huni verisi yüklenemedi." />
          )}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--pv-soluk)]">
          Ücretsiz→ücretli dönüşüm sektörde genelde %2–5 arasında; sert kullanım
          sınırı olan ürünlerde %15'e kadar çıkabiliyor. Oran düşükse önce hangi
          basamakta kaybettiğimize bakılmalı — ödemeden önceki adımlar zayıfsa
          fiyat değiştirmenin faydası olmaz.
        </p>
      </section>

      <ToolUsageSummary accessToken={accessToken} />

      {/* ── 3. KADEME: kırılımlar ──────────────────────────────────────── */}
      <section>
        <BolumBasligi ustBaslik="Kırılımlar" baslik="Neyi, kim kullanıyor" />
        <div className="grid gap-3 lg:grid-cols-2">
          <KirilimGrafigi
            baslik={`En çok kullanılan araçlar${overview?.mostUsedTOOLSAllTimeFallback ? " (tüm zamanlar)" : " (son 30 gün)"}`}
            veri={araclar}
            bosMetin="Henüz araç kullanımı kaydedilmedi. Kullanıcılar araç çalıştırdıkça burası dolar."
          />
          <KirilimGrafigi
            baslik="Ülkeye göre kullanıcı"
            renk="#a78bfa"
            veri={(overview?.geo.topCountries ?? []).map((c) => ({ ad: c.country, deger: c.count }))}
            bosMetin="Ülke bilgisi zamanla dolar; fatura adımında kaydedilir."
          />
        </div>
      </section>

      {/* ── 4. KADEME: ham veri ve dışa aktarma (isteyen açar) ─────────── */}
      <section className="space-y-3">
        <BolumBasligi ustBaslik="Ayrıntı" baslik="Ham kayıtlar" />

        <Katlanir
          baslik="Şu an sitede"
          aciklama={`Son ${overview?.presenceWindowMinutes ?? 5} dakikada etkin oturumlar`}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <OlcuKarti etiket="Toplam oturum" deger={overview?.distinctSessionsActiveNow ?? 0} />
            <OlcuKarti etiket="Üye" deger={overview?.registeredUsersActiveNow ?? 0} />
            <OlcuKarti etiket="Misafir" deger={overview?.anonymousSessionsActiveNow ?? 0} />
          </div>
        </Katlanir>

        {advanced && pvHour.length > 0 && (
          <Katlanir baslik="Bugünkü ziyaretler (UTC saat)" aciklama="Saat bazında dağılım">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pvHour} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="hour" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    contentStyle={{ background: "#0b1220", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="count" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Katlanir>
        )}

        <Katlanir baslik="İndirme kayıtları" aciklama="Son indirme işlemleri ve kanıt dosyaları">
          {downloadLogs.length === 0 ? (
            <BosDurum metin="Henüz indirme kaydı yok." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--pv-cizgi)] text-[11px] uppercase tracking-wide text-[var(--pv-soluk)]">
                    <th className="py-2 pr-3 font-semibold">Zaman</th>
                    <th className="py-2 pr-3 font-semibold">Araç</th>
                    <th className="py-2 pr-3 font-semibold">Kullanıcı</th>
                    <th className="py-2 pr-3 font-semibold">Durum</th>
                    <th className="py-2 font-semibold">Kanıt</th>
                  </tr>
                </thead>
                <tbody>
                  {downloadLogs.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--pv-cizgi)] hover:bg-[var(--pv-yuzey)]">
                      <td className="py-2 pr-3 font-mono text-[11px] text-[var(--pv-soluk)]">
                        {row.createdAt.slice(0, 19).replace("T", " ")}
                      </td>
                      <td className="py-2 pr-3 text-[var(--pv-yazi)]">{pdfToolLabelTr(row.toolId)}</td>
                      <td className="max-w-[200px] truncate py-2 pr-3 text-[var(--pv-yazi)]">{row.userEmail}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            String(row.status).toUpperCase() === "SUCCESS"
                              ? "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]"
                              : "bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)]"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-2">
                        <button
                          type="button"
                          className="rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pv-yazi)] transition hover:border-[var(--pv-ana)] hover:text-[var(--pv-ana)]"
                          onClick={() => void downloadAdminDownloadLogProof(accessToken, row.id)}
                        >
                          İndir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Katlanir>

        <ContractReviewAdminSection accessToken={accessToken} />
        <DisputeAdminSection accessToken={accessToken} />

        {advanced && (
          <Katlanir baslik="CSV dışa aktarma" aciklama="Seçilen tarih aralığı için kullanım dökümü">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2 text-[12px] font-semibold text-[var(--pv-yazi)]"
              />
              <span className="text-[var(--pv-soluk)]">→</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2 text-[12px] font-semibold text-[var(--pv-yazi)]"
              />
              <button
                type="button"
                onClick={async () => {
                  await downloadUsageExport(accessToken, from, to);
                }}
                className="rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-[12px] font-bold text-white transition hover:from-cyan-500 hover:to-blue-500"
              >
                Kullanım CSV indir
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--pv-soluk)]">
              Satırlar: kullanıcı başına günlük kullanım, işlem sayıları ve son kullanılan araç.
            </p>
          </Katlanir>
        )}

        {advanced && series.length > 0 && (
          <Katlanir baslik="Ham kullanım serisi (API)" aciklama="Son 30 gün, sunucudan gelen dizi">
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={series.map((r) => ({ etiket: gunEtiketi(r.date), v: r.totalOperations }))}
                  margin={{ top: 8, right: 8, bottom: 0, left: -20 }}
                >
                  <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                  <XAxis dataKey="etiket" tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={20} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} width={40} />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    contentStyle={{ background: "#0b1220", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 12, fontSize: 12 }}
                  />
                  <Bar dataKey="v" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Katlanir>
        )}
      </section>

      <AdminMutedBox>
        Bu sekme <strong className="text-[var(--pv-yazi)]">salt okunur</strong> raporlardır. Yükseltme
        düğmesi ve açıklama metinlerini düzenlemek için{" "}
        <strong className="text-[var(--pv-yazi)]">Araçlar</strong> sekmesini kullanın.
        {!advanced ? " Saat grafiği, ham seri ve CSV dışa aktarma Gelişmiş moddadır." : null}
      </AdminMutedBox>
    </div>
  );
}

function AuditLogTab({ accessToken }: { accessToken: string }) {
  const [rows, setRows] = useState<AdminAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const { items } = await fetchAdminAuditLog(accessToken, 300);
        setRows(items);
      } catch {
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, [accessToken]);

  const filtered = q.trim()
    ? rows.filter(
        (r) =>
          r.userEmail.toLowerCase().includes(q.toLowerCase()) ||
          r.action.toLowerCase().includes(q.toLowerCase()) || describeAction(r.action).toLowerCase().includes(q.toLowerCase()) ||
          r.summary.toLowerCase().includes(q.toLowerCase()),
      )
    : rows;

  const fmtDate = (s: string) =>
    new Date(s).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });

  const actionColor = (action: string) => {
    if (action.includes("delete") || action.includes("reset")) return "text-[var(--pv-kirmizi)]";
    if (action.includes("create") || action.includes("grant")) return "text-[var(--pv-yesil)]";
    if (action.includes("update") || action.includes("patch") || action.includes("put")) return "text-[var(--pv-ana)]";
    if (action.includes("block")) return "text-[var(--pv-sari)]";
    return "text-[var(--pv-yazi)]";
  };

  return (
    <div className="space-y-4">
      <AdminMutedBox>
        Tüm yönetici değişiklikleri bu günlükte kayıt altına alınır. Salt okunurdur.
      </AdminMutedBox>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="E-posta, işlem veya özet ara…"
          className="flex-1 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-3 py-2 text-sm text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)] focus:outline-none focus:ring-1 focus:ring-cyan-500/50"
        />
        <span className="shrink-0 text-xs text-[var(--pv-soluk)]">{filtered.length} kayıt</span>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--pv-ana)] border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--pv-soluk)]">Kayıt bulunamadı.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--pv-cizgi)]">
          <table className="w-full min-w-[700px] text-xs">
            <thead>
              <tr className="border-b border-[var(--pv-cizgi)] text-left text-[var(--pv-soluk)]">
                <th className="px-4 py-2.5 font-semibold">Tarih</th>
                <th className="px-4 py-2.5 font-semibold">Kullanıcı</th>
                <th className="px-4 py-2.5 font-semibold">İşlem</th>
                <th className="px-4 py-2.5 font-semibold">Hedef</th>
                <th className="px-4 py-2.5 font-semibold">Özet</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id} className="border-b border-[var(--pv-cizgi)] hover:bg-[var(--pv-yuzey)]">
                  <td className="px-4 py-2 font-mono text-[var(--pv-soluk)] whitespace-nowrap">{fmtDate(row.createdAt)}</td>
                  <td className="px-4 py-2 text-[var(--pv-yazi)] whitespace-nowrap">{row.userEmail}</td>
                  <td className={`px-4 py-2 font-semibold whitespace-nowrap ${actionColor(row.action)}`} title={row.action}>{describeAction(row.action)}</td>
                  <td className="max-w-[140px] truncate px-4 py-2 font-mono text-[var(--pv-soluk)]">{row.targetKey ?? "—"}</td>
                  <td className="max-w-[280px] truncate px-4 py-2 text-[var(--pv-yazi)]">{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
