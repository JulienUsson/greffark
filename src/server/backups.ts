import { gunzipSync, gzipSync } from 'node:zlib';
import { getTableColumns, getTableName, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from './db';
import { archers, assets, competitions, departs, entries, licensees, settings } from './db/schema';

const TABLES: PgTable[] = [settings, competitions, licensees, departs, assets, archers, entries];
const SERIALS: PgTable[] = [competitions, departs, assets];
const FORMAT = 'greffark-sauvegarde';
const BATCH = 500;

export type BackupKind = 'auto' | 'manuel' | 'avant-restauration';
export type BackupInfo = { name: string; size: number; createdAt: string; kind: BackupKind };

export interface BackupStore {
  list(): Promise<{ name: string; size: number }[]>;
  put(name: string, data: Buffer): Promise<void>;
  get(name: string): Promise<Buffer>;
  remove(name: string): Promise<void>;
}

export class MemoryBackupStore implements BackupStore {
  files = new Map<string, Buffer>();
  async list() {
    return [...this.files].map(([name, data]) => ({ name, size: data.length }));
  }
  async put(name: string, data: Buffer) {
    this.files.set(name, data);
  }
  async get(name: string) {
    const data = this.files.get(name);
    if (!data) throw new Error('Sauvegarde introuvable');
    return data;
  }
  async remove(name: string) {
    this.files.delete(name);
  }
}

type TokenSource = () => Promise<string>;

export function managedIdentityToken(env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch): TokenSource | undefined {
  const endpoint = env.IDENTITY_ENDPOINT;
  const header = env.IDENTITY_HEADER;
  if (!endpoint || !header) return undefined;
  let cached: { token: string; expiresAt: number } | undefined;
  return async () => {
    if (cached && cached.expiresAt - Date.now() > 5 * 60 * 1000) return cached.token;
    const url = new URL(endpoint);
    url.searchParams.set('resource', 'https://storage.azure.com/');
    url.searchParams.set('api-version', '2019-08-01');
    if (env.AZURE_CLIENT_ID) url.searchParams.set('client_id', env.AZURE_CLIENT_ID);
    const res = await request(url, { headers: { 'X-IDENTITY-HEADER': header } });
    if (!res.ok) throw new Error(`Identité managée : ${res.status} ${res.statusText}`);
    const body = (await res.json()) as { access_token: string; expires_on: string | number };
    cached = { token: body.access_token, expiresAt: Number(body.expires_on) * 1000 };
    return cached.token;
  };
}

export class AzureBlobBackupStore implements BackupStore {
  private base: string;
  private sas: string;
  constructor(
    containerUrl: string,
    private token?: TokenSource,
  ) {
    const [base, sas = ''] = containerUrl.split('?');
    this.base = base!.replace(/\/$/, '');
    this.sas = sas;
    if (!this.sas && !this.token) throw new Error("BACKUP_URL doit contenir une signature d'accès (SAS), ou le serveur disposer d'une identité managée");
  }
  private url(name: string, query = '') {
    return `${this.base}/${encodeURIComponent(name)}?${[query, this.sas].filter(Boolean).join('&')}`;
  }
  private async call(url: string, init: RequestInit = {}) {
    const auth: Record<string, string> = !this.sas && this.token ? { authorization: `Bearer ${await this.token()}` } : {};
    const res = await fetch(url, { ...init, headers: { 'x-ms-version': '2023-11-03', ...auth, ...init.headers } });
    if (!res.ok) throw new Error(`Stockage des sauvegardes : ${res.status} ${res.statusText}`);
    return res;
  }
  async list() {
    const found: { name: string; size: number }[] = [];
    let marker = '';
    do {
      const query = ['restype=container', 'comp=list', 'prefix=greffark-', marker && `marker=${encodeURIComponent(marker)}`].filter(Boolean).join('&');
      const xml = await (await this.call(`${this.base}?${[query, this.sas].filter(Boolean).join('&')}`)).text();
      found.push(...parseBlobList(xml));
      marker = /<NextMarker>([^<]+)<\/NextMarker>/.exec(xml)?.[1] ?? '';
    } while (marker);
    return found;
  }
  async put(name: string, data: Buffer) {
    await this.call(this.url(name), {
      method: 'PUT',
      body: new Uint8Array(data),
      headers: { 'x-ms-blob-type': 'BlockBlob', 'content-type': 'application/gzip' },
    });
  }
  async get(name: string) {
    return Buffer.from(await (await this.call(this.url(name))).arrayBuffer());
  }
  async remove(name: string) {
    await this.call(this.url(name), { method: 'DELETE' });
  }
}

export function parseBlobList(xml: string): { name: string; size: number }[] {
  return [...xml.matchAll(/<Blob>([\s\S]*?)<\/Blob>/g)].map(([, blob]) => ({
    name: /<Name>([^<]+)<\/Name>/.exec(blob!)?.[1] ?? '',
    size: Number(/<Content-Length>(\d+)<\/Content-Length>/.exec(blob!)?.[1] ?? 0),
  }));
}

const NAME = /^greffark-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z-(auto|manuel|avant-restauration)\.json\.gz$/;

export function backupName(date: Date, kind: BackupKind): string {
  return `greffark-${date.toISOString().slice(0, 19).replace(/:/g, '')}Z-${kind}.json.gz`;
}

export function describeBackup({ name, size }: { name: string; size: number }): BackupInfo | null {
  const m = NAME.exec(name);
  if (!m) return null;
  return { name, size, createdAt: `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`, kind: m[5] as BackupKind };
}

export async function listBackups(store: BackupStore): Promise<BackupInfo[]> {
  return (await store.list())
    .map(describeBackup)
    .filter((b): b is BackupInfo => b !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function dumpDatabase(db: Db): Promise<Buffer> {
  const tables: Record<string, unknown[]> = {};
  for (const table of TABLES) tables[getTableName(table)] = await db.select().from(table);
  return gzipSync(JSON.stringify({ format: FORMAT, version: 1, createdAt: new Date().toISOString(), tables }));
}

export async function restoreDatabase(db: Db, data: Buffer): Promise<Record<string, number>> {
  let backup: { format?: string; tables?: Record<string, Record<string, unknown>[]> };
  try {
    backup = JSON.parse(gunzipSync(data, { maxOutputLength: 512 * 1024 * 1024 }).toString('utf8'));
  } catch {
    throw new Error("Ce fichier n'est pas une sauvegarde Greffark");
  }
  if (backup.format !== FORMAT || !backup.tables) throw new Error("Ce fichier n'est pas une sauvegarde Greffark");
  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    for (const table of [...TABLES].reverse()) await tx.delete(table);
    for (const table of TABLES) {
      const name = getTableName(table);
      const columns = Object.entries(getTableColumns(table));
      const dates = columns.filter(([, c]) => c.columnType === 'PgTimestamp').map(([key]) => key);
      const known = new Set(columns.map(([key]) => key));
      const rows = (backup.tables![name] ?? []).map((row) => {
        const kept = Object.fromEntries(Object.entries(row).filter(([key]) => known.has(key)));
        for (const key of dates) if (typeof kept[key] === 'string') kept[key] = new Date(kept[key] as string);
        return kept;
      });
      for (let i = 0; i < rows.length; i += BATCH) await tx.insert(table).values(rows.slice(i, i + BATCH));
      counts[name] = rows.length;
    }
    for (const table of SERIALS) {
      const name = sql.identifier(getTableName(table));
      await tx.execute(
        sql`select setval(pg_get_serial_sequence(${getTableName(table)}, 'id'), coalesce((select max(id) from ${name}), 1), (select max(id) from ${name}) is not null)`,
      );
    }
  });
  return counts;
}

export function toPrune(backups: BackupInfo[], now: Date, keepDays = 30): BackupInfo[] {
  const limit = new Date(now.getTime() - keepDays * 86_400_000).toISOString();
  const monthly = new Map<string, BackupInfo>();
  for (const b of backups) {
    const first = monthly.get(b.createdAt.slice(0, 7));
    if (!first || b.createdAt < first.createdAt) monthly.set(b.createdAt.slice(0, 7), b);
  }
  const kept = new Set([...monthly.values()].map((b) => b.name));
  return backups.filter((b) => b.createdAt < limit && !kept.has(b.name));
}

export async function createBackup(db: Db, store: BackupStore, kind: BackupKind, now = new Date()): Promise<BackupInfo> {
  const data = await dumpDatabase(db);
  const name = backupName(now, kind);
  await store.put(name, data);
  for (const old of toPrune(await listBackups(store), now)) await store.remove(old.name);
  return { name, size: data.length, createdAt: now.toISOString(), kind };
}

const parisDay = (date: Date) => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris' }).format(date);
const parisHour = (date: Date) =>
  Number(
    new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hourCycle: 'h23' }).formatToParts(date).find((p) => p.type === 'hour')?.value,
  );

export function backupDue(backups: BackupInfo[], now: Date, hour = 3): boolean {
  const autos = backups.filter((b) => b.kind === 'auto');
  if (autos.some((b) => parisDay(new Date(b.createdAt)) === parisDay(now))) return false;
  const latest = autos[0];
  return parisHour(now) >= hour || !latest || now.getTime() - new Date(latest.createdAt).getTime() > 36 * 3_600_000;
}

export type BackupEvents = { failed(message: string): Promise<void>; succeeded(): Promise<void> };

export function scheduleBackups(db: Db, store: BackupStore, log: (message: string) => void = console.log, events?: BackupEvents): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      if (backupDue(await listBackups(store), new Date())) {
        log(`Sauvegarde créée : ${(await createBackup(db, store, 'auto')).name}`);
        await events?.succeeded();
      }
    } catch (error) {
      log(`Échec de la sauvegarde automatique : ${(error as Error).message}`);
      await events?.failed((error as Error).message);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(tick, 60_000);
  const timer = setInterval(tick, 15 * 60_000);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
