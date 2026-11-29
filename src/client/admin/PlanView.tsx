import { useState } from 'react';
import { normalizeClub } from '../../shared/categories';
import { api, type AdminDepart, type Plan } from '../api';
import { useAsync } from '../components';

const KIND_LABELS: Record<string, string> = {
  '80': '80 cm',
  '60': '60 cm',
  '40': '40 cm',
  mixte: '40 cm | trispot',
  trispot: 'Trispot',
};

export function PlanView({ departs }: { departs: AdminDepart[] }) {
  const [departId, setDepartId] = useState(departs[0]?.id);
  const plan = useAsync(() => (departId ? api<Plan>(`/api/admin/plan/${departId}`) : Promise.resolve(undefined)), [departId]);

  return (
    <>
      <div className="toolbar no-print">
        <select value={departId} onChange={(e) => setDepartId(Number(e.target.value))}>
          {departs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        <button className="secondary" onClick={() => window.print()}>
          Imprimer
        </button>
      </div>
      {plan.error && <div className="alert error">{plan.error.message}</div>}
      {plan.data && <PlanGrid plan={plan.data} />}
    </>
  );
}

function PlanGrid({ plan }: { plan: Plan }) {
  return (
    <>
      <h2>
        {plan.depart.label} — {plan.buttes.length} / {plan.depart.buttes} buttes
      </h2>
      {plan.overflow && (
        <div className="alert error">Ce départ dépasse le nombre de buttes : augmentez le nombre de buttes ou annulez des inscriptions.</div>
      )}
      {plan.conflicts > 0 && (
        <p className="hint">
          {plan.conflicts} paire(s) d'archers d'un même club partagent une butte (club en rouge). Le placement les limite au mieux sans
          mélanger les blasons et sans utiliser plus de buttes que nécessaire.
        </p>
      )}
      {plan.buttes.length === 0 && <p>Aucun inscrit confirmé sur ce départ.</p>}
      <div className="plan">
        {plan.buttes.map((b) => {
          const clubs = new Map<string, number>();
          for (const p of b.positions) clubs.set(normalizeClub(p.club), (clubs.get(normalizeClub(p.club)) ?? 0) + 1);
          const at = (letter: string) => b.positions.find((p) => p.letter === letter);
          const slot = (letter: string) => {
            const p = at(letter);
            return (
              <div key={letter} className={`slot ${p && (clubs.get(normalizeClub(p.club)) ?? 0) > 1 ? 'conflict' : ''}`}>
                <strong>{letter}</strong>{' '}
                {p ? (
                  <>
                    <span className="who">{p.name}</span>
                    <div className="club">{p.club}</div>
                    <div className="hint">
                      {p.weapon} {p.category}
                    </div>
                  </>
                ) : (
                  <span className="hint">libre</span>
                )}
              </div>
            );
          };
          return (
            <section key={b.butte} className={`butte kind-${b.kind}`}>
              <header>
                <span>Butte {b.butte}</span>
                <span>{KIND_LABELS[b.kind]}</span>
              </header>
              <div className="halves">
                <div>{['A', 'C'].map(slot)}</div>
                <div>{['B', 'D'].map(slot)}</div>
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
