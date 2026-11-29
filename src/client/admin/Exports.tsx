import { useState } from 'react';
import { api } from '../api';

export function Exports({ onChange }: { onChange: () => void }) {
  const [done, setDone] = useState(false);
  const purge = async () => {
    const answer = prompt('Cette action supprime définitivement tous les archers et leurs inscriptions. Tapez SUPPRIMER pour confirmer.');
    if (answer !== 'SUPPRIMER') return;
    await api('/api/admin/registrations', { method: 'DELETE', body: { confirm: 'SUPPRIMER' } });
    setDone(true);
    onChange();
  };
  return (
    <>
      <div className="card">
        <h2>Import dans Ianseo</h2>
        <div className="actions" style={{ marginBottom: 12 }}>
          <a className="button" href="/api/admin/export/ianseo">
            Télécharger le fichier Ianseo
          </a>
        </div>
        <pre className="steps">{`1. Dans Ianseo, créez le concours (Salle 18 m, règlement français) avec autant de départs que dans Greffark, dans le même ordre.
2. Chargez la base des licenciés FFTA (Participants ⇒ mise à jour des tables) pour que les noms et clubs soient complétés depuis la licence.
3. Participants ⇒ Synchronisation ⇒ Chargement de liste : choisissez le fichier téléchargé (ou collez son contenu).
4. Vérifiez le compte rendu : lignes refusées et anomalies (licence inconnue, catégorie différente).
5. Les archers arrivent avec leur cible et leur lettre (ex. 12B) : le plan des buttes est déjà fait.`}</pre>
        <p className="hint">Seuls les archers inscrits sont exportés, pas la liste d'attente.</p>
      </div>
      <div className="card">
        <h2>Tableur</h2>
        <a className="button secondary" href="/api/admin/export/csv">
          Télécharger le CSV
        </a>
        <p className="hint">Toutes les inscriptions (y compris la liste d'attente), lisible dans Excel ou LibreOffice.</p>
      </div>
      <div className="card">
        <h2>Après le concours</h2>
        {done ? (
          <div className="alert success">Toutes les données des archers ont été supprimées.</div>
        ) : (
          <>
            <p>Une fois le concours terminé et les résultats envoyés, supprimez les données personnelles des archers.</p>
            <button className="danger" onClick={purge}>
              Supprimer toutes les inscriptions
            </button>
          </>
        )}
      </div>
    </>
  );
}
