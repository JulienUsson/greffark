import { describe, expect, it } from 'vitest';
import {
  allowedCategories,
  cityOf,
  competitionDays,
  competitionSubtitle,
  dayGroups,
  dayLabel,
  deadlinePassed,
  formatDate,
  formatDateRange,
  formatTime,
  mapsUrl,
  needsReview,
  parisToday,
  placeLabel,
  reviewStartDay,
  toTimeInput,
  youthRange,
} from './mandat';

describe('validation manuelle', () => {
  it('commence N jours avant le premier jour, à l’heure de Paris', () => {
    expect(reviewStartDay('2027-03-01', 1)).toBe('2027-02-28');
    expect(reviewStartDay('2027-03-01', 0)).toBe('2027-03-01');
    expect(reviewStartDay('2027-03-01', null)).toBeNull();
    expect(reviewStartDay(null, 1)).toBeNull();
    const c = { startDate: '2027-03-01', reviewDays: 1 };
    expect(needsReview(c, new Date('2027-02-27T22:59:00Z'))).toBe(false);
    expect(needsReview(c, new Date('2027-02-27T23:00:00Z'))).toBe(true);
    expect(needsReview({ ...c, reviewDays: null }, new Date('2027-03-01T10:00:00Z'))).toBe(false);
  });
});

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

describe('dates et horaires du concours', () => {
  it('écrit les dates comme sur un mandat', () => {
    expect(formatDateRange('2026-12-16')).toBe('mercredi 16 décembre 2026');
    expect(formatDateRange('2026-11-28', '2026-11-29')).toBe('samedi 28 et dimanche 29 novembre 2026');
    expect(formatDateRange('2027-01-31', '2027-02-01')).toBe('dimanche 31 janvier et lundi 1er février 2027');
    expect(formatDateRange('2026-12-31', '2027-01-02')).toBe('jeudi 31 décembre 2026 au samedi 2 janvier 2027');
    expect(formatDateRange('2026-11-28', '2026-11-28')).toBe('samedi 28 novembre 2026');
    expect(formatDateRange(null)).toBe('');
  });

  it('liste les jours du concours et les nomme', () => {
    expect(competitionDays('2026-11-28', '2026-11-29')).toEqual(['2026-11-28', '2026-11-29']);
    expect(competitionDays('2026-12-16')).toEqual(['2026-12-16']);
    expect(competitionDays('')).toEqual([]);
    expect(dayLabel('2026-11-28')).toBe('Samedi 28 novembre');
    expect(dayLabel('2026-11-28', true)).toBe('Samedi');
    expect(dayLabel('Dimanche')).toBe('Dimanche');
  });

  it('affiche et relit les horaires', () => {
    expect(formatTime('08:15')).toBe('8h15');
    expect(formatTime('À la suite')).toBe('À la suite');
    expect([toTimeInput('13h15'), toTimeInput('8h'), toTimeInput('18:30'), toTimeInput('A la suite')]).toEqual(['13:15', '08:00', '18:30', '']);
  });

  it('ouvre la carte sur les coordonnées ou, à défaut, sur l’adresse', () => {
    expect(mapsUrl('45.7705, 3.1885')).toBe('https://www.google.com/maps/search/?api=1&query=45.7705%2C3.1885');
    expect(mapsUrl('', 'COSEC, 63370 Lempdes')).toContain('COSEC');
    expect(mapsUrl('')).toBe('');
  });
});

describe('sous-titre d’un concours', () => {
  it('donne la date et la salle avec sa ville', () => {
    expect(cityOf('rue Antoine de Saint-Exupéry 63370 Lempdes')).toBe('Lempdes');
    expect(cityOf('15 Avenue du Progrès, 63300 Thiers')).toBe('Thiers');
    expect(competitionSubtitle({ startDate: '2026-11-28', endDate: '2026-11-29', venue: 'COSEC', address: 'rue Antoine de Saint-Exupéry 63370 Lempdes' })).toBe(
      'samedi 28 et dimanche 29 novembre 2026 · COSEC, Lempdes',
    );
    expect(placeLabel({ venue: 'Gymnase de Lempdes', address: '63370 Lempdes' })).toBe('Gymnase de Lempdes');
    expect(competitionSubtitle({ startDate: null, endDate: null, venue: '', address: '' })).toBe('');
  });
});
