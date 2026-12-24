/**
 * PDF ÜSTVERİ TEMİZLEME — belgede kalan gizli izleri gösterir ve siler.
 *
 * Kullanıcı önce NE OLDUĞUNU görür (yazar adı, üreten program, tarihler, XMP
 * bloğu, gömülü fotoğrafların EXIF/GPS bilgisi), sonra temizler. Önce göstermek
 * önemli: çoğu kişi özgeçmişinde ya da teklifinde bu bilgilerin taşındığını
 * bilmiyor; liste olmadan aracın ne işe yaradığı da anlaşılmıyor.
 *
 * Her şey cihazda yapılır — gizlilik aracının dosyayı sunucuya yüklemesi çelişki olurdu.
 */
import { useToolSizeLimit } from "../../lib/toolSizeLimit";
import { useToolStage } from "../ui/toolStage";
import { useCallback, useState } from "react";
import { Eraser, FileText, Loader2, Lock, Sparkles } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { alanAdi, SifreliBelgeHatasi, ustveriOku, ustveriTemizle, type UstveriOzeti } from "../../lib/pdfMetadata";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { ToolFilePreview } from "../common/ToolFilePreview";

const METIN = {
  tr: {
    hint: "PDF'i seç — içinde kalan gizli bilgiler listelenir.",
    chipDevice: "Cihazda işlenir",
    chipFree: "Kayıt gerekmez",
    chipNoInstall: "Kurulum yok",
    reading: "Belge inceleniyor…",
    failed: "Belge okunamadı. Dosya bozuk ya da şifreli olabilir.",
    cleanFailed: "Gizli bilgiler silinemedi.",
    encrypted:
      "Bu PDF şifreli ya da kısıtlama korumalı; bu hâliyle temizlenemez. Parolasını biliyorsan önce Şifre Kaldır aracını kullan, bilmiyorsan belgeyi hazırlayandan korumasız sürümünü iste.",
    found: "Belgede bulunanlar",
    nothing: "Bu belgede silinecek gizli bilgi bulunamadı. İstersen yine de temizleyebilirsin.",
    xmp: "Dosyanın gizli bilgi kaydı",
    xmpNote: "Program geçmişi ve belge kimlikleri burada saklanır; çoğu araç bunu atlar.",
    id: "Benzersiz belge kimliği",
    idNote: "Aynı belgenin farklı kopyalarını birbirine bağlamaya yarar.",
    images: "fotoğrafta çekim bilgisi",
    imagesNote: "Telefon ya da kamera adı, çekim tarihi ve ÇEKİLDİĞİ YER yazıyor olabilir.",
    cleanImages: "Belgedeki fotoğrafların çekim ve konum bilgisini de sil",
    cleanImagesNote: "Renk profili korunur, görüntü kalitesi değişmez.",
    apply: "Gizli bilgileri sil",
    applyWithNew: "Temizle ve yeni bilgileri yaz",
    newInfoTitle: "İstersen belgeye yeni bilgi yaz",
    newInfoNote:
      "Boş bıraktığın alanlar silinir; yazdığın alanlar yeni değer olarak kaydedilir. Böylece örneğin eski yazar adını silip kurumunun adını yazabilirsin.",
    fillCurrent: "Mevcut değerleri doldur (düzenlemek için)",
    fTitle: "Başlık",
    fAuthor: "Yazar",
    fSubject: "Konu",
    fKeywords: "Anahtar kelimeler (virgülle)",
    working: "Temizleniyor…",
    another: "Başka dosya seç",
    cleanedImages: "fotoğrafın gizli bilgisi silindi",
    freeWithAccount: "Ücretsiz — yalnızca üye girişi gerekir",
    joinTitle: "Gizli bilgileri silme — ücretsiz",
    joinText:
      "Belgende ne taşındığını gördün. Temizlemek için ücretsiz üyelik yeterli — dosyan yine cihazından çıkmaz.",
    joinCta: "Ücretsiz üye ol",
    joinLater: "Daha sonra",
  },
  en: {
    hint: "Pick a PDF — the hidden data left inside is listed for you.",
    chipDevice: "Processed on device",
    chipFree: "No sign-up",
    chipNoInstall: "No install",
    reading: "Inspecting the document…",
    failed: "Could not read the document. The file may be corrupt or encrypted.",
    cleanFailed: "Could not remove the metadata.",
    encrypted:
      "This PDF is encrypted or restriction-protected, so it cannot be cleaned as it is. If you know the password, use the Unlock PDF tool first; otherwise ask the author for an unprotected copy.",
    found: "Found in this document",
    nothing: "No metadata was found in this document. You can still clean it to drop the document ID.",
    xmp: "XMP metadata block",
    xmpNote: "Software history and document IDs live here; most tools skip it.",
    id: "Unique document ID",
    idNote: "Used to link different copies of the same document together.",
    images: "photos carrying EXIF data",
    imagesNote: "May include camera model, capture date and GPS LOCATION.",
    cleanImages: "Also strip EXIF/GPS from embedded photos",
    cleanImagesNote: "The colour profile is kept, image quality is unchanged.",
    apply: "Remove metadata",
    applyWithNew: "Clean and write the new info",
    newInfoTitle: "Optionally write new info into the document",
    newInfoNote:
      "Fields you leave empty are removed; fields you fill are saved as the new value. For example, drop the old author name and put your organisation's name instead.",
    fillCurrent: "Fill in current values (to edit them)",
    fTitle: "Title",
    fAuthor: "Author",
    fSubject: "Subject",
    fKeywords: "Keywords (comma separated)",
    working: "Cleaning…",
    another: "Choose another file",
    cleanedImages: "photos had their metadata removed",
    freeWithAccount: "Free — you only need to sign in",
    joinTitle: "Metadata removal — free",
    joinText:
      "You have seen what your document carries. A free account is all it takes to strip it — your file still never leaves your device.",
    joinCta: "Create a free account",
    joinLater: "Later",
  },
} as const;

type Sonuc = { blob: Blob; filename: string; temizlenenGorsel: number };

/**
 * ÜYE GİRİŞİ NEREDE İSTENİYOR: İnceleme HERKESE açıktır — belgesinde ne
 * taşıdığını görmek için kimse kayıt olmak zorunda değil; asıl değer o listede.
 * Temizleme üye girişi ister. Bu bir ücret kapısı değil (araç ücretsiz);
 * değeri yüksek bir araçta kayıt anıdır ve kullanıcıya bedeli ödenmiş bir
 * karşılık sunar: ne kaybettiğini zaten görmüştür.
 */
export function PdfMetadataTool({
  language,
  isSignedIn,
  onLogin,
}: {
  language: Language;
  accessToken?: string | null;
  initialFile?: File | null;
  isSignedIn?: boolean;
  onLogin?: () => void;
}) {
  const dil = language === "tr" ? "tr" : "en";
  const t = METIN[dil];
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  useToolStage(bytes !== null);
  const [fileName, setFileName] = useState("belge.pdf");
  /** Sayfa önizlemesi için özgün dosya — ızgara File ile çalışır. */
  const [file, setFile] = useState<File | null>(null);
  const [ozet, setOzet] = useState<UstveriOzeti | null>(null);
  const [gorselleriTemizle, setGorselleriTemizle] = useState(true);
  /** Kullanıcının yeni yazmak istediği alanlar (boş = silinir). */
  const [yeniAlanlar, setYeniAlanlar] = useState<Record<"Title" | "Author" | "Subject" | "Keywords", string>>({
    Title: "",
    Author: "",
    Subject: "",
    Keywords: "",
  });
  const yeniVar = Object.values(yeniAlanlar).some((v) => v.trim().length > 0);
  const [okuyor, setOkuyor] = useState(false);
  const [calisiyor, setCalisiyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [sifreli, setSifreli] = useState(false);
  const [sonuc, setSonuc] = useState<Sonuc | null>(null);
  const [kayitDuvari, setKayitDuvari] = useState(false);

  const sizeLimit = useToolSizeLimit(language, { paidCapMB: null });
  const dosyaYukle = useCallback(
    async (f: File | undefined) => {
      if (!f) return;
      if (sizeLimit.reject([f])) return;
      setOkuyor(true);
      setHata(null);
      setSifreli(false);
      setOzet(null);
      try {
        const b = new Uint8Array(await f.arrayBuffer());
        const bulunan = await ustveriOku(b);
        setBytes(b);
        setFileName(f.name);
        setFile(f);
        setOzet(bulunan);
      } catch (e) {
        if (e instanceof SifreliBelgeHatasi) setSifreli(true);
        else setHata(t.failed);
      } finally {
        setOkuyor(false);
      }
    },
    [t],
  );

  const temizle = async () => {
    if (!bytes) return;
    if (!isSignedIn) {
      setKayitDuvari(true);
      return;
    }
    setCalisiyor(true);
    setHata(null);
    try {
      const { bytes: cikti, temizlenenGorsel } = await ustveriTemizle(bytes, {
        gorselleriTemizle,
        yeniAlanlar,
      });
      setSonuc({
        blob: new Blob([cikti as unknown as BlobPart], { type: "application/pdf" }),
        filename:
          fileName.replace(/\.pdf$/i, "") + (dil === "tr" ? "-temiz.pdf" : "-cleaned.pdf"),
        temizlenenGorsel,
      });
    } catch {
      setHata(t.cleanFailed);
    } finally {
      setCalisiyor(false);
    }
  };

  if (sonuc) {
    return (
      <ToolResultPanel
        ratingToolSlug="ustveri-temizle"
        blob={sonuc.blob}
        filename={sonuc.filename}
        language={language}
        processedOnDevice
        subtitle={
          sonuc.temizlenenGorsel > 0
            ? `${sonuc.temizlenenGorsel} ${t.cleanedImages}`
            : undefined
        }
        onClose={() => setSonuc(null)}
      >
        <ValueMomentNudge language={language} source="metadata_clean_success" />
      </ToolResultPanel>
    );
  }

  if (!bytes || !ozet) {
    return (
      <div className="w-full">
        <div className="tool-form">
          <WorkspaceUploadField
            toolId="ustveri-temizle"
            limitMB={sizeLimit.limitMB}
            warning={sizeLimit.message}
            language={language}
            accept="application/pdf,.pdf"
            note={t.hint}
            onFiles={(files) => void dosyaYukle(files[0])}
          />
        </div>
        {okuyor && (
          <p className="mt-3 flex items-center gap-2 text-[13px] text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t.reading}
          </p>
        )}
        {sifreli && <p className="mt-3 text-[13px] leading-relaxed text-amber-300">{t.encrypted}</p>}
        {hata && <p className="mt-3 text-[13px] text-rose-300">{hata}</p>}
      </div>
    );
  }

  const alanGirdileri = Object.entries(ozet.alanlar);
  const bosMu =
    alanGirdileri.length === 0 && !ozet.xmpVar && ozet.exifliGorsel === 0;

  return (
    <div className="w-full">
      {/* Temizlenecek belge kart kart görünür; kullanıcı gizli bilgileri
          silmeden önce doğru dosyaya baktığını görür. */}
      {file ? (
        <div className="mb-3">
          <ToolFilePreview file={file} password="" pageCount={null} language={language} />
        </div>
      ) : (
        <div className="mb-3 flex items-center gap-2 text-[13px] text-slate-400">
          <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
          <span className="nb-file-name truncate">{fileName}</span>
        </div>
      )}

      <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-slate-400">
        {t.found}
      </p>

      {bosMu ? (
        <p className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-[13px] leading-relaxed text-slate-300">
          {t.nothing}
        </p>
      ) : (
        <div className="mt-3 space-y-2">
          {alanGirdileri.map(([anahtar, deger]) => (
            <div
              key={anahtar}
              className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-2.5"
            >
              <span className="w-40 shrink-0 text-[12px] text-slate-400">
                {alanAdi(anahtar, dil)}
              </span>
              <span className="min-w-0 flex-1 break-words text-[13px] text-slate-100">{deger}</span>
            </div>
          ))}
          {ozet.xmpVar && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-4 py-2.5">
              <p className="text-[13px] font-semibold text-amber-200">{t.xmp}</p>
              <p className="text-[12px] text-amber-200/80">{t.xmpNote}</p>
            </div>
          )}
          {ozet.exifliGorsel > 0 && (
            <div className="rounded-xl border border-rose-400/25 bg-rose-500/[0.08] px-4 py-2.5">
              <p className="text-[13px] font-semibold text-rose-200">
                {ozet.exifliGorsel} {t.images}
              </p>
              <p className="text-[12px] text-rose-200/80">{t.imagesNote}</p>
            </div>
          )}
        </div>
      )}

      {ozet.kimlikVar && (
        <div className="mt-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-2.5">
          <p className="text-[13px] font-semibold text-slate-200">{t.id}</p>
          <p className="text-[12px] text-slate-400">{t.idNote}</p>
        </div>
      )}

      <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
        <p className="text-[13px] font-semibold text-slate-100">{t.newInfoTitle}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-slate-400">{t.newInfoNote}</p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ["Title", t.fTitle],
              ["Author", t.fAuthor],
              ["Subject", t.fSubject],
              ["Keywords", t.fKeywords],
            ] as const
          ).map(([anahtar, etiket]) => (
            <label key={anahtar} className="block">
              <span className="mb-1 block text-[12px] text-slate-400">{etiket}</span>
              <input
                type="text"
                maxLength={300}
                value={yeniAlanlar[anahtar]}
                onChange={(e) => setYeniAlanlar((m) => ({ ...m, [anahtar]: e.target.value }))}
                className="w-full rounded-lg border border-white/15 bg-white/[0.05] px-2.5 py-2 text-[13px] text-white placeholder:text-slate-500"
                placeholder={ozet.alanlar[anahtar] ?? ""}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setYeniAlanlar({
              Title: ozet.alanlar.Title ?? "",
              Author: ozet.alanlar.Author ?? "",
              Subject: ozet.alanlar.Subject ?? "",
              Keywords: ozet.alanlar.Keywords ?? "",
            })
          }
          className="mt-3 text-[12px] font-semibold text-cyan-300 hover:text-cyan-200"
        >
          {t.fillCurrent}
        </button>
      </div>

      <label className="mt-5 flex items-start gap-2.5">
        <input
          type="checkbox"
          checked={gorselleriTemizle}
          onChange={(e) => setGorselleriTemizle(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-white/20 bg-transparent"
        />
        <span className="text-sm text-slate-200">
          {t.cleanImages}
          <span className="block text-[12px] text-slate-400">{t.cleanImagesNote}</span>
        </span>
      </label>

      {!isSignedIn && (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] font-medium text-violet-300/90">
          <Sparkles className="h-3.5 w-3.5" />
          {t.freeWithAccount}
        </p>
      )}

      {hata && <p className="mt-3 text-[13px] text-rose-300">{hata}</p>}

      <div className="sticky bottom-3 z-[6] mt-5 flex gap-2.5">
        <button
          type="button"
          onClick={() => {
            setBytes(null);
            setFile(null);
            setOzet(null);
          }}
          className="shrink-0 rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3.5 text-[13px] font-semibold text-slate-200"
        >
          {t.another}
        </button>
        <button
          type="button"
          onClick={() => void temizle()}
          disabled={calisiyor}
          className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-3.5 text-sm font-bold text-white transition hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50"
        >
          {calisiyor ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isSignedIn ? (
            <Eraser className="h-4 w-4" />
          ) : (
            <Lock className="h-4 w-4" />
          )}
          {calisiyor ? t.working : yeniVar ? t.applyWithNew : t.apply}
        </button>
      </div>

      {/* Kayıt duvarı — araç ücretsiz, yalnızca giriş ister. */}
      {kayitDuvari && !isSignedIn && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-4 sm:items-center"
          onClick={() => setKayitDuvari(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-violet-400/30 bg-[#0f1424] p-6 shadow-2xl"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-fuchsia-500/25 text-fuchsia-300 ring-1 ring-fuchsia-400/30">
              <Eraser className="h-7 w-7" />
            </div>
            <p className="mt-4 text-center text-lg font-bold text-white">{t.joinTitle}</p>
            <p className="mt-1 text-center text-[13px] leading-relaxed text-slate-400">{t.joinText}</p>
            <button
              type="button"
              onClick={() => {
                setKayitDuvari(false);
                onLogin?.();
              }}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white transition hover:from-violet-500 hover:to-fuchsia-500"
            >
              <Sparkles className="h-4 w-4" />
              {t.joinCta}
            </button>
            <button
              type="button"
              onClick={() => setKayitDuvari(false)}
              className="mt-2 w-full rounded-2xl px-6 py-2.5 text-[13px] font-semibold text-slate-400 hover:text-slate-200"
            >
              {t.joinLater}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
