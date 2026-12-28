import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import { buttesNeeded, countFaces, fits, LETTERS, place, placeNewcomers, remainingPlaces, slotLabel, slotRefusal, type FaceCounts, type Letter, type PlacedArcher, type Slot } from '../shared/buttes';
import { faceFor, normalizeClub, type Face, type Sex, type Weapon } from '../shared/categories';
import type { IanseoEntry } from '../shared/ianseo';
import { needsReview } from '../shared/mandat';
import type { Db } from './db';
import { archers, competitions, departs, entries, type Archer, type Competition, type Depart, type Entry, type EntryStatus } from './db/schema';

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

async function departEntries(tx: Conn, departId: number, status: EntryStatus | EntryStatus[]): Promise<EntryWithArcher[]> {
  return tx
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(entries.departId, departId), Array.isArray(status) ? inArray(entries.status, status) : eq(entries.status, status)))
    .orderBy(asc(entries.createdAt), asc(entries.id));
}

const OCCUPYING: EntryStatus[] = ['confirmed', 'pending', 'offered'];

function parisMidnight(day: string): Date {
  const utc = new Date(`${day}T00:00:00Z`);
  const paris = new Date(utc.toLocaleString('en-US', { timeZone: 'Europe/Paris' }));
  const base = new Date(utc.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(utc.getTime() - (paris.getTime() - base.getTime()));
}

export function offerDeadline(competition: Pick<Competition, 'waitlistConfirmHours' | 'startDate'>, now = new Date()): Date | null {
  if (!competition.waitlistConfirmHours) return null;
  const until = new Date(now.getTime() + competition.waitlistConfirmHours * 3_600_000);
  if (competition.startDate && until > parisMidnight(competition.startDate)) return null;
  return until;
}

function countsOf(list: EntryWithArcher[]): FaceCounts {
  return countFaces(list.map(({ archer }) => ({ face: archerFace(archer) })));
}

export async function addEntry(tx: Tx, archer: Archer, departId: number, { force = false, review = false } = {}): Promise<Entry> {
  const depart = await lockDepart(tx, departId);
  if (!depart || depart.competitionId !== archer.competitionId) throw new HttpError(404, 'Départ inconnu');
  const [existing] = await tx
    .select()
    .from(entries)
    .where(and(eq(entries.archerId, archer.id), eq(entries.departId, departId)));
  if (existing && existing.status === 'pending' && !review) return confirmEntry(tx, existing);
  if (existing && existing.status !== 'cancelled' && !(force && (existing.status === 'waiting' || existing.status === 'offered'))) return existing;
  const occupied = await departEntries(tx, departId, OCCUPYING);
  const counts = countsOf(occupied.filter(({ entry }) => entry.id !== existing?.id));
  counts[archerFace(archer)]++;
  const status: EntryStatus = force ? 'confirmed' : fits(counts, depart.buttes) ? (review ? 'pending' : 'confirmed') : 'waiting';
  if (existing) {
    const [updated] = await tx
      .update(entries)
      .set({
        status,
        createdAt: existing.status === 'offered' ? existing.createdAt : new Date(),
        cancelledAt: null,
        butte: null,
        letter: null,
        offerExpiresAt: null,
      })
      .where(eq(entries.id, existing.id))
      .returning();
    if (status === 'confirmed' && depart.manualPlan) await pinNewcomers(tx, depart);
    return updated!;
  }
  const [created] = await tx.insert(entries).values({ archerId: archer.id, departId, status }).returning();
  if (status === 'confirmed' && depart.manualPlan) await pinNewcomers(tx, depart);
  return created!;
}

export async function promoteWaiting(tx: Tx, departId: number, now = new Date()): Promise<EntryWithArcher[]> {
  const depart = await lockDepart(tx, departId);
  if (!depart) return [];
  const [competition] = await tx.select().from(competitions).where(eq(competitions.id, depart.competitionId));
  if (!competition || competition.archivedAt) return [];
  const deadline = offerDeadline(competition, now);
  const status: EntryStatus = deadline ? 'offered' : needsReview(competition, now) ? 'pending' : 'confirmed';
  const counts = countsOf(await departEntries(tx, departId, OCCUPYING));
  const promoted: EntryWithArcher[] = [];
  for (const candidate of await departEntries(tx, departId, 'waiting')) {
    const face = archerFace(candidate.archer);
    const next = { ...counts, [face]: counts[face] + 1 };
    if (!fits(next, depart.buttes)) continue;
    counts[face]++;
    await tx.update(entries).set({ status, offerExpiresAt: deadline }).where(eq(entries.id, candidate.entry.id));
    promoted.push({ ...candidate, entry: { ...candidate.entry, status, offerExpiresAt: deadline } });
  }
  if (status === 'confirmed' && promoted.length > 0 && depart.manualPlan) await pinNewcomers(tx, depart);
  return promoted;
}

export async function cancelEntry(tx: Tx, entry: Entry): Promise<EntryWithArcher[]> {
  if (entry.status === 'cancelled') return [];
  await tx.update(entries).set({ status: 'cancelled', cancelledAt: new Date(), butte: null, letter: null }).where(eq(entries.id, entry.id));
  return OCCUPYING.includes(entry.status) ? promoteWaiting(tx, entry.departId) : [];
}

export async function confirmEntry(tx: Tx, entry: Entry): Promise<Entry> {
  if (entry.status === 'confirmed') return entry;
  if (entry.status !== 'pending') throw new HttpError(409, "Cette inscription n'est pas à valider");
  const depart = await lockDepart(tx, entry.departId);
  const [updated] = await tx.update(entries).set({ status: 'confirmed' }).where(eq(entries.id, entry.id)).returning();
  if (depart?.manualPlan) await pinNewcomers(tx, depart);
  return updated!;
}

export async function acceptOffer(tx: Tx, entry: Entry, now = new Date()): Promise<Entry> {
  if (entry.status === 'confirmed') return entry;
  if (entry.status !== 'offered') throw new HttpError(409, "Aucune place ne vous est proposée sur ce départ");
  if (entry.offerExpiresAt && entry.offerExpiresAt < now) throw new HttpError(409, 'Le délai pour confirmer cette place est dépassé : elle a été proposée à l’archer suivant');
  const depart = await lockDepart(tx, entry.departId);
  const [updated] = await tx.update(entries).set({ status: 'confirmed', offerExpiresAt: null }).where(eq(entries.id, entry.id)).returning();
  if (depart?.manualPlan) await pinNewcomers(tx, depart);
  return updated!;
}

export async function expireOffers(tx: Tx, now = new Date()): Promise<{ expired: EntryWithArcher[]; promoted: EntryWithArcher[] }> {
  const due = await tx
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(entries.status, 'offered'), lte(entries.offerExpiresAt, now)))
    .for('update');
  const promoted: EntryWithArcher[] = [];
  for (const row of due) {
    await tx.update(entries).set({ status: 'cancelled', cancelledAt: now }).where(eq(entries.id, row.entry.id));
  }
  for (const departId of new Set(due.map((r) => r.entry.departId))) promoted.push(...(await promoteWaiting(tx, departId, now)));
  return { expired: due.map((r) => ({ ...r, entry: { ...r.entry, status: 'cancelled' as const } })), promoted };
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
  offered: number;
  pending: number;
  buttesUsed: number;
  remaining: FaceCounts;
};

export async function departSummaries(db: Db, competitionId: number): Promise<DepartSummary[]> {
  const list = await db.select().from(departs).where(eq(departs.competitionId, competitionId)).orderBy(asc(departs.position));
  const all = await db
    .select({ entry: entries, archer: archers })
    .from(entries)
    .innerJoin(archers, eq(entries.archerId, archers.id))
    .where(and(eq(archers.competitionId, competitionId), inArray(entries.status, ['confirmed', 'pending', 'offered', 'waiting'])));
  return list.map((d) => {
    const confirmed = all.filter((e) => e.entry.departId === d.id && e.entry.status === 'confirmed');
    const counts = countsOf(all.filter((e) => e.entry.departId === d.id && e.entry.status !== 'waiting'));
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
      offered: all.filter((e) => e.entry.departId === d.id && e.entry.status === 'offered').length,
      pending: all.filter((e) => e.entry.departId === d.id && e.entry.status === 'pending').length,
      buttesUsed: buttesNeeded(counts),
      remaining: remainingPlaces(counts, d.buttes),
    };
  });
}

function confirmedPlacement(list: EntryWithArcher[]) {
  return list.map(({ entry, archer }) => ({ id: entry.id, club: normalizeClub(archer.club), face: archerFace(archer) }));
}

type PlanPosition = { letter: string; entryId: string; name: string; club: string; face: Face; weapon: string; category: string };

export type PlanButte = { butte: number; kind: string; positions: PlanPosition[] };

export type DepartPlan = {
  depart: Depart;
  buttes: PlanButte[];
  monoClub: number;
  overflow: boolean;
  rotations: { ab: number; cd: number };
  manual: boolean;
  unplaced: Omit<PlanPosition, 'letter'>[];
};

function manualSlots(depart: Depart, confirmed: EntryWithArcher[]) {
  const placed = new Map(confirmedPlacement(confirmed).map((a) => [a.id, a]));
  const fixed = new Map<string, Slot>();
  const taken = new Set<string>();
  const newcomers: PlacedArcher[] = [];
  for (const { entry } of confirmed) {
    const key = `${entry.butte}${entry.letter}`;
    if (entry.butte && entry.butte <= depart.buttes && LETTERS.includes(entry.letter as Letter) && !taken.has(key)) {
      taken.add(key);
      fixed.set(entry.id, { butte: entry.butte, letter: entry.letter as Letter });
    } else newcomers.push(placed.get(entry.id)!);
  }
  return placeNewcomers(fixed, placed, newcomers, depart.buttes);
}

async function pinNewcomers(tx: Tx, depart: Depart) {
  const confirmed = await departEntries(tx, depart.id, 'confirmed');
  const { slots } = manualSlots(depart, confirmed);
  for (const { entry } of confirmed) {
    const slot = slots.get(entry.id);
    if (slot && (slot.butte !== entry.butte || slot.letter !== entry.letter))
      await tx.update(entries).set({ butte: slot.butte, letter: slot.letter }).where(eq(entries.id, entry.id));
  }
}

async function freeze(tx: Tx, depart: Depart) {
  if (depart.manualPlan) return;
  const plan = await departPlan(tx, depart.id);
  for (const b of plan.buttes) for (const p of b.positions) await tx.update(entries).set({ butte: b.butte, letter: p.letter }).where(eq(entries.id, p.entryId));
  await tx.update(departs).set({ manualPlan: true }).where(eq(departs.id, depart.id));
}

export async function moveInPlan(tx: Tx, departId: number, entryId: string, butte: number, letter: Letter): Promise<void> {
  const depart = await lockDepart(tx, departId);
  if (!depart) throw new HttpError(404, 'Départ inconnu');
  if (butte < 1 || butte > depart.buttes) throw new HttpError(400, `Ce départ a ${depart.buttes} cibles`);
  await freeze(tx, depart);
  const confirmed = await departEntries(tx, departId, 'confirmed');
  const moving = confirmed.find(({ entry }) => entry.id === entryId);
  if (!moving) throw new HttpError(404, "Cet archer n'est pas inscrit sur ce départ");
  const from = moving.entry.butte && moving.entry.letter ? { butte: moving.entry.butte, letter: moving.entry.letter as Letter } : undefined;
  if (from && from.butte === butte && from.letter === letter) return;
  const at = (b: number, l: string) => confirmed.find(({ entry }) => entry.id !== entryId && entry.butte === b && entry.letter === l);
  const target = at(butte, letter);
  if (target && !from) throw new HttpError(409, 'Cette place est prise : choisissez une place libre pour un archer à placer');
  const occupants = (b: number, without: string[]) =>
    confirmed
      .filter(({ entry }) => entry.butte === b && entry.letter && !without.includes(entry.id))
      .map(({ entry, archer }) => ({ id: entry.id, letter: entry.letter as Letter, face: archerFace(archer), club: normalizeClub(archer.club) }));
  const without = [entryId, ...(target ? [target.entry.id] : [])];
  const refusal =
    slotRefusal(occupants(butte, without), letter, archerFace(moving.archer)) ??
    (target && from ? slotRefusal(occupants(from.butte, without), from.letter, archerFace(target.archer)) : null);
  if (refusal) throw new HttpError(409, refusal);
  if (target && from) await tx.update(entries).set({ butte: null, letter: null }).where(eq(entries.id, target.entry.id));
  await tx.update(entries).set({ butte, letter }).where(eq(entries.id, entryId));
  if (target && from) await tx.update(entries).set({ butte: from.butte, letter: from.letter }).where(eq(entries.id, target.entry.id));
}

export async function resetPlan(tx: Tx, departId: number): Promise<void> {
  const depart = await lockDepart(tx, departId);
  if (!depart) throw new HttpError(404, 'Départ inconnu');
  await tx.update(departs).set({ manualPlan: false }).where(eq(departs.id, departId));
  await tx.update(entries).set({ butte: null, letter: null }).where(eq(entries.departId, departId));
}

export async function departPlan(db: Conn, departId: number): Promise<DepartPlan> {
  const [depart] = await db.select().from(departs).where(eq(departs.id, departId));
  if (!depart) throw new HttpError(404, 'Départ inconnu');
  const confirmed = await departEntries(db, departId, 'confirmed');
  const counts = countsOf(confirmed);
  const overflow = !depart.manualPlan && !fits(counts, depart.buttes);
  let slots: Map<string, Slot>;
  let unplacedIds: string[] = [];
  let monoClub = 0;
  if (depart.manualPlan) {
    ({ slots, unplaced: unplacedIds } = manualSlots(depart, confirmed));
  } else {
    ({ slots, monoClub } = place(confirmedPlacement(confirmed), overflow ? buttesNeeded(counts) : depart.buttes));
  }
  const byButte = new Map<number, PlanButte>();
  const unplaced: DepartPlan['unplaced'] = [];
  for (const { entry, archer } of confirmed) {
    const position = {
      entryId: entry.id,
      name: `${archer.lastName.toUpperCase()} ${archer.firstName}`,
      club: archer.club,
      face: archerFace(archer),
      weapon: archer.weapon,
      category: archer.ageCategory,
    };
    const slot = slots.get(entry.id);
    if (!slot) {
      unplaced.push(position);
      continue;
    }
    const b = byButte.get(slot.butte) ?? { butte: slot.butte, kind: '', positions: [] };
    b.positions.push({ letter: slot.letter, ...position });
    byButte.set(slot.butte, b);
  }
  if (depart.manualPlan) monoClub = [...byButte.values()].filter((b) => new Set(b.positions.map((p) => normalizeClub(p.club))).size === 1).length;
  const buttes = [...byButte.values()].sort((a, b) => a.butte - b.butte);
  for (const b of buttes) {
    b.positions.sort((x, y) => x.letter.localeCompare(y.letter));
    const faces = new Set(b.positions.map((p) => p.face));
    b.kind = faces.has('80') ? '80' : faces.has('60') ? '60' : faces.has('40') && faces.size > 1 ? 'mixte' : faces.has('40') ? '40' : 'trispot';
  }
  const letters = [...slots.values()].map((slot) => slot.letter);
  const ab = letters.filter((l) => l === 'A' || l === 'B').length;
  return { depart, buttes, monoClub, overflow, rotations: { ab, cd: letters.length - ab }, manual: depart.manualPlan, unplaced };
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
    const slots = d.manualPlan ? manualSlots(d, confirmed).slots : fitsInButtes ? place(confirmedPlacement(confirmed), d.buttes).slots : undefined;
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
