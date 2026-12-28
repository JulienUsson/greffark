import { gzipSync, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseFftaFile } from './licensees';

const rows: unknown[] = [
  { Id: '123456a', FamilyName: 'MARTIN', GivenName: 'Léa', Gender: 'W', Para: 0, BirthDate: '2010-04-12', CountryCode: '1063001', CountryName: "Ar'Club Land", ShortCountryName: 'ACL', NameOrder: 0, Status: 0 },
  { WaId: '654321B', Id: 'X', FamilyName: 'DURAND', GivenName: 'Paul', Gender: 'M', BirthDate: '03/02/1980', CountryCode: '0975002', CountryName: '', ShortCountryName: 'Club Voisin', Status: 9 },
  { Id: '', FamilyName: 'SANS LICENCE' },
  { Id: '111111C', FamilyName: '' },
  'pas un objet',
];

describe('lecture du fichier parametres_ianseo.ffta', () => {
  it('lit le JSON compressé zlib comme Ianseo, en ne gardant que le nécessaire', () => {
    const parsed = parseFftaFile(deflateSync(Buffer.from(JSON.stringify(rows))));
    expect(parsed).toEqual([
      { licence: '123456A', lastName: 'MARTIN', firstName: 'Léa', sex: 'F', birthYear: 2010, club: "Ar'Club Land", clubCode: '1063001', status: 0 },
      { licence: '654321B', lastName: 'DURAND', firstName: 'Paul', sex: 'H', birthYear: 1980, club: 'Club Voisin', clubCode: '0975002', status: 9 },
    ]);
  });

  it('accepte aussi le JSON brut (avec BOM) ou compressé gzip', () => {
    expect(parseFftaFile(Buffer.from('\uFEFF' + JSON.stringify(rows)))).toHaveLength(2);
    expect(parseFftaFile(gzipSync(Buffer.from(JSON.stringify(rows))))).toHaveLength(2);
  });

  it('garde une seule ligne par licence et ignore une date illisible', () => {
    const parsed = parseFftaFile(Buffer.from(JSON.stringify([rows[0], { ...(rows[0] as object), GivenName: 'Léa-Rose', BirthDate: 'inconnue' }])));
    expect(parsed).toEqual([expect.objectContaining({ licence: '123456A', firstName: 'Léa-Rose', birthYear: null })]);
  });

  it('refuse un fichier qui ne contient pas de licenciés', () => {
    expect(() => parseFftaFile(Buffer.from('<html>connexion</html>'))).toThrow(/Fichier illisible/);
    expect(() => parseFftaFile(Buffer.from('{"a":1}'))).toThrow(/Fichier illisible/);
    expect(() => parseFftaFile(Buffer.from('[]'))).toThrow(/Aucun licencié/);
  });
});
