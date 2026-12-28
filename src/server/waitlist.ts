import { eq, inArray } from 'drizzle-orm';
import type { Db } from './db';
import { competitions, departs } from './db/schema';
import { offerExpiredMail, offerMail, pendingPromotionMail, promotionMail } from './emails';
import type { Mail } from './mailer';
import { expireOffers, type EntryWithArcher } from './registrations';

export async function promotionMails(db: Db, promoted: EntryWithArcher[], publicUrl: string, expired: EntryWithArcher[] = []): Promise<Mail[]> {
  const all = [...expired, ...promoted];
  if (all.length === 0) return [];
  const rows = await db
    .select({ depart: departs, competition: competitions })
    .from(departs)
    .innerJoin(competitions, eq(departs.competitionId, competitions.id))
    .where(inArray(departs.id, [...new Set(all.map((p) => p.entry.departId))]));
  const of = (departId: number) => rows.find((r) => r.depart.id === departId)!;
  return [
    ...expired.map(({ entry, archer }) => offerExpiredMail(of(entry.departId).competition, archer, of(entry.departId).depart, publicUrl)),
    ...promoted.map(({ entry, archer }) => {
      const { depart, competition } = of(entry.departId);
      if (entry.status === 'offered' && entry.offerExpiresAt) return offerMail(competition, archer, depart, entry.offerExpiresAt, publicUrl);
      if (entry.status === 'pending') return pendingPromotionMail(competition, archer, depart, publicUrl);
      return promotionMail(competition, archer, depart, publicUrl);
    }),
  ];
}

export async function runOfferExpiry(db: Db, send: (mails: Mail[]) => Promise<void>, publicUrl: string, now = new Date()): Promise<number> {
  const { expired, promoted } = await db.transaction((tx) => expireOffers(tx, now));
  if (expired.length > 0) await send(await promotionMails(db, promoted, publicUrl, expired));
  return expired.length;
}
