import { ianseoClass, type Face, type Sex, type Weapon } from './categories';

export type IanseoEntry = {
  licence: string;
  session: number;
  weapon: Weapon;
  ageCategory: string;
  sex: Sex;
  face: Face;
  target?: string;
  lastName: string;
  firstName: string;
};

export type IanseoSession = { session: number; label: string; targets: number };

const TRISPOT_CLASSIQUE_FACE_INDEX = 1;

const clean = (value: string) => value.replace(/[\t\r\n;]+/g, ' ').trim();

export function ianseoImport(entries: IanseoEntry[], sessions: IanseoSession[] = []): string {
  const lines: string[] = sessions.map((s) => ['##SESSION##', String(s.session), clean(s.label), String(s.targets)].join('\t'));
  const trispot = new Map<string, number>();
  for (const e of entries) {
    const cls = ianseoClass(e.ageCategory, e.sex);
    lines.push(
      [
        e.licence,
        String(e.session),
        e.weapon,
        cls,
        e.target ?? '',
        '1',
        '1',
        '1',
        '1',
        '1',
        clean(e.lastName),
        clean(e.firstName),
        e.sex === 'F' ? '1' : '0',
      ].join('\t'),
    );
    if (e.face === 'TCL') {
      const key = [e.licence, e.weapon, cls].join('\t');
      trispot.set(key, (trispot.get(key) ?? 0) + 1);
    }
  }
  for (const [key, count] of trispot) {
    for (let i = 0; i < count; i++) lines.push(['##TARGET##', key, String(TRISPOT_CLASSIQUE_FACE_INDEX * count + i)].join('\t'));
  }
  return lines.join('\n') + '\n';
}
