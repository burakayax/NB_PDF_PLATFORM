import { useState } from "react";
import { FileDown, QrCode, Scaling, ShieldCheck, Wifi } from "lucide-react";
import QRCode from "qrcode";
import type { Language } from "../../../i18n/landing";
import { qrInputProblem, qrPayload, type QrKind as Kind } from "../../../lib/qrPayload";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, ColorField } from "./fields";
import { useCurrentTier } from "../../../lib/currentPlan";
import { canUseQrHighRes } from "../../../lib/planTiers";
import { PlanLimitNotice } from "../../common/PlanLimitNotice";

/** QR KOD OLUŞTUR — bağlantı, metin, Wi‑Fi, telefon, e‑posta, WhatsApp. PNG ya da SVG. */
export function QrMakerTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [kind, setKind] = useState<Kind>("url");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [sec, setSec] = useState<"WPA" | "WEP" | "nopass">("WPA");
  const [fg, setFg] = useState("#000000");
  const [bg, setBg] = useState("#ffffff");
  const [px, setPx] = useState(1024);
  const [svgWanted, setSvg] = useState(false);
  // Plan merdiveni: SVG (baskı dosyası) ve 2048 px "Büyük" Başlangıç ve üstü (panelden değişir).
  const tier = useCurrentTier();
  const highRes = canUseQrHighRes(tier === "GUEST" ? null : tier);
  const svg = svgWanted && highRes;
  const [ecc, setEcc] = useState<"L" | "M" | "Q" | "H">("M");

  const payload = () => qrPayload(kind, a, b, sec);

  return (
    <PhotoToolShell
      toolId="qr-kod-olusturma"
      language={language}
      noFile
      runLabel={{ tr: "QR kodu oluştur", en: "Create QR code" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async () => {
        const problem = qrInputProblem(kind, a, tr);
        if (problem) throw new Error(`user:${problem}`);
        const opts = { errorCorrectionLevel: ecc, margin: 2, color: { dark: fg, light: bg } } as const;
        if (svg) {
          const s = await QRCode.toString(payload(), { ...opts, type: "svg" });
          return { blob: new Blob([s], { type: "image/svg+xml" }), filename: "qr-kod.svg", note: "SVG" };
        }
        const url = await QRCode.toDataURL(payload(), { ...opts, width: highRes ? px : Math.min(px, 1024) });
        const blob = await (await fetch(url)).blob();
        return { blob, filename: "qr-kod.png", note: `${px} × ${px} px` };
      }}
    >
      {() => (
        <>
          <Chips icon={QrCode} label={tr ? "Kod okutulunca ne olsun?" : "What should happen when scanned?"} value={kind} onChange={setKind} options={[
            { id: "url", text: tr ? "Web sitesi açılsın" : "Open a website" }, { id: "text", text: tr ? "Yazı görünsün" : "Show a text" }, { id: "wifi", text: tr ? "Wi‑Fi'ye bağlansın" : "Join Wi‑Fi" },
            { id: "tel", text: tr ? "Telefonla arasın" : "Call a number" }, { id: "mail", text: tr ? "E‑posta yazsın" : "Write an email" }, { id: "wa", text: tr ? "WhatsApp mesajı açsın" : "Open WhatsApp" },
          ]} />
          {kind === "text" ? (
            <label className="field field--full"><span>{tr ? "Metin" : "Text"}</span><textarea rows={3} value={a} maxLength={900} onChange={(e) => setA(e.target.value)} /></label>
          ) : (
            <>
              <label className="field field--full">
                <span>{{ url: tr ? "Adres" : "Address", wifi: tr ? "Ağ adı" : "Network name", tel: tr ? "Telefon numarası" : "Phone number", mail: tr ? "E‑posta adresi" : "Email address", wa: tr ? "WhatsApp numarası (başında 90 ile, boşluksuz)" : "WhatsApp number (with country code)" }[kind]}</span>
                <input value={a} onChange={(e) => setA(e.target.value)} placeholder={kind === "url" ? "ornek.com" : kind === "wa" ? "905551112233" : ""} />
              </label>
              {kind === "wifi" && (
                <>
                  <label className="field field--full"><span>{tr ? "Şifre" : "Password"}</span><input value={b} onChange={(e) => setB(e.target.value)} /></label>
                  <Chips icon={Wifi} label={tr ? "Wi‑Fi ağınız nasıl korunuyor?" : "How is your Wi‑Fi protected?"} value={sec} onChange={setSec} options={[{ id: "WPA", text: tr ? "Şifreli (olağan)" : "Password (usual)", hint: tr ? "WPA · evlerin neredeyse tamamı" : "WPA · almost every home" }, { id: "WEP", text: tr ? "Şifreli (çok eski cihaz)" : "Password (very old)", hint: "WEP" }, { id: "nopass", text: tr ? "Şifresiz" : "No password" }]} />
                </>
              )}
              {(kind === "mail" || kind === "wa") && (
                <label className="field field--full"><span>{kind === "mail" ? (tr ? "Konu (isteğe bağlı)" : "Subject (optional)") : tr ? "Hazır mesaj (isteğe bağlı)" : "Prefilled message (optional)"}</span><input value={b} onChange={(e) => setB(e.target.value)} /></label>
              )}
            </>
          )}
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <ColorField label={tr ? "Kod rengi" : "Code colour"} value={fg} onChange={setFg} />
            <ColorField label={tr ? "Zemin rengi" : "Background"} value={bg} onChange={setBg} />
          </div>
          <Chips icon={FileDown} label={tr ? "Hangi dosya olarak insin?" : "Download as?"} value={svg ? "svg" : "png"} onChange={(v) => setSvg(v === "svg")} options={[{ id: "png", text: tr ? "Resim (PNG)" : "Picture (PNG)", hint: tr ? "Her yerde kullanılır" : "Works everywhere" }, ...(highRes ? [{ id: "svg", text: tr ? "Baskı dosyası (SVG)" : "Print file (SVG)", hint: tr ? "Ne kadar büyütülse net kalır" : "Stays sharp at any size" }] : [])]} />
          {!highRes && <PlanLimitNotice className="field--full" language={language} source="qr_highres" text={tr ? "Baskı dosyası (SVG) ve büyük boy (2048 px) Başlangıç ve üstü paketlerde açık." : "The print file (SVG) and the large size (2048 px) are on Starter and above."} />}
          {!svg && <Chips icon={Scaling} label={tr ? "Resim ne büyüklükte olsun?" : "How big?"} value={highRes ? px : Math.min(px, 1024)} onChange={setPx} options={[{ id: 512, text: tr ? "Küçük" : "Small", hint: tr ? "Ekranda göstermek için" : "For screens" }, { id: 1024, text: tr ? "Orta" : "Medium", hint: tr ? "Çoğu iş için yeter" : "Enough for most" }, ...(highRes ? [{ id: 2048, text: tr ? "Büyük" : "Large", hint: tr ? "Afiş ve baskı için" : "For posters and print" }] : [])]} />}
          <Chips icon={ShieldCheck} label={tr ? "Kod çizilse ya da kirlense de okunsun mu?" : "Should it still scan if scratched?"} value={ecc} onChange={setEcc} options={[{ id: "L", text: tr ? "Az dayanıklı" : "Low", hint: tr ? "En sade görünen kod" : "Simplest looking code" }, { id: "M", text: tr ? "Normal" : "Normal", hint: tr ? "Önerilen" : "Recommended" }, { id: "Q", text: tr ? "Dayanıklı" : "Strong", hint: tr ? "Dışarıda duracaksa" : "For outdoor use" }, { id: "H", text: tr ? "Çok dayanıklı" : "Very strong", hint: tr ? "Kod daha sık görünür" : "Denser code" }]} hint={tr ? "Kod koyu, arkası açık renk olsun; basmadan önce telefonla okutup deneyin." : "Light code on dark may not scan; test with a phone."} />
        </>
      )}
    </PhotoToolShell>
  );
}
