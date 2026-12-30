/**
 * Adres yolundaki GİZLİ parametreleri ölçüm verisinden ayıklar.
 *
 * NEDEN: Google ile giriş sonrası kullanıcı `/login-success?token=<erişim
 * anahtarı>` adresine düşüyor. Sayfa görüntüleme olayı adresi sorgu kısmıyla
 * birlikte gönderdiği için bu anahtar Google Analytics'e — yani üçüncü bir
 * tarafa — gidiyordu. Anahtarı ele geçiren biri, süresi dolana kadar hesabı
 * kullanabilir. Ölçüm için parametrenin VARLIĞI yeterli; DEĞERİ asla gerekmez.
 */
const GIZLI_PARAMETRELER = new Set([
  "token",
  "pending", // yönetici girişinin yarım kalmış oturum anahtarı
  "dl",
  "access_token",
  "refresh_token",
  "id_token",
  "code",
  "sessionid",
  "session_id",
  "email",
  "password",
  "apikey",
  "api_key",
  "secret",
]);

export function gizliParametreleriAyikla(yol: string): string {
  const soruIsareti = yol.indexOf("?");
  if (soruIsareti === -1) return yol;

  const taban = yol.slice(0, soruIsareti);
  const params = new URLSearchParams(yol.slice(soruIsareti + 1));
  let degisti = false;
  for (const anahtar of Array.from(params.keys())) {
    if (GIZLI_PARAMETRELER.has(anahtar.toLowerCase())) {
      params.set(anahtar, "gizlendi");
      degisti = true;
    }
  }
  if (!degisti) return yol;
  const kalan = params.toString();
  return kalan ? `${taban}?${kalan}` : taban;
}

/** Hata raporundaki adres alanlarını (sayfa adresi, geçiş kayıtları) gizli değerlerden arındırır. */
export function gizliAdresleriTemizle<T>(alan: T, derinlik = 0): T {
  if (typeof alan === "string") return (/^(https?:\/\/|\/)\S*\?/.test(alan) ? gizliParametreleriAyikla(alan) : alan) as T;
  if (!alan || typeof alan !== "object" || derinlik > 4) return alan;
  if (Array.isArray(alan)) return alan.map((v) => gizliAdresleriTemizle(v, derinlik + 1)) as T;
  return Object.fromEntries(
    Object.entries(alan as Record<string, unknown>).map(([k, v]) => [k, gizliAdresleriTemizle(v, derinlik + 1)]),
  ) as T;
}
