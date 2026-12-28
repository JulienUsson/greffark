import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import { backupName, type BackupStore } from './backups';
import { schema, type Db } from './db';
import { backupAlerts, healthCheck } from './health';
import type { Mail } from './mailer';

const db = drizzle(new PGlite(), { schema }) as unknown as Db;

function store(names: string[], fail = false): BackupStore & { calls: number } {
  return {
    calls: 0,
    async list() {
      this.calls++;
      if (fail) throw new Error('stockage injoignable');
      return names.map((name) => ({ name, size: 1 }));
    },
    put: async () => undefined,
    get: async () => Buffer.alloc(0),
    remove: async () => undefined,
  };
}

describe('healthCheck', () => {
  const now = new Date('2027-01-10T12:00:00Z');

  it('signale une base joignable et une sauvegarde récente', async () => {
    expect(await healthCheck(db)(now)).toEqual({ status: 'ok', database: 'ok', backup: { configured: false, ok: true, lastAt: null } });
    const recent = store([backupName(new Date('2027-01-10T02:00:00Z'), 'auto'), backupName(new Date('2027-01-08T02:00:00Z'), 'auto')]);
    const result = await healthCheck(db, recent)(now);
    expect(result).toMatchObject({ status: 'ok', backup: { configured: true, ok: true, lastAt: '2027-01-10T02:00:00Z' } });
  });

  it('se dégrade quand la sauvegarde est trop ancienne, absente ou illisible, et met la liste en cache', async () => {
    const old = store([backupName(new Date('2027-01-09T08:00:00Z'), 'auto')]);
    const check = healthCheck(db, old);
    expect((await check(now)).status).toBe('degraded');
    await check(new Date(now.getTime() + 60_000));
    expect(old.calls).toBe(1);
    expect((await healthCheck(db, store([]))(now)).status).toBe('degraded');
    expect((await healthCheck(db, store([], true))(now)).backup).toEqual({ configured: true, ok: false, lastAt: null });
  });

  it('signale une base injoignable', async () => {
    const broken = { execute: async () => Promise.reject(new Error('connexion refusée')) } as unknown as Db;
    expect(await healthCheck(broken)(now)).toMatchObject({ status: 'down', database: 'error' });
  });
});

describe('backupAlerts', () => {
  it('prévient une fois par jour pendant une panne, puis au rétablissement', async () => {
    const sent: Mail[] = [];
    const alerts = backupAlerts({ send: async (m) => void sent.push(m) }, ['a@example.org', ' b@example.org', ''], 'https://greffark.test');
    const t0 = new Date('2027-01-10T03:00:00Z');
    await alerts.succeeded();
    await alerts.failed('403', t0);
    await alerts.failed('403', new Date(t0.getTime() + 15 * 60_000));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'a@example.org, b@example.org', subject: 'Greffark : échec de la sauvegarde automatique' });
    expect(sent[0]!.text).toContain('Erreur : 403');
    await alerts.failed('403', new Date(t0.getTime() + 25 * 3_600_000));
    expect(sent).toHaveLength(2);
    await alerts.succeeded();
    await alerts.succeeded();
    expect(sent.map((m) => m.subject)).toEqual([
      'Greffark : échec de la sauvegarde automatique',
      'Greffark : échec de la sauvegarde automatique',
      'Greffark : sauvegardes rétablies',
    ]);
  });
});
