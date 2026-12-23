import { useState } from 'react';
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

  const cancel = async (id: string, name: string) => {
    if (!confirm(`Annuler l'inscription de ${name} ? Le premier en liste d'attente sera inscrit s'il rentre.`)) return;
    try {
      await api(`/api/admin/entries/${id}`, { method: 'DELETE' });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  };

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
                    <button className="danger small" onClick={() => cancel(e.id, name)}>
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
