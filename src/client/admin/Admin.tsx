import { useState, type FormEvent } from 'react';
import { api, ApiError, type Overview } from '../api';
import { Brand, useAsync } from '../components';
import { Dashboard } from './Dashboard';
import { Entries } from './Entries';
import { Exports } from './Exports';
import { PlanView } from './PlanView';
import { SettingsForm } from './SettingsForm';

const TABS = [
  ['dashboard', 'Tableau de bord'],
  ['entries', 'Inscrits'],
  ['plan', 'Plan des buttes'],
  ['settings', 'Paramètres'],
  ['exports', 'Exports'],
] as const;

type Tab = (typeof TABS)[number][0];

export function Admin() {
  const overview = useAsync(() => api<Overview>('/api/admin/overview'), []);
  const [tab, setTab] = useState<Tab>('dashboard');

  if (overview.error instanceof ApiError && overview.error.status === 401) return <Login onDone={overview.reload} />;
  if (overview.error) {
    return (
      <main className="page wide">
        <Brand />
        <div className="alert error">{overview.error.message}</div>
      </main>
    );
  }
  if (!overview.data) {
    return (
      <main className="page wide">
        <Brand />
        <p>Chargement…</p>
      </main>
    );
  }
  const data = overview.data;
  const logout = async () => {
    await api('/api/admin/logout', { method: 'POST' });
    overview.reload();
  };

  return (
    <main className="page wide">
      <div className="summary no-print">
        <Brand />
        <button className="secondary small" onClick={logout}>
          Se déconnecter
        </button>
      </div>
      <h1>{data.settings.name}</h1>
      <p className="subtitle">
        Administration · inscriptions {data.settings.registrationOpen ? <span className="pill ok">ouvertes</span> : <span className="pill muted">fermées</span>}
      </p>
      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'dashboard' && <Dashboard data={data} />}
      {tab === 'entries' && <Entries data={data} onChange={overview.reload} />}
      {tab === 'plan' && <PlanView departs={data.departs} />}
      {tab === 'settings' && <SettingsForm data={data} onChange={overview.reload} />}
      {tab === 'exports' && <Exports onChange={overview.reload} />}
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
