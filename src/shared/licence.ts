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
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function sameName(a: string, b: string): boolean {
  return normalizeName(a) !== '' && normalizeName(a) === normalizeName(b);
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
}

const nameWords = (name: string) =>
  name
    .split(/[\s'’-]+/)
    .map(normalizeName)
    .filter((w) => w.length >= 3);

export function closeName(typed: string, official: string): boolean {
  const a = normalizeName(typed);
  const b = normalizeName(official);
  if (!a || !b) return false;
  if (a === b) return true;
  const length = Math.max(a.length, b.length);
  if (editDistance(a, b) <= (length <= 3 ? 0 : length <= 7 ? 1 : 2)) return true;
  return nameWords(official).includes(a) || nameWords(typed).includes(b);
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
