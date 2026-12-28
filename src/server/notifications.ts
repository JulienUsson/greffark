import { and, asc, eq, gt, gte, isNull, ne } from 'drizzle-orm';
import { ARCHERS_PER_BUTTE, parisToday } from '../shared/mandat';
import type { Db } from './db';
import { archers, competitions, departs, entries, type Archer, type Competition, type Depart, type Entry } from './db/schema';
import { departDay, digestMail, reminderMail, type DigestLine, type Fill } from './emails';
import type { Mail, Mailer } from './mailer';
import { competitionTargets, departSummaries } from './registrations';
import { runOfferExpiry } from './waitlist';

const DAY = 86_400_000;

export function parisHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).find((p) => p.type === 'hour')!.value,
  );
}

export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function reminderDue(day: string, reminderDays: number, registeredAt: Date, now: Date): boolean {
  if (reminderDays <= 0 || !day) return false;
  const today = parisToday(now);
  const from = shiftDay(day, -reminderDays);
  return today >= from && today < day && parisHour(now) >= 9 && parisToday(registeredAt) < from;
}

export function digestDue(lastSent: Date | null, now: Date): boolean {
  return parisHour(now) >= 8 && (!lastSent || parisToday(lastSent) < parisToday(now));
}

export async function competitionFill(db: Db, competitionId: number): Promise<Fill[]> {
  return (await departSummaries(db, competitionId)).map((d) => ({
    label: d.label,
    confirmed: d.confirmed,
    capacity: d.buttes * ARCHERS_PER_BUTTE,
    waiting: d.waiting,
  }));
}

type Send = (mails: Mail[]) => Promise<void>;

export async function sendReminders(db: Db, send: Send, publicUrl: string, now = new Date()): Promise<number> {
  const list = await db
    .select()
    .from(competitions)
    .where(and(isNull(competitions.archivedAt), gt(competitions.reminderDays, 0)));
  let sent = 0;
  for (const competition of list) {
    const rows = await db
      .select({ entry: entries, depart: departs, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(and(eq(archers.competitionId, competition.id), eq(entries.status, 'confirmed'), isNull(archers.reminderSentAt), ne(archers.email, '')));
    const firstDay = new Map<string, { archer: Archer; day: string }>();
    for (const { depart, archer } of rows) {
      const day = departDay(depart, competition);
      if (!day) continue;
      const current = firstDay.get(archer.id);
      if (!current || day < current.day) firstDay.set(archer.id, { archer, day });
    }
    const due = [...firstDay.values()].filter(({ archer, day }) => reminderDue(day, competition.reminderDays, archer.createdAt, now));
    if (due.length === 0) continue;
    const targets = competition.publicPlan ? await competitionTargets(db, competition.id) : undefined;
    for (const { archer } of due) {
      const [claimed] = await db
        .update(archers)
        .set({ reminderSentAt: now })
        .where(and(eq(archers.id, archer.id), isNull(archers.reminderSentAt)))
        .returning({ id: archers.id });
      if (!claimed) continue;
      const entriesOf = await archerEntries(db, archer.id);
      try {
        await send([reminderMail(competition, archer, entriesOf, publicUrl, targets)]);
        sent++;
      } catch (err) {
        await db.update(archers).set({ reminderSentAt: null }).where(eq(archers.id, archer.id));
        console.error(`Rappel de l'archer ${archer.id} non envoyé, nouvel essai plus tard`, err);
      }
    }
  }
  return sent;
}

async function archerEntries(db: Db, archerId: string): Promise<{ entry: Entry; depart: Depart }[]> {
  return db
    .select({ entry: entries, depart: departs })
    .from(entries)
    .innerJoin(departs, eq(entries.departId, departs.id))
    .where(eq(entries.archerId, archerId))
    .orderBy(asc(departs.position));
}

async function changes(db: Db, competition: Competition, since: Date): Promise<{ created: DigestLine[]; cancelled: DigestLine[] }> {
  const rows = (cancelled: boolean) =>
    db
      .select({ entry: entries, depart: departs, archer: archers })
      .from(entries)
      .innerJoin(archers, eq(entries.archerId, archers.id))
      .innerJoin(departs, eq(entries.departId, departs.id))
      .where(
        and(
          eq(archers.competitionId, competition.id),
          cancelled ? eq(entries.status, 'cancelled') : ne(entries.status, 'cancelled'),
          cancelled ? gte(entries.cancelledAt, since) : gte(entries.createdAt, since),
        ),
      )
      .orderBy(asc(cancelled ? entries.cancelledAt : entries.createdAt));
  const line = ({ entry, depart, archer }: { entry: Entry; depart: Depart; archer: Archer }): DigestLine => ({ archer, depart, status: entry.status });
  return { created: (await rows(false)).map(line), cancelled: (await rows(true)).map(line) };
}

export async function sendDigests(db: Db, send: Send, publicUrl: string, now = new Date()): Promise<number> {
  const list = await db
    .select()
    .from(competitions)
    .where(and(isNull(competitions.archivedAt), eq(competitions.notifyMode, 'daily')));
  let sent = 0;
  for (const competition of list) {
    if (!digestDue(competition.digestSentAt, now)) continue;
    const previous = competition.digestSentAt;
    const [claimed] = await db
      .update(competitions)
      .set({ digestSentAt: now })
      .where(and(eq(competitions.id, competition.id), previous ? eq(competitions.digestSentAt, previous) : isNull(competitions.digestSentAt)))
      .returning({ id: competitions.id });
    if (!claimed) continue;
    const { created, cancelled } = await changes(db, competition, previous ?? new Date(now.getTime() - DAY));
    if (created.length === 0 && cancelled.length === 0) continue;
    const mail = digestMail(competition, created, cancelled, await competitionFill(db, competition.id), publicUrl);
    if (!mail.to) continue;
    try {
      await send([mail]);
      sent++;
    } catch (err) {
      await db.update(competitions).set({ digestSentAt: previous }).where(eq(competitions.id, competition.id));
      console.error(`Récapitulatif du concours ${competition.slug} non envoyé, nouvel essai plus tard`, err);
    }
  }
  return sent;
}

export function scheduleMails(db: Db, mailer: Mailer, publicUrl: string, log: (message: string) => void = console.log): () => void {
  let running = false;
  const send: Send = async (mails) => {
    for (const mail of mails.filter((m) => m.to)) await mailer.send(mail);
  };
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const expired = await runOfferExpiry(db, send, publicUrl);
      const reminders = await sendReminders(db, send, publicUrl);
      const digests = await sendDigests(db, send, publicUrl);
      if (expired || reminders || digests)
        log(`Emails planifiés envoyés : ${expired} place(s) non confirmée(s), ${reminders} rappel(s), ${digests} récapitulatif(s)`);
    } catch (error) {
      log(`Échec de l'envoi des emails planifiés : ${(error as Error).message}`);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 90_000);
  const timer = setInterval(tick, 15 * 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
