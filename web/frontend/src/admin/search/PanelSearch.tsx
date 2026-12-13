import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchAdminCoupons, fetchAdminTOOLS, fetchAdminUsers } from "../../api/admin";
import { buildStaticIndex, buildToolIndex, searchEntries, type SearchEntry, type SearchTarget } from "./searchIndex";

/**
 * Panelin her ekranında görünen arama kutusu (Ctrl+K / Cmd+K ile açılır).
 * Ekran, ayar, araç, paket, kupon ve kullanıcı (e-posta) arar; seçince doğrudan o ekrana/satıra götürür.
 * Kullanıcı ve kupon sonuçları, panelin zaten kullandığı yönetici uçlarından gelir; yetki sunucuda denetlenir.
 */
export function PanelSearch({ accessToken, onGo }: { accessToken: string; onGo: (t: SearchTarget) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [serverKeys, setServerKeys] = useState<string[]>([]);
  const [coupons, setCoupons] = useState<SearchEntry[]>([]);
  const [users, setUsers] = useState<SearchEntry[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // İlk odakta bir kez: araç anahtarları ve kuponlar.
  const loadOnce = () => {
    if (loaded.current) return;
    loaded.current = true;
    void fetchAdminTOOLS(accessToken)
      .then((d) => setServerKeys(Array.isArray((d as { catalog?: string[] }).catalog) ? (d as { catalog: string[] }).catalog : []))
      .catch(() => undefined);
    void fetchAdminCoupons(accessToken)
      .then((r) =>
        setCoupons(
          r.items.map((c) => ({
            id: `kupon:${c.id ?? c.code}`,
            title: `Kupon ${c.code}`,
            hint: "Kuponlar ekranı",
            group: "Kupon" as const,
            keywords: `${c.code} kupon indirim`,
            target: { tab: "cmd-coupons" as const },
          })),
        ),
      )
      .catch(() => undefined);
  };

  // Kullanıcı arama (e-posta): yazmayı bırakınca, en az 3 karakter.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3 || !/[a-z0-9@.]/i.test(term)) {
      setUsers([]);
      return;
    }
    let alive = true;
    const t = window.setTimeout(() => {
      void fetchAdminUsers(accessToken, { q: term, pageSize: 5 })
        .then((r) => {
          if (!alive) return;
          setUsers(
            r.items.map((u) => ({
              id: `kullanici:${u.id}`,
              title: u.email,
              hint: "Kullanıcı · Kullanıcılar ekranı",
              group: "Kullanıcı" as const,
              keywords: u.email,
              target: { tab: "users" as const, query: u.email },
            })),
          );
        })
        .catch(() => alive && setUsers([]));
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q, accessToken]);

  const entries = useMemo(() => [...buildStaticIndex(), ...buildToolIndex(serverKeys), ...coupons], [serverKeys, coupons]);
  const results = useMemo(() => [...searchEntries(entries, q, 10), ...users], [entries, q, users]);

  useEffect(() => setActive(0), [q]);

  const go = (e: SearchEntry) => {
    setOpen(false);
    setQ("");
    onGo(e.target);
  };

  return (
    <div className="relative w-full max-w-xl" data-testid="panel-search">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pv-soluk)]" aria-hidden />
      <input
        ref={inputRef}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          loadOnce();
          setOpen(true);
        }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, Math.max(results.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            go(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="panel-search-list"
        aria-label="Panelde ara"
        placeholder="Ara: araç, ayar, kupon, kullanıcı e-postası…   (Ctrl+K)"
        className="h-10 w-full rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] pl-9 pr-3 text-[13px] text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]"
      />
      {open && q.trim() ? (
        <ul id="panel-search-list" role="listbox" className="absolute left-0 right-0 top-11 z-50 max-h-[60vh] overflow-auto rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-1 shadow-2xl">
          {results.length === 0 ? <li className="px-3 py-3 text-[13px] text-[var(--pv-soluk)]">Sonuç yok. Başka bir kelime deneyin.</li> : null}
          {results.map((r, i) => (
            <li key={r.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(r)}
                onMouseEnter={() => setActive(i)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left ${i === active ? "bg-[var(--pv-ana-z)]" : ""}`}
              >
                <span className="shrink-0 rounded-md bg-[var(--pv-yuzey2)] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--pv-soluk)]">{r.group}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-[var(--pv-yazi)]">{r.title}</span>
                  <span className="block truncate text-[11px] text-[var(--pv-soluk)]">{r.hint}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
