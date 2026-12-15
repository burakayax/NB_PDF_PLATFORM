import { prisma } from "./prisma.js";
import { releaseTeamBeforeOwnerDeletion } from "./team-entitlement.js";
import { archiveDemoRecordsBeforeDelete } from "../modules/demo/demo.records.js";

/**
 * Hesap silinirken, kullanıcıya veritabanı ilişkisiyle (Cascade) BAĞLI OLMAYAN kişisel verileri siler.
 *
 * NEDEN: `prisma.user.delete` yalnız ilişkili satırları siler. Belge tarayıcının kaydettiği taramalar
 * (kimlik, fatura vb. içerebilir) ve ekip üyeliği satırı (davet e-postası) kullanıcıya ilişkiyle bağlı
 * değildi; hesap silinse de kalıyorlardı. KVKK md. 7 / GDPR md. 17: işleme amacı bitince silinmeli.
 *
 * KASITLI OLARAK SİLİNMEYENLER (yasal saklama):
 *  - Ödeme/fatura kayıtları → FinancialRecordArchive (10 yıl, sonra otomatik silinir).
 *  - Pazarlama izni kanıtı (MarketingConsentLog) → 10 yıl sonra otomatik silinir (dataRetentionJobs).
 *
 * Silme çağrılarından ÖNCE çalıştırılmalıdır; hata atarsa hesap silinmemelidir.
 */
export async function purgeUserDataBeforeDelete(userId: string): Promise<{ scans: number; teamMemberships: number }> {
  // Silinen kişi ekip sahibiyse: ekip kayıtları silinmeden ÖNCE üyeler kendi planlarına döndürülür
  // (yoksa sahibi olmayan bir ekipten kalan Business hakkıyla yaşamaya devam ederlerdi).
  await releaseTeamBeforeOwnerDeletion(userId);
  // Demo hesabında yasal kayıtlar hesapla birlikte silinmeden önce ayrı arşive alınır.
  await archiveDemoRecordsBeforeDelete(userId);
  // Araç puanı yorumuna bağlanan kimlik ve e-posta: hesap silinince koparılır (puan ve yorum kalır).
  await prisma.toolRating.updateMany({
    where: { userId },
    data: { userId: null, contactEmail: null },
  });
  const [scans, memberships] = await Promise.all([
    prisma.scannedDocument.deleteMany({ where: { userId } }),
    prisma.teamMember.deleteMany({ where: { userId } }),
  ]);
  return { scans: scans.count, teamMemberships: memberships.count };
}
