import type { ReactNode } from "react";

/**
 * Birden çok dosya eklenince listenin üstündeki başlık: sayı rozeti + «Dosya Eklendi».
 * Bilerek dosya satırına BENZEMEZ (kart/simge yok) — yoksa fazladan bir dosya sanılıyor.
 */
export function FileListHead({ count, language, className = "", children }: {
  count: number;
  language: "tr" | "en";
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div className={`nb-list-head ${className}`}>
      <p className="nb-list-head__title">
        <span className="nb-count">{count}</span>
        {language === "tr" ? "Dosya Eklendi" : count === 1 ? "File Added" : "Files Added"}
      </p>
      {children}
    </div>
  );
}
