import { describe, expect, it } from 'vitest';
import { digestDue, parisHour, reminderDue, shiftDay } from './notifications';

const at = (iso: string) => new Date(iso);

describe('rappels', () => {
  it('décale les jours', () => {
    expect(shiftDay('2027-01-10', -3)).toBe('2027-01-07');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('donne l’heure de Paris', () => {
    expect(parisHour(at('2027-01-07T08:30:00Z'))).toBe(9);
    expect(parisHour(at('2027-07-07T08:30:00Z'))).toBe(10);
  });

  it('envoie le rappel dans la fenêtre, à partir de 9 h, et pas aux inscrits de dernière minute', () => {
    const early = at('2026-12-01T10:00:00Z');
    expect(reminderDue('2027-01-10', 3, early, at('2027-01-06T10:00:00Z'))).toBe(false);
    expect(reminderDue('2027-01-10', 3, early, at('2027-01-07T07:00:00Z'))).toBe(false);
    expect(reminderDue('2027-01-10', 3, early, at('2027-01-07T08:05:00Z'))).toBe(true);
    expect(reminderDue('2027-01-10', 3, early, at('2027-01-09T20:00:00Z'))).toBe(true);
    expect(reminderDue('2027-01-10', 3, early, at('2027-01-10T10:00:00Z'))).toBe(false);
    expect(reminderDue('2027-01-10', 3, at('2027-01-07T12:00:00Z'), at('2027-01-08T10:00:00Z'))).toBe(false);
    expect(reminderDue('2027-01-10', 0, early, at('2027-01-08T10:00:00Z'))).toBe(false);
    expect(reminderDue('', 3, early, at('2027-01-08T10:00:00Z'))).toBe(false);
  });

  it('envoie un récapitulatif par jour à partir de 8 h', () => {
    expect(digestDue(null, at('2027-01-07T06:00:00Z'))).toBe(false);
    expect(digestDue(null, at('2027-01-07T07:30:00Z'))).toBe(true);
    expect(digestDue(at('2027-01-07T07:30:00Z'), at('2027-01-07T20:00:00Z'))).toBe(false);
    expect(digestDue(at('2027-01-07T07:30:00Z'), at('2027-01-08T07:15:00Z'))).toBe(true);
  });
});
