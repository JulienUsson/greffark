import { describe, expect, it } from 'vitest';
import { ianseoImport } from './ianseo';

describe('ianseoImport', () => {
  it('produit une ligne par départ et une ligne ##TARGET## pour le trispot classique', () => {
    const text = ianseoImport([
      { licence: '123456A', session: 1, weapon: 'CL', ageCategory: 'S1', sex: 'H', face: 'TCL', target: '12B', lastName: 'Dupont', firstName: 'Jean' },
      { licence: '123456A', session: 3, weapon: 'CL', ageCategory: 'S1', sex: 'H', face: 'TCL', target: '11D', lastName: 'Dupont', firstName: 'Jean' },
      { licence: '654321B', session: 2, weapon: 'CO', ageCategory: 'U18', sex: 'F', face: 'TCO', lastName: 'Martin', firstName: 'Léa' },
    ]);
    expect(text.split('\n')).toEqual([
      '123456A\t1\tCL\tS1H\t12B\t1\t1\t1\t1\t1\tDupont\tJean\t0',
      '123456A\t3\tCL\tS1H\t11D\t1\t1\t1\t1\t1\tDupont\tJean\t0',
      '654321B\t2\tCO\tU18F\t\t1\t1\t1\t1\t1\tMartin\tLéa\t1',
      '##TARGET##\t123456A\tCL\tS1H\t1',
      '',
    ]);
  });
});
