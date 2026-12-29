import { useState, type DragEvent } from 'react';
import { api, type LicenseesStatus } from '../api';
import { useAsync } from '../components';
import { LicenseeSearch } from './LicenseeSearch';

const FFTA_FILE = 'https://dirigeant.ffta.fr/ianseo/download/parametres_ianseo.ffta';

function age(importedAt: string) {
  const days = Math.floor((Date.now() - new Date(importedAt).getTime()) / 86_400_000);
  return days === 0 ? "aujourd'hui" : days === 1 ? 'hier' : `il y a ${days} jours`;
}

export function Licensees() {
  const base = useAsync(() => api<LicenseesStatus>('/api/admin/licensees'), []);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string>();
  const [over, setOver] = useState(false);
  const [searching, setSearching] = useState(false);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    setError(undefined);
    try {
      base.setData(await api<LicenseesStatus>('/api/admin/licensees', { method: 'POST', body: file }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    importFile(e.dataTransfer.files[0]);
  };
  const remove = async () => {
    if (!confirm('Supprimer la base des licenciés FFTA de Greffark ?')) return;
    await api('/api/admin/licensees', { method: 'DELETE' });
    base.reload();
  };
  const imported = base.data?.importedAt;
  const stale = imported && Date.now() - new Date(imported).getTime() > 30 * 86_400_000;
  return (
    <section className="card licensees">
      <div className="summary">
        <h2>Base des licenciés FFTA</h2>
        {imported ? (
          <span className={`pill ${stale ? 'warn' : 'ok'}`}>{stale ? 'À mettre à jour' : 'À jour'}</span>
        ) : (
          <span className="pill muted">Non importée</span>
        )}
      </div>
      <p>
        {imported ? (
          <>
            <strong>{base.data!.count.toLocaleString('fr-FR')} licenciés</strong>, importés {age(imported)}. Commune à tous les concours : le formulaire
            d'inscription se complète à partir de la licence et du nom, et la liste des inscrits signale les licences à contrôler.
            {base.data!.corrected ? (
              <>
                {' '}
                <strong>
                  {base.data!.corrected} nom{base.data!.corrected > 1 ? 's' : ''} d'inscrit{base.data!.corrected > 1 ? 's' : ''} corrigé
                  {base.data!.corrected > 1 ? 's' : ''}
                </strong>{' '}
                avec l'orthographe de la FFTA.
              </>
            ) : null}
          </>
        ) : (
          <>
            Facultative, et commune à tous les concours : le formulaire d'inscription se complète à partir de la licence et du nom, et la liste des inscrits
            signale les licences à contrôler.
          </>
        )}
      </p>
      {imported && (
        <div className="licensee-search-box">
          <button type="button" className={searching ? '' : 'secondary'} onClick={() => setSearching(!searching)}>
            {searching ? 'Fermer la recherche' : 'Rechercher un licencié'}
          </button>
          {searching && <LicenseeSearch />}
        </div>
      )}
      <ol className="steps-list">
        <li>
          Connectez-vous à l'
          <a href="https://dirigeant.ffta.fr" target="_blank" rel="noreferrer">
            espace dirigeant FFTA
          </a>{' '}
          avec votre compte dirigeant du club.
        </li>
        <li>
          Dans le même navigateur, ouvrez{' '}
          <a href={FFTA_FILE} target="_blank" rel="noreferrer">
            le fichier des licenciés pour Ianseo
          </a>{' '}
          : <code>parametres_ianseo.ffta</code> se télécharge. C'est le fichier que télécharge Ianseo pour sa mise à jour des tables.
        </li>
        <li>Déposez-le ci-dessous. Recommencez avant d'ouvrir les inscriptions, puis la semaine du concours, pour avoir les licences de l'année.</li>
      </ol>
      <label
        className={`dropzone${over ? ' over' : ''}${importing ? ' busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <strong>{importing ? 'Import en cours…' : imported ? 'Déposer le nouveau fichier pour mettre à jour' : 'Déposer parametres_ianseo.ffta ici'}</strong>
        <small>ou cliquer pour le choisir</small>
        <input
          type="file"
          accept=".ffta,.json"
          hidden
          disabled={importing}
          onChange={(e) => {
            importFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </label>
      {error && <div className="alert error">{error}</div>}
      <p className="hint">
        Seuls la licence, le nom, le prénom, le sexe, l'année de naissance, le club et le statut sont gardés. Côté public, aucune donnée n'est affichée sans la
        licence et le nom exacts, et le nombre de recherches est limité ; la recherche par nom, club ou catégorie est réservée à l'administration. La base est
        supprimée quand le dernier concours en cours est archivé.
        {imported && (
          <>
            {' '}
            <button type="button" className="link-button" onClick={remove}>
              Supprimer la base maintenant
            </button>
          </>
        )}
      </p>
    </section>
  );
}
