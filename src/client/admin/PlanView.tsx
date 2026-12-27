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

export function PlanGrid({ plan, publicView = false }: { plan: Plan; publicView?: boolean }) {
  return (
    <>
      <h2>
        {plan.depart.label} — {plan.buttes.length} / {plan.depart.buttes} cibles occupées
      </h2>
      {!publicView && plan.buttes.length > 0 && (
        <p className="hint">
          Passage AB : {plan.rotations.ab} archers · passage CD : {plan.rotations.cd} archers
        </p>
      )}
      {plan.overflow && (
        <div className="alert error">Ce départ dépasse le nombre de cibles : augmentez le nombre de cibles ou annulez des inscriptions.</div>
      )}
      {plan.monoClub > 0 && (
        <div className="alert warn">
          {plan.monoClub} cible(s) n'ont que des archers d'un même club, ou un archer seul (en rouge) : il n'y a pas assez d'archers d'autres
          clubs avec ce blason pour les mélanger. Ajustez à la main dans Ianseo si besoin.
        </div>
      )}
      {plan.buttes.length === 0 && <p>Aucun inscrit confirmé sur ce départ.</p>}
      <div className="plan">
        {plan.buttes.map((b) => {
          const monoClub = !publicView && new Set(b.positions.map((p) => normalizeClub(p.club))).size === 1;
          const at = (letter: string) => b.positions.find((p) => p.letter === letter);
          const slot = (letter: string) => {
            const p = at(letter);
            return (
              <div key={letter} className={`slot ${p && monoClub ? 'conflict' : ''}`}>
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
                <span>Cible {b.butte}</span>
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
