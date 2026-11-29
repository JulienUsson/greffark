import { describe, expect, it } from 'vitest';
import { butteKinds, buttesNeeded, emptyCounts, fits, layout, place, remainingPlaces, type FaceCounts, type PlacedArcher } from './buttes';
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
  it('donne une place unique à chaque archer, du bon blason', () => {
    const list = archers([
      ['80', 'A', 3],
      ['60', 'B', 5],
      ['40', 'C', 21],
      ['TCL', 'D', 3],
      ['TCO', 'E', 9],
    ]);
    const { slots, buttes } = place(list, 15);
    const labels = list.map((a) => `${slots.get(a.id)!.butte}${slots.get(a.id)!.letter}`);
    expect(new Set(labels).size).toBe(list.length);
    const expected = layout(counts({ '80': 3, '60': 5, '40': 21, TCL: 3, TCO: 9 }));
    for (const a of list) {
      const s = slots.get(a.id)!;
      expect(expected[a.face].some((e) => e.butte === s.butte && e.letter === s.letter)).toBe(true);
    }
    expect(buttes).toBe(12);
  });

  it('sépare les clubs quand c’est possible', () => {
    const list = archers([
      ['40', 'HOTE', 4],
      ['40', 'VOISIN', 4],
      ['40', 'AUTRE1', 4],
      ['40', 'AUTRE2', 4],
    ]);
    expect(place(list, 15).conflicts).toBe(0);
  });

  it('atteint le minimum de conflits sur le nombre minimal de buttes quand un club est trop nombreux', () => {
    const list = archers([
      ['40', 'HOTE', 10],
      ['40', 'VOISIN', 6],
    ]);
    const { conflicts, buttes } = place(list, 15);
    expect(buttes).toBe(4);
    expect(conflicts).toBe(10);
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
});
