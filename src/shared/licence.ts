import { findAgeCategory } from './categories';

const AGE_LIMITS: [string, number][] = [
  ['U11', 10],
  ['U13', 12],
  ['U15', 14],
  ['U18', 17],
  ['U21', 20],
  ['S1', 39],
  ['S2', 59],
];

export function seasonYear(isoDate: string): number {
  const [year, month] = isoDate.split('-').map(Number);
  return month! >= 9 ? year! + 1 : year!;
}

export function ageCategoryFor(birthYear: number, season: number): string {
  const age = season - birthYear;
  return AGE_LIMITS.find(([, max]) => age <= max)?.[0] ?? 'S3';
}

export const AGE_CODES = [...AGE_LIMITS.map(([code]) => code), 'S3'];

export function birthYearRange(category: string, season: number): { min?: number; max?: number } | null {
  const index = AGE_CODES.indexOf(category);
  if (index < 0) return null;
  const maxAge = AGE_LIMITS[index]?.[1];
  const minAge = index === 0 ? undefined : AGE_LIMITS[index - 1]![1] + 1;
  return { ...(maxAge === undefined ? {} : { min: season - maxAge }), ...(minAge === undefined ? {} : { max: season - minAge }) };
}

export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function sameName(a: string, b: string): boolean {
  return normalizeName(a) !== '' && normalizeName(a) === normalizeName(b);
}

export function canParticipate(status: number): boolean {
  return status === 0 || status === 1;
}

export type LicenceCheck = { state: 'verified' | 'name' | 'unknown' | 'status'; category?: string };

export function checkLicence(
  archer: { lastName: string; ageCategory: string },
  licensee: { lastName: string; birthYear: number | null; status: number } | undefined,
  season: number,
): LicenceCheck {
  if (!licensee) return { state: 'unknown' };
  if (!sameName(archer.lastName, licensee.lastName)) return { state: 'name' };
  const expected = licensee.birthYear === null ? undefined : ageCategoryFor(licensee.birthYear, season);
  const category = expected && findAgeCategory(archer.ageCategory)?.tier !== 'beginner' && expected !== archer.ageCategory ? expected : undefined;
  return { state: canParticipate(licensee.status) ? 'verified' : 'status', ...(category ? { category } : {}) };
}
