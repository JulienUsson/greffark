import { describe, expect, it } from 'vitest';
import { phpSerialize, phpUnserialize } from './php';

describe('sérialisation PHP', () => {
  it('produit le format de serialize() et le relit', () => {
    const value = { ToCode: 'GRF001', ToName: 'Concours d’été', n: 3, ok: true, none: null, list: ['a', 'é'], blob: Buffer.from([0xff, 0x00, 0x22]) };
    const bytes = phpSerialize(value);
    expect(bytes.toString('latin1').startsWith('a:7:{s:6:"ToCode";s:6:"GRF001";s:6:"ToName";s:18:"Concours d')).toBe(true);
    expect(phpSerialize({ '12': 'x', a: 'y' }).toString()).toBe('a:2:{i:12;s:1:"x";s:1:"a";s:1:"y";}');
    expect(phpUnserialize(bytes)).toEqual(value);
  });

  it('refuse des données tronquées', () => {
    expect(() => phpUnserialize(Buffer.from('a:1:{s:1:"a";s:3:"ab'))).toThrow();
  });
});
