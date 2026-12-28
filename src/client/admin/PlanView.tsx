import { useState } from 'react';
import { planWarnings } from '../../shared/buttes';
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

type Edit = { selected?: string; busy: boolean; onPick: (butte: number, letter: string, entryId?: string) => void; onPickUnplaced: (entryId: string) => void };

export function PlanView({ departs, archived = false }: { departs: AdminDepart[]; archived?: boolean }) {
  const [departId, setDepartId] = useState(departs[0]?.id);
  const plan = useAsync(() => (departId ? api<Plan>(`/api/admin/plan/${departId}`) : Promise.resolve(undefined)), [departId]);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const call = async (path: string, init: { method: string; body?: unknown }) => {
    setBusy(true);
    setError(undefined);
    try {
      plan.setData(await api<Plan>(path, init));
      setSelected(undefined);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const edit: Edit = {
    selected,
    busy,
    onPick: (butte, letter, entryId) => {
      if (!selected) {
        if (entryId) setSelected(entryId);
        return;
      }
      if (selected === entryId) {
        setSelected(undefined);
        return;
      }
      void call(`/api/admin/plan/${departId}/move`, { method: 'POST', body: { entryId: selected, butte, letter } });
    },
    onPickUnplaced: (entryId) => setSelected(selected === entryId ? undefined : entryId),
  };

  const reset = () => {
    if (!confirm('Revenir au placement automatique ? Toutes les modifications faites à la main sur ce départ seront perdues.')) return;
    void call(`/api/admin/plan/${departId}/manual`, { method: 'DELETE' });
  };

  return (
    <>
      <div className="toolbar no-print">
        <select
          value={departId}
          onChange={(e) => {
            setDepartId(Number(e.target.value));
            setSelected(undefined);
            setError(undefined);
          }}
        >
          {departs.map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
        {!archived && (
          <button
            className={editing ? '' : 'secondary'}
            onClick={() => {
              setEditing(!editing);
              setSelected(undefined);
              setError(undefined);
            }}
          >
            {editing ? 'Terminer les modifications' : 'Modifier le placement'}
          </button>
        )}
        {!archived && plan.data?.manual && (
          <button className="secondary" disabled={busy} onClick={reset}>
            Revenir au placement automatique
          </button>
        )}
        <button className="secondary" onClick={() => window.print()}>
          Imprimer
        </button>
      </div>
      {plan.error && <div className="alert error">{plan.error.message}</div>}
      {editing && (
        <div className="alert info no-print">
          Cliquez sur un archer, puis sur une place libre pour l'y déplacer, ou sur un autre archer pour les échanger. Les blasons incompatibles sont refusés.
        </div>
      )}
      {plan.data?.manual && !editing && (
        <p className="hint no-print">
          Placement modifié à la main : les nouveaux inscrits sont ajoutés dans les places libres compatibles, sans déplacer les autres archers.
        </p>
      )}
      {error && <div className="alert error no-print">{error}</div>}
      {plan.data && <PlanGrid plan={plan.data} edit={editing ? edit : undefined} />}
    </>
  );
}

export function PlanGrid({ plan, publicView = false, edit }: { plan: Plan; publicView?: boolean; edit?: Edit }) {
  const warnings = !publicView && plan.manual ? planWarnings(plan.buttes, plan.depart.buttes) : [];
  const warned = new Set(warnings.flatMap((w) => w.buttes));
  const buttes = edit
    ? Array.from({ length: plan.depart.buttes }, (_, i) => plan.buttes.find((b) => b.butte === i + 1) ?? { butte: i + 1, kind: '', positions: [] })
    : plan.buttes;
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
      {!publicView && plan.unplaced.length > 0 && (
        <div className="alert warn unplaced">
          <strong>
            {plan.unplaced.length} archer{plan.unplaced.length > 1 ? 's' : ''} à placer
          </strong>{' '}
          (aucune place libre compatible avec leur blason) :
          <div className="unplaced-list">
            {plan.unplaced.map((p) =>
              edit ? (
                <button
                  key={p.entryId}
                  type="button"
                  className={`chip ${edit.selected === p.entryId ? 'selected' : ''}`}
                  disabled={edit.busy}
                  onClick={() => edit.onPickUnplaced(p.entryId)}
                >
                  {p.name} · {p.club} · {p.weapon} {p.category}
                </button>
              ) : (
                <span key={p.entryId} className="chip">
                  {p.name} · {p.club}
                </span>
              ),
            )}
          </div>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="alert warn plan-warnings no-print">
          <strong>
            {warnings.length} règle{warnings.length > 1 ? 's' : ''} de placement non respectée{warnings.length > 1 ? 's' : ''}
          </strong>
          <ul>
            {warnings.map((w) => (
              <li key={w.message}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {!publicView && !plan.manual && plan.monoClub > 0 && (
        <div className="alert warn">
          {plan.monoClub} cible(s) n'ont que des archers d'un même club, ou un archer seul (en rouge) : il n'y a pas assez d'archers d'autres clubs avec
          ce blason pour les mélanger. Modifiez le placement à la main si besoin.
        </div>
      )}
      {plan.buttes.length === 0 && plan.unplaced.length === 0 && <p>Aucun inscrit confirmé sur ce départ.</p>}
      <div className="plan">
        {buttes.map((b) => {
          const monoClub = !publicView && b.positions.length > 0 && new Set(b.positions.map((p) => normalizeClub(p.club))).size === 1;
          const at = (letter: string) => b.positions.find((p) => p.letter === letter);
          const slot = (letter: string) => {
            const p = at(letter);
            const content = (
              <>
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
              </>
            );
            const classes = `slot ${p && monoClub ? 'conflict' : ''}`;
            if (!edit) {
              return (
                <div key={letter} className={classes}>
                  {content}
                </div>
              );
            }
            const isSelected = Boolean(p && edit.selected === p.entryId);
            const target = Boolean(edit.selected && !isSelected);
            return (
              <button
                key={letter}
                type="button"
                className={`${classes} editable ${isSelected ? 'selected' : ''} ${target ? 'target' : ''}`}
                disabled={edit.busy || (!edit.selected && !p)}
                onClick={() => edit.onPick(b.butte, letter, p?.entryId)}
              >
                {content}
              </button>
            );
          };
          return (
            <section key={b.butte} className={`butte kind-${b.kind || 'empty'} ${warned.has(b.butte) ? 'warned' : ''}`}>
              <header>
                <span>
                  {warned.has(b.butte) && (
                    <span className="warn-mark" title={warnings.filter((w) => w.buttes.includes(b.butte)).map((w) => w.message).join('\n')}>
                      ⚠{' '}
                    </span>
                  )}
                  Cible {b.butte}
                </span>
                <span>{KIND_LABELS[b.kind] ?? 'vide'}</span>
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
