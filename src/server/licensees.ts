import { gunzipSync, inflateSync } from 'node:zlib';
import { normalizeLicence } from '../shared/categories';
import type { Licensee } from './db/schema';
import { HttpError } from './registrations';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function decode(data: Buffer): string {
  for (const inflate of [inflateSync, gunzipSync]) {
    try {
      return inflate(data, { maxOutputLength: 512 * 1024 * 1024 }).toString('utf8');
    } catch (err) {
      if (err instanceof RangeError) throw new HttpError(413, 'Fichier décompressé trop volumineux');
    }
  }
  return data.toString('utf8');
}

function birthYearOf(value: unknown): number | null {
  const match = text(value).match(/^(\d{4})-\d{2}-\d{2}|^\d{2}\/\d{2}\/(\d{4})$/);
  const year = Number(match?.[1] ?? match?.[2]);
  return year >= 1900 && year <= 2100 ? year : null;
}

export function parseFftaFile(data: Buffer): Licensee[] {
  let rows: unknown;
  try {
    rows = JSON.parse(decode(data).replace(/^\uFEFF/, ''));
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) throw new HttpError(400, "Fichier illisible : ce n'est pas la base des licenciés FFTA (parametres_ianseo.ffta)");
  const result = new Map<string, Licensee>();
  for (const row of rows as Record<string, unknown>[]) {
    if (!row || typeof row !== 'object') continue;
    const licence = normalizeLicence(String(row.WaId ?? row.Id ?? ''));
    const lastName = text(row.FamilyName);
    if (!licence || !lastName) continue;
    const status = Number(row.Status);
    result.set(licence, {
      licence,
      lastName,
      firstName: text(row.GivenName),
      sex: row.Gender === 'M' ? 'H' : 'F',
      birthYear: birthYearOf(row.BirthDate),
      club: text(row.CountryName) || text(row.ShortCountryName) || text(row.CountryCode),
      clubCode: text(row.CountryCode),
      status: Number.isInteger(status) ? status : 0,
    });
  }
  if (result.size === 0) throw new HttpError(400, 'Aucun licencié trouvé dans ce fichier');
  return [...result.values()];
}
