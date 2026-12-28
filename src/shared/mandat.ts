import { AGE_CATEGORIES, type AgeCategory } from './categories';

export const PAYMENT_METHODS = [
  { code: 'cb', label: 'Carte bancaire' },
  { code: 'especes', label: 'Espèces' },
  { code: 'cheque', label: 'Chèque' },
  { code: 'virement', label: 'Virement' },
] as const;

export const ARCHERS_PER_BUTTE = 4;

export function splitList(value: string): string[] {
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

export function allowedCategories(excluded: string): AgeCategory[] {
  const skip = new Set(splitList(excluded));
  return AGE_CATEGORIES.filter((c) => !skip.has(c.code));
}

export function youthRange(categories: AgeCategory[]): string | undefined {
  const youth = categories.filter((c) => c.tier === 'youth');
  if (youth.length === 0) return undefined;
  if (youth.length === 1) return youth[0]!.label;
  return `${youth[0]!.label} à ${youth.at(-1)!.label}`;
}

export function parisToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now);
}

export function reviewStartDay(startDate: string | null | undefined, days: number | null | undefined): string | null {
  if (!startDate || days === null || days === undefined) return null;
  const d = new Date(`${startDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function needsReview(c: { startDate: string | null; reviewDays: number | null }, now = new Date()): boolean {
  const from = reviewStartDay(c.startDate, c.reviewDays);
  return from !== null && parisToday(now) >= from;
}

export function deadlinePassed(deadline: string | null | undefined, now = new Date()): boolean {
  return Boolean(deadline) && parisToday(now) > deadline!;
}

export function formatDate(value: string, withWeekday = false): string {
  const [y, m, d] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'UTC',
    weekday: withWeekday ? 'long' : undefined,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(y!, m! - 1, d!)));
}

export function dayGroups<T extends { day: string }>(departs: T[]): { day: string; span: number }[] {
  const groups: { day: string; span: number }[] = [];
  for (const d of departs) {
    const last = groups.at(-1);
    if (last && last.day === d.day) last.span++;
    else groups.push({ day: d.day, span: 1 });
  }
  return groups;
}

export const MENTIONS = [
  { code: 'selectif', label: 'Sélectif pour le championnat de France' },
  { code: 'crj', label: 'Support de la Coupe Régionale Jeunes (CRJ)' },
] as const;

export const DISCIPLINES = ['Tir à 18 m', 'Salle 2x18 m', 'Tir à 25 m', 'Salle 2x25 m', 'Salle 18 m et 25 m'] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const utc = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

const part = (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', ...options }).format(date);

const dayNumber = (date: Date) => (date.getUTCDate() === 1 ? '1er' : String(date.getUTCDate()));

export function isIsoDate(value: string | null | undefined): value is string {
  return Boolean(value) && ISO_DATE.test(value!);
}

export function formatDateRange(start: string | null | undefined, end?: string | null): string {
  if (!isIsoDate(start)) return '';
  const a = utc(start);
  const describe = (d: Date, withMonth: boolean, withYear: boolean) =>
    [part(d, { weekday: 'long' }), dayNumber(d), withMonth ? part(d, { month: 'long' }) : '', withYear ? String(d.getUTCFullYear()) : '']
      .filter(Boolean)
      .join(' ');
  if (!isIsoDate(end) || end <= start) return describe(a, true, true);
  const b = utc(end);
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
  const days = Math.round((b.getTime() - a.getTime()) / 86_400_000);
  return `${describe(a, !sameMonth, !sameYear)} ${days === 1 ? 'et' : 'au'} ${describe(b, true, true)}`;
}

export function competitionDays(start: string | null | undefined, end?: string | null): string[] {
  if (!isIsoDate(start)) return [];
  const last = isIsoDate(end) && end > start ? end : start;
  const days: string[] = [];
  for (let d = utc(start); days.length < 14; d = new Date(d.getTime() + 86_400_000)) {
    const iso = d.toISOString().slice(0, 10);
    days.push(iso);
    if (iso >= last) break;
  }
  return days;
}

export function dayLabel(day: string, short = false): string {
  if (!isIsoDate(day)) return day;
  const d = utc(day);
  const weekday = part(d, { weekday: 'long' });
  const label = short ? weekday : `${weekday} ${dayNumber(d)} ${part(d, { month: 'long' })}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatTime(value: string): string {
  const match = value.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return value;
  return `${Number(match[1])}h${match[2]}`;
}

export function toTimeInput(value: string): string {
  const match = value.trim().match(/^(\d{1,2})\s*[h:]\s*(\d{2})?$/i);
  if (!match) return '';
  return `${match[1]!.padStart(2, '0')}:${match[2] ?? '00'}`;
}

export function mapsUrl(coordinates: string, fallback = ''): string {
  const query = coordinates.replace(/\s+/g, '') || fallback;
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

export function cityOf(address: string): string {
  return address.match(/\b\d{5}\s+([^,]+)$/)?.[1]?.trim() ?? '';
}

export type When = { startDate: string | null; endDate: string | null; venue: string; address: string };

export function placeLabel({ venue, address }: Pick<When, 'venue' | 'address'>): string {
  const city = cityOf(address);
  if (venue && city) return venue.toLowerCase().includes(city.toLowerCase()) ? venue : `${venue}, ${city}`;
  return venue || city || address;
}

export function competitionSubtitle(c: When): string {
  return [formatDateRange(c.startDate, c.endDate), placeLabel(c)].filter(Boolean).join(' · ');
}
