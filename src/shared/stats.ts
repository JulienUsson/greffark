import { normalizeClub } from './categories';
import type { FinanceTotals } from './greffe';

export type CompetitionStats = {
  archers: number;
  entries: number;
  waiting: number;
  departs: { label: string; confirmed: number; waiting: number; capacity: number }[];
  byWeapon: Record<string, number>;
  byCategory: Record<string, number>;
  bySex: Record<string, number>;
  clubs: { club: string; archers: number }[];
  finance?: FinanceTotals;
};

type StatsInput = {
  departs: { id: number; label: string; capacity: number }[];
  archers: { id: string; club: string; weapon: string; ageCategory: string; sex: string }[];
  entries: { archerId: string; departId: number; status: string }[];
};

const tally = (values: string[]) => values.reduce<Record<string, number>>((acc, v) => ({ ...acc, [v]: (acc[v] ?? 0) + 1 }), {});

export function computeStats({ departs, archers, entries }: StatsInput): CompetitionStats {
  const confirmed = entries.filter((e) => e.status === 'confirmed');
  const present = archers.filter((a) => confirmed.some((e) => e.archerId === a.id));
  const clubs = new Map<string, { club: string; archers: number }>();
  for (const a of present) {
    const key = normalizeClub(a.club);
    const current = clubs.get(key) ?? { club: a.club.trim(), archers: 0 };
    clubs.set(key, { ...current, archers: current.archers + 1 });
  }
  return {
    archers: present.length,
    entries: confirmed.length,
    waiting: entries.filter((e) => e.status === 'waiting' || e.status === 'offered').length,
    departs: departs.map((d) => ({
      label: d.label,
      capacity: d.capacity,
      confirmed: confirmed.filter((e) => e.departId === d.id).length,
      waiting: entries.filter((e) => e.departId === d.id && (e.status === 'waiting' || e.status === 'offered')).length,
    })),
    byWeapon: tally(present.map((a) => a.weapon)),
    byCategory: tally(present.map((a) => a.ageCategory)),
    bySex: tally(present.map((a) => a.sex)),
    clubs: [...clubs.values()].sort((a, b) => b.archers - a.archers || a.club.localeCompare(b.club, 'fr')),
  };
}

export function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'concours'
  );
}
