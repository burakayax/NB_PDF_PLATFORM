import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, CloudOff, Download, ExternalLink, FileCheck2, FileText, Linkedin, Mail, MessageCircle, MonitorSmartphone, Printer, Send, Share2, ShieldCheck, X } from "lucide-react";
import { ToolRating } from "./ToolRating";
import { FollowUsRow } from "./FollowUsRow";
import { markToolUsed } from "../../lib/toolRatingMemory";
import { notifyFileTaken } from "../../lib/fileTaken";
import type { Language } from "../../i18n/landing";
import { trackFunnelEvent, trackGAEvent } from "../../lib/analytics";
import { NATIVE_SAVE_DIALOG } from "../../api";
import { ChainNext } from "../chain/ChainNext";
import { addOutput, trackPanel } from "../../lib/chain/store";
import { normalizeToolSlug, slugFromPath } from "../../lib/chain/navigate";
import { decidePrint, deviceClass, detectPrintEnv, type PrintDecision } from "../../lib/printPolicy";
import { cancelPrint, printBlob } from "../../lib/printBlob";
import { CountUp, CelebrationBurst, formatBytes } from "./motionBits";

/**
 * TÜM araçların ortak "işlem bitti" ekranı.
 *
 * Referans tasarım PDF Kırp'tır: yeşil çerçeveli büyük panel, tik dairesi,
 * "PDF hazır" başlığı (yanında belge-tik simgesi) ve İndir · Paylaş · Aç · Kapat düğmeleri. Yeni bir
 * araç eklendiğinde sonuç ekranı için BU bileşen kullanılmalıdır; araca özel
 * ayrı bir sonuç kutusu yazılmamalıdır.
 *
 * `subtitle` verilmezse çıktının nerede üretildiğine göre dürüst bir alt metin
 * seçilir: cihazda işlenen araçlarda "dosyan cihazından çıkmadı", sunucuda
 * işlenenlerde bu iddia edilmez.
 */
export type ToolResultPanelProps = {
  blob: Blob;
  filename: string;
  language: Language;
  /** Çıktı cihazda mı üretildi (gizlilik cümlesi yalnız o zaman gösterilir). */
  processedOnDevice?: boolean;
  /** Alt metni tamamen değiştirmek için. */
  subtitle?: string;
  onClose: () => void;
  /** Düğmelerin altına eklenen içerik (ör. sıradaki araç önerileri, üyelik kartı). */
  children?: ReactNode;
  /** "Aç" düğmesini gizler — ör. ZIP çıktısı tarayıcı sekmesinde önizlenemez. */
  hideOpen?: boolean;
  /** Varsayılan başlığın («PDF hazır» vb.) yerine geçer. */
  heading?: string;
  /** false: dosya indirilmeden kapatırken uyarı gösterilmez (dosya asıl çıktı değilse). */
  confirmClose?: boolean;
  /** true: İndir / Paylaş / Aç düğmeleri gösterilmez (sonuç bir dosya değilse). */
  hideFileActions?: boolean;
  /**
   * Araç kimliği — verilirse işlem bitiminde tek soruluk puanlama gösterilir.
   *
   * Bu an kasıtlı seçildi: kullanıcı sonucu yeni gördü, işe yarayıp yaramadığını
   * biliyor. Aynı soruyu sayfanın bir köşesinde sormak çok daha az yanıt alıyor.
   */
  ratingToolSlug?: string;
  /** Standart düğmelerin yanına eklenen araca özel düğmeler (ör. «Düzenlemeye Dön»). */
  extraActions?: ReactNode;
  /** true: «Yazdır» düğmesi hiçbir koşulda çıkmaz (video/ses kabuğu gibi). */
  hidePrint?: boolean;
  /** true: gelişmiş açılış hareketi (kutlama, sayaç, sıralı giriş). Şimdilik yalnız deneme araçlarında. */
  motionPlus?: boolean;
};

const L = {
  tr: {
    ready: "PDF'iniz Hazır",
    readyGeneric: "Dosyanız Hazır",
    deviceBadges: ["Cihazında işlendi", "Sunucuya yüklenmedi", "Gizli"],
    subServer: "İşlem tamamlandı. İndir'e basınca dosya doğrudan indirme klasörüne iner.",
    download: "İndir",
    downloaded: "İndirildi",
    downloadAgain: "Tekrar indir",
    closeConfirm: "İndirmeden kapat?",
    share: "Paylaş",
    print: "Yazdır",
    printing: "Hazırlanıyor…",
    printTooBig: "Bu dosya cihazda yazdırmak için çok büyük. İndirip yazdırabilirsiniz.",
    printTooMany: "Çok sayfalı; telefonda doğrudan yazdırılamıyor. İndirip yazdırabilirsiniz.",
    printError: "Yazdırma başlatılamadı. İndirip yazdırabilirsiniz.",
    printIos: "Yazdırma ekranı açılmazsa: Paylaş düğmesi, ardından «Yazdır».",
    printTrueSize: "Gerçek boyut için yazdırma ekranında ölçeği %100 seçin (Sayfaya sığdır kapalı).",
    open: "Aç",
    close: "Kapat",
  },
  en: {
    ready: "Your PDF is ready",
    readyGeneric: "Your file is ready",
    deviceBadges: ["Processed on your device", "Never uploaded", "Private"],
    subServer: "All done — hit Download and the file goes straight to your downloads folder.",
    download: "Download",
    downloaded: "Downloaded",
    downloadAgain: "Download again",
    closeConfirm: "Close without saving?",
    share: "Share",
    print: "Print",
    printing: "Preparing…",
    printTooBig: "This file is too large to print on your device. You can download it and print it.",
    printTooMany: "Too many pages to print directly on a phone. You can download it and print it.",
    printError: "Could not start printing. You can download it and print it.",
    printIos: "If the print screen does not open: tap Share, then “Print”.",
    printTrueSize: "For true size, choose 100% scale in the print dialog (turn off Fit to page).",
    open: "Open",
    close: "Close",
  },
};

/**
 * Başlıkta soldan sağa geçen küçük dalga: harfler sırayla hafifçe yükselir, kısa bir aradan sonra tekrarlar.
 * Tüm harfler aynı süreli CSS animasyonunu kullanır, yalnız başlangıçları kayar; böylece sıra her turda
 * ilk harften başlar. İlk tur, sonuç ekranı yerine otursun diye kısa bir beklemeyle başlar.
 */
const WAVE_CSS = `
@keyframes result-title-wave { 0%, 18%, 100% { transform: translateY(0); } 9% { transform: translateY(-5px); } }
.result-title-wave { display: inline-block; white-space: pre; animation: result-title-wave 2.9s ease-in-out infinite both; }
@media (prefers-reduced-motion: reduce) { .result-title-wave { animation: none; } }
`;

function WaveText({ text }: { text: string }) {
  return (
    <span>
      <style>{WAVE_CSS}</style>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {Array.from(text).map((ch, i) => (
          <span key={`${i}-${ch}`} className="result-title-wave" style={{ animationDelay: `${600 + i * 70}ms` }}>
            {ch}
          </span>
        ))}
      </span>
    </span>
  );
}

function isShareSupported(blob: Blob, filename: string): boolean {
  const nav = navigator as Navigator & {
    canShare?: (d: { files: File[] }) => boolean;
    share?: unknown;
  };
  if (typeof nav.share !== "function") {
    return false;
  }
  try {
    return !!nav.canShare?.({ files: [new File([blob], filename, { type: blob.type })] });
  } catch {
    return false;
  }
}

/**
 * "Aç" yeni sekmede açar; tarayıcı yalnız PDF, görsel ve düz metni gösterebilir.
 * Word / PowerPoint / Excel / ZIP gibi dosyalarda "Aç" dosyayı sessizce İNDİRİRDİ
 * (kullanıcı "aç dedim, indirdi" diye şaşırıyordu) — bu türlerde düğme hiç çıkmaz.
 */
function canOpenInBrowser(filename: string): boolean {
  return /\.(pdf|png|jpe?g|webp|gif|svg|txt|mp4|webm|mp3|wav|m4a|ogg|flac)$/i.test(filename.trim());
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

function pickerTypesFor(filename: string, blob: Blob) {
  const ext = /\.([A-Za-z0-9]+)$/.exec(filename.trim())?.[1]?.toLowerCase() ?? "bin";
  const mime = blob.type.trim() || "application/octet-stream";
  return [{ description: "Download", accept: { [mime]: [`.${ext}`] } }];
}

export function ToolResultPanel({
  blob,
  filename,
  language,
  processedOnDevice = false,
  subtitle,
  onClose,
  children,
  ratingToolSlug,
  hideOpen = false,
  heading,
  confirmClose = true,
  hideFileActions = false,
  extraActions,
  hidePrint = false,
  motionPlus = false,
}: ToolResultPanelProps) {
  const t = L[language] ?? L.tr;
  const reduceMotion = useReducedMotion();
  const isPdf = /\.pdf$/i.test(filename.trim());

  /**
   * AKTİVASYON ÖLÇÜMÜ — "değeri yaşayan" kullanıcı sayısı.
   *
   * Dönüşümün ön koşulu, kişinin üründen BİR KEZ gerçek sonuç almasıdır; değeri
   * hiç görmeyen kullanıcı zaten ödemez. Buna rağmen elimizde "kaç ziyaretçi
   * araca girdi, kaçı sonuca ulaştı" verisi yoktu; huninin en alt basamağı
   * (ödeme) ölçülüyor ama en kritik basamağı ölçülmüyordu.
   *
   * Bu ekran YALNIZCA iş başarıyla bittiğinde çizilir, bu yüzden aktivasyonun
   * doğru işaretidir. Dosya adı ya da içeriği GÖNDERİLMEZ; yalnız türü ve
   * işlemin nerede yapıldığı.
   */
  const bildirildiRef = useRef(false);
  /**
   * Zincirleme: yalnız BU ekranın indirilebilir dosyası taşınır (önizleme değil).
   * İndirme düğmesi olmayan sonuçlar (dosya olmayan) zincire girmez.
   */
  const chainSource = slugFromPath() || normalizeToolSlug(ratingToolSlug ?? "");
  const chainList = hideFileActions || !chainSource ? [] : [new File([blob], filename, { type: blob.type })];
  const chainRef = useRef(chainList);
  chainRef.current = chainList;
  useEffect(() => {
    addOutput(chainSource, chainRef.current);
  }, [blob, chainSource]);
  useEffect(() => {
    trackPanel(1);
    return () => trackPanel(-1);
  }, []);
  // Sonuç belirince (özellikle telefonda) "İndir" düğmesi ekranda görünsün: panel merkeze kaydırılır.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const t = window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 150);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (bildirildiRef.current) return;
    bildirildiRef.current = true;
    trackGAEvent("tool_result_ready", {
      file_type: isPdf ? "pdf" : "other",
      on_device: processedOnDevice,
    });
    // Yönetim paneli "Ziyaretçiler ve satışlar": hangi aracın GERÇEKTEN kullanıldığı (sonuç ekranı geldi).
    // Araç kimliği yoksa adres çubuğundaki son parça kullanılır. Dosya adı/içeriği asla gönderilmez.
    const pageSlug = window.location.pathname.split("/").filter(Boolean).pop() ?? "";
    const slug = ratingToolSlug ?? pageSlug;
    // Puan satırı sayfa adresindeki adla da sorabilir; ikisi de işaretlenir.
    markToolUsed(slug);
    markToolUsed(pageSlug);
    if (slug) trackFunnelEvent("tool_used", { source: slug.slice(0, 60), on_device: processedOnDevice });
  }, [isPdf, processedOnDevice, ratingToolSlug]);

  /**
   * Düğmenin üç hâli var: önce "İndir", kayıt başarılı olunca kısa süre
   * "İndirildi" onayı, sonrasında da "Tekrar indir" olarak kalır. Onay geçince
   * yeniden "İndir" yazmıyor; dosya zaten alındığı için bu yanıltıcı oluyordu.
   */
  const [saving, setSaving] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  // Yalnız görünüm (motionPlus): tıklayınca kısa "dolum" evresi. İndirme/hak mantığına bağlı değil.
  // Tek durum makinesi: idle -> downloading (0..100) -> done -> again. "again" yalnız done'dan sonra gelir.
  const [dlPhase, setDlPhase] = useState<"idle" | "downloading" | "done" | "again">("idle");
  const [dlPct, setDlPct] = useState(0);
  const dlFxTimerRef = useRef<number | null>(null);
  const dlRafRef = useRef<number | null>(null);
  function startDlFx() {
    if (dlFxTimerRef.current) window.clearTimeout(dlFxTimerRef.current);
    if (dlRafRef.current) cancelAnimationFrame(dlRafRef.current);
    const t0 = performance.now();
    setDlPct(0);
    setDlPhase("downloading");
    const tick = (now: number) => {
      const pct = Math.min(100, Math.floor(((now - t0) / 1000) * 100));
      setDlPct((prev) => Math.max(prev, pct));
      if (pct < 100) {
        dlRafRef.current = requestAnimationFrame(tick);
      } else {
        dlRafRef.current = null;
        setDlPhase("done");
        dlFxTimerRef.current = window.setTimeout(() => setDlPhase("again"), 3000);
      }
    };
    dlRafRef.current = requestAnimationFrame(tick);
  }
  /** Bu sonuç bir kez bile kaydedildi mi (düğme metni + kapatma onayı için). */
  const [everDownloaded, setEverDownloaded] = useState(false);
  const [closeArmed, setCloseArmed] = useState(false);
  const downloadedTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (downloadedTimerRef.current) window.clearTimeout(downloadedTimerRef.current);
      if (dlFxTimerRef.current) window.clearTimeout(dlFxTimerRef.current);
      if (dlRafRef.current) cancelAnimationFrame(dlRafRef.current);
    },
    [],
  );
  function markDownloaded() {
    setEverDownloaded(true);
    setCloseArmed(false);
    setDownloaded(true);
    if (downloadedTimerRef.current) window.clearTimeout(downloadedTimerRef.current);
    downloadedTimerRef.current = window.setTimeout(() => setDownloaded(false), 3000);
    // ValueMomentNudge (üye-ol kartı) dosya elden gidene kadar beklesin diye
    // bu olayı dinliyor — kayıt daveti, değeri teslim etmeden önüne geçmesin.
    notifyFileTaken();
  }

  /**
   * İNDİRME YALNIZ BURADA OLUR.
   *
   * İşlem biter bitmez dosyayı diske yazmak (ve "nereye kaydedeyim?" diye
   * sormak) kullanıcıyı şaşırtıyordu: kişi daha sonucu görmeden bir kaydetme
   * penceresiyle karşılaşıyordu. Artık soru, kullanıcı bu düğmeye bastığında
   * soruluyor. Tıklama taze bir kullanıcı etkileşimi olduğu için kaydetme
   * penceresi güvenle açılabiliyor.
   */
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      const win = window as unknown as {
        showSaveFilePicker?: (o: {
          suggestedName?: string;
          types?: Array<{ description: string; accept: Record<string, string[]> }>;
        }) => Promise<FileSystemFileHandle>;
      };
      if (NATIVE_SAVE_DIALOG && typeof win.showSaveFilePicker === "function") {
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName: filename,
            types: pickerTypesFor(filename, blob),
          });
          const w = await handle.createWritable();
          await w.write(blob);
          await w.close();
          markDownloaded();
          return;
        } catch (e) {
          // Kullanıcı vazgeçtiyse indirmeye düşme; desteklenmiyorsa düş.
          if (e instanceof DOMException && e.name === "AbortError") return;
        }
      }
      downloadBlob(blob, filename);
      markDownloaded();
    } finally {
      setSaving(false);
    }
  }

  /**
   * Kapatırken kaza önleme: dosya henüz kaydedilmediyse ilk tıklama yalnızca
   * uyarır. Sonuç yalnızca bellekte durduğu için panel kapanınca kaybolur ve
   * işlem (ücretli araçlarda hakkıyla birlikte) boşa gitmiş olur.
   */
  function handleClose() {
    if (confirmClose && !everDownloaded && !closeArmed) {
      setCloseArmed(true);
      window.setTimeout(() => setCloseArmed(false), 5000);
      return;
    }
    onClose();
  }

  /**
   * YAZDIR — yalnız bu ekrandaki dosya (İndir'in kaydedeceği aynı dosya) cihazda yazdırılır.
   * Sunucuya hiçbir şey gitmez; önizleme/filigranlı kopya ile ham dosya ayrımına dokunmaz.
   * Yazdırma bir "indirme" sayılmaz (sayaç/hak etkilenmez, kapatma uyarısı sürer); dosya elden gittiği için
   * yalnızca üyelik davetine "dosya alındı" bilgisi verilir.
   */
  const [printEnv] = useState(detectPrintEnv);
  const printDecision: PrintDecision = hideFileActions
    ? { show: false, reason: "disabled" }
    : decidePrint({ filename, mime: blob.type, size: blob.size, toolSlug: ratingToolSlug, env: printEnv, disabled: hidePrint });
  const [printState, setPrintState] = useState<"idle" | "busy" | "tooBig" | "tooMany" | "error" | "done">("idle");
  useEffect(() => () => cancelPrint(), []);
  useEffect(() => {
    setPrintState("idle");
  }, [blob]);
  async function doPrint() {
    if (!printDecision.show || printState === "busy") return;
    if (printDecision.tooBig) {
      setPrintState("tooBig");
      return;
    }
    setPrintState("busy");
    const mobile = printEnv.ios || printEnv.android;
    const r = await printBlob({ blob, method: printDecision.method, trueSize: printDecision.trueSize, mobile });
    trackGAEvent("tool_print", {
      method: printDecision.method,
      device: deviceClass(printEnv),
      file_type: printDecision.fileKind,
      result: r.status,
    });
    if (r.status === "printed") {
      setPrintState("done");
      notifyFileTaken();
    } else if (r.status === "too-many-pages") setPrintState("tooMany");
    else if (r.status === "error") setPrintState("error");
    else setPrintState("idle");
  }

  function open() {
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // Paylaş yelpazesi (yalnız motionPlus): hover/odak/ilk dokunuşta açılır. Dosya için dışarıya bağlantı/yükleme OLUŞTURULMAZ.
  const [shareOpen, setShareOpen] = useState(false);
  const [shareNote, setShareNote] = useState(false);
  const shareNoteTimerRef = useRef<number | null>(null);
  async function shareVia(kind: "mail" | "wa" | "tg" | "li" | "x") {
    const canFile = isShareSupported(blob, filename);
    if (canFile) {
      await share();
      return;
    }
    const site = "https://pdfplatform.app";
    const text = language === "en" ? `I prepared ${filename} with PDF PLATFORM: ` : `${filename} dosyamı PDF PLATFORM ile hazırladım: `;
    const q = encodeURIComponent;
    const url =
      kind === "mail" ? `mailto:?subject=${q(filename)}&body=${q(text + site)}`
      : kind === "wa" ? `https://wa.me/?text=${q(text + site)}`
      : kind === "tg" ? `https://t.me/share/url?url=${q(site)}&text=${q(text)}`
      : kind === "li" ? `https://www.linkedin.com/sharing/share-offsite/?url=${q(site)}`
      : `https://x.com/intent/tweet?text=${q(text)}&url=${q(site)}`;
    setShareNote(true);
    if (shareNoteTimerRef.current) window.clearTimeout(shareNoteTimerRef.current);
    shareNoteTimerRef.current = window.setTimeout(() => setShareNote(false), 7000);
    if (kind === "mail") window.location.href = url;
    else window.open(url, "_blank", "noopener");
  }

  async function share() {
    const f = new File([blob], filename, { type: blob.type || "application/octet-stream" });
    const nav = navigator as Navigator & {
      canShare?: (d: { files: File[] }) => boolean;
      share?: (d: { files: File[]; title?: string }) => Promise<void>;
    };
    try {
      if (nav.canShare?.({ files: [f] }) && nav.share) {
        await nav.share({ files: [f], title: filename });
        notifyFileTaken();
      }
    } catch {
      /* iptal */
    }
  }

  const btnGhost =
    "inline-flex items-center gap-2 rounded-2xl border px-6 py-3 text-sm font-bold transition duration-200 hover:scale-[1.04]";
  const btnShare = `${btnGhost} border-violet-400/40 bg-violet-500/10 text-violet-100 hover:bg-violet-500/20`;
  const btnOpen = `${btnGhost} border-sky-400/40 bg-sky-500/10 text-sky-100 hover:bg-sky-500/20`;

  return (
    <div ref={panelRef} className={`nb-result-panel ${motionPlus ? "nb-rp-plus" : ""} overflow-hidden rounded-3xl border-2 border-emerald-400/60 shadow-[0_0_40px_-12px_rgba(16,185,129,0.55)] bg-gradient-to-b from-emerald-500/[0.08] to-transparent p-5 text-center sm:p-8`}>
      <div className="nb-result-tick mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
        <Check className="h-8 w-8" />
        {motionPlus ? <CelebrationBurst /> : null}
      </div>
      <p className="mt-4 flex items-center justify-center gap-2.5 text-2xl font-extrabold tracking-tight text-white">
        {typeof (heading ?? "") === "string" ? <WaveText text={String(heading ?? (isPdf ? t.ready : t.readyGeneric))} /> : heading}
        <FileCheck2 className="h-5 w-5 text-emerald-400" aria-hidden />
      </p>
      <div className="mt-2.5 flex justify-center">
        <span className="inline-flex max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 py-1.5" title={filename}>
          <FileText className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
          <span className="truncate text-[14px] font-semibold text-slate-200">{filename}</span>
          {motionPlus ? (
            <span className="shrink-0 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[12px] font-bold tabular-nums text-emerald-300">
              <CountUp value={blob.size} format={formatBytes} />
            </span>
          ) : null}
        </span>
      </div>
      {(subtitle || !processedOnDevice) && (
        <p className="mt-1 text-sm text-slate-400">{subtitle ?? t.subServer}</p>
      )}
      {/* Ana vaadimiz: düz yazıda kaybolmasın. Düğme görünümünde ama tıklanmaz; güven versin diye yavaşça yanıp söner. */}
      {processedOnDevice && (
        <motion.div
          className="mt-3 flex flex-wrap items-center justify-center gap-2"
          animate={reduceMotion ? undefined : { opacity: [1, 0.55, 1] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
        >
          {[MonitorSmartphone, CloudOff, ShieldCheck].map((Icon, i) => (
            <span key={t.deviceBadges[i]} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-[12.5px] font-bold text-emerald-300">
              <Icon className="h-4 w-4" aria-hidden />
              {t.deviceBadges[i]}
            </span>
          ))}
        </motion.div>
      )}
      <div className="nb-result-actions mt-6 flex flex-wrap items-center justify-center gap-3">
        {!hideFileActions && (
          <>
        <button
          type="button"
          onClick={() => {
            if (motionPlus) startDlFx();
            void save();
          }}
          disabled={saving}
          aria-live="polite"
          data-dl-phase={motionPlus ? (dlPhase === "downloading" ? "fill" : dlPhase) : undefined}
          style={motionPlus ? ({ "--dl-p": dlPct / 100 } as React.CSSProperties) : undefined}
          className={
            motionPlus
              ? "nb-dl relative inline-flex items-center gap-2 overflow-hidden rounded-2xl px-6 py-3 text-sm font-bold text-white"
              : downloaded
              ? "inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white transition duration-200 hover:scale-[1.04]"
              : everDownloaded
                ? "inline-flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-6 py-3 text-sm font-bold text-emerald-100 transition duration-200 hover:scale-[1.04] hover:bg-emerald-500/20 disabled:opacity-70"
                : "inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-[0_10px_26px_-10px_rgba(79,70,229,0.8)] transition duration-200 hover:scale-[1.04] hover:from-blue-500 hover:to-indigo-500 disabled:opacity-70"
          }
        >
          {motionPlus ? (
            <>
              <span className="nb-dl__ico" aria-hidden="true">
                <Download className="nb-dl__arrow h-4 w-4" />
                <Check className="nb-dl__check h-4 w-4" />
              </span>
              <span key={dlPhase} className="nb-dl__txt">
                {dlPhase === "downloading"
                  ? `${language === "en" ? "Downloading" : "İndiriliyor"} %${dlPct}`
                  : dlPhase === "done"
                    ? t.downloaded
                    : dlPhase === "again"
                      ? t.downloadAgain
                      : t.download}
              </span>
            </>
          ) : downloaded ? (
            <>
              <Check className="h-4 w-4" /> {t.downloaded}
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />{" "}
              {everDownloaded ? t.downloadAgain : t.download}
            </>
          )}
        </button>
        {motionPlus ? (
          <div
            className="nb-share"
            data-open={shareOpen ? "1" : "0"}
            onMouseLeave={() => setShareOpen(false)}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setShareOpen(false); }}
          >
            <div className="nb-share__fan" role="group" aria-label={t.share}>
              {([
                ["mail", language === "en" ? "Email" : "E-posta", <Mail key="m" className="h-[18px] w-[18px]" />],
                ["wa", "WhatsApp", <MessageCircle key="w" className="h-[18px] w-[18px]" />],
                ["tg", "Telegram", <Send key="t" className="h-[18px] w-[18px]" />],
                ["li", "LinkedIn", <Linkedin key="l" className="h-[18px] w-[18px]" />],
                ["x", "X", <span key="x" className="text-[15px] font-black leading-none">𝕏</span>],
              ] as const).map(([k, label, icon], i) => (
                <button
                  key={k}
                  type="button"
                  tabIndex={shareOpen ? 0 : -1}
                  aria-label={label}
                  title={label}
                  data-k={k}
                  style={{ "--i": i } as React.CSSProperties}
                  onClick={() => void shareVia(k)}
                  className="nb-share__ico"
                >
                  {icon}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-expanded={shareOpen}
              onMouseEnter={() => setShareOpen(true)}
              onFocus={() => setShareOpen(true)}
              onClick={() => setShareOpen((v) => !v)}
              className={btnShare}
            >
              <Share2 className="h-4 w-4" /> {t.share}
            </button>
            {shareNote ? (
              <p role="status" className="nb-share__note">
                {language === "en" ? "File not attached — download it and attach it." : "Dosya eklenmedi; indirip ekleyin."}
              </p>
            ) : null}
          </div>
        ) : isShareSupported(blob, filename) && (
          <button type="button" onClick={() => void share()} className={btnShare}>
            <Share2 className="h-4 w-4" /> {t.share}
          </button>
        )}
        {printDecision.show && (
          <button
            type="button"
            onClick={() => void doPrint()}
            disabled={printState === "busy"}
            aria-busy={printState === "busy"}
            aria-label={printState === "busy" ? t.printing : t.print}
            data-testid="result-print"
            className={`${btnGhost} border-amber-400/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20 disabled:opacity-70`}
          >
            <Printer className="h-4 w-4" aria-hidden /> {printState === "busy" ? t.printing : t.print}
          </button>
        )}
        {!hideOpen && canOpenInBrowser(filename) && (
          <button type="button" onClick={open} className={btnOpen}>
            <ExternalLink className="h-4 w-4" /> {t.open}
          </button>
        )}
          </>
        )}
        {extraActions}
        <button
          type="button"
          onClick={handleClose}
          aria-live="polite"
          className={
            closeArmed
              ? "inline-flex items-center gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-6 py-3 text-sm font-semibold text-amber-200 transition duration-200 hover:scale-[1.04] hover:bg-amber-500/20"
              : "inline-flex items-center gap-2 rounded-2xl border border-rose-400/30 bg-rose-500/[0.06] px-6 py-3 text-sm font-semibold text-rose-200 transition duration-200 hover:scale-[1.04] hover:bg-rose-500/15"
          }
        >
          <X className="h-4 w-4" /> {closeArmed ? t.closeConfirm : t.close}
        </button>
      </div>
      {printDecision.show && (printState !== "idle" || printDecision.trueSize) && (
        <p role="status" aria-live="polite" data-testid="result-print-note" className="mt-3 text-[13px] font-medium text-amber-200">
          {printState === "tooBig"
            ? t.printTooBig
            : printState === "tooMany"
              ? t.printTooMany
              : printState === "error"
                ? t.printError
                : printEnv.ios && printState === "done"
                  ? t.printIos
                  : printDecision.trueSize && printState === "idle"
                    ? t.printTrueSize
                    : null}
        </p>
      )}
      {ratingToolSlug ? <ToolRating toolSlug={ratingToolSlug} language={language} /> : null}
      {children}
      {!hideFileActions ? <FollowUsRow language={language} /> : null}
      {chainList.length > 0 && <ChainNext files={chainList} source={chainSource} language={language} closable />}
    </div>
  );
}
