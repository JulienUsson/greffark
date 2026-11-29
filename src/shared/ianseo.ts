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

const TRISPOT_CLASSIQUE_FACE_INDEX = 1;

export function ianseoImport(entries: IanseoEntry[]): string {
  const lines: string[] = [];
  const trispot: string[] = [];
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
        e.lastName,
        e.firstName,
        e.sex === 'F' ? '1' : '0',
      ].join('\t'),
    );
    if (e.face === 'TCL') {
      trispot.push(['##TARGET##', e.licence, e.weapon, cls, String(TRISPOT_CLASSIQUE_FACE_INDEX)].join('\t'));
    }
  }
  return [...lines, ...new Set(trispot)].join('\n') + '\n';
}
