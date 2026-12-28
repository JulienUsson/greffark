import { PAYMENT_METHODS } from './mandat';

export const FREE_METHOD = { code: 'offert', label: 'Offert' } as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['code'] | typeof FREE_METHOD.code;

export const PAYMENT_CODES = ['cb', 'especes', 'cheque', 'virement', 'offert'] as const satisfies readonly PaymentMethod[];

export function paymentLabel(code: string): string {
  return [...PAYMENT_METHODS, FREE_METHOD].find((m) => m.code === code)?.label ?? code;
}

export type FinanceEntry = { departId: number; price: number | null; present: boolean; paidAmount: number | null; paymentMethod: string | null; cancelled?: boolean };

export type FinanceTotals = {
  entries: number;
  present: number;
  absent: number;
  expected: number;
  collected: number;
  remaining: number;
  unpriced: number;
  byMethod: Record<string, { count: number; amount: number }>;
};

export type Finance = FinanceTotals & { departs: (FinanceTotals & { departId: number })[] };

function totals(all: FinanceEntry[]): FinanceTotals {
  const list = all.filter((e) => !e.cancelled);
  const byMethod: FinanceTotals['byMethod'] = {};
  let expected = 0;
  let collected = 0;
  let remaining = 0;
  for (const e of all) {
    if (!e.cancelled) expected += e.price ?? 0;
    if (e.paymentMethod) {
      const m = (byMethod[e.paymentMethod] ??= { count: 0, amount: 0 });
      m.count++;
      m.amount += e.paidAmount ?? 0;
      collected += e.paidAmount ?? 0;
    } else if (e.present && !e.cancelled) remaining += e.price ?? 0;
  }
  const present = list.filter((e) => e.present).length;
  return {
    entries: list.length,
    present,
    absent: list.length - present,
    expected,
    collected,
    remaining,
    unpriced: list.filter((e) => e.price === null).length,
    byMethod,
  };
}

export function finance(list: FinanceEntry[], departIds: number[]): Finance {
  return { ...totals(list), departs: departIds.map((departId) => ({ departId, ...totals(list.filter((e) => e.departId === departId)) })) };
}
