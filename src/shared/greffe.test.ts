import { describe, expect, it } from 'vitest';
import { finance } from './greffe';

describe('bilan financier', () => {
  it('sépare attendu, encaissé par moyen de paiement et reste à encaisser', () => {
    const f = finance(
      [
        { departId: 1, price: 1000, present: true, paidAmount: 1000, paymentMethod: 'especes' },
        { departId: 1, price: 700, present: true, paidAmount: null, paymentMethod: null },
        { departId: 1, price: 1000, present: false, paidAmount: null, paymentMethod: null },
        { departId: 2, price: 1000, present: true, paidAmount: 1000, paymentMethod: 'cb' },
        { departId: 2, price: 700, present: true, paidAmount: 0, paymentMethod: 'offert' },
        { departId: 2, price: null, present: true, paidAmount: null, paymentMethod: null },
        { departId: 2, price: 1000, present: false, paidAmount: 1000, paymentMethod: 'cheque', cancelled: true },
      ],
      [1, 2],
    );
    expect(f).toMatchObject({ entries: 6, present: 5, absent: 1, expected: 4400, collected: 3000, remaining: 700, unpriced: 1 });
    expect(f.byMethod).toEqual({ especes: { count: 1, amount: 1000 }, cb: { count: 1, amount: 1000 }, offert: { count: 1, amount: 0 }, cheque: { count: 1, amount: 1000 } });
    expect(f.departs[0]).toMatchObject({ departId: 1, expected: 2700, collected: 1000, remaining: 700, absent: 1 });
  });
});
