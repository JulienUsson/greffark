import { and, asc, count, desc, eq, gte, inArray, lte, notInArray, sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { normalizeLicence } from '../shared/categories';
import { ageCategoryFor, birthYearRange, canParticipate, normalizeName } from '../shared/licence';
import type { Db } from './db';
import { licensees } from './db/schema';

const ACCENTS = 'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖòóôõöÙÚÛÜùúûüÝýÿ';
const PLAIN = 'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOoooooUUUUuuuuYyy';
const VALID_STATUSES = [0, 1];

export type LicenseeQuery = {
  q?: string;
  firstName?: string;
  club?: string;
  sex?: 'F' | 'H';
  category?: string;
  status?: 'valid' | 'invalid';
  limit: number;
  offset: number;
};

export type LicenseeHit = {
  licence: string;
  lastName: string;
  firstName: string;
  sex: string;
  birthYear: number | null;
  club: string;
  ageCategory: string | null;
  canParticipate: boolean;
};

const folded = (column: SQLWrapper, keep: string) => sql`regexp_replace(upper(translate(${column}, ${ACCENTS}, ${PLAIN})), ${`[^${keep}]`}, '', 'g')`;

const clubKey = (club: string) =>
  club
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

export async function searchLicensees(db: Db, query: LicenseeQuery, season: number): Promise<{ total: number; results: LicenseeHit[] }> {
  const where: SQL[] = [];
  const order: SQL[] = [];
  const q = query.q?.trim() ?? '';
  if (/^\d/.test(q)) {
    where.push(sql`${licensees.licence} like ${`${normalizeLicence(q)}%`}`);
  } else if (normalizeName(q)) {
    const name = normalizeName(q);
    const lastName = folded(licensees.lastName, 'A-Z');
    where.push(sql`${lastName} like ${`%${name}%`}`);
    order.push(desc(sql`${lastName} = ${name}`), desc(sql`${lastName} like ${`${name}%`}`));
  }
  if (query.firstName && normalizeName(query.firstName)) where.push(sql`${folded(licensees.firstName, 'A-Z')} like ${`%${normalizeName(query.firstName)}%`}`);
  if (query.club && clubKey(query.club)) where.push(sql`${folded(licensees.club, 'A-Z0-9')} like ${`%${clubKey(query.club)}%`}`);
  if (query.sex) where.push(eq(licensees.sex, query.sex));
  if (query.category) {
    const range = birthYearRange(query.category, season);
    if (range?.min !== undefined) where.push(gte(licensees.birthYear, range.min));
    if (range?.max !== undefined) where.push(lte(licensees.birthYear, range.max));
  }
  if (query.status === 'valid') where.push(inArray(licensees.status, VALID_STATUSES));
  if (query.status === 'invalid') where.push(notInArray(licensees.status, VALID_STATUSES));
  const filter = where.length > 0 ? and(...where) : undefined;
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(licensees).where(filter);
  const rows = await db
    .select()
    .from(licensees)
    .where(filter)
    .orderBy(...order, asc(licensees.lastName), asc(licensees.firstName), asc(licensees.licence))
    .limit(query.limit)
    .offset(query.offset);
  return {
    total: n,
    results: rows.map((l) => ({
      licence: l.licence,
      lastName: l.lastName,
      firstName: l.firstName,
      sex: l.sex,
      birthYear: l.birthYear,
      club: l.club,
      ageCategory: l.birthYear === null ? null : ageCategoryFor(l.birthYear, season),
      canParticipate: canParticipate(l.status),
    })),
  };
}
