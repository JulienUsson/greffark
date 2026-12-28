import { sql } from 'drizzle-orm';
import { listBackups, type BackupStore } from './backups';
import type { Db } from './db';
import type { Mailer } from './mailer';

export const BACKUP_MAX_AGE_HOURS = 26;

export type Health = {
  status: 'ok' | 'degraded' | 'down';
  database: 'ok' | 'error';
  backup: { configured: boolean; ok: boolean; lastAt: string | null };
};

export function healthCheck(db: Db, store?: BackupStore, cacheMs = 10 * 60_000): (now?: Date) => Promise<Health> {
  let cached: { at: number; lastAt: string | null; ok: boolean } | undefined;
  return async (now = new Date()) => {
    let database: Health['database'] = 'ok';
    try {
      await db.execute(sql`select 1`);
    } catch {
      database = 'error';
    }
    let backup: Health['backup'] = { configured: false, ok: true, lastAt: null };
    if (store) {
      if (!cached || now.getTime() - cached.at > cacheMs) {
        try {
          const lastAt = (await listBackups(store))[0]?.createdAt ?? null;
          cached = { at: now.getTime(), lastAt, ok: true };
        } catch {
          cached = { at: now.getTime(), lastAt: cached?.lastAt ?? null, ok: false };
        }
      }
      const fresh = cached.lastAt !== null && now.getTime() - new Date(cached.lastAt).getTime() < BACKUP_MAX_AGE_HOURS * 3_600_000;
      backup = { configured: true, ok: cached.ok && fresh, lastAt: cached.lastAt };
    }
    return { status: database === 'error' ? 'down' : backup.ok ? 'ok' : 'degraded', database, backup };
  };
}

export function backupAlerts(mailer: Mailer, recipients: string[], publicUrl: string, log: (message: string) => void = console.log, repeatMs = 24 * 3_600_000) {
  const to = recipients.map((r) => r.trim()).filter(Boolean).join(', ');
  let failingSince: Date | undefined;
  let lastAlert = 0;
  const send = async (subject: string, lines: string[]) => {
    if (!to) return;
    try {
      await mailer.send({ to, subject, text: lines.join('\n') });
    } catch (error) {
      log(`Échec de l'envoi de l'alerte : ${(error as Error).message}`);
    }
  };
  return {
    async failed(message: string, now = new Date()) {
      failingSince ??= now;
      if (now.getTime() - lastAlert < repeatMs) return;
      lastAlert = now.getTime();
      await send('Greffark : échec de la sauvegarde automatique', [
        'La sauvegarde automatique quotidienne de Greffark a échoué.',
        '',
        `Erreur : ${message}`,
        `En échec depuis : ${failingSince.toISOString()}`,
        '',
        `Une nouvelle tentative a lieu toutes les 15 minutes. En attendant, une sauvegarde peut être téléchargée depuis l'administration (Paramètres ⇒ Sauvegardes) : ${publicUrl.replace(/\/$/, '')}/admin`,
      ]);
    },
    async succeeded() {
      if (!failingSince) return;
      const since = failingSince;
      failingSince = undefined;
      if (lastAlert === 0) return;
      lastAlert = 0;
      await send('Greffark : sauvegardes rétablies', [`La sauvegarde automatique de Greffark fonctionne à nouveau (en échec depuis ${since.toISOString()}).`]);
    },
  };
}
