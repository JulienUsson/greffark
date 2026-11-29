import { describe, expect, it } from 'vitest';
import { faceFor, ianseoClass, isValidCombination, normalizeClub, priceFor, trispotAllowed } from './categories';

describe('faceFor', () => {
  it('suit les blasons du module FFTA d’Ianseo en 18 m', () => {
    expect(faceFor('CL', 'U11', false)).toBe('80');
    expect(faceFor('CL', 'DEB', false)).toBe('80');
    expect(faceFor('CL', 'DEC', false)).toBe('80');
    expect(faceFor('CL', 'U13', false)).toBe('60');
    expect(faceFor('CL', 'U15', true)).toBe('60');
    expect(faceFor('BB', 'U15', false)).toBe('60');
    expect(faceFor('BB', 'U18', true)).toBe('60');
    expect(faceFor('CL', 'U18', false)).toBe('40');
    expect(faceFor('CL', 'S2', true)).toBe('TCL');
    expect(faceFor('BB', 'U21', true)).toBe('TCL');
    expect(faceFor('BB', 'S1', false)).toBe('40');
    expect(faceFor('CO', 'U13', false)).toBe('TCO');
    expect(faceFor('CO', 'S3', false)).toBe('TCO');
  });

  it('refuse les combinaisons qui n’existent pas', () => {
    expect(isValidCombination('CO', 'U11')).toBe(false);
    expect(isValidCombination('BB', 'U13')).toBe(false);
    expect(() => faceFor('CO', 'DEB', false)).toThrow();
  });
});

describe('trispotAllowed', () => {
  it('ne propose le trispot qu’aux archers en blason de 40', () => {
    expect(trispotAllowed('CL', 'U15')).toBe(false);
    expect(trispotAllowed('CL', 'U18')).toBe(true);
    expect(trispotAllowed('BB', 'U18')).toBe(false);
    expect(trispotAllowed('BB', 'S3')).toBe(true);
    expect(trispotAllowed('CO', 'S1')).toBe(false);
  });
});

describe('ianseoClass', () => {
  it('ajoute le sexe sauf pour débutant et découverte', () => {
    expect(ianseoClass('S1', 'H')).toBe('S1H');
    expect(ianseoClass('U13', 'F')).toBe('U13F');
    expect(ianseoClass('DEB', 'F')).toBe('DEB');
  });
});

describe('priceFor', () => {
  it('applique le tarif jeune jusqu’à U21', () => {
    const prices = { youth: 7, adult: 10, beginner: null };
    expect(priceFor('U21', prices)).toBe(7);
    expect(priceFor('S1', prices)).toBe(10);
    expect(priceFor('DEC', prices)).toBeNull();
  });
});

describe('normalizeClub', () => {
  it('ignore accents, casse et ponctuation', () => {
    expect(normalizeClub('  Les Archers d’Évreux ')).toBe(normalizeClub('LES ARCHERS D EVREUX'));
  });
});
