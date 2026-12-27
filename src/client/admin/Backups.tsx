import { useRef, useState } from 'react';
import { api } from '../api';
import { useAsync } from '../components';

type Backup = { name: string; size: number; createdAt: string; kind: 'auto' | 'manuel' | 'avant-restauration' };

const KINDS: Record<Backup['kind'], string> = { auto: 'Automatique', manuel: 'Manuelle', 'avant-restauration': 'Avant restauration' };

const when = (iso: string) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Paris' })
    .format(new Date(iso))
    .replace(/^./, (c) => c.toUpperCase());

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;

const WARNING =
  'Restaurer remplace TOUTES les données de Greffark (concours, inscriptions, base FFTA) par celles de la sauvegarde. Les inscriptions faites depuis seront perdues.';

export function Backups() {
  const list = useAsync(() => api<{ enabled: boolean; backups: Backup[] }>('/api/admin/backups'), []);
  const [busy, setBusy] = useState<string>();
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string }>();
  const [showAll, setShowAll] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const run = async (label: string, action: () => Promise<string>) => {
    setBusy(label);
    setMessage(undefined);
    try {
      setMessage({ kind: 'ok', text: await action() });
      list.reload();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(undefined);
    }
  };

  const confirmed = (what: string) => prompt(`${WARNING}\n\nPour restaurer ${what}, tapez RESTAURER :`)?.trim().toUpperCase() === 'RESTAURER';

  const restored = (counts: Record<string, number>) =>
    `Restauration terminée : ${counts.competitions ?? 0} concours, ${counts.archers ?? 0} archers, ${(counts.licensees ?? 0).toLocaleString('fr-FR')} licenciés.`;

  const restore = (b: Backup) => {
    if (!confirmed(`la sauvegarde du ${when(b.createdAt)}`)) return;
    run(b.name, async () =>
      restored(
        (await api<{ restored: Record<string, number> }>(`/api/admin/backups/${b.name}/restore`, { method: 'POST', body: { confirm: 'RESTAURER' } })).restored,
      ),
    );
  };

  const importFile = (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f || !confirmed(`le fichier « ${f.name} »`)) return;
    run('import', async () =>
      restored((await api<{ restored: Record<string, number> }>('/api/admin/backups/import?confirm=RESTAURER', { method: 'POST', body: f })).restored),
    );
  };

  const backups = list.data?.backups ?? [];
  const latest = backups.find((b) => b.kind !== 'avant-restauration');
  const shown = showAll ? backups : backups.slice(0, 5);
  return (
    <section className="card backups">
      <div className="summary">
        <h2>Sauvegardes</h2>
        {list.data &&
          (!list.data.enabled ? (
            <span className="pill muted">Non configurées</span>
          ) : latest && Date.now() - new Date(latest.createdAt).getTime() < 36 * 3_600_000 ? (
            <span className="pill ok">À jour</span>
          ) : (
            <span className="pill warn">En retard</span>
          ))}
      </div>
      {list.data?.enabled ? (
        <p>
          Toute la base est sauvegardée chaque nuit vers 3 h dans le stockage Azure, qui reste en place pendant une pause. Greffark garde les sauvegardes des 30
          derniers jours, puis la première de chaque mois.
        </p>
      ) : (
        <p>
          Les sauvegardes automatiques ne sont pas configurées sur ce serveur. Vous pouvez quand même télécharger une sauvegarde complète et la restaurer plus
          tard.
        </p>
      )}
      {message && <div className={`alert ${message.kind === 'ok' ? 'success' : 'error'}`}>{message.text}</div>}
      {list.error && <div className="alert error">{list.error.message}</div>}
      {shown.length > 0 && (
        <table className="backup-list">
          <tbody>
            {shown.map((b) => (
              <tr key={b.name}>
                <td>
                  {when(b.createdAt)}
                  <small>
                    {KINDS[b.kind]} · {size(b.size)}
                  </small>
                </td>
                <td className="actions">
                  <div>
                    <a className="button secondary small" href={`/api/admin/backups/${b.name}`} download>
                      Télécharger
                    </a>
                    <button type="button" className="danger small" disabled={Boolean(busy)} onClick={() => restore(b)}>
                      {busy === b.name ? 'Restauration…' : 'Restaurer'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {backups.length > 5 && (
        <button type="button" className="link-button" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Afficher moins' : `Afficher les ${backups.length} sauvegardes`}
        </button>
      )}
      <div className="backup-actions">
        {list.data?.enabled && (
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={() => run('manuel', async () => `Sauvegarde créée : ${when((await api<Backup>('/api/admin/backups', { method: 'POST' })).createdAt)}.`)}
          >
            {busy === 'manuel' ? 'Sauvegarde…' : 'Sauvegarder maintenant'}
          </button>
        )}
        <a className="button secondary" href="/api/admin/backups/export" download>
          Télécharger une sauvegarde
        </a>
        <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => file.current?.click()}>
          {busy === 'import' ? 'Restauration…' : 'Restaurer depuis un fichier'}
        </button>
        <input ref={file} type="file" accept=".gz,application/gzip" hidden onChange={(e) => importFile(e.target.files?.[0])} />
      </div>
    </section>
  );
}
