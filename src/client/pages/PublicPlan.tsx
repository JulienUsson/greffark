import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { competitionSubtitle } from '../../shared/mandat';
import { PlanGrid } from '../admin/PlanView';
import { api, type PublicData, type PublicPlan as PublicPlanData } from '../api';
import { Brand, useAsync } from '../components';

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function PublicPlan() {
  const { slug = '' } = useParams();
  const competition = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const plan = useAsync(() => api<PublicPlanData>(`/api/competitions/${slug}/plan`), [slug]);
  const [departId, setDepartId] = useState<number>();
  const [query, setQuery] = useState('');
  const settings = competition.data?.settings;
  const current = plan.data?.departs.find((d) => d.id === departId) ?? plan.data?.departs[0];

  const found = useMemo(() => {
    const q = fold(query.trim());
    if (q.length < 2 || !plan.data) return [];
    return plan.data.departs.flatMap((d) =>
      d.plan.flatMap((b) =>
        b.positions
          .filter((p) => fold(`${p.name} ${p.club}`).includes(q))
          .map((p) => ({ depart: d, target: `${b.butte}${p.letter}`, name: p.name, club: p.club })),
      ),
    );
  }, [query, plan.data]);

  return (
    <main className="page">
      <Brand />
      {settings && (
        <>
          <h1>{settings.name}</h1>
          <p className="subtitle">
            {competitionSubtitle(settings) && `${competitionSubtitle(settings)} · `}
            <Link to={`/c/${slug}`}>{settings.registrationOpen ? "S'inscrire" : 'Le concours'}</Link> · <Link to={`/c/${slug}/mandat`}>Mandat</Link>
            {settings.publicList && (
              <>
                {' · '}
                <Link to={`/c/${slug}/inscrits`}>Inscrits</Link>
              </>
            )}
          </p>
        </>
      )}
      <h2>Plan des cibles</h2>
      {plan.error && <div className="alert error">{plan.error.message}</div>}
      {plan.data && current && (
        <>
          <div className="entrant-filters no-print">
            <label className="field">
              <span>Trouver ma cible</span>
              <input type="search" value={query} placeholder="Nom, prénom ou club" onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="field">
              <span>Départ</span>
              <select value={current.id} onChange={(e) => setDepartId(Number(e.target.value))}>
                {plan.data.departs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {query.trim().length >= 2 && (
            <div className="card found-targets">
              {found.length === 0 ? (
                <p className="hint">Aucun archer trouvé.</p>
              ) : (
                found.map((f) => (
                  <button key={`${f.depart.id}-${f.target}`} type="button" className="found-target" onClick={() => setDepartId(f.depart.id)}>
                    <span>
                      <strong>{f.name}</strong> <small>{f.club}</small>
                    </span>
                    <span>
                      {f.depart.label} · <strong>cible {f.target}</strong>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
          <PlanGrid
            publicView
            plan={{
              depart: { id: current.id, label: current.label, buttes: current.buttes },
              buttes: current.plan,
              monoClub: 0,
              overflow: false,
              rotations: { ab: 0, cd: 0 },
              manual: false,
              unplaced: [],
            }}
          />
          <p className="hint">Le plan peut encore évoluer jusqu'au concours (désistements, ajouts). Il fait foi au greffe.</p>
        </>
      )}
    </main>
  );
}
