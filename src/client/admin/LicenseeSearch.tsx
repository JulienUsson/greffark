import { useEffect, useState } from 'react';
import { findAgeCategory } from '../../shared/categories';
import { AGE_CODES } from '../../shared/licence';
import { api } from '../api';

export type LicenseeHit = {
  licence: string;
  lastName: string;
  firstName: string;
  sex: 'F' | 'H';
  birthYear: number | null;
  club: string;
  ageCategory: string | null;
  canParticipate: boolean;
};

type Filters = { q: string; firstName: string; club: string; sex: '' | 'F' | 'H'; category: string; status: '' | 'valid' | 'invalid' };

const EMPTY: Filters = { q: '', firstName: '', club: '', sex: '', category: '', status: '' };
const PAGE = 25;

export function LicenseeSearch({
  competitionId,
  onPick,
  initial,
}: {
  competitionId?: number;
  onPick?: (hit: LicenseeHit) => void;
  initial?: Partial<Filters>;
}) {
  const [filters, setFilters] = useState<Filters>({ ...EMPTY, ...initial });
  const [results, setResults] = useState<LicenseeHit[]>([]);
  const [total, setTotal] = useState<number>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState<string>();
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setFilters((f) => ({ ...f, [key]: value }));
  const active = Object.values(filters).some((v) => v !== '');

  const load = async (offset: number) => {
    const params = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== ''));
    params.set('limit', String(PAGE));
    params.set('offset', String(offset));
    if (competitionId !== undefined) params.set('competition', String(competitionId));
    setLoading(true);
    setError(undefined);
    try {
      const res = await api<{ total: number; results: LicenseeHit[] }>(`/api/admin/licensees/search?${params}`);
      setResults((current) => (offset === 0 ? res.results : [...current, ...res.results]));
      setTotal(res.total);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!active) {
      setResults([]);
      setTotal(undefined);
      return;
    }
    const timer = setTimeout(() => void load(0), 250);
    return () => clearTimeout(timer);
  }, [filters]);

  const copy = async (licence: string) => {
    try {
      await navigator.clipboard.writeText(licence);
      setCopied(licence);
      setTimeout(() => setCopied((c) => (c === licence ? undefined : c)), 1500);
    } catch {
      setCopied(undefined);
    }
  };

  return (
    <div className="licensee-search">
      <div className="search-filters">
        <label className="field">
          <span>Nom ou n° de licence</span>
          <input type="search" autoFocus value={filters.q} onChange={(e) => set('q', e.target.value)} placeholder="ex : Durand, 0042…" />
        </label>
        <label className="field">
          <span>Prénom</span>
          <input type="search" value={filters.firstName} onChange={(e) => set('firstName', e.target.value)} />
        </label>
        <label className="field">
          <span>Club</span>
          <input type="search" value={filters.club} onChange={(e) => set('club', e.target.value)} placeholder="ex : Riom" />
        </label>
        <label className="field">
          <span>Sexe</span>
          <select value={filters.sex} onChange={(e) => set('sex', e.target.value as Filters['sex'])}>
            <option value="">Tous</option>
            <option value="F">Femme</option>
            <option value="H">Homme</option>
          </select>
        </label>
        <label className="field">
          <span>Catégorie</span>
          <select value={filters.category} onChange={(e) => set('category', e.target.value)}>
            <option value="">Toutes</option>
            {AGE_CODES.map((code) => (
              <option key={code} value={code}>
                {findAgeCategory(code)?.label ?? code}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Licence</span>
          <select value={filters.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
            <option value="">Toutes</option>
            <option value="valid">Valides pour concourir</option>
            <option value="invalid">Non valides</option>
          </select>
        </label>
      </div>
      <div className="search-meta">
        {!active && <span className="hint">Saisissez un nom, un début de licence ou choisissez un filtre.</span>}
        {active && total !== undefined && (
          <span className="hint">
            {total === 0 ? 'Aucun licencié trouvé.' : `${total.toLocaleString('fr-FR')} licencié${total > 1 ? 's' : ''}`}
            {loading && ' · recherche…'}
          </span>
        )}
        {active && (
          <button type="button" className="link-button neutral" onClick={() => setFilters(EMPTY)}>
            Effacer les filtres
          </button>
        )}
      </div>
      {error && <div className="alert error">{error}</div>}
      {results.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Licence</th>
                <th>Nom</th>
                <th>Club</th>
                <th>Naissance</th>
                <th>Catégorie</th>
                <th>Statut</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.licence}>
                  <td>
                    <code>{r.licence}</code>
                  </td>
                  <td>
                    <strong>{r.lastName.toUpperCase()}</strong> {r.firstName} <span className="hint">{r.sex === 'F' ? 'F' : 'H'}</span>
                  </td>
                  <td>{r.club}</td>
                  <td>{r.birthYear ?? '—'}</td>
                  <td>{r.ageCategory ? (findAgeCategory(r.ageCategory)?.label ?? r.ageCategory) : '—'}</td>
                  <td>{r.canParticipate ? <span className="pill ok">Valide</span> : <span className="pill warn">Non valide</span>}</td>
                  <td className="row-actions">
                    {onPick ? (
                      <button type="button" className="small" onClick={() => onPick(r)}>
                        Choisir
                      </button>
                    ) : (
                      <button type="button" className="secondary small" onClick={() => copy(r.licence)}>
                        {copied === r.licence ? 'Copiée' : 'Copier'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total !== undefined && results.length < total && (
        <button type="button" className="secondary" disabled={loading} onClick={() => load(results.length)}>
          Afficher plus ({(total - results.length).toLocaleString('fr-FR')} restants)
        </button>
      )}
    </div>
  );
}
