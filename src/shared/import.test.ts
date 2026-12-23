import { describe, expect, it } from 'vitest';
import { detectColumns, importRows, parseCategory, parseDeparts, parseSex, parseTable, parseWeapon } from './import';

const departs = [
  { id: 11, label: 'Samedi matin', position: 1 },
  { id: 12, label: 'Samedi après-midi', position: 2 },
  { id: 13, label: 'Dimanche matin', position: 3 },
];

describe('lecture de tableaux', () => {
  it('reconnaît les tabulations d’un copier-coller, les points-virgules et les virgules avec guillemets', () => {
    expect(parseTable('a\tb\n1\t2\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseTable('\uFEFFa;b\r\n"x;y";2')).toEqual([
      ['a', 'b'],
      ['x;y', '2'],
    ]);
    expect(parseTable('a,b\n"il a dit ""oui""",2\n\n')).toEqual([
      ['a', 'b'],
      ['il a dit "oui"', '2'],
    ]);
  });

  it('reconnaît les colonnes d’un export Google Form', () => {
    expect(
      detectColumns([
        'Horodateur',
        'Adresse e-mail',
        'Nom',
        'Prénom',
        'Numéro de licence',
        'Nom du club',
        'Type d’arc',
        'Catégorie',
        'Départ(s)',
        'Téléphone',
        'Blason trispot ?',
      ]),
    ).toEqual([null, 'email', 'lastName', 'firstName', 'licence', 'club', 'weapon', 'category', 'departs', 'phone', 'trispot']);
    expect(detectColumns(['123456A', 'Martin', 'Léa'])).toBeNull();
  });
});

describe('valeurs', () => {
  it('lit le sexe, l’arme et la catégorie sous toutes leurs formes', () => {
    expect([parseSex('Homme'), parseSex('f'), parseSex('Dame'), parseSex('?')]).toEqual(['H', 'F', 'F', '']);
    expect([parseWeapon('Arc classique'), parseWeapon('Poulies'), parseWeapon('Barebow'), parseWeapon('CO')]).toEqual(['CL', 'CO', 'BB', 'CO']);
    expect(parseCategory('S1HCL')).toEqual({ ageCategory: 'S1', sex: 'H', weapon: 'CL' });
    expect(parseCategory('U18 Femme')).toEqual({ ageCategory: 'U18', sex: 'F', weapon: '' });
    expect(parseCategory('Cadette')).toMatchObject({ ageCategory: 'U18' });
    expect(parseCategory('Super vétéran')).toMatchObject({ ageCategory: 'S3' });
    expect(parseCategory('Senior 2 hommes')).toEqual({ ageCategory: 'S2', sex: 'H', weapon: '' });
    expect(parseCategory('Découverte')).toMatchObject({ ageCategory: 'DEC' });
  });

  it('retrouve les départs par nom ou par numéro', () => {
    expect(parseDeparts('Samedi matin, Dimanche matin', departs)).toEqual({ ids: [11, 13], unknown: [] });
    expect(parseDeparts('1 et 3', departs)).toEqual({ ids: [11, 13], unknown: [] });
    expect(parseDeparts('Départ 2', departs)).toEqual({ ids: [12], unknown: [] });
    expect(parseDeparts('tous', departs).ids).toEqual([11, 12, 13]);
    expect(parseDeparts('Vendredi', departs)).toEqual({ ids: [], unknown: ['vendredi'] });
  });
});

describe('import de lignes', () => {
  it('transforme un tableau avec en-tête en inscriptions et signale ce qui n’est pas reconnu', () => {
    const text = [
      'Licence;Nom;Prénom;Sexe;Club;Arme;Catégorie;Départs;Email;Trispot',
      '123 456a;Martin;Léa;F;Ar’Club Land;Classique;U18;1, 2;LEA@example.org;oui',
      '654321B;Durand;Paul;;Club Voisin;;S2HCO;Vendredi;;',
    ].join('\n');
    const { rows, header } = importRows(text, departs);
    expect(header).toBe(true);
    expect(rows[0]).toEqual({
      licence: '123456A',
      lastName: 'Martin',
      firstName: 'Léa',
      sex: 'F',
      club: 'Ar’Club Land',
      weapon: 'CL',
      ageCategory: 'U18',
      trispot: true,
      departIds: [11, 12],
      email: 'lea@example.org',
      phone: '',
      warnings: [],
    });
    expect(rows[1]).toMatchObject({ sex: 'H', weapon: 'CO', ageCategory: 'S2', departIds: [], warnings: ['départ « vendredi » non reconnu'] });
  });

  it('suppose l’ordre par défaut sans en-tête', () => {
    const { rows, header } = importRows('111111A\tLeroy\tMax\tH\tClub A\tBB\tS1\tDimanche matin', departs);
    expect(header).toBe(false);
    expect(rows[0]).toMatchObject({ licence: '111111A', lastName: 'Leroy', sex: 'H', weapon: 'BB', ageCategory: 'S1', departIds: [13] });
  });
});
