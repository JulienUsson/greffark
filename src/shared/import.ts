import { AGE_CATEGORIES, normalizeLicence, type Sex, type Weapon } from './categories';

export type ImportField = 'licence' | 'lastName' | 'firstName' | 'sex' | 'club' | 'weapon' | 'category' | 'trispot' | 'departs' | 'email' | 'phone';

export const DEFAULT_COLUMNS: ImportField[] = ['licence', 'lastName', 'firstName', 'sex', 'club', 'weapon', 'category', 'departs', 'email', 'phone'];

export type ImportedRow = {
  licence: string;
  lastName: string;
  firstName: string;
  sex: Sex | '';
  club: string;
  weapon: Weapon | '';
  ageCategory: string;
  trispot: boolean;
  departIds: number[];
  email: string;
  phone: string;
  warnings: string[];
};

const plain = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export function parseTable(text: string): string[][] {
  const lines = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const first = lines.split('\n', 1)[0] ?? '';
  const delimiter = first.includes('\t') ? '\t' : (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) && first.includes(';') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < lines.length; i++) {
    const ch = lines[i]!;
    if (quoted) {
      if (ch === '"' && lines[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ''));
}

const HEADER_RULES: [ImportField, RegExp][] = [
  ['email', /mail/],
  ['club', /club|structure/],
  ['licence', /licen[cs]e/],
  ['firstName', /prenom/],
  ['lastName', /\bnom\b/],
  ['sex', /sexe|genre/],
  ['trispot', /trispot|blason/],
  ['category', /categ/],
  ['weapon', /\barme\b|\barc\b|type d.arc/],
  ['departs', /depart|session/],
  ['phone', /tel|phone|portable|mobile/],
];

export function detectColumns(header: string[]): (ImportField | null)[] | null {
  const used = new Set<ImportField>();
  const columns = header.map((h) => {
    const rule = HEADER_RULES.find(([field, re]) => !used.has(field) && re.test(plain(h)));
    if (!rule) return null;
    used.add(rule[0]);
    return rule[0];
  });
  return used.size >= 2 ? columns : null;
}

export function parseSex(value: string): Sex | '' {
  const v = plain(value);
  if (/^(h|m|homme|masculin|garcon|monsieur|mr)\b/.test(v)) return 'H';
  if (/^(f|d|femme|feminin|dame|fille|madame|mme)\b/.test(v)) return 'F';
  return '';
}

export function parseWeapon(value: string): Weapon | '' {
  const v = plain(value);
  if (/poulie|compound|^co$/.test(v)) return 'CO';
  if (/\bnu\b|bare|^bb$/.test(v)) return 'BB';
  if (/classique|recurve|^cl$/.test(v)) return 'CL';
  return '';
}

const OLD_NAMES: [RegExp, string][] = [
  [/poussin/, 'U11'],
  [/benjamin/, 'U13'],
  [/minime/, 'U15'],
  [/cadet/, 'U18'],
  [/junior/, 'U21'],
  [/super.?veteran|senior ?3/, 'S3'],
  [/veteran|senior ?2/, 'S2'],
  [/senior ?1|senior/, 'S1'],
  [/debutant/, 'DEB'],
  [/decouverte/, 'DEC'],
];

export function parseCategory(value: string): { ageCategory: string; sex: Sex | ''; weapon: Weapon | '' } {
  const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const code = compact.match(/(U1[1358]|U21|S[123]|DEB|DEC)([HFD]?)/);
  const weapon = (compact.match(/(CL|CO|BB)/)?.[1] as Weapon | undefined) ?? parseWeapon(value);
  if (code) return { ageCategory: code[1]!, sex: code[2] ? (code[2] === 'H' ? 'H' : 'F') : parseSex(value.replace(/.*?(homme|femme)/i, '$1')), weapon };
  const v = plain(value);
  const label = AGE_CATEGORIES.find((c) => plain(c.label) === v);
  const old = OLD_NAMES.find(([re]) => re.test(v));
  const sex = /\b(homme|hommes|h)\b/.test(v) ? 'H' : /\b(femme|femmes|dame|dames|f)\b/.test(v) ? 'F' : '';
  return { ageCategory: label?.code ?? old?.[1] ?? '', sex, weapon };
}

export function parseDeparts(value: string, departs: { id: number; label: string; position: number }[]): { ids: number[]; unknown: string[] } {
  const v = plain(value);
  if (!v) return { ids: [], unknown: [] };
  if (/^(tous|toutes|all)$/.test(v)) return { ids: departs.map((d) => d.id), unknown: [] };
  const exact = departs.filter((d) => plain(d.label) && v.includes(plain(d.label)));
  if (exact.length > 0) return { ids: exact.map((d) => d.id), unknown: [] };
  const ids: number[] = [];
  const unknown: string[] = [];
  for (const token of v
    .split(/[,;/+|]|\bet\b/)
    .map((t) => t.trim())
    .filter(Boolean)) {
    const number = token.match(/(\d+)/)?.[1];
    const depart = departs.find((d) => plain(d.label) === token) ?? (number ? departs.find((d) => d.position === Number(number)) : undefined);
    if (depart) ids.push(depart.id);
    else unknown.push(token);
  }
  return { ids: [...new Set(ids)], unknown };
}

const truthy = (value: string) => /^(oui|o|x|yes|y|1|vrai|true|trispot)$/.test(plain(value));

export function importRows(
  text: string,
  departs: { id: number; label: string; position: number }[],
): { rows: ImportedRow[]; columns: (ImportField | null)[]; header: boolean } {
  const table = parseTable(text);
  if (table.length === 0) return { rows: [], columns: [], header: false };
  const detected = detectColumns(table[0]!);
  const columns = detected ?? DEFAULT_COLUMNS;
  const body = detected ? table.slice(1) : table;
  const rows = body.map((cells) => {
    const get = (field: ImportField) => {
      const index = columns.indexOf(field);
      return index === -1 ? '' : (cells[index] ?? '');
    };
    const warnings: string[] = [];
    const category = parseCategory(get('category'));
    const sex = parseSex(get('sex')) || category.sex;
    const weapon = parseWeapon(get('weapon')) || category.weapon;
    if (get('category') && !category.ageCategory) warnings.push(`catégorie « ${get('category')} » non reconnue`);
    if (get('weapon') && !weapon) warnings.push(`arme « ${get('weapon')} » non reconnue`);
    const parsedDeparts = parseDeparts(get('departs'), departs);
    if (parsedDeparts.unknown.length > 0) warnings.push(`départ « ${parsedDeparts.unknown.join(', ')} » non reconnu`);
    const trispotCell = get('trispot');
    return {
      licence: normalizeLicence(get('licence')),
      lastName: get('lastName'),
      firstName: get('firstName'),
      sex,
      club: get('club'),
      weapon,
      ageCategory: category.ageCategory,
      trispot: truthy(trispotCell) || /trispot/i.test(trispotCell),
      departIds: parsedDeparts.ids,
      email: get('email').toLowerCase(),
      phone: get('phone'),
      warnings,
    };
  });
  return { rows, columns, header: Boolean(detected) };
}
