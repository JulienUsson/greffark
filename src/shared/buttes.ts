import type { Face } from './categories';

export const FACES: Face[] = ['80', '60', '40', 'TCL', 'TCO'];
export const LETTERS = ['A', 'B', 'C', 'D'] as const;
export type Letter = (typeof LETTERS)[number];

const FULL_BUTTE_FACES: Face[] = ['80', '60'];
const ARCHERS_PER_FULL_BUTTE = 4;
const ARCHERS_PER_HALF = 2;
const LEFT_HALF: Letter[] = ['A', 'C'];
const RIGHT_HALF: Letter[] = ['B', 'D'];

export type FaceCounts = Record<Face, number>;
export type Slot = { butte: number; letter: Letter };
export type PlacedArcher = { id: string; club: string; face: Face };
export type ButteKind = '80' | '60' | '40' | 'mixte' | 'trispot';

export function emptyCounts(): FaceCounts {
  return { '80': 0, '60': 0, '40': 0, TCL: 0, TCO: 0 };
}

export function countFaces(archers: { face: Face }[]): FaceCounts {
  const counts = emptyCounts();
  for (const a of archers) counts[a.face]++;
  return counts;
}

function fullButtes(counts: FaceCounts): number {
  return FULL_BUTTE_FACES.reduce((sum, f) => sum + Math.ceil(counts[f] / ARCHERS_PER_FULL_BUTTE), 0);
}

function halves(counts: FaceCounts): { h40: number; hTri: number } {
  return {
    h40: Math.ceil(counts['40'] / ARCHERS_PER_HALF),
    hTri: Math.ceil((counts.TCL + counts.TCO) / ARCHERS_PER_HALF),
  };
}

export function buttesNeeded(counts: FaceCounts): number {
  const { h40, hTri } = halves(counts);
  return fullButtes(counts) + Math.ceil((h40 + hTri) / 2);
}

export function fits(counts: FaceCounts, buttes: number): boolean {
  return buttesNeeded(counts) <= buttes;
}

export function remainingPlaces(counts: FaceCounts, buttes: number): FaceCounts {
  const out = emptyCounts();
  for (const f of FACES) {
    let k = 0;
    while (fits({ ...counts, [f]: counts[f] + k + 1 }, buttes)) k++;
    out[f] = k;
  }
  return out;
}

export function layout(counts: FaceCounts): Record<Face, Slot[]> {
  const slots: Record<Face, Slot[]> = { '80': [], '60': [], '40': [], TCL: [], TCO: [] };
  let butte = 1;
  for (const f of FULL_BUTTE_FACES) {
    const n = Math.ceil(counts[f] / ARCHERS_PER_FULL_BUTTE);
    for (let i = 0; i < n; i++, butte++) {
      for (const letter of LETTERS) slots[f].push({ butte, letter });
    }
  }
  const { h40, hTri } = halves(counts);
  const tri: Slot[] = [];
  for (let h = 0; h < h40 + hTri; h++) {
    const b = butte + Math.floor(h / 2);
    for (const letter of h % 2 === 0 ? LEFT_HALF : RIGHT_HALF) (h < h40 ? slots['40'] : tri).push({ butte: b, letter });
  }
  slots.TCL = tri.slice(0, counts.TCL);
  slots.TCO = tri.slice(counts.TCL);
  return slots;
}

export function butteKinds(counts: FaceCounts): ButteKind[] {
  const slots = layout(counts);
  const kinds = new Map<number, Set<Face>>();
  for (const f of FACES) {
    for (const s of slots[f]) kinds.set(s.butte, (kinds.get(s.butte) ?? new Set()).add(f));
  }
  return [...kinds.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, faces]) => {
      if (faces.has('80')) return '80';
      if (faces.has('60')) return '60';
      const has40 = faces.has('40');
      const hasTri = faces.has('TCL') || faces.has('TCO');
      if (has40 && hasTri) return 'mixte';
      return has40 ? '40' : 'trispot';
    });
}

function clubConflicts(occupants: Map<number, PlacedArcher[]>): number {
  let n = 0;
  for (const archers of occupants.values()) {
    const perClub = new Map<string, number>();
    for (const a of archers) perClub.set(a.club, (perClub.get(a.club) ?? 0) + 1);
    for (const k of perClub.values()) n += (k * (k - 1)) / 2;
  }
  return n;
}

export type Placement = {
  slots: Map<string, Slot>;
  conflicts: number;
  buttes: number;
};

export function place(archers: PlacedArcher[], buttes: number): Placement {
  const counts = countFaces(archers);
  if (!fits(counts, buttes)) throw new Error('Le départ dépasse le nombre de buttes disponibles');
  const slotsByFace = layout(counts);
  const slots = new Map<string, Slot>();
  const occupants = new Map<number, PlacedArcher[]>();
  const on = (butte: number) => occupants.get(butte) ?? [];
  for (const f of FACES) {
    const group = archers.filter((a) => a.face === f);
    const clubSize = new Map<string, number>();
    for (const a of group) clubSize.set(a.club, (clubSize.get(a.club) ?? 0) + 1);
    group.sort((x, y) => (clubSize.get(y.club) ?? 0) - (clubSize.get(x.club) ?? 0) || x.club.localeCompare(y.club) || x.id.localeCompare(y.id));
    const free = [...slotsByFace[f]];
    for (const a of group) {
      let best = 0;
      let bestScore = Infinity;
      free.forEach((s, i) => {
        const sameClub = on(s.butte).filter((o) => o.club === a.club).length;
        const score = sameClub * 1_000_000 + on(s.butte).length * 1000 + i;
        if (score < bestScore) {
          bestScore = score;
          best = i;
        }
      });
      const [slot] = free.splice(best, 1);
      if (!slot) throw new Error('Plus de place disponible');
      slots.set(a.id, slot);
      occupants.set(slot.butte, [...on(slot.butte), a]);
    }
  }
  const swapInPlace = (x: PlacedArcher, y: PlacedArcher, bx: number, by: number) => {
    occupants.set(bx, on(bx).map((o) => (o.id === x.id ? y : o)));
    occupants.set(by, on(by).map((o) => (o.id === y.id ? x : o)));
  };
  let improved = true;
  while (improved) {
    improved = false;
    for (const x of archers) {
      for (const y of archers) {
        if (x.id >= y.id || x.face !== y.face || x.club === y.club) continue;
        const sx = slots.get(x.id)!;
        const sy = slots.get(y.id)!;
        if (sx.butte === sy.butte) continue;
        const before = clubConflicts(occupants);
        swapInPlace(x, y, sx.butte, sy.butte);
        if (clubConflicts(occupants) < before) {
          slots.set(x.id, sy);
          slots.set(y.id, sx);
          improved = true;
        } else {
          swapInPlace(y, x, sx.butte, sy.butte);
        }
      }
    }
  }
  return { slots, conflicts: clubConflicts(occupants), buttes: buttesNeeded(counts) };
}

export function slotLabel(slot: Slot): string {
  return `${slot.butte}${slot.letter}`;
}
