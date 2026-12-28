import type { Finance } from '../shared/greffe';
import type { FaceCounts } from '../shared/buttes';
import type { Face } from '../shared/categories';
import type { LicenceCheck } from '../shared/licence';
import type { CompetitionStats } from '../shared/stats';

export type EntryStatus = 'confirmed' | 'pending' | 'offered' | 'waiting' | 'cancelled';

export type MandatFields = {
  startDate: string | null;
  endDate: string | null;
  venue: string;
  address: string;
  mentions: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  organizer: string;
  coordinates: string;
  referees: string;
  highlight: string;
  registrationDeadline: string | null;
  shootingStart: string;
  payments: string;
  rewards: string;
  teams: string;
  excludedCategories: string;
  closing: string;
};

export type PublicSettings = MandatFields & {
  name: string;
  info: string;
  registrationOpen: boolean;
  waitlistConfirmHours: number;
  review: boolean;
  publicList: boolean;
  publicPlan: boolean;
  prices: { youth: number | null; adult: number | null; beginner: number | null };
  licenceLookup: boolean;
};

export type PublicArcher = { lastName: string; firstName: string; club: string; sex: 'F' | 'H'; ageCategory: string; weapon: string; face: Face };

export type PublicEntries = { departs: { id: number; label: string; day: string; capacity: number; confirmed: PublicArcher[]; waiting: PublicArcher[] }[] };

export type LicenceLookup = { lastName: string; firstName: string; sex: 'F' | 'H'; club: string; ageCategory: string | null; canParticipate: boolean };

export type LicenseesStatus = { count: number; importedAt: string | null };

export type Schedule = { day: string; greffe: string; warmup: string; results: string; finish: string; rhythm: string };

export type PublicDepart = Schedule & { id: number; label: string; remaining: FaceCounts; confirmed: number; waiting: number; capacity: number };

export type DepartFill = { label: string; confirmed: number; capacity: number };

export type Asset = { id: number; kind: 'header-left' | 'header-right' | 'partner'; position: number };

export type PublicData = {
  slug: string;
  archivedAt: string | null;
  stats: CompetitionStats | null;
  settings: PublicSettings;
  departs: PublicDepart[];
  assets: Asset[];
};

export type CompetitionSummary = {
  slug: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  venue: string;
  address: string;
  registrationOpen: boolean;
  registrationDeadline: string | null;
};

export type PublicList = { competitions: (CompetitionSummary & { departs: DepartFill[] })[]; history: (CompetitionSummary & { archivedAt: string; stats: CompetitionStats | null })[] };

export type AdminCompetition = CompetitionSummary & { id: number; archivedAt: string | null; confirmed: number; waiting: number; pending: number };

export type MyRegistration = {
  licence: string;
  lastName: string;
  firstName: string;
  sex: 'F' | 'H';
  club: string;
  weapon: string;
  ageCategory: string;
  trispot: boolean;
  face: Face;
  email: string;
  comment: string;
  editable: boolean;
  competition: { slug: string; name: string };
  entries: { departId: number; label: string; status: EntryStatus; offerExpiresAt: string | null; target: string | null }[];
};

export type Settings = Omit<PublicSettings, 'licenceLookup' | 'registrationOpen' | 'prices'> & {
  id: number;
  slug: string;
  registrationOpen: boolean;
  archivedAt: string | null;
  stats: CompetitionStats | null;
  priceYouth: number | null;
  priceAdult: number | null;
  priceBeginner: number | null;
  reminderDays: number;
  waitlistConfirmHours: number;
  reviewDays: number | null;
  notifyMode: 'off' | 'each' | 'daily';
  notifyEmails: string;
};

export type AdminDepart = Schedule & {
  id: number;
  position: number;
  label: string;
  buttes: number;
  confirmed: number;
  waiting: number;
  buttesUsed: number;
  remaining: FaceCounts;
};

export type AdminEntry = {
  id: string;
  departId: number;
  status: EntryStatus;
  createdAt: string;
  archer: {
    id: string;
    licence: string;
    lastName: string;
    firstName: string;
    sex: string;
    club: string;
    weapon: string;
    ageCategory: string;
    face: Face;
    email: string;
    phone: string;
    note: string;
    comment: string;
    licenceCheck: LicenceCheck | null;
  };
};

export type Overview = { settings: Settings; departs: AdminDepart[]; assets: Asset[]; entries: AdminEntry[]; finance: Finance };

export type Plan = {
  depart: { id: number; label: string; buttes: number };
  buttes: {
    butte: number;
    kind: string;
    positions: { letter: string; entryId?: string; name: string; club: string; face: Face; weapon: string; category: string }[];
  }[];
  monoClub: number;
  overflow: boolean;
  rotations: { ab: number; cd: number };
  manual: boolean;
  unplaced: { entryId: string; name: string; club: string; face: Face; weapon: string; category: string }[];
};

export type PublicPlan = { name: string; departs: { id: number; label: string; buttes: number; plan: Plan['buttes'] }[] };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const raw = init.body instanceof Blob;
  const res = await fetch(path, {
    method: init.method ?? 'GET',
    headers: init.body === undefined ? undefined : { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
    body: init.body === undefined ? undefined : raw ? (init.body as Blob) : JSON.stringify(init.body),
    credentials: 'same-origin',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error ?? `Erreur ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function formatPrice(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'tarif à préciser';
  return `${(cents / 100).toFixed(2).replace('.', ',').replace(',00', '')} €`;
}
