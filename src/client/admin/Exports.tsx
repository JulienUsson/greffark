import { useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type LicenseesStatus, type Overview } from '../api';
import { useAsync } from '../components';

export function Exports({ data, onChange }: { data: Overview; onChange: () => void }) {
  const navigate = useNavigate();
  const { id, archivedAt, name } = data.settings;
  const base = useAsync(() => api<LicenseesStatus>('/api/admin/licensees'), []);
  const [importing, setImporting] = useState(false);
  const [baseError, setBaseError] = useState<string>();
  const archive = async () => {
    const answer = prompt(
      `Archiver « ${name} » ? Les statistiques (nombre d'inscrits par départ, arme, catégorie et club) sont gardées dans l'historique, mais les archers, leurs inscriptions et leurs coordonnées sont supprimés définitivement. Tapez ARCHIVER pour confirmer.`,
    );
    if (answer !== 'ARCHIVER') return;
    await api(`/api/admin/competitions/${id}/archive`, { method: 'POST', body: { confirm: 'ARCHIVER' } });
    onChange();
    base.reload();
  };
  const remove = async () => {
    const answer = prompt(`Supprimer définitivement « ${name} », ses départs, ses inscriptions et ses statistiques ? Tapez SUPPRIMER pour confirmer.`);
    if (answer !== 'SUPPRIMER') return;
    await api(`/api/admin/competitions/${id}`, { method: 'DELETE', body: { confirm: 'SUPPRIMER' } });
    navigate('/admin');
  };
  const importBase = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImporting(true);
    setBaseError(undefined);
    try {
      base.setData(await api<LicenseesStatus>('/api/admin/licensees', { method: 'POST', body: file }));
      onChange();
    } catch (err) {
      setBaseError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };
  const deleteBase = async () => {
    if (!confirm('Supprimer la base des licenciés FFTA de Greffark ?')) return;
    await api('/api/admin/licensees', { method: 'DELETE' });
    base.reload();
    onChange();
  };
  return (
    <>
      {!archivedAt && (
        <>
          <div className="card">
            <h2>Import dans Ianseo</h2>
            <div className="actions" style={{ marginBottom: 12 }}>
              <a className="button" href={`/api/admin/competitions/${id}/export/ianseo`}>
                Télécharger le fichier Ianseo
              </a>
            </div>
            <pre className="steps">{`1. Dans Ianseo, créez le concours : règlement français, type Salle 18 m, sous-type Sélectif.
2. Chargez la base des licenciés FFTA (Participants ⇒ mise à jour des tables) pour que les clubs et dates de naissance soient complétés depuis la licence.
3. Participants ⇒ Synchronisation ⇒ Chargement de liste : collez le contenu du fichier téléchargé, puis « Load Athletes ».
4. Vérifiez le compte rendu : lignes refusées et anomalies (licence inconnue, catégorie différente).
Les départs sont créés avec leur nombre de cibles, chaque archer arrive sur sa cible (ex. 12B) et le trispot est appliqué à ceux qui l'ont choisi.`}</pre>
            <p className="hint">Seuls les archers inscrits sont exportés, pas la liste d'attente.</p>
          </div>
          <div className="card">
            <h2>Tableur</h2>
            <a className="button secondary" href={`/api/admin/competitions/${id}/export/csv`}>
              Télécharger le CSV
            </a>
            <p className="hint">Toutes les inscriptions (y compris la liste d'attente), lisible dans Excel ou LibreOffice.</p>
          </div>
          <div className="card">
            <h2>Base des licenciés FFTA</h2>
            {base.data?.importedAt ? (
              <p>
                {base.data.count.toLocaleString('fr-FR')} licenciés, importés le {new Date(base.data.importedAt).toLocaleString('fr-FR')}. Commune à tous les
                concours : le formulaire se complète à partir de la licence et du nom, et la liste des inscrits signale les licences inconnues, les noms différents et
                les catégories qui ne correspondent pas.
              </p>
            ) : (
              <p>
                Optionnel. Téléchargez <code>parametres_ianseo.ffta</code> depuis l'espace dirigeant FFTA, puis importez-le ici : le formulaire se complétera à partir de
                la licence et du nom, et la liste des inscrits signalera les licences à contrôler.
              </p>
            )}
            {baseError && <div className="alert error">{baseError}</div>}
            <div className="actions">
              <label className={`button${importing ? ' disabled' : ''}`}>
                {importing ? 'Import en cours…' : base.data?.importedAt ? 'Mettre à jour la base' : 'Importer la base'}
                <input type="file" accept=".ffta,.json" hidden disabled={importing} onChange={importBase} />
              </label>
              {base.data?.importedAt && (
                <button className="secondary" onClick={deleteBase}>
                  Supprimer la base
                </button>
              )}
            </div>
            <p className="hint">
              Seuls la licence, le nom, le prénom, le sexe, l'année de naissance, le club et le statut sont gardés. Aucune donnée n'est affichée sans la licence et le nom
              exacts, et le nombre de recherches est limité. La base est supprimée quand le dernier concours en cours est archivé.
            </p>
          </div>
          <div className="card">
            <h2>Après le concours</h2>
            <p>
              Une fois le concours terminé et les résultats envoyés, archivez-le : il passe dans l'historique avec ses statistiques, et les données personnelles des
              archers sont supprimées.
            </p>
            <button className="danger" onClick={archive}>
              Archiver le concours
            </button>
          </div>
        </>
      )}
      <div className="card">
        <h2>Supprimer le concours</h2>
        <p>Supprime le concours et tout ce qu'il contient, statistiques comprises. Pour un concours créé par erreur.</p>
        <button className="danger" onClick={remove}>
          Supprimer le concours
        </button>
      </div>
    </>
  );
}
