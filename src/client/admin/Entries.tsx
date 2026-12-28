import { useEffect, useRef, useState } from 'react';
import { normalizeLicence } from '../../shared/categories';
import { FACE_LABELS, findAgeCategory } from '../../shared/categories';
import type { LicenceCheck } from '../../shared/licence';
import { api, type Overview } from '../api';
import { StatusPill } from '../components';
import { AddArcher } from './AddArcher';
import { BatchEntry } from './BatchEntry';

export function Entries({ data, onChange }: { data: Overview; onChange: () => void }) {
  const [depart, setDepart] = useState<number | 'all'>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const [adding, setAdding] = useState<'one' | 'batch'>();
  const [toReview, setToReview] = useState(false);
  const [reviewing, setReviewing] = useState<string>();
  const q = query.trim().toLowerCase();
  const pending = data.entries.filter((e) => e.status === 'pending');
  const review = async (e: Overview['entries'][number], accept: boolean) => {
    const name = `${e.archer.firstName} ${e.archer.lastName.toUpperCase()}`;
    if (!accept && !confirm(`Refuser l'inscription de ${name} au ${departLabel(e.departId)} ? Un email le prévient, et la place va au premier de la liste d'attente.`))
      return;
    setReviewing(e.id);
    setError(undefined);
    try {
      await api(`/api/admin/entries/${e.id}/review`, { method: 'POST', body: { accept } });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReviewing(undefined);
    }
  };
  const rows = data.entries
    .filter((e) => !toReview || e.status === 'pending')
    .filter((e) => depart === 'all' || e.departId === depart)
    .filter((e) => !q || [e.archer.lastName, e.archer.firstName, e.archer.club, e.archer.licence, e.archer.note, e.archer.comment].some((v) => v.toLowerCase().includes(q)));
  const departLabel = (id: number) => data.departs.find((d) => d.id === id)?.label ?? '';

  const [cancelling, setCancelling] = useState<Overview['entries'][number]>();
  const [noting, setNoting] = useState<Overview['entries'][number]>();

  return (
    <>
      <div className="toolbar">
        <select value={depart} onChange={(e) => setDepart(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">Tous les départs</option>
          {data.departs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <input type="text" placeholder="Rechercher (nom, club, licence, commentaire)" value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="hint">{rows.length} inscription(s)</span>
        <button className={adding === 'one' ? 'secondary' : ''} onClick={() => setAdding((a) => (a === 'one' ? undefined : 'one'))}>
          {adding === 'one' ? 'Fermer' : 'Ajouter un archer'}
        </button>
        <button className={adding === 'batch' ? 'secondary' : ''} onClick={() => setAdding((a) => (a === 'batch' ? undefined : 'batch'))}>
          {adding === 'batch' ? 'Fermer' : 'Saisie en série'}
        </button>
      </div>
      {adding === 'one' && <AddArcher competitionId={data.settings.id} departs={data.departs} onDone={onChange} />}
      {adding === 'batch' && <BatchEntry competitionId={data.settings.id} departs={data.departs} onDone={onChange} />}
      {cancelling && (
        <CancelDialog
          entry={cancelling}
          departLabel={departLabel(cancelling.departId)}
          onClose={() => setCancelling(undefined)}
          onDone={() => {
            setCancelling(undefined);
            onChange();
          }}
        />
      )}
      {noting && (
        <NoteDialog
          entry={noting}
          onClose={() => setNoting(undefined)}
          onDone={() => {
            setNoting(undefined);
            onChange();
          }}
        />
      )}
      {error && <div className="alert error">{error}</div>}
      {pending.length > 0 && (
        <div className="alert warn review-alert">
          <span>
            {pending.length === 1 ? '1 inscription arrivée' : `${pending.length} inscriptions arrivées`} près du concours{' '}
            {pending.length === 1 ? 'attend' : 'attendent'} votre validation.
          </span>
          <button className={toReview ? '' : 'secondary'} aria-pressed={toReview} onClick={() => setToReview(!toReview)}>
            {toReview ? 'Voir toutes les inscriptions' : 'Voir les inscriptions à valider'}
          </button>
        </div>
      )}
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr>
              <th>Départ</th>
              <th>Statut</th>
              <th>Nom</th>
              <th>Licence</th>
              <th>Club</th>
              <th>Arme</th>
              <th>Catégorie</th>
              <th>Blason</th>
              <th>Contact</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const name = `${e.archer.lastName.toUpperCase()} ${e.archer.firstName}`;
              return (
                <tr key={e.id}>
                  <td>{departLabel(e.departId)}</td>
                  <td>
                    <StatusPill status={e.status} />
                  </td>
                  <td>
                    {name}
                    {e.archer.comment && (
                      <div className="archer-comment" title="Commentaire laissé par l'archer">
                        « {e.archer.comment} »
                      </div>
                    )}
                    {e.archer.note && <div className="archer-note">{e.archer.note}</div>}
                  </td>
                  <td>
                    {e.archer.licence}
                    <LicenceBadge check={e.archer.licenceCheck} />
                  </td>
                  <td>{e.archer.club}</td>
                  <td>{e.archer.weapon}</td>
                  <td>
                    {findAgeCategory(e.archer.ageCategory)?.label} {e.archer.sex}
                  </td>
                  <td>{FACE_LABELS[e.archer.face]}</td>
                  <td>
                    {e.archer.email ? <a href={`mailto:${e.archer.email}`}>{e.archer.email}</a> : <span className="hint">pas d'email</span>}
                    {e.archer.phone && <div className="hint">{e.archer.phone}</div>}
                  </td>
                  <td>
                    <div className="row-actions">
                      {e.status === 'pending' && (
                        <>
                          <button className="ok small" disabled={reviewing === e.id} onClick={() => review(e, true)}>
                            Valider
                          </button>
                          <button className="danger small" disabled={reviewing === e.id} onClick={() => review(e, false)}>
                            Refuser
                          </button>
                        </>
                      )}
                      <button className="secondary small" onClick={() => setNoting(e)}>
                        {e.archer.note ? 'Modifier le commentaire' : 'Commenter'}
                      </button>
                      {e.status !== 'pending' && (
                        <button className="danger small" onClick={() => setCancelling(e)}>
                          Annuler
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

const CHECK_LABELS: Record<LicenceCheck['state'], [string, string]> = {
  verified: ['ok', 'Licence vérifiée'],
  name: ['warn', 'Nom différent'],
  unknown: ['warn', 'Licence inconnue'],
  status: ['warn', 'Licence non valide'],
};

function LicenceBadge({ check }: { check: LicenceCheck | null }) {
  if (!check) return null;
  const [kind, label] = CHECK_LABELS[check.state];
  return (
    <div>
      <span className={`pill ${kind}`}>{label}</span>
      {check.category && <span className="pill warn">Catégorie FFTA : {findAgeCategory(check.category)?.label}</span>}
    </div>
  );
}

function CancelDialog({
  entry,
  departLabel,
  onClose,
  onDone,
}: {
  entry: Overview['entries'][number];
  departLabel: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [licence, setLicence] = useState('');
  const [notify, setNotify] = useState(Boolean(entry.archer.email));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { archer } = entry;
  const matches = normalizeLicence(licence) === normalizeLicence(archer.licence);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/admin/entries/${entry.id}/cancel`, { method: 'POST', body: { licence, notify } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (matches && !busy) submit();
        }}
      >
        <h2>Annuler une inscription</h2>
        <div className="modal-archer">
          <strong>
            {archer.lastName.toUpperCase()} {archer.firstName}
          </strong>
          <span>
            {archer.club} · {departLabel} · <StatusPill status={entry.status} />
          </span>
        </div>
        <label className="field">
          <span>Pour confirmer, tapez le numéro de licence de cet archer</span>
          <input
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            value={licence}
            placeholder="ex. 123456A"
            aria-invalid={licence !== '' && !matches}
            onChange={(e) => setLicence(e.target.value)}
          />
        </label>
        <label className="choice">
          <input type="checkbox" checked={notify} disabled={!archer.email} onChange={(e) => setNotify(e.target.checked)} />
          <span>{archer.email ? `Prévenir l'archer par email (${archer.email})` : "Pas d'email : l'archer ne sera pas prévenu"}</span>
        </label>
        {entry.status === 'confirmed' && <p className="hint">Le premier archer en liste d'attente prendra la place s'il rentre, et sera prévenu par email.</p>}
        {error && <div className="alert error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
            Retour
          </button>
          <button type="submit" className="danger-fill" disabled={!matches || busy}>
            {busy ? 'Annulation…' : "Annuler l'inscription"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function NoteDialog({ entry, onClose, onDone }: { entry: Overview['entries'][number]; onClose: () => void; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState(entry.archer.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { archer } = entry;
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/admin/archers/${archer.id}/note`, { method: 'PUT', body: { note } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <dialog ref={dialog} className="modal" onClose={onClose}>
      <form
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) submit();
        }}
      >
        <h2>Commentaire</h2>
        <div className="modal-archer">
          <strong>
            {archer.lastName.toUpperCase()} {archer.firstName}
          </strong>
          <span>
            {archer.club} · {archer.licence}
          </span>
        </div>
        <label className="field">
          <span>Visible seulement par les organisateurs, sur tous les départs de l'archer</span>
          <textarea
            autoFocus
            rows={5}
            maxLength={1000}
            value={note}
            placeholder="ex. paiement reçu, arrive en retard, besoin d'une chaise…"
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        {error && <div className="alert error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
            Retour
          </button>
          <button type="submit" disabled={busy || note.trim() === archer.note}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
