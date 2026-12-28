import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Finance, PaymentMethod } from '../../shared/greffe';
import { finance } from '../../shared/greffe';
import type { Face } from '../../shared/categories';
import { ApiError, api } from '../api';

export type GreffeArcher = {
  id: string;
  tokenHash: string;
  licence: string;
  lastName: string;
  firstName: string;
  sex: string;
  club: string;
  weapon: string;
  ageCategory: string;
  face: Face;
  comment: string;
  note: string;
  price: number | null;
  ffta: {
    state: 'verified' | 'name' | 'unknown' | 'status';
    category?: string;
    lastName?: string;
    firstName?: string;
    club?: string;
    birthYear?: number | null;
    ageCategory?: string | null;
  } | null;
};

export type GreffeEntry = {
  id: string;
  archerId: string;
  departId: number;
  status: string;
  target: string | null;
  presentAt: string | null;
  presentChangedAt: string | null;
  paidAt: string | null;
  paidAmount: number | null;
  paymentMethod: string | null;
  paidChangedAt: string | null;
};

export type GreffeData = {
  competition: { id: number; name: string; slug: string; startDate: string | null; payments: string[]; archived: boolean };
  departs: { id: number; label: string; day: string }[];
  archers: GreffeArcher[];
  entries: GreffeEntry[];
  finance: Finance;
  serverTime: string;
};

export type GreffeOp =
  | { entryId: string; kind: 'present'; value: boolean; at: string }
  | { entryId: string; kind: 'paid'; value: { method: PaymentMethod } | null; at: string };

type Cached = { data: GreffeData; savedAt: string };

const PREFIX = 'greffark:greffe:';
const OUTBOX = 'greffark:outbox:';

const read = <T>(key: string): T | undefined => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
};

const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
};

export function cachedCompetitions(): GreffeData[] {
  const out: GreffeData[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX)) {
      const cached = read<Cached>(key);
      if (cached) out.push(cached.data);
    }
  }
  return out;
}

export function pendingGreffeOps(): number {
  let n = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(OUTBOX)) n += read<GreffeOp[]>(key)?.length ?? 0;
  }
  return n;
}

export function clearGreffeCache() {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX) || key?.startsWith(OUTBOX)) keys.push(key);
  }
  for (const key of keys) localStorage.removeItem(key);
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function applyOp(data: GreffeData, op: GreffeOp): GreffeData {
  const entries = data.entries.map((e) => {
    if (e.id !== op.entryId) return e;
    if (op.kind === 'present') {
      if (e.presentChangedAt && e.presentChangedAt >= op.at) return e;
      return { ...e, presentAt: op.value ? op.at : null, presentChangedAt: op.at };
    }
    if (e.paidChangedAt && e.paidChangedAt >= op.at) return e;
    const archer = data.archers.find((a) => a.id === e.archerId);
    const amount = op.value ? (op.value.method === 'offert' ? 0 : (archer?.price ?? 0)) : null;
    return { ...e, paidAt: op.value ? op.at : null, paidAmount: amount, paymentMethod: op.value?.method ?? null, paidChangedAt: op.at };
  });
  return { ...data, entries };
}

export function withFinance(data: GreffeData): GreffeData {
  const price = new Map(data.archers.map((a) => [a.id, a.price]));
  return {
    ...data,
    finance: finance(
      data.entries.map((e) => ({
        departId: e.departId,
        price: price.get(e.archerId) ?? null,
        present: e.presentAt !== null,
        paidAmount: e.paidAmount,
        paymentMethod: e.paymentMethod,
        cancelled: e.status !== 'confirmed',
      })),
      data.departs.map((d) => d.id),
    ),
  };
}

export type SyncState = 'synced' | 'syncing' | 'offline' | 'login' | 'error';

export function useGreffe(id: number) {
  const [server, setServer] = useState<Cached | undefined>(() => read<Cached>(PREFIX + id));
  const [outbox, setOutbox] = useState<GreffeOp[]>(() => read<GreffeOp[]>(OUTBOX + id) ?? []);
  const [state, setState] = useState<SyncState>(navigator.onLine ? 'syncing' : 'offline');
  const [error, setError] = useState<string>();
  const busy = useRef(false);
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;

  const sync = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    const sent = outboxRef.current;
    try {
      setState('syncing');
      const data =
        sent.length > 0
          ? (await api<{ data: GreffeData }>(`/api/admin/competitions/${id}/greffe/sync`, { method: 'POST', body: { ops: sent } })).data
          : await api<GreffeData>(`/api/admin/competitions/${id}/greffe`);
      const cached = { data, savedAt: new Date().toISOString() };
      write(PREFIX + id, cached);
      setServer(cached);
      const rest = outboxRef.current.slice(sent.length);
      write(OUTBOX + id, rest);
      setOutbox(rest);
      setError(undefined);
      setState('synced');
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) setState('login');
      else if (err instanceof ApiError) {
        setState('error');
        setError(err.message);
      } else setState('offline');
    } finally {
      busy.current = false;
    }
  }, [id]);

  useEffect(() => {
    void sync();
    const onOnline = () => void sync();
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine || outboxRef.current.length > 0) void sync();
    }, 20_000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [sync]);

  const push = useCallback(
    (ops: GreffeOp[]) => {
      const next = [...outboxRef.current, ...ops];
      outboxRef.current = next;
      write(OUTBOX + id, next);
      setOutbox(next);
      void sync();
    },
    [id, sync],
  );

  const data = useMemo(() => (server ? withFinance(outbox.reduce(applyOp, server.data)) : undefined), [server, outbox]);

  const now = () => new Date().toISOString();
  return {
    data,
    savedAt: server?.savedAt,
    pending: outbox.length,
    state,
    error,
    sync,
    setPresent: (entryId: string, value: boolean) => push([{ entryId, kind: 'present', value, at: now() }]),
    pay: (entryIds: string[], method: PaymentMethod, presentEntryId?: string) => {
      const at = now();
      push([
        ...(presentEntryId ? [{ entryId: presentEntryId, kind: 'present' as const, value: true, at }] : []),
        ...entryIds.map((entryId) => ({ entryId, kind: 'paid' as const, value: { method }, at })),
      ]);
    },
    unpay: (entryId: string) => push([{ entryId, kind: 'paid', value: null, at: now() }]),
  };
}
