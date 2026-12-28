import { describe, expect, it } from 'vitest';
import { ageCategoryFor, canParticipate, checkLicence, closeName, normalizeName, sameName, seasonYear } from './licence';

describe('saison et catégories FFTA', () => {
  it('commence la saison au 1er septembre', () => {
    expect(seasonYear('2026-08-31')).toBe(2026);
    expect(seasonYear('2026-09-01')).toBe(2027);
    expect(seasonYear('2026-11-28')).toBe(2027);
  });

  it("calcule la catégorie d'après l'année de naissance, comme Ianseo", () => {
    const season = 2027;
    expect(ageCategoryFor(2017, season)).toBe('U11');
    expect(ageCategoryFor(2016, season)).toBe('U13');
    expect(ageCategoryFor(2015, season)).toBe('U13');
    expect(ageCategoryFor(2014, season)).toBe('U15');
    expect(ageCategoryFor(2012, season)).toBe('U18');
    expect(ageCategoryFor(2010, season)).toBe('U18');
    expect(ageCategoryFor(2009, season)).toBe('U21');
    expect(ageCategoryFor(2007, season)).toBe('U21');
    expect(ageCategoryFor(2006, season)).toBe('S1');
    expect(ageCategoryFor(1988, season)).toBe('S1');
    expect(ageCategoryFor(1987, season)).toBe('S2');
    expect(ageCategoryFor(1968, season)).toBe('S2');
    expect(ageCategoryFor(1967, season)).toBe('S3');
  });
});

describe('comparaison des noms', () => {
  it('ignore la casse, les accents, les espaces et les tirets', () => {
    expect(normalizeName("Le Bœuf-D'Hérouville")).toBe('LEBOEUFDHEROUVILLE');
    expect(sameName('lefèvre', 'LEFEVRE')).toBe(true);
    expect(sameName('Saint Jean', 'SAINT-JEAN')).toBe(true);
    expect(sameName('Martin', 'Martins')).toBe(false);
    expect(sameName('', '')).toBe(false);
  });

  it('tolère une faute de frappe et un nom composé incomplet dans le formulaire public', () => {
    expect(normalizeName('Le Bœuf')).toBe('LEBOEUF');
    expect(closeName('le-fevre', 'LEFÈVRE')).toBe(true);
    expect(closeName('Lefebre', 'LEFEVRE')).toBe(true);
    expect(closeName('Lfevre', 'LEFEVRE')).toBe(true);
    expect(closeName('Leferve', 'LEFEVRE')).toBe(true);
    expect(closeName('Martins', 'MARTIN')).toBe(true);
    expect(closeName('Dupont', 'DUPONT-MARTIN')).toBe(true);
    expect(closeName('Dupont Martin', 'DUPONT')).toBe(true);
    expect(closeName('Delacroix-Dupond', 'DELACROIX-DUPONT')).toBe(true);
    expect(closeName('Le', 'LE GALL')).toBe(false);
    expect(closeName('Roy', 'RAY')).toBe(false);
    expect(closeName('Durand', 'DUPONT')).toBe(false);
    expect(closeName('Bernard', 'BERTRAND')).toBe(false);
    expect(closeName('', 'MARTIN')).toBe(false);
  });
});

describe('contrôle des licences', () => {
  const licensee = { lastName: 'MARTIN', birthYear: 2010, status: 0 };

  it('valide une licence connue au même nom et à la bonne catégorie', () => {
    expect(checkLicence({ lastName: 'Martin', ageCategory: 'U18' }, licensee, 2027)).toEqual({ state: 'verified' });
  });

  it('signale une catégorie différente, sauf pour débutant et découverte', () => {
    expect(checkLicence({ lastName: 'Martin', ageCategory: 'U21' }, licensee, 2027)).toEqual({ state: 'verified', category: 'U18' });
    expect(checkLicence({ lastName: 'Martin', ageCategory: 'DEB' }, licensee, 2027)).toEqual({ state: 'verified' });
  });

  it('signale une licence inconnue, un nom différent ou une licence non valide', () => {
    expect(checkLicence({ lastName: 'Martin', ageCategory: 'U18' }, undefined, 2027)).toEqual({ state: 'unknown' });
    expect(checkLicence({ lastName: 'Durand', ageCategory: 'U18' }, licensee, 2027)).toEqual({ state: 'name' });
    expect(checkLicence({ lastName: 'Martin', ageCategory: 'U18' }, { ...licensee, status: 9 }, 2027).state).toBe('status');
    expect(canParticipate(1)).toBe(true);
    expect(canParticipate(5)).toBe(false);
  });
});
