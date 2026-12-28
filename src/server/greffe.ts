import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNotNull, ne, or } from 'drizzle-orm';
import { priceFor } from '../shared/categories';
import { finance, FREE_METHOD, type Finance, type FinanceEntry, type PaymentMethod } from '../shared/greffe';
import { ageCategoryFor, checkLicence, seasonYear, type LicenceCheck } from '../shared/licence';
import { parisToday, splitList } from '../shared/mandat';
import type { Db } from './db';
import { archers, departs, entries, licensees, type Archer, type Competition, type Entry, type Licensee } from './db/schema';
import { pricesOf } from './emails';
import { archerFace, competitionTargets, HttpError } from './registrations';

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export type GreffeFfta = LicenceCheck & { lastName?: string; firstName?: string; club?: string; birthYear?: number | null; ageCategory?: string | null };

export type GreffeOp =
  | { entryId: string; kind: 'present'; value: boolean; at: string }
  | { entryId: string; kind: 'paid'; value: { method: PaymentMethod } | null; at: string };

async function greffeRows(db: Db, competitionId: number) {
  return db
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(archers.competitionId, competitionId), or(eq(entries.status, 'confirmed'), and(ne(entries.status, 'confirmed'), isNotNull(entries.paymentMethod)))))
    .orderBy(asc(archers.lastName), asc(archers.firstName));
}

const financeEntry = (competition: Competition, entry: Entry, archer: Archer): FinanceEntry => ({
  departId: entry.departId,
  price: priceFor(archer.ageCategory, pricesOf(competition)),
  present: entry.presentAt !== null,
  paidAmount: entry.paidAmount,
  paymentMethod: entry.paymentMethod,
  cancelled: entry.status !== 'confirmed',
});

export async function competitionFinance(db: Db, competition: Competition): Promise<Finance> {
  const list = await db.select({ id: departs.id }).from(departs).where(eq(departs.competitionId, competition.id)).orderBy(asc(departs.position));
  const rows = await greffeRows(db, competition.id);
  return finance(
    rows.map(({ entry, archer }) => financeEntry(competition, entry, archer)),
    list.map((d) => d.id),
  );
}

export async function greffeData(db: Db, competition: Competition) {
  const list = await db.select().from(departs).where(eq(departs.competitionId, competition.id)).orderBy(asc(departs.position));
  const rows = await greffeRows(db, competition.id);
  const targets = await competitionTargets(db, competition.id);
  const seen = new Map<string, Archer>();
  for (const { archer } of rows) seen.set(archer.id, archer);
  const season = seasonYear(competition.registrationDeadline ?? parisToday());
  const [anyLicensee] = await db.select({ licence: licensees.licence }).from(licensees).limit(1);
  const licences = [...new Set([...seen.values()].map((a) => a.licence))];
  const known = new Map<string, Licensee>();
  if (anyLicensee && licences.length > 0) {
    for (const l of await db.select().from(licensees).where(inArray(licensees.licence, licences))) known.set(l.licence, l);
  }
  const fftaOf = (archer: Archer): GreffeFfta | null => {
    if (!anyLicensee) return null;
    const l = known.get(archer.licence);
    return {
      ...checkLicence(archer, l, season),
      ...(l
        ? {
            lastName: l.lastName,
            firstName: l.firstName,
            club: l.club,
            birthYear: l.birthYear,
            ageCategory: l.birthYear === null ? null : ageCategoryFor(l.birthYear, season),
          }
        : {}),
    };
  };
  return {
    competition: {
      id: competition.id,
      name: competition.name,
      slug: competition.slug,
      startDate: competition.startDate,
      payments: splitList(competition.payments),
      archived: competition.archivedAt !== null,
    },
    departs: list.map((d) => ({ id: d.id, label: d.label, day: d.day })),
    archers: [...seen.values()].map((a) => ({
      id: a.id,
      tokenHash: tokenHash(a.token),
      licence: a.licence,
      lastName: a.lastName,
      firstName: a.firstName,
      sex: a.sex,
      club: a.club,
      weapon: a.weapon,
      ageCategory: a.ageCategory,
      face: archerFace(a),
      comment: a.comment,
      note: a.note,
      price: priceFor(a.ageCategory, pricesOf(competition)),
      ffta: fftaOf(a),
    })),
    entries: rows.map(({ entry }) => ({
      id: entry.id,
      archerId: entry.archerId,
      departId: entry.departId,
      status: entry.status,
      target: targets.get(entry.id) ?? null,
      presentAt: entry.presentAt,
      presentChangedAt: entry.presentChangedAt,
      paidAt: entry.paidAt,
      paidAmount: entry.paidAmount,
      paymentMethod: entry.paymentMethod,
      paidChangedAt: entry.paidChangedAt,
    })),
    finance: await competitionFinance(db, competition),
    serverTime: new Date().toISOString(),
  };
}

export async function applyGreffeOps(db: Db, competition: Competition, ops: GreffeOp[]): Promise<{ applied: number; ignored: number }> {
  if (competition.archivedAt) throw new HttpError(409, 'Ce concours est archivé');
  const ids = [...new Set(ops.map((o) => o.entryId))];
  if (ids.length === 0) return { applied: 0, ignored: 0 };
  const rows = await db
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(archers.competitionId, competition.id), inArray(entries.id, ids)));
  const byId = new Map(rows.map((r) => [r.entry.id, r]));
  const now = Date.now();
  let applied = 0;
  let ignored = 0;
  const sorted = [...ops].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const op of sorted) {
    const row = byId.get(op.entryId);
    const at = new Date(Math.min(Date.parse(op.at), now));
    if (!row || Number.isNaN(at.getTime())) {
      ignored++;
      continue;
    }
    const { entry, archer } = row;
    if (op.kind === 'present') {
      if (entry.presentChangedAt && entry.presentChangedAt >= at) {
        ignored++;
        continue;
      }
      const set = { presentAt: op.value ? at : null, presentChangedAt: at };
      await db.update(entries).set(set).where(eq(entries.id, entry.id));
      Object.assign(entry, set);
    } else {
      if (entry.paidChangedAt && entry.paidChangedAt >= at) {
        ignored++;
        continue;
      }
      const amount = op.value ? (op.value.method === FREE_METHOD.code ? 0 : (priceFor(archer.ageCategory, pricesOf(competition)) ?? 0)) : null;
      const set = { paidAt: op.value ? at : null, paidAmount: amount, paymentMethod: op.value?.method ?? null, paidChangedAt: at };
      await db.update(entries).set(set).where(eq(entries.id, entry.id));
      Object.assign(entry, set);
    }
    applied++;
  }
  return { applied, ignored };
}

export async function scanToken(db: Db, token: string) {
  const [archer] = await db.select({ id: archers.id, competitionId: archers.competitionId }).from(archers).where(eq(archers.token, token));
  if (!archer) throw new HttpError(404, 'QR code inconnu : cette inscription a peut-être été supprimée');
  return { competitionId: archer.competitionId, archerId: archer.id };
}
