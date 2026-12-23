import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FACE_LABELS, type Face } from '../shared/categories';
import type { EntryStatus } from './api';

export function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="brand">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="15" fill="#f4f4f4" stroke="#222" />
        <circle cx="16" cy="16" r="12" fill="#222" />
        <circle cx="16" cy="16" r="9.5" fill="#1f6fd1" />
        <circle cx="16" cy="16" r="7" fill="#d62e2e" />
        <circle cx="16" cy="16" r="4.5" fill="#f5c518" />
      </svg>
      Greffark
    </Link>
  );
}

export function FaceBadge({ face }: { face: Face }) {
  return <span className="face-badge">{FACE_LABELS[face]}</span>;
}

export function StatusPill({ status }: { status: EntryStatus }) {
  if (status === 'confirmed') return <span className="pill ok">Inscrit</span>;
  if (status === 'waiting') return <span className="pill warn">Liste d'attente</span>;
  return <span className="pill muted">Annulé</span>;
}

export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    load()
      .then((d) => alive && (setData(d), setError(undefined)))
      .catch((e: Error) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [...deps, version]);
  return { data, error, reload: () => setVersion((v) => v + 1), setData };
}
