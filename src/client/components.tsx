import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FACE_LABELS, type Face } from '../shared/categories';
import type { EntryStatus } from './api';

export function Target({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className="target">
      <circle cx="16" cy="16" r="15.5" fill="#fff" />
      <circle cx="16" cy="16" r="12.5" fill="#1b1b1b" />
      <circle cx="16" cy="16" r="9.5" fill="#1f6fd1" />
      <circle cx="16" cy="16" r="6.5" fill="#d62e2e" />
      <circle cx="16" cy="16" r="3.5" fill="#f5c518" />
      <circle cx="16" cy="16" r="0.9" fill="#1b1b1b" />
    </svg>
  );
}

export function Brand({ to = '/', children }: { to?: string; children?: React.ReactNode }) {
  return (
    <header className="brand-bar no-print">
      <div className="brand-inner">
        <Link to={to} className="brand">
          <Target size={36} />
          <span>
            <strong>Greffark</strong>
            <small>Inscriptions aux concours de tir à l'arc</small>
          </span>
        </Link>
        {children && <div className="brand-actions">{children}</div>}
      </div>
    </header>
  );
}

export function Gauge({ value, max, label }: { value: number; max: number; label?: string }) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const level = ratio >= 0.95 ? 'full' : ratio >= 0.75 ? 'high' : 'low';
  return (
    <span className={`gauge ${level}`} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} aria-label={label}>
      <span style={{ width: `${ratio * 100}%` }} />
    </span>
  );
}

const RING_COLORS = ['gold', 'red', 'blue', 'black'] as const;

export function DepartFills({ departs }: { departs: { label: string; confirmed: number; capacity: number }[] }) {
  return (
    <div className="depart-fills">
      {departs.map((d, i) => {
        const left = Math.max(0, d.capacity - d.confirmed);
        return (
          <div key={`${d.label}-${i}`} className="depart-fill">
            <span className={`ring ${RING_COLORS[i % RING_COLORS.length]}`} />
            <div>
              <strong>{d.label}</strong>
              <div className="fill-line">
                <Gauge value={d.confirmed} max={d.capacity} label={d.label} />
                <span className="count">
                  {d.confirmed}/{d.capacity}
                </span>
              </div>
              <small>{left === 0 ? "Complet : liste d'attente" : `${left} place${left > 1 ? 's' : ''}`}</small>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function FaceBadge({ face }: { face: Face }) {
  return <span className="face-badge">{FACE_LABELS[face]}</span>;
}

export function StatusPill({ status, archerView = false }: { status: EntryStatus; archerView?: boolean }) {
  if (status === 'confirmed') return <span className="pill ok">Inscrit</span>;
  if (status === 'offered') return <span className="pill offer">Place proposée</span>;
  if (status === 'pending') return <span className="pill pending">{archerView ? 'En attente de validation' : 'À valider'}</span>;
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
