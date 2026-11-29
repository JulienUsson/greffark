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
