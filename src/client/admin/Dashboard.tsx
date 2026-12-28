import { Link } from 'react-router-dom';
import { FinanceSummary } from '../greffe/FinanceSummary';
import { FACES } from '../../shared/buttes';
import { FACE_LABELS } from '../../shared/categories';
import { ARCHERS_PER_BUTTE } from '../../shared/mandat';
import type { Overview } from '../api';
import { Gauge } from '../components';

export function Dashboard({ data }: { data: Overview }) {
  const archers = new Set(data.entries.map((e) => e.archer.id)).size;
  return (
    <>
      <p>
        <span className="big">{archers}</span> archer{archers > 1 ? 's' : ''} inscrit{archers > 1 ? 's' : ''} sur l'ensemble des départs.
      </p>
      <div className="stats">
        {data.departs.map((d) => (
          <div key={d.id} className="card">
            <h3>{d.label}</h3>
            <div>
              <span className="big">{d.confirmed}</span> inscrits
              {d.waiting > 0 && (
                <>
                  {' '}
                  · <span className="pill warn">{d.waiting} en attente</span>
                </>
              )}
            </div>
            <div className="fill-line" style={{ margin: '6px 0 2px' }}>
              <Gauge value={d.confirmed} max={d.buttes * ARCHERS_PER_BUTTE} label={d.label} />
              <span className="count">
                {d.confirmed}/{d.buttes * ARCHERS_PER_BUTTE}
              </span>
            </div>
            <div className="hint">
              {d.buttesUsed} / {d.buttes} cibles utilisées
            </div>
            <div className="remaining">
              <strong>Places restantes</strong>
              <span />
              {FACES.map((f) => (
                <Row key={f} label={FACE_LABELS[f]} value={d.remaining[f]} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="hint">Les places restantes ne s'additionnent pas : une place en 40 cm et une place en trispot peuvent être la même moitié de cible.</p>
      <div className="card">
        <h2>Bilan financier</h2>
        <FinanceSummary finance={data.finance} departs={data.departs} />
        <div className="actions">
          <Link className="button" to={`/admin/${data.settings.id}/greffe`}>
            Ouvrir le greffe
          </Link>
          <a className="button secondary" href={`/api/admin/competitions/${data.settings.id}/export/tresorier`}>
            Récapitulatif pour le trésorier (CSV)
          </a>
        </div>
      </div>
    </>
  );
}

function Row({ label, value }: { label: string; value: number }) {
  return (
    <>
      <span>{label}</span>
      <span className={value === 0 ? 'pill muted' : 'pill ok'}>{value}</span>
    </>
  );
}
