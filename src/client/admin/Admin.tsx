import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { competitionSubtitle, formatDateRange } from '../../shared/mandat';
import { api, ApiError, type AdminCompetition, type Overview } from '../api';
import { StatsView } from '../pages/History';
import { Brand, useAsync } from '../components';
import { Dashboard } from './Dashboard';
import { Entries } from './Entries';
import { Exports } from './Exports';
import { Backups } from './Backups';
import { Licensees } from './Licensees';
import { PlanView } from './PlanView';
import { SettingsForm } from './SettingsForm';
import { FinanceSummary } from '../greffe/FinanceSummary';
import { clearGreffeCache, pendingGreffeOps } from '../greffe/store';

const TABS = [
  ['dashboard', 'Tableau de bord'],
  ['entries', 'Inscrits'],
  ['plan', 'Plan des cibles'],
  ['settings', 'Paramètres'],
  ['exports', 'Exports'],
] as const;

type Tab = (typeof TABS)[number][0];

type Session = { mode: 'oidc' | 'password'; user: string | null };

export function Admin() {
  const { id } = useParams();
  const list = useAsync(() => api<AdminCompetition[]>('/api/admin/competitions'), [id]);
  const session = useAsync(() => api<Session>('/api/admin/session'), [list.data]);

  if (list.error instanceof ApiError && list.error.status === 401) {
    if (!session.data) return null;
    return session.data.mode === 'oidc' ? <MicrosoftLogin /> : <Login onDone={list.reload} />;
  }
  const logout = async () => {
    const pending = pendingGreffeOps();
    if (pending > 0 && !confirm(`${pending} action(s) du greffe ne sont pas encore synchronisées et seront perdues. Se déconnecter quand même ?`)) return;
    clearGreffeCache();
    await api('/api/admin/logout', { method: 'POST' });
    list.reload();
  };
  return (
    <main className="page wide">
      <Brand to="/admin">
        {session.data?.user && session.data.mode === 'oidc' && <span className="brand-user">{session.data.user}</span>}
        <button className="ghost small" onClick={logout}>
          Se déconnecter
        </button>
      </Brand>
      {list.error && <div className="alert error">{list.error.message}</div>}
      {!list.data && !list.error && <p>Chargement…</p>}
      {list.data && (id ? <CompetitionAdmin id={Number(id)} onChange={list.reload} /> : <Competitions list={list.data} />)}
    </main>
  );
}

function Competitions({ list }: { list: AdminCompetition[] }) {
  const navigate = useNavigate();
  const active = list.filter((c) => !c.archivedAt);
  const past = list.filter((c) => c.archivedAt);
  const [name, setName] = useState('');
  const [copyFrom, setCopyFrom] = useState<string>(String(list[0]?.id ?? ''));
  const [error, setError] = useState<string>();
  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    try {
      const created = await api<{ id: number }>('/api/admin/competitions', {
        method: 'POST',
        body: { name, ...(copyFrom ? { copyFrom: Number(copyFrom) } : {}) },
      });
      navigate(`/admin/${created.id}?onglet=settings`);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const row = (c: AdminCompetition) => (
    <Link key={c.id} to={`/admin/${c.id}`} className="card competition">
      <h3>{c.name}</h3>
      <p className="subtitle">{competitionSubtitle(c) || 'Dates et lieu à renseigner'}</p>
      {c.archivedAt ? (
        <span className="hint">Archivé · {c.confirmed} tirs</span>
      ) : (
        <span>
          {c.registrationOpen ? <span className="pill ok">Inscriptions ouvertes</span> : <span className="pill muted">Inscriptions fermées</span>}{' '}
          <span className="hint">
            {c.confirmed} inscrits{c.waiting ? ` · ${c.waiting} en attente` : ''}
          </span>
          {c.pending > 0 && <span className="pill pending">{c.pending} à valider</span>}
        </span>
      )}
    </Link>
  );
  return (
    <>
      <h1>Concours</h1>
      <div className="competitions">{active.map(row)}</div>
      {active.length === 0 && <p className="subtitle">Aucun concours en cours.</p>}
      <form className="card" onSubmit={create}>
        <h2>Nouveau concours</h2>
        <div className="grid-2">
          <label className="field">
            <span>Nom</span>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="ex : Concours salle 18 m 2027" />
          </label>
          <label className="field">
            <span>Reprendre les paramètres de</span>
            <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">Aucun (concours vierge)</option>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.startDate ? ` (${formatDateRange(c.startDate, c.endDate)})` : ''}
                </option>
              ))}
            </select>
            <span className="hint">Lieu, tarifs, mandat, départs et logos sont repris ; dates et date limite sont à renseigner.</span>
          </label>
        </div>
        {error && <div className="alert error">{error}</div>}
        <button type="submit">Créer le concours</button>
      </form>
      <Licensees />
      <Backups />
      {past.length > 0 && (
        <>
          <h2>Historique</h2>
          <div className="competitions">{past.map(row)}</div>
        </>
      )}
    </>
  );
}

function CompetitionAdmin({ id, onChange }: { id: number; onChange: () => void }) {
  const overview = useAsync(() => api<Overview>(`/api/admin/competitions/${id}/overview`), [id]);
  const [search, setSearch] = useSearchParams();
  const archived = Boolean(overview.data?.settings.archivedAt);
  const tabs = TABS.filter(([key]) => !archived || key === 'dashboard' || key === 'exports');
  const requested = search.get('onglet') as Tab | null;
  const tab: Tab = requested && tabs.some(([key]) => key === requested) ? requested : 'dashboard';
  const reload = () => {
    overview.reload();
    onChange();
  };
  if (overview.error) return <div className="alert error">{overview.error.message}</div>;
  if (!overview.data) return <p>Chargement…</p>;
  const data = overview.data;
  return (
    <>
      <p className="no-print">
        <Link to="/admin">← Tous les concours</Link>
      </p>
      <h1>{data.settings.name}</h1>
      <p className="subtitle">
        {archived ? (
          <span className="pill muted">archivé</span>
        ) : (
          <>
            <a href={`/c/${data.settings.slug}`}>/c/{data.settings.slug}</a> · inscriptions{' '}
            {data.settings.registrationOpen ? <span className="pill ok">ouvertes</span> : <span className="pill muted">fermées</span>}
          </>
        )}
      </p>
      {!archived && tab !== 'entries' && data.entries.some((e) => e.status === 'pending') && (
        <div className="alert warn review-alert">
          <span>Des inscriptions arrivées près du concours attendent votre validation.</span>
          <button onClick={() => setSearch({ onglet: 'entries' })}>Les valider</button>
        </div>
      )}
      <nav className="tabs">
        {tabs.map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setSearch({ onglet: key })}>
            {label}
          </button>
        ))}
        {!archived && (
          <Link className="tab-link" to={`/admin/${id}/greffe`}>
            Greffe →
          </Link>
        )}
      </nav>
      {tab === 'dashboard' &&
        (archived && data.settings.stats ? (
          <>
            <StatsView stats={data.settings.stats} />
            {data.settings.stats.finance && (
              <div className="card">
                <h2>Bilan financier</h2>
                <FinanceSummary finance={{ ...data.settings.stats.finance, departs: [] }} departs={[]} />
              </div>
            )}
          </>
        ) : (
          <Dashboard data={data} />
        ))}
      {tab === 'entries' && <Entries data={data} onChange={reload} />}
      {tab === 'plan' && <PlanView departs={data.departs} archived={archived} />}
      {tab === 'settings' && <SettingsForm data={data} onChange={reload} />}
      {tab === 'exports' && <Exports data={data} onChange={reload} />}
    </>
  );
}

const LOGIN_ERRORS: Record<string, string> = {
  acces: "Ce compte n'est pas autorisé à administrer le concours.",
  session: 'La connexion a expiré, recommencez.',
  oidc: 'La connexion Microsoft a échoué, recommencez.',
};

function MicrosoftLogin() {
  const [search] = useSearchParams();
  const error = search.get('erreur');
  const account = search.get('compte');
  return (
    <main className="page">
      <Brand />
      <h1>Administration</h1>
      <div className="card">
        {error && (
          <div className="alert error">
            {LOGIN_ERRORS[error] ?? 'Connexion impossible.'}
            {account && ` (${account})`}
          </div>
        )}
        <p>Connectez-vous avec le compte Microsoft du club.</p>
        <a className="button" href="/api/admin/oidc/login">
          Se connecter avec Microsoft
        </a>
      </div>
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/login', { method: 'POST', body: { password } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <main className="page">
      <Brand />
      <h1>Administration</h1>
      <form className="card" onSubmit={submit}>
        {error && <div className="alert error">{error}</div>}
        <label className="field">
          <span>Mot de passe</span>
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit">Se connecter</button>
      </form>
    </main>
  );
}
