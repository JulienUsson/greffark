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
  const q = query.trim().toLowerCase();
  const rows = data.entries
    .filter((e) => depart === 'all' || e.departId === depart)
    .filter((e) => !q || [e.archer.lastName, e.archer.firstName, e.archer.club, e.archer.licence].some((v) => v.toLowerCase().includes(q)));
  const departLabel = (id: number) => data.departs.find((d) => d.id === id)?.label ?? '';

  const [cancelling, setCancelling] = useState<Overview['entries'][number]>();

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
        <input type="text" placeholder="Rechercher (nom, club, licence)" value={query} onChange={(e) => setQuery(e.target.value)} />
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
      {error && <div className="alert error">{error}</div>}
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
                  <td>{name}</td>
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
                    <button className="danger small" onClick={() => setCancelling(e)}>
                      Annuler
                    </button>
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
