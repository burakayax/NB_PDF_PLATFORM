/**
 * ARAÇ BULUCU ROBOT — ziyaretçi ne yapmak istediğini yazar, doğru araca yönlendirilir.
 * Yapay zekâ yoktur; eşleştirme tarayıcıda yapılır. Yalnız ANLAŞILAMAYAN cümleler (kişisel veri izi
 * taşımayanlar) isimsiz olarak deftere yazılır; Patron panelden bunları araca bağlar (bkz. assistantApi.ts).
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, SendHorizontal, X } from "lucide-react";
import { fetchPlans, type FeatureKey, type PlanDefinition } from "../../api/subscription";
import { COOKIE_CONSENT_CHANGED_EVENT, isCookieConsentDecided } from "../../hooks/useCookieConsent";
import { useAiNotOpen } from "../../lib/aiAvailability";
import { trackGAEvent } from "../../lib/analytics";
import { ON_DEVICE_TOOLS } from "../../lib/onDeviceTools";
import { HUES, TOOLS, TOOL_HUE, type Tool } from "../../lib/toolCatalog";
import { accessLine } from "../../lib/toolFinder/access";
import { loadLearnedRules, reportMiss } from "../../lib/toolFinder/assistantApi";
import { findTools } from "../../lib/toolFinder/engine";
import { SITE_PAGES, targetHref, targetKind, targetSectionId } from "../../lib/linkTargets";
import { NOT_OFFERED, type TopicId } from "../../lib/toolFinder/lexicon";
import { SITUATIONS } from "../../lib/toolFinder/situations";
import { RobotMascot } from "./RobotMascot";
import { FollowUsRow } from "../common/FollowUsRow";
import { useHeaderSlot } from "./useHeaderSlot";
import { useTuckAway } from "./useTuckAway";
import "./assistant.css";

/** Ziyaret boyunca bir kez kendiliğinden açılır; kapatılırsa o ziyarette tekrar açılmaz. */
const SEEN_KEY = "nb-assistant-seen";
const AUTO_OPEN_MS = 1800;
/** Telefondaki küçük balon bu süre sonunda kendiliğinden toplanır. */
const TEASER_MS = 12000;

type Mode = "closed" | "teaser" | "open";
type Action = { label: string; run: () => void };
type Message = { id: number; from: "user" | "bot"; text: string; toolIds?: string[]; action?: Action; social?: boolean };

export type ToolAssistantProps = {
  language: "tr" | "en";
  onOpenTool: (id: FeatureKey) => void;
  onContact: () => void;
  onOpenPrivacy: () => void;
  /** false: robot kendiliğinden açılmaz, yalnız köşede düğme olarak durur (panel). */
  autoOpen?: boolean;
};

const QUICK: { id: string; tr: string; en: string }[] = [
  { id: "merge", tr: "Birleştirmek", en: "Merge" },
  { id: "split", tr: "Bölmek / sayfa almak", en: "Split" },
  { id: "compress", tr: "Küçültmek", en: "Compress" },
  { id: "pdf-to-word", tr: "Word'e çevirmek", en: "To Word" },
  { id: "image-to-pdf", tr: "Fotoğrafı PDF yapmak", en: "Photo to PDF" },
  { id: "pdf-imzala", tr: "İmzalamak", en: "Sign" },
  { id: "pdf-duzenle", tr: "Yazı değiştirmek", en: "Edit text" },
  { id: "cv-olustur", tr: "CV hazırlamak", en: "Make a CV" },
];

const byId = new Map<string, Tool>(TOOLS.map((t) => [t.id, t]));

const readSeen = (): boolean => {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* depolama kapalıysa her açılışta gösterilir */
  }
};

export function ToolAssistant({ language, onOpenTool, onContact, onOpenPrivacy, autoOpen = true }: ToolAssistantProps) {
  const tr = language === "tr";
  const aiNotOpen = useAiNotOpen();
  const [mode, setMode] = useState<Mode>("closed");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [plans, setPlans] = useState<PlanDefinition[] | null>(null);
  const nextId = useRef(1);
  const [launcher, setLauncher] = useState<HTMLDivElement | null>(null);
  const slot = useHeaderSlot();
  const tuck = useTuckAway(slot ? null : launcher);
  const lastQuestion = useRef<HTMLParagraphElement>(null);

  const open = useCallback(() => {
    markSeen();
    setMode("open");
    trackGAEvent("assistant_open");
  }, []);
  const close = useCallback(() => {
    markSeen();
    setMode("closed");
  }, []);

  useEffect(() => {
    if (!autoOpen || readSeen()) return;
    let timer = 0;
    // Çerez kutusu dururken açılmaz: ikisi üst üste binmesin.
    const schedule = () => {
      if (timer || !isCookieConsentDecided()) return;
      timer = window.setTimeout(() => {
        if (readSeen()) return;
        markSeen();
        // Telefonda (dik ya da yatay: kısa ekran) tam pencere sayfayı kapatır (arama motorları da cezalandırır): küçük bir balon açılır.
        const narrow = window.matchMedia("(max-width: 639px), (max-height: 520px)").matches;
        setMode((m) => (m === "closed" ? (narrow ? "teaser" : "open") : m));
      }, AUTO_OPEN_MS);
    };
    schedule();
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, schedule);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, schedule);
      window.clearTimeout(timer);
    };
  }, [autoOpen]);

  // Robot açıkken "uygulamayı yükle" kutusu bekler (aynı köşe).
  useEffect(() => {
    if (mode === "closed") return;
    document.documentElement.classList.add("nb-assistant-open");
    return () => document.documentElement.classList.remove("nb-assistant-open");
  }, [mode]);

  useEffect(() => {
    if (mode !== "teaser") return;
    const timer = window.setTimeout(() => setMode("closed"), TEASER_MS);
    return () => window.clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (mode !== "open" || plans) return;
    fetchPlans().then(setPlans).catch(() => undefined);
  }, [mode, plans]);

  useEffect(() => {
    if (mode === "open") void loadLearnedRules();
  }, [mode]);

  useEffect(() => {
    if (mode !== "open") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, close]);

  useEffect(() => {
    // Sorunun başına kaydır: uzun cevap alttan değil, ilk satırından okunsun.
    if (messages.length) lastQuestion.current?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  }, [messages]);

  const openTool = (id: string) => {
    trackGAEvent("assistant_tool_click", { tool: id });
    close();
    onOpenTool(id as FeatureKey);
  };

  const scrollToSection = (id: string) => {
    close();
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** Patron'un seçtiği sayfaya git: bölümse aynı sayfada kaydır, değilse adrese geç. */
  const goTarget = (target: string) => {
    close();
    const section = targetSectionId(target);
    if (section === "contact") return onContact();
    if (section && document.getElementById(section)) {
      document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const href = targetHref(target, language);
    if (!href) return;
    if (targetKind(target) === "url") window.open(href, "_blank", "noopener,noreferrer");
    else window.location.assign(href);
  };

  const targetLabel = (target: string): string => {
    const kind = targetKind(target);
    const page = kind === "page" ? SITE_PAGES.find((p) => `page:${p.key}` === target) : undefined;
    if (page) return tr ? `${page.tr} sayfasına git` : `Go to ${page.en}`;
    return tr ? "Sayfayı aç" : "Open the page";
  };

  const topicReply = (topic: TopicId): Omit<Message, "id" | "from"> => {
    switch (topic) {
      case "social":
        return { text: tr ? "PDF Platform sosyal medyada! Size en yakın olanı seçin:" : "PDF Platform is on social media! Pick your favourite:", social: true };
      case "greeting":
        return { text: tr ? "Merhaba! Dosyanızla ne yapmak istediğinizi bir cümleyle yazın, doğru aracı göstereyim." : "Hello! Tell me in one sentence what you want to do with your file and I'll point you to the right tool." };
      case "thanks":
        return { text: tr ? "Rica ederim! Başka bir işiniz olursa buradayım." : "You're welcome! I'm here if you need anything else." };
      case "price":
        return {
          text: tr ? "Birçok araç ücretsiz. Ücretli planları ve fiyatları buradan görebilirsiniz." : "Many tools are free. You can see the paid plans and prices here.",
          action: { label: tr ? "Fiyatlara git" : "See pricing", run: () => scrollToSection("pricing") },
        };
      case "membership":
        return {
          text: tr ? "Birçok araç üyelik istemeden çalışır; bazıları ücretsiz hesap ya da ücretli plan ister. Aracı yazarsanız hangisi olduğunu söylerim." : "Many tools work without an account; some need a free account or a paid plan. Name a tool and I'll tell you which.",
          action: { label: tr ? "Tüm araçları gör" : "See all tools", run: () => scrollToSection("tools") },
        };
      case "privacy":
        return {
          text: tr ? "Bazı araçlar dosyanızı hiç yüklemeden cihazınızda çalışır, bazıları işlem için sunucuya gönderir. Araç araç ayrıntısı gizlilik metnimizde." : "Some tools run on your device without uploading, others send the file to our server for processing. The per-tool details are in our privacy policy.",
          action: { label: tr ? "Gizlilik metnini aç" : "Open privacy policy", run: () => { close(); onOpenPrivacy(); } },
        };
      case "contact":
        return {
          text: tr ? "Destek, iade ve diğer konular için bize yazabilirsiniz." : "Write to us for support, refunds or anything else.",
          action: { label: tr ? "İletişim formunu aç" : "Open contact form", run: () => { close(); onContact(); } },
        };
    }
  };

  const answer = (text: string): Omit<Message, "id" | "from"> => {
    const result = findTools(text);
    // Google Analytics'e yazılan metin gitmez; yalnız sonucun türü sayılır.
    // Robot anlayamazsa cümle, panelde Patron'a gösterilmek üzere isimsiz deftere yazılır.
    if (result.kind === "none" || result.kind === "guess") reportMiss(text);
    trackGAEvent("assistant_query", { result: result.kind, tool: result.kind === "tools" || result.kind === "taught" ? result.ids[0] : undefined });
    switch (result.kind) {
      case "taught": {
        const href = result.target ? targetHref(result.target, language) : null;
        return {
          text: result.answer || (tr ? "Memnuniyetle! İşte aradığınız:" : "Happy to help! Here you go:"),
          toolIds: result.ids.length > 0 ? result.ids : undefined,
          action: href ? { label: targetLabel(result.target), run: () => goTarget(result.target) } : undefined,
        };
      }
      case "tools":
        return {
          text: result.ids.length > 1
            ? tr ? "Memnuniyetle! İhtiyacınıza en uygun araç ilki; diğerleri de işinize yarayabilir." : "Happy to help! The first tool fits best; the others may help too."
            : tr ? "Memnuniyetle! İhtiyacınız olan araç bu:" : "Happy to help! This is the tool you need:",
          toolIds: result.ids,
        };
      case "advice":
        return { text: SITUATIONS.find((s) => s.id === result.id)![language], toolIds: result.ids };
      case "guess":
        return { text: tr ? "Tam emin olamadım; aradığınız bunlardan biri olabilir. Değilse biraz farklı yazar mısınız?" : "I'm not sure; it may be one of these. If not, could you rephrase?", toolIds: result.ids };
      case "convert-ask":
        return { text: tr ? "Hangi biçime çevirmek istiyorsunuz? Birini seçin ya da yazın (ör. “PDF'yi Excel'e”)." : "Which format do you want? Pick one or type it (e.g. “PDF to Excel”).", toolIds: result.ids };
      case "not-offered":
        return { text: NOT_OFFERED[result.id][language], toolIds: result.ids };
      case "topic":
        return topicReply(result.id);
      case "none":
        return {
          text: tr ? "Bunu tam anlayamadım. Biraz farklı yazar mısınız? Örneğin “sayfaları ayırmak” ya da “dosyayı küçültmek”." : "I didn't quite get that. Could you rephrase? For example “split pages” or “make the file smaller”.",
          action: { label: tr ? "Tüm araçları gör" : "See all tools", run: () => scrollToSection("tools") },
        };
    }
  };

  const send = (text: string, reply = answer(text)) => {
    const userId = nextId.current++;
    const botId = nextId.current++;
    setMessages((m) => [...m, { id: userId, from: "user", text }, { id: botId, from: "bot", ...reply }]);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    send(text);
  };

  const pickQuick = (id: string, label: string) =>
    send(label, { text: tr ? "Memnuniyetle! İhtiyacınız olan araç bu:" : "Happy to help! This is the tool you need:", toolIds: [id] });

  const card = (id: string) => {
    const tool = byId.get(id);
    if (!tool) return null;
    const hue = HUES[TOOL_HUE[id] ?? "violet"];
    const access = accessLine(tool, plans, tr, aiNotOpen);
    const paid = access.tone !== "guest" && access.tone !== "account";
    return (
      <button
        key={id}
        type="button"
        onClick={() => openTool(id)}
        className="group block w-full rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-left transition hover:border-cyan-400/50 hover:bg-white/[0.07]"
      >
        <span className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${hue.tile}`}>
            <tool.Icon className={`h-5 w-5 ${hue.icon}`} aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-bold text-white">{tool[language].name}</span>
            <span className="block text-[12.5px] leading-snug text-slate-300">{tool[language].desc}</span>
          </span>
        </span>
        <span className={`mt-2 block text-[12.5px] font-semibold leading-snug ${paid ? "text-amber-300" : "text-emerald-300"}`}>{access.text}</span>
        {access.detail ? <span className="mt-0.5 block text-[11.5px] leading-snug text-slate-400">{access.detail}</span> : null}
        {ON_DEVICE_TOOLS.has(id) ? (
          <span className="mt-0.5 block text-[11.5px] text-slate-400">{tr ? "Dosyanız cihazınızdan çıkmaz." : "Your file stays on your device."}</span>
        ) : null}
        <span className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-bold text-cyan-300">
          {tr ? "Araca git" : "Open tool"}
          <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </button>
    );
  };

  const title = tr ? "PDF Platform Araç Asistanı" : "PDF Platform Tool Assistant";

  const teaser = (className: string) => (
    <div className={`nb-assistant-in flex w-[220px] items-start gap-1 rounded-2xl border border-white/15 bg-slate-900 py-2 pl-3 pr-1 shadow-xl ${className}`}>
      <button type="button" onClick={open} className="text-left text-[13px] font-semibold leading-snug text-white">
        {tr ? "Ne yapmak istiyorsunuz? Doğru aracı göstereyim." : "What do you want to do? I'll find the tool."}
      </button>
      <button type="button" onClick={close} aria-label={tr ? "Kapat" : "Close"} className="-mt-1 flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center text-slate-400 hover:text-white">
        <X className="pointer-events-none h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );

  // Telefon/tablet: üst çubuktaki yerinde durur, hiçbir içeriği örtmez.
  const docked = slot
    ? createPortal(
        <div data-theme="dark" className="relative">
          <button type="button" onClick={open} aria-label={title} title={title} className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-400/10 active:scale-95">
            <RobotMascot className="h-7 w-7" />
          </button>
          {mode === "teaser" ? teaser("fixed right-3 top-[calc(var(--promo-h,0px)+4rem)] z-[56]") : null}
        </div>,
        slot,
      )
    : null;

  return (
    <div data-theme="dark">
      {mode !== "open" ? docked ?? (
        <div ref={setLauncher} style={mode === "closed" && tuck ? { transform: `translateX(${tuck}px)` } : undefined} className="nb-assistant-launcher nb-above-cookie transition-transform duration-200 fixed bottom-[max(4.25rem,calc(env(safe-area-inset-bottom)+4rem))] right-3 z-[56] flex items-end gap-2 sm:bottom-24 sm:right-6">
          {mode === "teaser" ? teaser("mb-1 rounded-br-sm") : null}
          <button type="button" onClick={open} aria-label={title} title={title} className="relative flex h-14 w-14 items-center justify-center rounded-full transition hover:scale-105 active:scale-95 sm:h-16 sm:w-16">
            <span className="nb-assistant-halo absolute inset-1 rounded-full bg-cyan-400/40" aria-hidden="true" />
            <RobotMascot className="relative h-full w-full drop-shadow-[0_8px_18px_rgba(34,211,238,0.45)]" />
          </button>
        </div>
      ) : (
        <section
          role="dialog"
          aria-label={title}
          className="nb-assistant-in nb-above-cookie fixed inset-x-2 bottom-2 z-[58] flex max-h-[75dvh] flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950 text-slate-100 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.75)] sm:inset-x-auto sm:bottom-6 sm:right-6 sm:max-h-[min(640px,80dvh)] sm:w-[380px]"
        >
          <header className="flex items-center gap-3 border-b border-white/10 bg-gradient-to-r from-cyan-500/15 via-indigo-500/15 to-purple-500/15 px-4 py-3">
            <RobotMascot className="h-11 w-11 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-black text-white">{title}</p>
              <p className="text-[12px] text-slate-300">{tr ? "Doğru aracı birlikte bulalım" : "Let's find the right tool"}</p>
            </div>
            <button type="button" onClick={close} aria-label={tr ? "Kapat" : "Close"} className="relative z-10 flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-full text-slate-300 hover:bg-white/10 hover:text-white">
              <X className="pointer-events-none h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
            <div className="rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/20 via-indigo-500/20 to-fuchsia-500/20 px-4 py-4 text-center">
              <p className="text-[19px] font-black leading-tight text-white">{tr ? "Hoş geldiniz! ✨" : "Welcome! ✨"}</p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-200">
                {tr
                  ? "Ne yapmak istediğinizi bir cümleyle söyleyin, doğru aracı saniyeler içinde önünüze getireyim."
                  : "Just tell me what you want to do with your file, and I'll bring you the right tool in seconds."}
              </p>
              <p className="mt-2.5 text-[13px] font-bold text-cyan-200">{tr ? "Bugün ne yapalım?" : "What shall we do today?"}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((q) => (
                <button key={q.id} type="button" onClick={() => pickQuick(q.id, q[language])} className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1.5 text-[12.5px] font-semibold text-cyan-100 transition hover:bg-cyan-400/20">
                  {q[language]}
                </button>
              ))}
            </div>
            {messages.map((m, i) =>
              m.from === "user" ? (
                <p key={m.id} ref={i === messages.length - 2 ? lastQuestion : undefined} className="ml-auto w-fit max-w-[88%] break-words rounded-2xl rounded-tr-sm bg-indigo-600 px-3 py-2 text-[13.5px] leading-snug text-white">
                  {m.text}
                </p>
              ) : (
                <div key={m.id} className="space-y-2">
                  <p className="w-fit max-w-[92%] whitespace-pre-line rounded-2xl rounded-tl-sm bg-white/[0.07] px-3 py-2 text-[13.5px] leading-snug">{m.text}</p>
                  {m.social ? <FollowUsRow language={language} showAll /> : null}
                  {m.toolIds?.map(card)}
                  {m.action ? (
                    <button type="button" onClick={m.action.run} className="rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-[12.5px] font-bold text-cyan-300 hover:bg-white/10">
                      {m.action.label}
                    </button>
                  ) : null}
                </div>
              ),
            )}
          </div>

          <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-white/10 p-2.5">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={200}
              enterKeyHint="send"
              aria-label={tr ? "Ne yapmak istiyorsunuz?" : "What do you want to do?"}
              placeholder={tr ? "Örn. sayfaları ayrı ayrı almak" : "e.g. split my pages"}
              className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2.5 text-[16px] text-white placeholder:text-slate-500 focus:border-cyan-400/60 focus:outline-none sm:text-[14px]"
            />
            <button type="submit" aria-label={tr ? "Gönder" : "Send"} disabled={!draft.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 text-white disabled:opacity-40">
              <SendHorizontal className="h-5 w-5" aria-hidden="true" />
            </button>
          </form>
          <p className="px-4 pb-2.5 text-center text-[11.5px] leading-snug text-amber-300">
            {tr
              ? "Yanıtlayamadığım soruları, kendimi geliştirmek için adınız olmadan kaydediyorum. Lütfen kişisel bilgilerinizi yazmayın."
              : "Questions I can't answer are saved anonymously to improve the assistant. Please don't type personal information."}
          </p>
        </section>
      )}
    </div>
  );
}
