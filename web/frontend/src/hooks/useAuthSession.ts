import { rememberTeamPurchaseRole } from "../lib/teamPurchase";
import { useCallback, useEffect, useState } from "react";
import {
  AUTH_ACCESS_TOKEN_STORAGE_KEY,
  changeAuthPassword,
  fetchAuthenticatedUser,
  loginAuthUser,
  AdminChallengeError,
  logoutAuthUser,
  onRemoteLogout,
  refreshAuthSession,
  registerAuthUser,
  setInitialAuthPassword,
  updateAuthPreferredLanguage,
  updateAuthProfile,
  type AuthUser,
  type RegisterAuthPayload,
  type UpdateProfileInput,
} from "../api/auth";
import { registerSaasSessionSync } from "../api/subscription";
import { clearPersistedWorkspaceTool } from "../lib/workspaceToolSelection";
import type { Language } from "../i18n/landing";
import { clearAccessToken, readAccessToken, writeAccessToken } from "../lib/accessTokenStore";
import { isCmsPreviewActive } from "../lib/cmsPreview";

/**
 * Erişim anahtarının bitiş zamanı (ms). Okunamazsa `null`.
 *
 * İmza DOĞRULANMAZ ve doğrulanmamalı: bu değer yalnızca "ne zaman yenileyelim"
 * sorusuna yanıt için okunur, yetki kararı her zaman sunucuda verilir.
 */
function anahtarBitisZamani(token: string | null): number | null {
  if (!token) return null;
  const parcalar = token.split(".");
  if (parcalar.length < 2) return null;
  try {
    const govde = parcalar[1]!.replace(/-/g, "+").replace(/_/g, "/");
    const veri = JSON.parse(atob(govde)) as { exp?: number };
    return typeof veri.exp === "number" ? veri.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** "Daha önce giriş yapıldı" ipucu — açılışta gereksiz refresh 401'lerini önler. */
const SESSION_HINT_KEY = "nb_session_hint";

export function useAuthSession() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(true);
  rememberTeamPurchaseRole(user);

  const persistSession = useCallback((nextAccessToken: string, nextUser: AuthUser) => {
    setAccessToken(nextAccessToken);
    setUser(nextUser);
    writeAccessToken(nextAccessToken);
    // Oturum ipucu: httpOnly refresh çerezi JS'ten okunamaz; bu işaret, açılışta
    // "daha önce giriş yapıldı mı"yı bilip gereksiz /api/auth/refresh 401'lerini önler.
    window.localStorage.setItem(SESSION_HINT_KEY, "1");
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    clearAccessToken();
    window.localStorage.removeItem(SESSION_HINT_KEY);
    clearPersistedWorkspaceTool();
  }, []);

  // Başka bir sekmede çıkış yapıldıysa bu sekme de anında çıkışlı duruma geçer
  // (BroadcastChannel; yoksa oturum ipucunun silinmesini izleyen storage olayı).
  useEffect(() => {
    const yerelCikis = () => {
      setAccessToken(null);
      setUser(null);
      clearAccessToken();
    };
    const offBroadcast = onRemoteLogout(yerelCikis);
    const onStorage = (e: StorageEvent) => {
      if (e.key === SESSION_HINT_KEY && e.newValue === null) yerelCikis();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      offBroadcast();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const completeOAuthLogin = useCallback(async (rawToken: string) => {
    const token = rawToken.trim();
    // Google dönüşünde token doğrulaması (/api/auth/me) takılırsa (kopan bağlantı veya
    // Render free-tier soğuk başlatma, ~50sn) eskiden istek sonsuza dek asılı kalıp
    // /login-success ekranını sonsuz spinner'da bırakıyordu. Her denemeye zaman aşımı
    // koyup yeniden deneriz: ilk deneme uyuyan sunucuyu uyandırır, sonraki deneme hızlı döner.
    const PER_ATTEMPT_TIMEOUT_MS = 20000;
    const MAX_ATTEMPTS = 3;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const restoredUser = await fetchAuthenticatedUser(token, {
          timeoutMs: PER_ATTEMPT_TIMEOUT_MS,
        });
        persistSession(token, restoredUser);
        return restoredUser;
      } catch (e) {
        lastErr = e;
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, 600 * attempt));
        }
      }
    }
    throw lastErr instanceof Error
      ? lastErr
      : new Error("OAuth login could not be completed.");
  }, [persistSession]);

  const restoreSession = useCallback(async () => {
    // Yönetim paneli önizlemesi (?nbCmsPreview=1): ziyaretçi gözüyle ana sayfa gösterilir, yönetici oturumu açılmaz.
    if (isCmsPreviewActive()) return;
    const storedToken = readAccessToken();

    if (storedToken) {
      try {
        // Zaman aşımı: takılan istek açılışı (isRestoring) sonsuza dek bekletmesin.
        const restoredUser = await fetchAuthenticatedUser(storedToken, {
          silentUnauthorized: true,
          timeoutMs: 12000,
        });
        setAccessToken(storedToken);
        setUser(restoredUser);
        return;
      } catch (e) {
        // Yalnızca yetkisiz (geçersiz/süresi dolmuş) token'ı sil; zaman aşımı/ağ
        // hatasında token'ı koru (geçici olabilir) ve refresh akışına düş.
        if (e instanceof Error && e.message === "Unauthorized") {
          clearAccessToken();
        }
      }
    }

    // Hiç giriş yapmamış ziyaretçide (oturum ipucu yok) refresh denemeyiz → gereksiz
    // 401 konsol hatası üretilmez. Daha önce giriş yapmış kullanıcıda ipucu durur ve
    // refresh denenir; başarısız olursa clearSession ipucu temizler (kendini onarır).
    if (window.localStorage.getItem(SESSION_HINT_KEY) !== "1") {
      return;
    }
    // GEÇİCİ hata (429 / 5xx / ağ / zaman aşımı) oturumun bittiği anlamına GELMEZ.
    // Eskiden her hata oturumu sessizce siliyordu → kullanıcı, sunucu bir an yoğun
    // diye çıkış yapmış görünüyordu. Şimdi birkaç kez yeniden denenir; yine olmazsa
    // oturum ipucu KORUNUR (bir sonraki sayfada yeniden denenir). Kesin 401 zaten
    // `null` döner ve burada ele alınmaz.
    const BEKLEMELER_MS = [800, 2000, 4500];
    for (let deneme = 0; deneme <= BEKLEMELER_MS.length; deneme++) {
      try {
        const refreshed = await refreshAuthSession();
        if (refreshed) {
          persistSession(refreshed.accessToken, refreshed.user);
        }
        return;
      } catch {
        const bekleme = BEKLEMELER_MS[deneme];
        if (bekleme === undefined) return; // pes et ama oturum ipucunu SİLME
        await new Promise((r) => setTimeout(r, bekleme));
      }
    }
  }, [persistSession]);

  useEffect(() => {
    registerSaasSessionSync((session) => {
      persistSession(session.accessToken, session.user);
    });
    return () => registerSaasSessionSync(null);
  }, [persistSession]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const url = new URL(window.location.href);
      const path = url.pathname.replace(/\/$/, "") || "/";

      // /login-success: sayfa bileşeni token'ı işler; burada oturum restore etme
      if (path === "/login-success") {
        if (import.meta.env.DEV) {
          console.info("[auth] /login-success route — delegating to LoginSuccessPage");
        }
        if (!cancelled) {
          setIsRestoring(false);
        }
        return;
      }

      if (path === "/login-error") {
        const reason = url.searchParams.get("reason");
        const message = reason
          ? (() => {
              try {
                return decodeURIComponent(reason.replace(/\+/g, " "));
              } catch {
                return reason;
              }
            })()
          : "Google sign-in failed (no details). Typical causes: Google OAuth not configured in web/api/.env, or redirect URI in Google Cloud Console does not match http://localhost:4000/api/auth/google/callback (see APP_BASE_URL).";
        if (import.meta.env.DEV) {
          console.warn("[auth] /login-error", message);
        }
        window.location.replace(`${url.origin}/login?oauth_error=${encodeURIComponent(message)}`);
        return;
      }

      await restoreSession();
      if (!cancelled) {
        setIsRestoring(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [clearSession, persistSession, restoreSession]);

  const login = useCallback(
    async (email: string, password: string, isAdmin = false, rememberMe?: boolean) => {
      let session;
      try {
        session = await loginAuthUser(email, password, isAdmin, rememberMe);
      } catch (e) {
        if (e instanceof AdminChallengeError) {
          // Yönetici: kod ekranına geç (oturum henüz yok).
          const q = new URLSearchParams({ pending: e.pendingToken, email: e.email, cd: String(e.cooldownSeconds) });
          window.location.assign(`/login-success?${q.toString()}`);
          return await new Promise<never>(() => undefined);
        }
        throw e;
      }
      persistSession(session.accessToken, session.user);
      return session.user;
    },
    [persistSession],
  );

  const register = useCallback(async (payload: RegisterAuthPayload) => {
    return registerAuthUser(payload);
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutAuthUser();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const updatePreferredLanguage = useCallback(
    async (preferredLanguage: Language) => {
      if (!accessToken) {
        return null;
      }

      const nextUser = await updateAuthPreferredLanguage(accessToken, preferredLanguage);
      setUser(nextUser);
      return nextUser;
    },
    [accessToken],
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput) => {
      if (!accessToken) {
        return null;
      }

      const nextUser = await updateAuthProfile(accessToken, input);
      setUser(nextUser);
      return nextUser;
    },
    [accessToken],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!accessToken) {
        return null;
      }

      const nextUser = await changeAuthPassword(accessToken, { currentPassword, newPassword });
      setUser(nextUser);
      return nextUser;
    },
    [accessToken],
  );

  const setInitialPassword = useCallback(
    async (newPassword: string) => {
      if (!accessToken) {
        return null;
      }

      const nextUser = await setInitialAuthPassword(accessToken, newPassword);
      setUser(nextUser);
      return nextUser;
    },
    [accessToken],
  );

  const refreshSession = useCallback(async () => {
    try {
      const refreshed = await refreshAuthSession();
      if (refreshed) {
        persistSession(refreshed.accessToken, refreshed.user);
        return refreshed;
      }
      return null;
    } catch {
      return null;
    }
  }, [persistSession]);

  /**
   * SESSİZ YENİLEME — oturum, kullanıcı çalışırken kendiliğinden tazelenir.
   *
   * NEDEN: Erişim anahtarının ömrü 15 dakika. Yenileme yalnızca bir istek 401
   * aldığında deneniyordu ve PDF servisine giden isteklerde o yol yok; sonuçta
   * kısa bir aradan sonra dönen kullanıcı, dosyasını yükleyip düğmeye bastığında
   * "işlem başarısız" alıyor, bazen de giriş ekranına atılıp yaptığı işi
   * kaybediyordu (canlı testte iki kez yaşandı). Artık anahtar dolmadan kısa
   * süre önce sessizce yenilenir; kullanıcı hiçbir şey fark etmez.
   */
  useEffect(() => {
    if (!accessToken) return;
    const bitis = anahtarBitisZamani(accessToken);
    if (!bitis) return;

    // Bitişten 90 saniye önce yenile; süre çoktan geçtiyse hemen dene.
    const gecikme = Math.max(5_000, bitis - Date.now() - 90_000);
    // Tarayıcı zamanlayıcısı ~24 günü aşan gecikmede taşar; makul bir üst sınır.
    if (gecikme > 6 * 60 * 60 * 1000) return;

    // Tek deneme yetmez: bilgisayar uykudan uyanırken ağ henüz gelmemişse istek düşer ve anahtar dolardı.
    // Başarılı yenileme anahtarı değiştirir; bu etki temizlenir ve kalan denemeler yapılmaz.
    const TEKRAR_MS = [0, 10_000, 30_000, 90_000];
    let zamanlayici = 0;
    let bitti = false;
    const dene = (sira: number) => {
      void refreshSession().then((r) => {
        const sonraki = TEKRAR_MS[sira + 1];
        if (r || bitti || sonraki === undefined) return;
        zamanlayici = window.setTimeout(() => dene(sira + 1), sonraki);
      });
    };
    zamanlayici = window.setTimeout(() => dene(0), gecikme);
    return () => {
      bitti = true;
      window.clearTimeout(zamanlayici);
    };
  }, [accessToken, refreshSession]);

  return {
    user,
    accessToken,
    isAuthenticated: Boolean(user),
    isRestoring,
    login,
    register,
    logout,
    updatePreferredLanguage,
    updateProfile,
    changePassword,
    setInitialPassword,
    completeOAuthLogin,
    clearSession,
    refreshSession,
  };
}
