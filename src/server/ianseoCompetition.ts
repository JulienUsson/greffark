import { readFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';
import { findAgeCategory, ianseoClass } from '../shared/categories';
import type { IanseoEntry } from '../shared/ianseo';
import { phpSerialize, phpUnserialize, type PhpValue } from './php';

type Row = Record<string, PhpValue>;
type Gara = Record<string, PhpValue> & { Tournament: Row };

export type IanseoCompetitionSession = { session: number; label: string; targets: number; day: string; start: string; end: string };
export type IanseoCompetitionEntry = IanseoEntry & { club: string; clubCode: string };
export type IanseoCompetitionInput = {
  code: string;
  name: string;
  startDate: string | null;
  endDate: string | null;
  venue: string;
  where: string;
  organizer: string;
  sessions: IanseoCompetitionSession[];
  entries: IanseoCompetitionEntry[];
  prices: { youth: number | null; adult: number | null; beginner: number | null };
  now?: Date;
};

let cached: Buffer | undefined;
const template = (): Gara => {
  cached ??= inflateSync(readFileSync(new URL('../../ianseo/salle-18m.ianseo', import.meta.url)));
  return phpUnserialize(cached) as Gara;
};

const rows = (value: PhpValue | undefined): Row[] => (value && typeof value === 'object' && !Buffer.isBuffer(value) ? (Object.values(value) as Row[]) : []);
const str = (value: PhpValue | undefined) => (typeof value === 'string' ? value : '');
const LETTERS = 'ABCDEFGHIJ';
const pad3 = (n: number) => String(n).padStart(3, '0');
const titleCase = (s: string) =>
  s.toLocaleLowerCase('fr-FR').replace(/(^|[\s'’-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toLocaleUpperCase('fr-FR'));
const clean = (s: string) => s.replace(/[\t\r\n]+/g, ' ').trim();
const timestamp = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ');
const isoDate = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '');
const time = (s: string) => (/^\d{2}:\d{2}$/.test(s) ? `${s}:00` : '');

function likeToRegExp(pattern: string): RegExp {
  return new RegExp(
    `^${pattern
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/%/g, '.*')
      .replace(/_/g, '.')}$`,
  );
}

function faceMatcher(faces: Row[]) {
  const matches = (face: Row, key: string) => {
    const regexp = str(face.TfRegExp);
    if (regexp && new RegExp(regexp).test(key)) return true;
    return str(face.TfClasses)
      .split(',')
      .filter(Boolean)
      .some((p) => likeToRegExp(p.trim()).test(key));
  };
  return (key: string, trispot: boolean): string => {
    const candidates = faces.filter((f) => matches(f, key) && /trispot/i.test(str(f.TfName)) === trispot);
    const face = candidates.find((f) => str(f.TfDefault) === '1') ?? candidates[0];
    return face ? str(face.TfId) : '0';
  };
}

function clubCodes(entries: IanseoCompetitionEntry[]): Map<string, string> {
  const codes = new Map<string, string>();
  const used = new Set<string>();
  const clubs = [...new Set(entries.map((e) => clean(e.club) || 'Sans club'))];
  const known = new Map(entries.filter((e) => e.clubCode).map((e) => [clean(e.club) || 'Sans club', e.clubCode.slice(0, 10)]));
  for (const club of clubs) {
    const code = known.get(club);
    if (code && !used.has(code)) {
      codes.set(club, code);
      used.add(code);
    }
  }
  for (const club of clubs) {
    if (codes.has(club)) continue;
    const base =
      club
        .normalize('NFD')
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 8) || 'CLUB';
    let code = base;
    for (let i = 2; used.has(code); i++) code = `${base.slice(0, 8 - String(i).length)}${i}`;
    codes.set(club, code);
    used.add(code);
  }
  return codes;
}

export function ianseoCompetition(input: IanseoCompetitionInput): Buffer {
  const gara = template();
  const now = timestamp(input.now ?? new Date());
  const [entryProto] = rows(gara.Entries);
  const [countryProto] = rows(gara.Countries);
  const [qualProto] = rows(gara.Qualifications);
  const [indProto] = rows(gara.Individuals);
  const [sessionProto] = rows(gara.Session);
  const distanceProtos = rows(gara.DistanceInformation);
  if (!entryProto || !countryProto || !qualProto || !indProto || !sessionProto || distanceProtos.length === 0) throw new Error('Modèle Ianseo incomplet');

  const start = isoDate(input.startDate);
  const end = isoDate(input.endDate) || start;
  Object.assign(gara.Tournament, {
    ToCode: input.code,
    ToName: clean(input.name),
    ToNameShort: '',
    ToCommitee: '',
    ToComDescr: clean(input.organizer),
    ToWhere: clean(input.where),
    ToVenue: clean(input.venue),
    ToNumSession: String(input.sessions.length),
    ...(start ? { ToWhenFrom: start, ToWhenTo: end >= start ? end : start } : {}),
  });

  gara.Session = input.sessions.map((s) => ({
    ...sessionProto,
    SesOrder: String(s.session),
    SesName: clean(s.label),
    SesTar4Session: String(s.targets),
    SesAth4Target: '4',
    SesFirstTarget: '1',
    SesDtStart: isoDate(s.day) && time(s.start) ? `${s.day} ${time(s.start)}` : '0000-00-00 00:00:00',
    SesDtEnd: isoDate(s.day) && time(s.end) ? `${s.day} ${time(s.end)}` : '0000-00-00 00:00:00',
  }));
  gara.AvailableTarget = input.sessions.flatMap((s) =>
    Array.from({ length: s.targets }, (_, t) =>
      LETTERS.slice(0, 4)
        .split('')
        .map((letter) => ({
          AtTournament: '0',
          AtTargetNo: `${s.session}${pad3(t + 1)}${letter}`,
          AtSession: String(s.session),
          AtTarget: String(t + 1),
          AtLetter: letter,
        })),
    ).flat(),
  );
  gara.DistanceInformation = input.sessions.flatMap((s, i) =>
    distanceProtos.map((d) => ({
      ...d,
      DiSession: String(s.session),
      DiDay: isoDate(s.day) || '0000-00-00',
      DiStart: time(s.start) || '00:00:00',
      DiTourRules: i === 0 ? (d.DiTourRules ?? '') : '',
    })),
  );

  const tierPrice = { youth: input.prices.youth, adult: input.prices.adult, beginner: input.prices.beginner };
  gara.AccPrice = rows(gara.Classes).flatMap((cl) => {
    const code = str(cl.ClId);
    const category = findAgeCategory(code) ?? findAgeCategory(code.slice(0, -1));
    const price = category ? tierPrice[category.tier] : null;
    if (price === null || price === undefined) return [];
    return str(cl.ClDivisionsAllowed)
      .split(',')
      .filter(Boolean)
      .map((division) => ({ APTournament: '0', APDivClass: `${division.trim()}${code}`, APPrice: (price / 100).toFixed(2) }));
  });
  (gara.AccPrice as Row[]).forEach((row, i) => (row.APId = String(i + 1)));

  const codes = clubCodes(input.entries);
  const countries: Record<string, Row> = {};
  const countryIds = new Map<string, number>();
  for (const [club, code] of codes) {
    const id = countryIds.size + 1;
    countryIds.set(club, id);
    countries[String(id)] = { ...countryProto, CoId: String(id), CoCode: code, CoName: club, CoNameComplete: club };
  }

  const faceOf = faceMatcher(rows(gara.TargetFaces));
  const eventOf = new Map<string, string>();
  for (const ec of rows(gara.EventClass)) if (str(ec.EcTeamEvent) === '0') eventOf.set(`${str(ec.EcDivision)}|${str(ec.EcClass)}`, str(ec.EcCode));

  const entries: Record<string, Row> = {};
  const qualifications: Row[] = [];
  const individuals: Row[] = [];
  input.entries.forEach((e, i) => {
    const id = String(i + 1);
    const cls = ianseoClass(e.ageCategory, e.sex);
    const lastName = titleCase(clean(e.lastName));
    const firstName = titleCase(clean(e.firstName));
    const target = e.target?.match(/^(\d+)([A-Z])$/);
    entries[id] = {
      ...entryProto,
      EnId: id,
      EnDivision: e.weapon,
      EnClass: cls,
      EnSubClass: '',
      EnAgeClass: cls,
      EnCountry: String(countryIds.get(clean(e.club) || 'Sans club')),
      EnCtrlCode: '',
      EnDob: '0000-00-00',
      EnCode: e.licence,
      EnName: firstName,
      EnFirstName: lastName,
      EnSex: e.sex === 'F' ? '1' : '0',
      EnTargetFace: faceOf(`${e.weapon}${cls}`, e.face === 'TCL' || e.face === 'TCO'),
      EnTimestamp: now,
      EnOdfShortname: `${firstName ? `${firstName.charAt(0)}. ` : ''}${lastName.toLocaleUpperCase('fr-FR')}`,
    };
    qualifications.push({
      ...qualProto,
      QuId: id,
      QuSession: String(e.session),
      QuTarget: target ? String(Number(target[1])) : '0',
      QuLetter: target ? target[2]! : '',
      QuTargetNo: target ? `${e.session}${pad3(Number(target[1]))}${target[2]}` : '',
      QuTimestamp: null,
    });
    const event = eventOf.get(`${e.weapon}|${cls}`);
    if (event) individuals.push({ ...indProto, IndId: id, IndEvent: event, IndTimestamp: now });
  });
  gara.Countries = countries;
  gara.Entries = entries;
  gara.Qualifications = qualifications;
  gara.Individuals = individuals;
  return deflateSync(phpSerialize(gara), { level: 9 });
}
