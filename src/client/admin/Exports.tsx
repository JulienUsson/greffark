import { useNavigate } from 'react-router-dom';
import { api, type Overview } from '../api';

export function Exports({ data, onChange }: { data: Overview; onChange: () => void }) {
  const navigate = useNavigate();
  const { id, archivedAt, name } = data.settings;
  const archive = async () => {
    const answer = prompt(
      `Archiver « ${name} » ? Les statistiques (nombre d'inscrits par départ, arme, catégorie et club) sont gardées dans l'historique, mais les archers, leurs inscriptions et leurs coordonnées sont supprimés définitivement. Tapez ARCHIVER pour confirmer.`,
    );
    if (answer !== 'ARCHIVER') return;
    await api(`/api/admin/competitions/${id}/archive`, { method: 'POST', body: { confirm: 'ARCHIVER' } });
    onChange();
  };
  const remove = async () => {
    const answer = prompt(`Supprimer définitivement « ${name} », ses départs, ses inscriptions et ses statistiques ? Tapez SUPPRIMER pour confirmer.`);
    if (answer !== 'SUPPRIMER') return;
    await api(`/api/admin/competitions/${id}`, { method: 'DELETE', body: { confirm: 'SUPPRIMER' } });
    navigate('/admin');
  };
  return (
    <>
      {!archivedAt && (
        <>
          <div className="card">
            <h2>Import dans Ianseo</h2>
            <div className="actions" style={{ marginBottom: 12 }}>
              <a className="button" href={`/api/admin/competitions/${id}/export/ianseo-concours`}>
                Télécharger le concours Ianseo (.ianseo)
              </a>
            </div>
            <pre className="steps">{`1. Dans Ianseo : Compétition ⇒ Import d'une compétition, choisissez le fichier .ianseo téléchargé.
2. Le concours s'ouvre tout prêt : règlement français salle 18 m sélectif, dates, lieu, départs avec horaires et nombre de cibles, clubs, archers sur leur cible avec leur blason (trispot compris).`}</pre>
            <p className="hint">
              Le concours porte le code {`GRF${String(id).padStart(3, '0')}`} dans Ianseo. Réimporter le fichier remplace le concours de même code, scores
              compris : à faire avant le début des tirs. Seuls les archers inscrits sont exportés, pas la liste d'attente. Les codes clubs viennent de la base
              FFTA importée dans Greffark ; sans elle, un code est fabriqué à partir du nom du club. Les dates de naissance ne sont pas dans le fichier. Il faut
              Ianseo 2025-02-10 ou plus récent.
            </p>
            <details>
              <summary>Autre méthode : liste à coller dans un concours créé à la main</summary>
              <div className="actions" style={{ margin: '12px 0' }}>
                <a className="button secondary" href={`/api/admin/competitions/${id}/export/ianseo`}>
                  Télécharger la liste Ianseo
                </a>
              </div>
              <pre className="steps">{`1. Dans Ianseo, créez le concours : règlement français, type Salle 18 m, sous-type Sélectif.
2. Chargez la base des licenciés FFTA dans Ianseo (Participants ⇒ mise à jour des tables) pour que les clubs et dates de naissance soient complétés depuis la licence.
3. Participants ⇒ Synchronisation ⇒ Chargement de liste : collez le contenu du fichier téléchargé, puis « Load Athletes ».
4. Vérifiez le compte rendu : lignes refusées et anomalies (licence inconnue, catégorie différente).
Les départs sont créés avec leur nombre de cibles, chaque archer arrive sur sa cible (ex. 12B) et le trispot est appliqué à ceux qui l'ont choisi.`}</pre>
            </details>
          </div>
          <div className="card">
            <h2>Tableur</h2>
            <a className="button secondary" href={`/api/admin/competitions/${id}/export/csv`}>
              Télécharger le CSV
            </a>
            <p className="hint">Toutes les inscriptions (y compris la liste d'attente), lisible dans Excel ou LibreOffice.</p>
          </div>
          <div className="card">
            <h2>Trésorerie</h2>
            <a className="button secondary" href={`/api/admin/competitions/${id}/export/tresorier`}>
              Récapitulatif pour le trésorier (CSV)
            </a>
            <p className="hint">Une ligne par inscription (présent, moyen de paiement, montant encaissé), puis les totaux par moyen de paiement.</p>
          </div>
          <div className="card">
            <h2>Après le concours</h2>
            <p>
              Une fois le concours terminé et les résultats envoyés, archivez-le : il passe dans l'historique avec ses statistiques, et les données personnelles
              des archers sont supprimées.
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
