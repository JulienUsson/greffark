import { describe, expect, it } from 'vitest';
import { allowedCategories, dayGroups, deadlinePassed, formatDate, parisToday, youthRange } from './mandat';

describe('mandat', () => {
  it('retire les catégories exclues et donne la tranche jeune', () => {
    const allowed = allowedCategories('U11, DEB,DEC');
    expect(allowed.map((c) => c.code)).toEqual(['U13', 'U15', 'U18', 'U21', 'S1', 'S2', 'S3']);
    expect(youthRange(allowed)).toBe('U13 à U21');
    expect(youthRange(allowedCategories(''))).toBe('U11 à U21');
  });

  it('ferme les inscriptions le lendemain de la date limite, à l’heure de Paris', () => {
    expect(parisToday(new Date('2026-11-26T22:30:00Z'))).toBe('2026-11-26');
    expect(parisToday(new Date('2026-11-26T23:30:00Z'))).toBe('2026-11-27');
    expect(deadlinePassed('2026-11-26', new Date('2026-11-26T22:30:00Z'))).toBe(false);
    expect(deadlinePassed('2026-11-26', new Date('2026-11-26T23:30:00Z'))).toBe(true);
    expect(deadlinePassed(null)).toBe(false);
  });

  it('écrit les dates en français', () => {
    expect(formatDate('2026-11-26')).toBe('26 novembre 2026');
    expect(formatDate('2026-11-26', true)).toBe('jeudi 26 novembre 2026');
  });

  it('regroupe les départs par jour', () => {
    expect(dayGroups([{ day: 'Samedi' }, { day: 'Dimanche' }, { day: 'Dimanche' }])).toEqual([
      { day: 'Samedi', span: 1 },
      { day: 'Dimanche', span: 2 },
    ]);
  });
});
