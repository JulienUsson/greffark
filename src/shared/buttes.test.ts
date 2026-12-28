import { describe, expect, it } from 'vitest';
import {
  butteKinds,
  buttesNeeded,
  countFaces,
  emptyCounts,
  fits,
  layout,
  place,
  placeNewcomers,
  planWarnings,
  remainingPlaces,
  slotRefusal,
  type FaceCounts,
  type Letter,
  type Occupant,
  type PlacedArcher,
  type Slot,
} from './buttes';
import type { Face } from './categories';

const counts = (c: Partial<FaceCounts>): FaceCounts => ({ ...emptyCounts(), ...c });

const archers = (spec: [Face, string, number][]): PlacedArcher[] => {
  const out: PlacedArcher[] = [];
  let id = 0;
  for (const [face, club, n] of spec) {
    for (let i = 0; i < n; i++) out.push({ id: `a${String(id++).padStart(3, '0')}`, face, club });
  }
  return out;
};

describe('buttesNeeded', () => {
  it('compte une butte entière par groupe de 4 en 80 et en 60', () => {
    expect(buttesNeeded(counts({ '80': 1 }))).toBe(1);
    expect(buttesNeeded(counts({ '80': 4, '60': 5 }))).toBe(3);
  });

  it('compte les 40 et les trispots par moitiés de butte', () => {
    expect(buttesNeeded(counts({ '40': 4 }))).toBe(1);
    expect(buttesNeeded(counts({ '40': 5 }))).toBe(2);
    expect(buttesNeeded(counts({ '40': 2, TCO: 2 }))).toBe(1);
    expect(buttesNeeded(counts({ '40': 1, TCL: 1, TCO: 1 }))).toBe(1);
    expect(buttesNeeded(counts({ '40': 3, TCO: 1 }))).toBe(2);
  });
});

describe('remainingPlaces', () => {
  it('donne les places restantes par blason', () => {
    const c = counts({ '40': 55, TCO: 1 });
    expect(fits(c, 15)).toBe(true);
    expect(remainingPlaces(c, 15)).toEqual({ '80': 0, '60': 0, '40': 3, TCL: 3, TCO: 3 });
  });

  it('autorise encore des places sur une butte de 60 entamée', () => {
    const c = counts({ '60': 5, '40': 52 });
    expect(buttesNeeded(c)).toBe(15);
    expect(remainingPlaces(c, 15)['60']).toBe(3);
    expect(remainingPlaces(c, 15)['40']).toBe(0);
  });
});

describe('layout', () => {
  it('place les 80 puis les 60 puis les 40, la butte mixte, les trispots classiques et les poulies à droite', () => {
    const c = counts({ '80': 2, '60': 3, '40': 6, TCL: 3, TCO: 3 });
    expect(butteKinds(c)).toEqual(['80', '60', '40', 'mixte', 'trispot']);
    const slots = layout(c);
    expect(slots['40'].map((s) => `${s.butte}${s.letter}`)).toEqual(['3A', '3C', '3B', '3D', '4A', '4C']);
    expect(slots.TCL.map((s) => `${s.butte}${s.letter}`)).toEqual(['4B', '4D', '5A']);
    expect(slots.TCO.map((s) => `${s.butte}${s.letter}`)).toEqual(['5C', '5B', '5D']);
  });

  it('met au plus une butte mixte', () => {
    for (let n40 = 0; n40 < 12; n40++) {
      for (let nTri = 0; nTri < 12; nTri++) {
        const kinds = butteKinds(counts({ '40': n40, TCO: nTri }));
        expect(kinds.filter((k) => k === 'mixte').length).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('place', () => {
  const labelOf = (p: ReturnType<typeof place>, id: string) => `${p.slots.get(id)!.butte}${p.slots.get(id)!.letter}`;
  const byButte = (p: ReturnType<typeof place>, list: PlacedArcher[]) => {
    const map = new Map<number, PlacedArcher[]>();
    for (const a of list) {
      const b = p.slots.get(a.id)!.butte;
      map.set(b, [...(map.get(b) ?? []), a]);
    }
    return map;
  };

  it('donne une place unique à chaque archer et range les blasons de gauche à droite, cibles vides à gauche', () => {
    const list = archers([
      ['80', 'A', 3],
      ['80', 'B', 2],
      ['60', 'B', 3],
      ['60', 'C', 3],
      ['40', 'C', 10],
      ['40', 'D', 11],
      ['TCL', 'D', 2],
      ['TCL', 'A', 1],
      ['TCO', 'E', 5],
      ['TCO', 'A', 4],
    ]);
    const p = place(list, 15);
    expect(new Set(list.map((a) => labelOf(p, a.id))).size).toBe(list.length);
    const buttes = (face: Face) => list.filter((a) => a.face === face).map((a) => p.slots.get(a.id)!.butte);
    expect(Math.max(...buttes('80'))).toBeLessThan(Math.min(...buttes('60')));
    expect(Math.max(...buttes('60'))).toBeLessThan(Math.min(...buttes('40')));
    expect(Math.max(...buttes('40'))).toBeLessThanOrEqual(Math.min(...buttes('TCL')));
    expect(Math.max(...buttes('TCL'))).toBeLessThanOrEqual(Math.min(...buttes('TCO')));
    const used = [...byButte(p, list).keys()];
    expect(Math.max(...used)).toBe(15);
    expect(Math.min(...used)).toBe(15 - p.buttes + 1);
    expect(p.monoClub).toBe(0);
  });

  it('ne laisse aucune cible d’un seul club quand les autres clubs suffisent', () => {
    const list = archers([
      ['40', 'HOTE', 10],
      ['40', 'VOISIN', 6],
    ]);
    const p = place(list, 15);
    expect(p.monoClub).toBe(0);
    for (const group of byButte(p, list).values()) expect(new Set(group.map((a) => a.club)).size).toBeGreaterThan(1);
  });

  it('signale les cibles d’un seul club quand c’est inévitable, sans gaspiller de cibles', () => {
    const list = archers([
      ['80', 'HOTE', 6],
      ['80', 'VOISIN', 1],
    ]);
    const p = place(list, 15);
    expect(p.buttes).toBe(2);
    expect(p.monoClub).toBe(1);
  });

  it('remplit les cibles à quatre en mélangeant les clubs', () => {
    const list = archers([
      ['40', 'A', 2],
      ['40', 'B', 2],
      ['40', 'C', 2],
      ['40', 'D', 2],
      ['60', 'A', 2],
      ['60', 'B', 2],
    ]);
    const p = place(list, 15);
    expect(p.buttes).toBe(3);
    expect(p.monoClub).toBe(0);
    for (const group of byButte(p, list).values()) {
      expect(group).toHaveLength(4);
      expect(new Set(group.map((a) => a.club)).size).toBeGreaterThan(1);
    }
  });

  it('garde au moins deux archers par cible quand le compte ne tombe pas juste', () => {
    const list = archers([
      ['40', 'A', 3],
      ['40', 'B', 3],
      ['40', 'C', 3],
    ]);
    const p = place(list, 15);
    expect(p.buttes).toBe(3);
    expect(p.monoClub).toBe(0);
    for (const group of byButte(p, list).values()) expect(group.length).toBeGreaterThanOrEqual(2);
  });

  it('accepte 60 archers sur 15 cibles', () => {
    const list = archers([
      ['40', 'A', 15],
      ['40', 'B', 15],
      ['40', 'C', 15],
      ['40', 'D', 15],
    ]);
    const p = place(list, 15);
    expect(p.buttes).toBe(15);
    expect(p.monoClub).toBe(0);
  });

  it('préfère trois archers sur une cible plutôt qu’un archer seul', () => {
    const p = place(archers([['40', 'A', 2], ['40', 'B', 1]]), 15);
    expect(p.buttes).toBe(1);
    expect(p.monoClub).toBe(0);
  });

  it('équilibre les passages AB et CD sur tout le départ', () => {
    let seed = 3;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const faces: Face[] = ['80', '60', '40', 'TCL', 'TCO'];
    for (let run = 0; run < 300; run++) {
      const list: PlacedArcher[] = [];
      const total = 1 + rnd(60);
      for (let i = 0; i < total; i++) list.push({ id: `a${String(i).padStart(3, '0')}`, club: `C${rnd(6)}`, face: faces[rnd(5)]! });
      while (!fits(countFaces(list), 15)) list.pop();
      const p = place(list, 15);
      const letters = list.map((a) => p.slots.get(a.id)!.letter);
      const ab = letters.filter((l) => l === 'A' || l === 'B').length;
      expect(Math.abs(ab - (letters.length - ab))).toBeLessThanOrEqual(1);
    }
  });

  it('refuse un départ trop plein', () => {
    expect(() => place(archers([['80', 'A', 61]]), 15)).toThrow();
  });

  it('est déterministe', () => {
    const list = archers([
      ['40', 'HOTE', 7],
      ['TCO', 'HOTE', 3],
      ['40', 'X', 5],
      ['TCO', 'Y', 4],
    ]);
    const a = place(list, 15).slots;
    const b = place([...list].reverse(), 15).slots;
    for (const archer of list) expect(a.get(archer.id)).toEqual(b.get(archer.id));
  });

  it('reste rapide pour un départ plein', () => {
    const clubs = ['HOTE', 'HOTE', 'HOTE', 'V1', 'V2', 'V3', 'V4', 'V5'];
    const faces: Face[] = ['80', '60', '40', '40', '40', 'TCL', 'TCO', 'TCO'];
    const list: PlacedArcher[] = Array.from({ length: 60 }, (_, i) => ({ id: `a${String(i).padStart(3, '0')}`, club: clubs[(i * 7) % 8]!, face: faces[(i * 5) % 8]! }));
    const counts = countFaces(list);
    while (!fits(counts, 15)) {
      const removed = list.pop()!;
      counts[removed.face]--;
    }
    const start = performance.now();
    place(list, 15);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('placement manuel', () => {
  const o = (id: string, letter: Letter, face: Face, club = 'X'): Occupant => ({ id, letter, face, club });

  it('refuse de mélanger les blasons incompatibles sur une cible', () => {
    expect(slotRefusal([], 'A', '60')).toBeNull();
    expect(slotRefusal([o('1', 'A', '60')], 'D', '60')).toBeNull();
    expect(slotRefusal([o('1', 'A', '60')], 'B', '80')).toContain('60 cm');
    expect(slotRefusal([o('1', 'A', '60')], 'B', '40')).toContain('partagé par ses 4 archers');
    expect(slotRefusal([o('1', 'A', '40')], 'B', 'TCL')).toBeNull();
    expect(slotRefusal([o('1', 'A', '40')], 'C', 'TCO')).toContain('moitié gauche');
    expect(slotRefusal([o('1', 'B', 'TCL')], 'D', 'TCO')).toBeNull();
    expect(slotRefusal([o('1', 'D', 'TCL')], 'B', '40')).toContain('trispots');
    expect(slotRefusal([o('1', 'A', '40')], 'B', '60')).toContain('40 cm');
  });

  it('place les nouveaux inscrits dans une place compatible sans toucher aux autres', () => {
    const archers = new Map<string, { id: string; club: string; face: Face }>([
      ['a', { id: 'a', club: 'Riom', face: '60' }],
      ['b', { id: 'b', club: 'Vichy', face: '40' }],
      ['n1', { id: 'n1', club: 'Riom', face: '60' }],
      ['n2', { id: 'n2', club: 'Thiers', face: 'TCO' }],
      ['n3', { id: 'n3', club: 'Thiers', face: '80' }],
    ]);
    const fixed = new Map<string, Slot>([
      ['a', { butte: 1, letter: 'A' }],
      ['b', { butte: 2, letter: 'A' }],
    ]);
    const { slots, unplaced } = placeNewcomers(fixed, archers, [archers.get('n1')!, archers.get('n2')!, archers.get('n3')!], 2);
    expect(slots.get('a')).toEqual({ butte: 1, letter: 'A' });
    expect(slots.get('n1')).toEqual({ butte: 1, letter: 'B' });
    expect(slots.get('n2')).toEqual({ butte: 2, letter: 'B' });
    expect(unplaced).toEqual(['n3']);
  });
});

describe('avertissements du plan', () => {
  const p = (letter: string, face: Face, club: string) => ({ letter, face, club });

  it('ne signale rien sur un plan conforme', () => {
    const plan = [
      { butte: 14, positions: [p('A', '60', 'Riom'), p('C', '60', 'Vichy')] },
      { butte: 15, positions: [p('A', '40', 'Riom'), p('B', 'TCO', 'Thiers'), p('C', '40', 'Vichy'), p('D', 'TCO', 'Riom')] },
    ];
    expect(planWarnings(plan, 15)).toEqual([]);
  });

  it('signale archer seul, club unique, ordre des blasons, cibles vides à droite et passages déséquilibrés', () => {
    const plan = [
      { butte: 1, positions: [p('A', 'TCO', 'Riom')] },
      { butte: 2, positions: [p('A', 'TCL', 'Riom'), p('C', '40', 'Riom'), p('B', '40', 'Vichy')] },
      { butte: 4, positions: [p('A', '60', 'Thiers'), p('B', '60', 'Vichy')] },
    ];
    const messages = planWarnings(plan, 5).map((w) => w.message);
    expect(messages).toEqual([
      'Cible 1 : un archer seul, sans marqueur ni contre-marqueur',
      "Cible 2 : 40 cm à droite et trispot classique à gauche, l'ordre est inversé",
      'Cibles 1 et 2 : trispot poulies à gauche de 40 cm (ordre attendu de gauche à droite : 80, 60, 40, trispot classique, trispot poulies)',
      'Cibles 2 et 4 : trispot classique à gauche de 60 cm (ordre attendu de gauche à droite : 80, 60, 40, trispot classique, trispot poulies)',
      'Cibles 3, 5 vides à droite de cibles occupées : les cibles vides vont à gauche',
      'Passages déséquilibrés : 5 archers en AB, 1 en CD',
    ]);
    expect(planWarnings([{ butte: 3, positions: [p('A', '40', 'Riom'), p('C', '40', 'Riom')] }], 3)[0]!.message).toContain('même club (Riom)');
  });
});
