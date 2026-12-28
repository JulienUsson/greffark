import { paymentLabel, type Finance, type FinanceTotals } from '../../shared/greffe';
import { formatPrice } from '../api';

export function FinanceSummary({ finance, departs }: { finance: Finance; departs: { id: number; label: string }[] }) {
  const methods = Object.keys(finance.byMethod);
  const row = (label: string, t: FinanceTotals) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>
        {t.present}/{t.entries}
      </td>
      <td>{formatPrice(t.expected)}</td>
      <td>{formatPrice(t.collected)}</td>
      {methods.map((m) => (
        <td key={m}>{t.byMethod[m] ? `${formatPrice(t.byMethod[m].amount)} (${t.byMethod[m].count})` : '—'}</td>
      ))}
      <td>{formatPrice(t.remaining)}</td>
    </tr>
  );
  return (
    <div className="finance">
      <div className="finance-totals">
        <div>
          <span className="big">{formatPrice(finance.collected)}</span>
          <span>encaissés</span>
        </div>
        <div>
          <span className="big">{formatPrice(finance.expected)}</span>
          <span>attendus (inscrits)</span>
        </div>
        <div>
          <span className="big">{formatPrice(finance.remaining)}</span>
          <span>à encaisser (présents non payés)</span>
        </div>
        <div>
          <span className="big">{finance.absent}</span>
          <span>absent{finance.absent > 1 ? 's' : ''}</span>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Départ</th>
              <th>Présents</th>
              <th>Attendu</th>
              <th>Encaissé</th>
              {methods.map((m) => (
                <th key={m}>{paymentLabel(m)}</th>
              ))}
              <th>Reste</th>
            </tr>
          </thead>
          <tbody>
            {finance.departs.map((d) => row(departs.find((x) => x.id === d.departId)?.label ?? '', d))}
            {row('Total', finance)}
          </tbody>
        </table>
      </div>
      {finance.unpriced > 0 && <p className="hint">{finance.unpriced} inscription(s) sans tarif défini (catégorie sans prix) ne sont pas comptées dans l'attendu.</p>}
    </div>
  );
}
