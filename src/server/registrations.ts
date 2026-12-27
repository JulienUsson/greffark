import { and, asc, eq, inArray } from 'drizzle-orm';
import { buttesNeeded, countFaces, fits, place, remainingPlaces, slotLabel, type FaceCounts } from '../shared/buttes';
import { faceFor, normalizeClub, type Face, type Sex, type Weapon } from '../shared/categories';
import type { IanseoEntry } from '../shared/ianseo';
import type { Db } from './db';
import { archers, departs, entries, type Archer, type Depart, type Entry, type EntryStatus } from './db/schema';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Conn = Db | Tx;

export function archerFace(a: Pick<Archer, 'weapon' | 'ageCategory' | 'trispot'>): Face {
  return faceFor(a.weapon as Weapon, a.ageCategory, a.trispot);
}

export type EntryWithArcher = { entry: Entry; archer: Archer };

async function lockDepart(tx: Conn, departId: number): Promise<Depart | undefined> {
  const [depart] = await tx.select().from(departs).where(eq(departs.id, departId)).for('update');
  return depart;
}

async function departEntries(tx: Conn, departId: number, status: EntryStatus): Promise<EntryWithArcher[]> {
  return tx
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(entries.departId, departId), eq(entries.status, status)))
    .orderBy(asc(entries.createdAt), asc(entries.id));
}

function countsOf(list: EntryWithArcher[]): FaceCounts {
  return countFaces(list.map(({ archer }) => ({ face: archerFace(archer) })));
}

export async function addEntry(tx: Tx, archer: Archer, departId: number, { force = false } = {}): Promise<Entry> {
  const depart = await lockDepart(tx, departId);
  if (!depart || depart.competitionId !== archer.competitionId) throw new HttpError(404, 'Départ inconnu');
  const [existing] = await tx
    .select()
    .from(entries)
    .where(and(eq(entries.archerId, archer.id), eq(entries.departId, departId)));
  if (existing && existing.status !== 'cancelled' && !(force && existing.status === 'waiting')) return existing;
  const confirmed = await departEntries(tx, departId, 'confirmed');
  const counts = countsOf(confirmed);
  counts[archerFace(archer)]++;
  const status: EntryStatus = force || fits(counts, depart.buttes) ? 'confirmed' : 'waiting';
  if (existing) {
    const [updated] = await tx
      .update(entries)
      .set({ status, createdAt: new Date(), cancelledAt: null })
      .where(eq(entries.id, existing.id))
      .returning();
    return updated!;
  }
  const [created] = await tx.insert(entries).values({ archerId: archer.id, departId, status }).returning();
  return created!;
}

export async function promoteWaiting(tx: Tx, departId: number): Promise<EntryWithArcher[]> {
  const depart = await lockDepart(tx, departId);
  if (!depart) return [];
  const counts = countsOf(await departEntries(tx, departId, 'confirmed'));
  const promoted: EntryWithArcher[] = [];
  for (const candidate of await departEntries(tx, departId, 'waiting')) {
    const face = archerFace(candidate.archer);
    const next = { ...counts, [face]: counts[face] + 1 };
    if (!fits(next, depart.buttes)) continue;
    counts[face]++;
    await tx.update(entries).set({ status: 'confirmed' }).where(eq(entries.id, candidate.entry.id));
    promoted.push({ ...candidate, entry: { ...candidate.entry, status: 'confirmed' } });
  }
  return promoted;
}

export async function cancelEntry(tx: Tx, entry: Entry): Promise<EntryWithArcher[]> {
  if (entry.status === 'cancelled') return [];
  await tx.update(entries).set({ status: 'cancelled', cancelledAt: new Date() }).where(eq(entries.id, entry.id));
  return entry.status === 'confirmed' ? promoteWaiting(tx, entry.departId) : [];
}

export type DepartSummary = {
  id: number;
  position: number;
  label: string;
  buttes: number;
  day: string;
  greffe: string;
  warmup: string;
  results: string;
  finish: string;
  rhythm: string;
  confirmed: number;
  waiting: number;
  buttesUsed: number;
  remaining: FaceCounts;
};

export async function departSummaries(db: Db, competitionId: number): Promise<DepartSummary[]> {
  const list = await db.select().from(departs).where(eq(departs.competitionId, competitionId)).orderBy(asc(departs.position));
  const all = await db
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(archers.competitionId, competitionId), inArray(entries.status, ['confirmed', 'waiting'])));
  return list.map((d) => {
    const confirmed = all.filter((e) => e.entry.departId === d.id && e.entry.status === 'confirmed');
    const counts = countsOf(confirmed);
    return {
      id: d.id,
      position: d.position,
      label: d.label,
      buttes: d.buttes,
      day: d.day,
      greffe: d.greffe,
      warmup: d.warmup,
      results: d.results,
      finish: d.finish,
      rhythm: d.rhythm,
      confirmed: confirmed.length,
      waiting: all.filter((e) => e.entry.departId === d.id && e.entry.status === 'waiting').length,
      buttesUsed: buttesNeeded(counts),
      remaining: remainingPlaces(counts, d.buttes),
    };
  });
}

function confirmedPlacement(list: EntryWithArcher[]) {
  return list.map(({ entry, archer }) => ({ id: entry.id, club: normalizeClub(archer.club), face: archerFace(archer) }));
}

export type PlanButte = {
  butte: number;
  kind: string;
  positions: { letter: string; entryId: string; name: string; club: string; face: Face; weapon: string; category: string }[];
};

export type DepartPlan = { depart: Depart; buttes: PlanButte[]; monoClub: number; overflow: boolean; rotations: { ab: number; cd: number } };

export async function departPlan(db: Db, departId: number): Promise<DepartPlan> {
  const [depart] = await db.select().from(departs).where(eq(departs.id, departId));
  if (!depart) throw new HttpError(404, 'Départ inconnu');
  const confirmed = await departEntries(db, departId, 'confirmed');
  const counts = countsOf(confirmed);
  const overflow = !fits(counts, depart.buttes);
  const { slots, monoClub } = place(confirmedPlacement(confirmed), overflow ? buttesNeeded(counts) : depart.buttes);
  const byButte = new Map<number, PlanButte>();
  for (const { entry, archer } of confirmed) {
    const slot = slots.get(entry.id)!;
    const b = byButte.get(slot.butte) ?? { butte: slot.butte, kind: '', positions: [] };
    b.positions.push({
      letter: slot.letter,
      entryId: entry.id,
      name: `${archer.lastName.toUpperCase()} ${archer.firstName}`,
      club: archer.club,
      face: archerFace(archer),
      weapon: archer.weapon,
      category: archer.ageCategory,
    });
    byButte.set(slot.butte, b);
  }
  const buttes = [...byButte.values()].sort((a, b) => a.butte - b.butte);
  for (const b of buttes) {
    b.positions.sort((x, y) => x.letter.localeCompare(y.letter));
    const faces = new Set(b.positions.map((p) => p.face));
    b.kind = faces.has('80') ? '80' : faces.has('60') ? '60' : faces.has('40') && faces.size > 1 ? 'mixte' : faces.has('40') ? '40' : 'trispot';
  }
  const letters = [...slots.values()].map((slot) => slot.letter);
  const ab = letters.filter((l) => l === 'A' || l === 'B').length;
  return { depart, buttes, monoClub, overflow, rotations: { ab, cd: letters.length - ab } };
}

export async function competitionTargets(db: Db, competitionId: number): Promise<Map<string, string>> {
  const list = await db.select().from(departs).where(eq(departs.competitionId, competitionId));
  const targets = new Map<string, string>();
  for (const d of list) for (const b of (await departPlan(db, d.id)).buttes) for (const p of b.positions) targets.set(p.entryId, `${b.butte}${p.letter}`);
  return targets;
}

export async function ianseoEntries(db: Db, competitionId: number): Promise<IanseoEntry[]> {
  const list = await db.select().from(departs).where(eq(departs.competitionId, competitionId)).orderBy(asc(departs.position));
  const out: IanseoEntry[] = [];
  for (const d of list) {
    const confirmed = await departEntries(db, d.id, 'confirmed');
    const fitsInButtes = fits(countsOf(confirmed), d.buttes);
    const slots = fitsInButtes ? place(confirmedPlacement(confirmed), d.buttes).slots : undefined;
    for (const { entry, archer } of confirmed) {
      const slot = slots?.get(entry.id);
      out.push({
        licence: archer.licence,
        session: d.position,
        weapon: archer.weapon as Weapon,
        ageCategory: archer.ageCategory,
        sex: archer.sex as Sex,
        face: archerFace(archer),
        target: slot ? slotLabel(slot) : undefined,
        lastName: archer.lastName,
        firstName: archer.firstName,
      });
    }
  }
  return out;
}

export class HttpError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 503,
    message: string,
  ) {
    super(message);
  }
}
