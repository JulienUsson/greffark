import { describe, expect, it } from 'vitest';
import { AzureBlobBackupStore, backupDue, backupName, describeBackup, managedIdentityToken, parseBlobList, toPrune, type BackupInfo } from './backups';

const info = (iso: string, kind: BackupInfo['kind'] = 'auto') => describeBackup({ name: backupName(new Date(iso), kind), size: 1 })!;

describe('sauvegardes', () => {
  it('nomme et relit les sauvegardes', () => {
    expect(backupName(new Date('2026-12-27T02:17:05Z'), 'auto')).toBe('greffark-2026-12-27T021705Z-auto.json.gz');
    expect(describeBackup({ name: 'greffark-2026-12-27T021705Z-auto.json.gz', size: 42 })).toEqual({
      name: 'greffark-2026-12-27T021705Z-auto.json.gz',
      size: 42,
      createdAt: '2026-12-27T02:17:05Z',
      kind: 'auto',
    });
    expect(describeBackup({ name: 'autre.txt', size: 1 })).toBeNull();
  });

  it('lit la liste renvoyée par Azure Blob', () => {
    const xml =
      '<?xml version="1.0"?><EnumerationResults><Blobs><Blob><Name>greffark-a.json.gz</Name><Properties><Content-Length>123</Content-Length></Properties></Blob><Blob><Name>greffark-b.json.gz</Name><Properties><Content-Length>7</Content-Length></Properties></Blob></Blobs><NextMarker /></EnumerationResults>';
    expect(parseBlobList(xml)).toEqual([
      { name: 'greffark-a.json.gz', size: 123 },
      { name: 'greffark-b.json.gz', size: 7 },
    ]);
  });

  it('garde 30 jours puis la première sauvegarde de chaque mois', () => {
    const all = [
      '2026-09-01T03:00:00Z',
      '2026-09-02T03:00:00Z',
      '2026-10-05T03:00:00Z',
      '2026-10-06T03:00:00Z',
      '2026-12-01T03:00:00Z',
      '2026-12-20T03:00:00Z',
    ].map((d) => info(d));
    expect(toPrune(all, new Date('2026-12-27T12:00:00Z')).map((b) => b.createdAt)).toEqual(['2026-09-02T03:00:00Z', '2026-10-06T03:00:00Z']);
  });

  it('sauvegarde une fois par jour, à partir de 3 h à Paris', () => {
    const yesterday = [info('2026-12-26T02:30:00Z')];
    expect(backupDue(yesterday, new Date('2026-12-27T01:00:00Z'))).toBe(false);
    expect(backupDue(yesterday, new Date('2026-12-27T02:05:00Z'))).toBe(true);
    expect(backupDue([info('2026-12-27T02:05:00Z'), ...yesterday], new Date('2026-12-27T20:00:00Z'))).toBe(false);
    expect(backupDue([info('2026-12-27T02:05:00Z', 'manuel'), ...yesterday], new Date('2026-12-27T20:00:00Z'))).toBe(true);
    expect(backupDue([], new Date('2026-12-27T00:30:00Z'))).toBe(true);
  });
});

describe('accès au stockage Azure', () => {
  it('obtient un jeton de l’identité managée et le garde en cache', async () => {
    const calls: string[] = [];
    const request = (async (url: URL, init: RequestInit) => {
      calls.push(`${url.toString()} ${(init.headers as Record<string, string>)['X-IDENTITY-HEADER']}`);
      return new Response(JSON.stringify({ access_token: 'jeton', expires_on: String(Math.floor(Date.now() / 1000) + 3600) }));
    }) as unknown as typeof fetch;
    const token = managedIdentityToken({ IDENTITY_ENDPOINT: 'http://localhost:42356/msi/token', IDENTITY_HEADER: 'h', AZURE_CLIENT_ID: 'abc' }, request)!;
    expect(await token()).toBe('jeton');
    expect(await token()).toBe('jeton');
    expect(calls).toEqual(['http://localhost:42356/msi/token?resource=https%3A%2F%2Fstorage.azure.com%2F&api-version=2019-08-01&client_id=abc h']);
    expect(managedIdentityToken({})).toBeUndefined();
  });

  it('exige une SAS ou une identité managée', () => {
    expect(() => new AzureBlobBackupStore('https://compte.blob.core.windows.net/sauvegardes')).toThrow('identité managée');
    expect(() => new AzureBlobBackupStore('https://compte.blob.core.windows.net/sauvegardes', async () => 'jeton')).not.toThrow();
  });
});
