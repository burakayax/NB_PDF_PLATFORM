import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, describe, expect, it } from "vitest";
import { installTranslateGuard } from "../lib/translateGuard";

const asil = { kaldir: Node.prototype.removeChild, ekle: Node.prototype.insertBefore };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Ornek({ ikon, metin }: { ikon: boolean; metin: boolean }) {
  return (
    <div>
      {ikon ? <i>*</i> : null}
      {metin ? "Sec" : null}
      <b>son</b>
    </div>
  );
}

/** Google Translate'in yaptığı gibi her metin düğümünü <font> içine taşır. */
function cevir(kok: Element) {
  for (const n of Array.from(kok.firstElementChild!.childNodes)) {
    if (n.nodeType !== Node.TEXT_NODE) continue;
    const font = document.createElement("font");
    n.parentNode!.replaceChild(font, n);
    font.appendChild(n);
  }
}

async function senaryo() {
  const kutu = document.createElement("div");
  const kok = createRoot(kutu, { onUncaughtError: () => undefined });
  await act(async () => kok.render(<Ornek ikon={false} metin />));
  cevir(kutu);
  await act(async () => kok.render(<Ornek ikon metin />)); // insertBefore
  await act(async () => kok.render(<Ornek ikon metin={false} />)); // removeChild
  return kutu;
}

describe("tarayıcı çevirisi koruması", () => {
  afterAll(() => {
    Node.prototype.removeChild = asil.kaldir;
    Node.prototype.insertBefore = asil.ekle;
  });

  it("koruma yokken sayfa çöker", async () => {
    const kutu = await senaryo().catch(() => null);
    expect(kutu?.querySelector("b") ?? null).toBeNull();
  });

  it("koruma varken sayfa ayakta kalır", async () => {
    installTranslateGuard();
    const kutu = await senaryo();
    expect(kutu.querySelector("i")).not.toBeNull();
    expect(kutu.querySelector("b")).not.toBeNull();
  });
});
