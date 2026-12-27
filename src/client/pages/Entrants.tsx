import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { findAgeCategory, WEAPONS } from '../../shared/categories';
import { competitionSubtitle, dayLabel } from '../../shared/mandat';
import { api, type PublicArcher, type PublicData, type PublicEntries } from '../api';
import { Brand, FaceBadge, Gauge, useAsync } from '../components';

const RINGS = ['gold', 'red', 'blue', 'black'] as const;

const category = (a: PublicArcher) => {
  const c = findAgeCategory(a.ageCategory);
  return c ? `${c.label}${c.sexed ? (a.sex === 'F' ? ' femme' : ' homme') : ''}` : a.ageCategory;
};

const weapon = (code: string) => WEAPONS.find((w) => w.code === code)?.label ?? code;

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

function Rows({ archers, numbered = false }: { archers: PublicArcher[]; numbered?: boolean }) {
  return (
    <table className="entrants">
      <tbody>
        {archers.map((a, i) => (
          <tr key={`${a.lastName}-${a.firstName}-${i}`}>
            {numbered && <td className="rank">{i + 1}</td>}
            <td>
              <strong>{a.lastName.toUpperCase()}</strong> {a.firstName}
              <small>{a.club}</small>
            </td>
            <td>
              {category(a)}
              <small>{weapon(a.weapon)}</small>
            </td>
            <td className="face">
              <FaceBadge face={a.face} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Entrants() {
  const { slug = '' } = useParams();
  const competition = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const list = useAsync(() => api<PublicEntries>(`/api/competitions/${slug}/inscrits`), [slug]);
  const [query, setQuery] = useState('');
  const [club, setClub] = useState('');

  const clubs = useMemo(() => {
    const names = new Map<string, string>();
    for (const d of list.data?.departs ?? []) for (const a of [...d.confirmed, ...d.waiting]) names.set(fold(a.club.trim()), a.club.trim());
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'fr'));
  }, [list.data]);

  const keep = (a: PublicArcher) =>
    (!club || fold(a.club.trim()) === fold(club)) &&
    (!query || fold(`${a.lastName} ${a.firstName} ${a.firstName} ${a.lastName} ${a.club}`).includes(fold(query.trim())));

  const settings = competition.data?.settings;
  return (
    <main className="page">
      <Brand />
      {settings && (
        <>
          <h1>{settings.name}</h1>
          <p className="subtitle">
            {competitionSubtitle(settings) && `${competitionSubtitle(settings)} · `}
            <Link to={`/c/${slug}`}>{settings.registrationOpen ? "S'inscrire" : 'Le concours'}</Link> · <Link to={`/c/${slug}/mandat`}>Mandat</Link>
            {settings.publicPlan && (
              <>
                {' · '}
                <Link to={`/c/${slug}/plan`}>Plan des cibles</Link>
              </>
            )}
          </p>
        </>
      )}
      <h2>Liste des inscrits</h2>
      {list.error && <div className="alert error">{list.error.message}</div>}
      {list.data && (
        <>
          <div className="entrant-filters">
            <label className="field">
              <span>Rechercher un archer</span>
              <input type="search" value={query} placeholder="Nom, prénom ou club" onChange={(e) => setQuery(e.target.value)} />
            </label>
            <label className="field">
              <span>Club</span>
              <select value={club} onChange={(e) => setClub(e.target.value)}>
                <option value="">Tous les clubs ({clubs.length})</option>
                {clubs.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {list.data.departs.map((d, i) => {
            const confirmed = d.confirmed.filter(keep);
            const waiting = d.waiting.filter(keep);
            const filtered = Boolean(query || club);
            return (
              <section key={d.id} className="card entrant-depart">
                <header>
                  <span className={`ring ${RINGS[i % RINGS.length]}`} />
                  <div>
                    <h3>{d.label}</h3>
                    {d.day && <small>{dayLabel(d.day)}</small>}
                  </div>
                  <div className="entrant-count">
                    <Gauge value={d.confirmed.length} max={d.capacity} label={d.label} />
                    <span>
                      {d.confirmed.length}/{d.capacity}
                      {d.waiting.length > 0 && ` · ${d.waiting.length} en attente`}
                    </span>
                  </div>
                </header>
                {confirmed.length > 0 ? (
                  <Rows archers={confirmed} />
                ) : (
                  <p className="hint">{filtered ? 'Aucun archer ne correspond sur ce départ.' : 'Aucun inscrit pour le moment.'}</p>
                )}
                {waiting.length > 0 && (
                  <>
                    <h4>Liste d'attente, par ordre d'inscription</h4>
                    <Rows archers={waiting} numbered={!filtered} />
                  </>
                )}
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}
