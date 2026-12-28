import { normalizeClub, type Face } from './categories';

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
  return { h40: Math.ceil(counts['40'] / ARCHERS_PER_HALF), hTri: Math.ceil((counts.TCL + counts.TCO) / ARCHERS_PER_HALF) };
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

export type Allocation = { b80: number; b60: number; h40: number; hTri: number };

export function minimalAllocation(counts: FaceCounts): Allocation {
  const { h40, hTri } = halves(counts);
  return { b80: Math.ceil(counts['80'] / ARCHERS_PER_FULL_BUTTE), b60: Math.ceil(counts['60'] / ARCHERS_PER_FULL_BUTTE), h40, hTri };
}

export function allocationButtes(a: Allocation): number {
  return a.b80 + a.b60 + Math.ceil((a.h40 + a.hTri) / 2);
}

function spread(n: number, units: number): number[] {
  if (units === 0) return [];
  const base = Math.floor(n / units);
  return Array.from({ length: units }, (_, i) => base + (i < n % units ? 1 : 0));
}

function rotationBalancer() {
  let ab = 0;
  let cd = 0;
  return (size: number, abLetters: Letter[], cdLetters: Letter[]): Letter[] => {
    let bestK = 0;
    let bestGap = Infinity;
    for (let k = Math.min(size, abLetters.length); k >= Math.max(0, size - cdLetters.length); k--) {
      const gap = Math.abs(ab + k - (cd + size - k));
      if (gap < bestGap) {
        bestGap = gap;
        bestK = k;
      }
    }
    ab += bestK;
    cd += size - bestK;
    return [...abLetters.slice(0, bestK), ...cdLetters.slice(0, size - bestK)];
  };
}

export function layout(counts: FaceCounts, allocation = minimalAllocation(counts), firstButte = 1): Record<Face, Slot[]> {
  const slots: Record<Face, Slot[]> = { '80': [], '60': [], '40': [], TCL: [], TCO: [] };
  const lettersFor = rotationBalancer();
  let butte = firstButte;
  for (const [f, units] of [
    ['80', allocation.b80],
    ['60', allocation.b60],
  ] as const) {
    for (const size of spread(counts[f], units)) {
      for (const letter of lettersFor(size, ['A', 'B'], ['C', 'D'])) slots[f].push({ butte, letter });
      butte++;
    }
  }
  const halfSizes = [...spread(counts['40'], allocation.h40), ...spread(counts.TCL + counts.TCO, allocation.hTri)];
  const tri: Slot[] = [];
  halfSizes.forEach((size, h) => {
    const b = butte + Math.floor(h / 2);
    const [abLetter, cdLetter] = h % 2 === 0 ? LEFT_HALF : RIGHT_HALF;
    for (const letter of lettersFor(size, [abLetter!], [cdLetter!])) (h < allocation.h40 ? slots['40'] : tri).push({ butte: b, letter });
  });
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

function butteScore(archers: PlacedArcher[]): { monoClub: number; pairs: number } {
  const perClub = new Map<string, number>();
  for (const a of archers) perClub.set(a.club, (perClub.get(a.club) ?? 0) + 1);
  let pairs = 0;
  for (const k of perClub.values()) pairs += (k * (k - 1)) / 2;
  return { monoClub: perClub.size === 1 ? 1 : 0, pairs };
}

const weight = (s: { monoClub: number; pairs: number }) => s.monoClub * 1_000_000 + s.pairs;

type Evaluation = { slots: Map<string, Slot>; monoClub: number; buttes: number; pairs: number };

function evaluate(archers: PlacedArcher[], counts: FaceCounts, allocation: Allocation, totalButtes: number): Evaluation {
  const used = allocationButtes(allocation);
  const slotsByFace = layout(counts, allocation, totalButtes - used + 1);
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
        const score = on(s.butte).filter((o) => o.club === a.club).length * 1_000_000 + on(s.butte).length * 1000 + i;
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
  let improved = true;
  while (improved) {
    improved = false;
    for (const x of archers) {
      for (const y of archers) {
        if (x.id >= y.id || x.face !== y.face || x.club === y.club) continue;
        const sx = slots.get(x.id)!;
        const sy = slots.get(y.id)!;
        if (sx.butte === sy.butte) continue;
        const bx = on(sx.butte);
        const by = on(sy.butte);
        const nx = bx.map((o) => (o.id === x.id ? y : o));
        const ny = by.map((o) => (o.id === y.id ? x : o));
        if (weight(butteScore(nx)) + weight(butteScore(ny)) < weight(butteScore(bx)) + weight(butteScore(by))) {
          occupants.set(sx.butte, nx);
          occupants.set(sy.butte, ny);
          slots.set(x.id, sy);
          slots.set(y.id, sx);
          improved = true;
        }
      }
    }
  }
  let monoClub = 0;
  let pairs = 0;
  for (const list of occupants.values()) {
    const s = butteScore(list);
    monoClub += s.monoClub;
    pairs += s.pairs;
  }
  return { slots, monoClub, buttes: used, pairs };
}

const better = (a: Evaluation, b: Evaluation) => {
  for (const k of ['monoClub', 'buttes', 'pairs'] as const) {
    if (a[k] !== b[k]) return a[k] < b[k];
  }
  return false;
};

export type Placement = { slots: Map<string, Slot>; monoClub: number; buttes: number };

export function place(input: PlacedArcher[], buttes: number): Placement {
  const archers = [...input].sort((a, b) => a.id.localeCompare(b.id));
  const counts = countFaces(archers);
  if (!fits(counts, buttes)) throw new Error('Le départ dépasse le nombre de buttes disponibles');
  const maxUnits: Allocation = { b80: counts['80'], b60: counts['60'], h40: counts['40'], hTri: counts.TCL + counts.TCO };
  let allocation = minimalAllocation(counts);
  let best = evaluate(archers, counts, allocation, buttes);
  for (;;) {
    let next: { allocation: Allocation; evaluation: Evaluation } | undefined;
    for (const key of ['b80', 'b60', 'h40', 'hTri'] as const) {
      for (const step of [1, 2]) {
        const candidate = { ...allocation, [key]: allocation[key] + step };
        if (candidate[key] > maxUnits[key] || allocationButtes(candidate) > buttes) continue;
        const evaluation = evaluate(archers, counts, candidate, buttes);
        if (better(evaluation, next?.evaluation ?? best)) next = { allocation: candidate, evaluation };
      }
    }
    if (!next) break;
    allocation = next.allocation;
    best = next.evaluation;
  }
  return { slots: best.slots, monoClub: best.monoClub, buttes: best.buttes };
}

export function slotLabel(slot: Slot): string {
  return `${slot.butte}${slot.letter}`;
}

const FACE_LABELS: Record<Face, string> = { '80': '80 cm', '60': '60 cm', '40': '40 cm', TCL: 'trispot', TCO: 'trispot' };
const family = (face: Face) => (FULL_BUTTE_FACES.includes(face) ? face : face === '40' ? '40' : 'trispot');
const halfOf = (letter: Letter) => (LEFT_HALF.includes(letter) ? LEFT_HALF : RIGHT_HALF);

export type Occupant = { id: string; letter: Letter; face: Face; club: string };

export function slotRefusal(occupants: Occupant[], letter: Letter, face: Face): string | null {
  const full = occupants.find((o) => FULL_BUTTE_FACES.includes(o.face));
  if (FULL_BUTTE_FACES.includes(face)) {
    const other = occupants.find((o) => o.face !== face);
    return other ? `Cette cible porte un blason ${FACE_LABELS[other.face]} : un archer en ${FACE_LABELS[face]} ne peut pas s'y ajouter` : null;
  }
  if (full) return `Cette cible porte un blason de ${FACE_LABELS[full.face]} partagé par ses 4 archers`;
  const half = halfOf(letter);
  const neighbour = occupants.find((o) => half.includes(o.letter) && family(o.face) !== family(face));
  if (neighbour)
    return `${half === LEFT_HALF ? 'La moitié gauche (A, C)' : 'La moitié droite (B, D)'} de cette cible porte des ${neighbour.face === '40' ? 'blasons de 40 cm' : 'trispots'}`;
  return null;
}

export function placeNewcomers(
  fixed: Map<string, Slot>,
  archers: Map<string, PlacedArcher>,
  newcomers: PlacedArcher[],
  buttes: number,
): { slots: Map<string, Slot>; unplaced: string[] } {
  const slots = new Map(fixed);
  const unplaced: string[] = [];
  const occupantsOf = (butte: number): Occupant[] =>
    [...slots.entries()].filter(([, s]) => s.butte === butte).map(([id, s]) => ({ ...archers.get(id)!, id, letter: s.letter }));
  for (const a of newcomers) {
    let best: Slot | undefined;
    let bestScore = Infinity;
    for (let butte = 1; butte <= buttes; butte++) {
      const occupants = occupantsOf(butte);
      for (const letter of LETTERS) {
        if (occupants.some((o) => o.letter === letter) || slotRefusal(occupants, letter, a.face)) continue;
        const sameClub = occupants.filter((o) => o.club === a.club).length;
        const side = FULL_BUTTE_FACES.includes(a.face) ? butte : buttes - butte;
        const score = sameClub * 1_000_000 + (occupants.length === 0 ? 10_000 : 0) + side * 10 + LETTERS.indexOf(letter);
        if (score < bestScore) {
          bestScore = score;
          best = { butte, letter };
        }
      }
    }
    if (best) slots.set(a.id, best);
    else unplaced.push(a.id);
  }
  return { slots, unplaced };
}

export type PlanWarning = { buttes: number[]; message: string };

const FACE_RANK: Record<Face, number> = { '80': 0, '60': 1, '40': 2, TCL: 3, TCO: 4 };
const RANK_LABELS = ['80 cm', '60 cm', '40 cm', 'trispot classique', 'trispot poulies'];

export function planWarnings(buttes: { butte: number; positions: { letter: string; face: Face; club: string }[] }[], total: number): PlanWarning[] {
  const warnings: PlanWarning[] = [];
  const occupied = buttes.filter((b) => b.positions.length > 0).sort((a, b) => a.butte - b.butte);
  for (const b of occupied) {
    if (b.positions.length === 1) warnings.push({ buttes: [b.butte], message: `Cible ${b.butte} : un archer seul, sans marqueur ni contre-marqueur` });
    else {
      const clubs = new Set(b.positions.map((p) => normalizeClub(p.club)));
      if (clubs.size === 1) warnings.push({ buttes: [b.butte], message: `Cible ${b.butte} : tous les archers sont du même club (${b.positions[0]!.club})` });
    }
    const left = b.positions.filter((p) => LEFT_HALF.includes(p.letter as Letter)).map((p) => FACE_RANK[p.face]);
    const right = b.positions.filter((p) => RIGHT_HALF.includes(p.letter as Letter)).map((p) => FACE_RANK[p.face]);
    if (left.length && right.length && Math.max(...left) > Math.min(...right))
      warnings.push({
        buttes: [b.butte],
        message: `Cible ${b.butte} : ${RANK_LABELS[Math.min(...right)]} à droite et ${RANK_LABELS[Math.max(...left)]} à gauche, l'ordre est inversé`,
      });
  }
  for (let i = 1; i < occupied.length; i++) {
    const a = occupied[i - 1]!;
    const b = occupied[i]!;
    const maxA = Math.max(...a.positions.map((p) => FACE_RANK[p.face]));
    const minB = Math.min(...b.positions.map((p) => FACE_RANK[p.face]));
    if (maxA > minB)
      warnings.push({
        buttes: [a.butte, b.butte],
        message: `Cibles ${a.butte} et ${b.butte} : ${RANK_LABELS[maxA]} à gauche de ${RANK_LABELS[minB]} (ordre attendu de gauche à droite : 80, 60, 40, trispot classique, trispot poulies)`,
      });
  }
  const mixed = occupied.filter((b) => b.positions.some((p) => p.face === '40') && b.positions.some((p) => p.face === 'TCL' || p.face === 'TCO'));
  if (mixed.length > 1)
    warnings.push({
      buttes: mixed.map((b) => b.butte),
      message: `${mixed.length} cibles mélangent 40 cm et trispot (${mixed.map((b) => b.butte).join(', ')}) : une seule suffit en général`,
    });
  if (occupied.length > 0) {
    const first = occupied[0]!.butte;
    const taken = new Set(occupied.map((b) => b.butte));
    const holes = Array.from({ length: total - first + 1 }, (_, i) => first + i).filter((n) => !taken.has(n));
    if (holes.length > 0)
      warnings.push({
        buttes: holes,
        message: `Cible${holes.length > 1 ? 's' : ''} ${holes.join(', ')} vide${holes.length > 1 ? 's' : ''} à droite de cibles occupées : les cibles vides vont à gauche`,
      });
  }
  const letters = occupied.flatMap((b) => b.positions.map((p) => p.letter));
  const ab = letters.filter((l) => l === 'A' || l === 'B').length;
  const cd = letters.length - ab;
  if (Math.abs(ab - cd) > 1) warnings.push({ buttes: [], message: `Passages déséquilibrés : ${ab} archers en AB, ${cd} en CD` });
  return warnings;
}
