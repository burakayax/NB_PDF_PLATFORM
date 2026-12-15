import { useEffect, useRef } from "react";
import { Bold, Italic, Underline } from "lucide-react";

/**
 * ZENGİN METİN ARAÇ ÇUBUĞU — admin HİÇBİR ZAMAN `<p>`/`<strong>` gibi ham HTML
 * etiketi görmez. `contentEditable` + `document.execCommand` kullanılıyor
 * (yalnızca kalın/italik/altı çizili için yeterli, yeni bir paket gerekmez —
 * bkz. SimpleMarkdown.tsx'teki aynı "hafif, bağımlılıksız" tercih).
 *
 * `syncKey` DIŞARIDAN değişince (bir şablon seçildiğinde) içerik programatik
 * olarak yenilenir; kullanıcı yazarken bu senkron ARAYA GİRMEZ — contentEditable
 * doğası gereği kontrolsüzdür, bu yüzden yalnız `syncKey` değiştiğinde DOM'a
 * yazıyoruz, her tuş vuruşunda değil (aksi hâlde imleç sıçrar).
 */
export function RichTextEditor({
  html,
  onChange,
  syncKey,
}: {
  html: string;
  onChange: (html: string) => void;
  syncKey: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = html;
    }
    // syncKey bilinçli tek bağımlılık — `html` her tuş vuruşunda değişir,
    // onu da dependency yaparsak imleç her harfte başa sıçrar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncKey]);

  const exec = (command: string) => {
    ref.current?.focus();
    document.execCommand(command);
    if (ref.current) onChange(ref.current.innerHTML);
  };

  const isEmpty = html.trim() === "" || html === "<br>";

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]">
      <div className="flex items-center gap-1 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-2 py-1.5">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("bold")}
          title="Kalın"
          className="rounded-lg p-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("italic")}
          title="İtalik"
          className="rounded-lg p-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec("underline")}
          title="Altı çizili"
          className="rounded-lg p-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
        <span className="ml-2 text-[10.5px] text-[var(--pv-soluk)]">Metni seçip düğmelere basarak biçimlendir</span>
      </div>
      <div className="relative">
        {isEmpty ? (
          <p className="pointer-events-none absolute left-4 top-3 text-sm text-[var(--pv-soluk)]">
            Duyuru metnini buraya yazın…
          </p>
        ) : null}
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          onInput={() => ref.current && onChange(ref.current.innerHTML)}
          className="min-h-[160px] px-4 py-3 text-sm leading-relaxed text-[var(--pv-yazi)] outline-none [&_a]:text-[var(--pv-ana)]"
        />
      </div>
    </div>
  );
}
