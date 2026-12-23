import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { AGE_CATEGORIES, normalizeLicence, trispotAllowed, WEAPONS, type Sex, type Weapon } from '../../shared/categories';
import { importRows, type ImportedRow } from '../../shared/import';
import { api, type AdminDepart, type LicenceLookup } from '../api';

type Row = Omit<ImportedRow, 'warnings'> & { key: number; warnings: string[]; result?: { kind: 'success' | 'error'; text: string } };

type BatchResult = { status: 'created' | 'updated'; entries: { label: string; status: string }[] } | { status: 'error'; message: string };

let nextKey = 1;

const blank = (): Row => ({
  key: nextKey++,
  licence: '',
  lastName: '',
  firstName: '',
  sex: '',
  club: '',
  weapon: '',
  ageCategory: '',
  trispot: false,
  departIds: [],
  email: '',
  phone: '',
  warnings: [],
});

const filled = (r: Row) => [r.licence, r.lastName, r.firstName, r.club].some((v) => v.trim() !== '');

export function BatchEntry({ competitionId, departs, onDone }: { competitionId: number; departs: AdminDepart[]; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => [blank(), blank(), blank()]);
  const [paste, setPaste] = useState<string>();
  const [force, setForce] = useState(false);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error' | 'warn'; text: string }>();
  const table = useRef<HTMLTableElement>(null);

  const update = (key: number, patch: Partial<Row>) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch, result: undefined } : r)));

  const complete = async (list: Row[]) => {
    const licences = [...new Set(list.map((r) => normalizeLicence(r.licence)).filter((l) => l.length >= 4))];
    if (licences.length === 0) return;
    let found: Record<string, LicenceLookup>;
    try {
      found = await api<Record<string, LicenceLookup>>('/api/admin/licence-lookup', { method: 'POST', body: { licences, competition: competitionId } });
    } catch {
      return;
    }
    setRows((current) =>
      current.map((r) => {
        const f = found[normalizeLicence(r.licence)];
        if (!f || !list.some((x) => x.key === r.key)) return r;
        const category = r.ageCategory || f.ageCategory || '';
        return {
          ...r,
          lastName: r.lastName || f.lastName,
          firstName: r.firstName || f.firstName,
          sex: r.sex || f.sex,
          club: r.club || f.club,
          ageCategory: !r.weapon || AGE_CATEGORIES.find((c) => c.code === category)?.weapons.includes(r.weapon) ? category : r.ageCategory,
          warnings: f.canParticipate ? r.warnings : [...r.warnings.filter((w) => !w.startsWith('licence')), 'licence non valide pour concourir selon la FFTA'],
        };
      }),
    );
  };

  const load = (text: string) => {
    const { rows: imported, header } = importRows(text, departs);
    if (imported.length === 0) return setMessage({ kind: 'error', text: 'Aucune ligne reconnue.' });
    const next = imported.map((r) => ({ ...r, key: nextKey++ }));
    setRows((list) => [...list.filter(filled), ...next]);
    setPaste(undefined);
    setMessage({
      kind: 'success',
      text: `${next.length} ligne(s) ajoutée(s)${header ? ', colonnes reconnues depuis l’en-tête' : ' dans l’ordre licence, nom, prénom, sexe, club, arme, catégorie, départs, email, téléphone'}. Vérifiez puis enregistrez.`,
    });
    void complete(next);
  };

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const buffer = await file.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('\uFFFD')) text = new TextDecoder('windows-1252').decode(buffer);
    load(text);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTableElement>) => {
    if (e.key !== 'Enter' || !(e.target instanceof HTMLInputElement) || e.target.type === 'checkbox') return;
    e.preventDefault();
    const cell = e.target.closest('td');
    const tr = e.target.closest('tr');
    if (!cell || !tr) return;
    const column = Array.from(tr.children).indexOf(cell);
    const focusNext = () => {
      const next = tr.nextElementSibling?.children[column]?.querySelector<HTMLElement>('input, select');
      next?.focus();
    };
    if (tr.nextElementSibling) focusNext();
    else {
      setRows((list) => [...list, blank()]);
      requestAnimationFrame(() =>
        table.current
          ?.querySelector<HTMLElement>(`tbody tr:last-child td:nth-child(${column + 1}) input, tbody tr:last-child td:nth-child(${column + 1}) select`)
          ?.focus(),
      );
    }
  };

  const save = async () => {
    const todo = rows.filter((r) => filled(r) && r.result?.kind !== 'success');
    if (todo.length === 0) return setMessage({ kind: 'error', text: 'Aucune ligne à enregistrer.' });
    setBusy(true);
    setMessage(undefined);
    try {
      const { results } = await api<{ results: BatchResult[] }>(`/api/admin/competitions/${competitionId}/registrations/batch`, {
        method: 'POST',
        body: {
          rows: todo.map((r) => ({
            licence: r.licence,
            lastName: r.lastName,
            firstName: r.firstName,
            sex: r.sex,
            club: r.club,
            weapon: r.weapon,
            ageCategory: r.ageCategory,
            trispot: r.trispot && !!r.weapon && !!r.ageCategory && trispotAllowed(r.weapon, r.ageCategory),
            departIds: r.departIds,
            email: r.email,
            phone: r.phone,
            force,
            sendEmail: sendEmail && r.email !== '',
          })),
        },
      });
      const byKey = new Map(todo.map((r, i) => [r.key, results[i]!]));
      setRows((list) =>
        list.map((r) => {
          const res = byKey.get(r.key);
          if (!res) return r;
          if (res.status === 'error') return { ...r, result: { kind: 'error', text: res.message } };
          const waiting = res.entries.filter((e) => e.status === 'waiting').length;
          return {
            ...r,
            result: {
              kind: 'success',
              text: `${res.status === 'created' ? 'Inscrit' : 'Départ(s) ajouté(s)'}${waiting ? ` · ${waiting} en liste d'attente` : ''}`,
            },
          };
        }),
      );
      const errors = results.filter((r) => r.status === 'error').length;
      const ok = results.length - errors;
      setMessage(
        errors === 0
          ? { kind: 'success', text: `${ok} ligne(s) enregistrée(s).` }
          : {
              kind: 'warn',
              text: `${ok} ligne(s) enregistrée(s), ${errors} en erreur : corrigez-les puis enregistrez à nouveau (les lignes déjà enregistrées ne sont pas renvoyées).`,
            },
      );
      if (ok > 0) onDone();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const pending = rows.filter((r) => filled(r) && r.result?.kind !== 'success').length;

  return (
    <div className="card batch">
      <div className="summary">
        <h2>Saisie en série</h2>
        <div className="actions">
          <button type="button" className="secondary small" onClick={() => setPaste((p) => (p === undefined ? '' : undefined))}>
            Coller depuis un tableur
          </button>
          <label className="button secondary small">
            Importer un CSV
            <input type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={importFile} />
          </label>
        </div>
      </div>
      <p className="hint">
        Une ligne par archer ; Entrée passe à la ligne suivante. Avec la base FFTA, la licence suffit : nom, prénom, sexe, club et catégorie se complètent en
        quittant la case. Les licences déjà inscrites reçoivent seulement les départs cochés.
      </p>
      {paste !== undefined && (
        <div className="field">
          <textarea
            rows={6}
            autoFocus
            value={paste}
            placeholder={
              'Collez ici des lignes copiées depuis Excel, LibreOffice ou Google Sheets (réponses du Google Form par exemple).\nAvec une ligne d’en-tête, les colonnes sont reconnues par leur nom.'
            }
            onChange={(e) => setPaste(e.target.value)}
          />
          <div className="actions">
            <button type="button" onClick={() => load(paste)} disabled={!paste.trim()}>
              Ajouter ces lignes
            </button>
          </div>
        </div>
      )}
      {message && <div className={`alert ${message.kind}`}>{message.text}</div>}
      <div className="table-wrap">
        <table className="grid" ref={table} onKeyDown={onKeyDown}>
          <thead>
            <tr>
              <th>Licence</th>
              <th>Nom</th>
              <th>Prénom</th>
              <th>Sexe</th>
              <th>Club</th>
              <th>Arme</th>
              <th>Catégorie</th>
              <th title="Trispot">Tri.</th>
              {departs.map((d) => (
                <th key={d.id} title={d.label}>
                  {d.label}
                </th>
              ))}
              <th>Email</th>
              <th>Téléphone</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const categories = AGE_CATEGORIES.filter((c) => !r.weapon || c.weapons.includes(r.weapon));
              const canTrispot = r.weapon !== '' && r.ageCategory !== '' && trispotAllowed(r.weapon, r.ageCategory);
              const input = (
                field: 'licence' | 'lastName' | 'firstName' | 'club' | 'email' | 'phone',
                extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {},
              ) => <input type="text" value={r[field]} onChange={(e) => update(r.key, { [field]: e.target.value })} aria-label={field} {...extra} />;
              return (
                <tr key={r.key} className={r.result?.kind === 'success' ? 'done' : r.result?.kind === 'error' ? 'failed' : undefined}>
                  <td>{input('licence', { onBlur: () => complete([r]), style: { width: 90 } })}</td>
                  <td>{input('lastName')}</td>
                  <td>{input('firstName')}</td>
                  <td>
                    <select value={r.sex} onChange={(e) => update(r.key, { sex: e.target.value as Sex | '' })} aria-label="sexe">
                      <option value="" />
                      <option value="F">F</option>
                      <option value="H">H</option>
                    </select>
                  </td>
                  <td>{input('club')}</td>
                  <td>
                    <select
                      value={r.weapon}
                      onChange={(e) => {
                        const weapon = e.target.value as Weapon | '';
                        update(r.key, {
                          weapon,
                          ageCategory: !weapon || AGE_CATEGORIES.find((c) => c.code === r.ageCategory)?.weapons.includes(weapon) ? r.ageCategory : '',
                        });
                      }}
                      aria-label="arme"
                    >
                      <option value="" />
                      {WEAPONS.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select value={r.ageCategory} onChange={(e) => update(r.key, { ageCategory: e.target.value })} aria-label="catégorie">
                      <option value="" />
                      {categories.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="center">
                    <input
                      type="checkbox"
                      disabled={!canTrispot}
                      checked={canTrispot && r.trispot}
                      onChange={(e) => update(r.key, { trispot: e.target.checked })}
                      aria-label="trispot"
                    />
                  </td>
                  {departs.map((d) => (
                    <td key={d.id} className="center">
                      <input
                        type="checkbox"
                        checked={r.departIds.includes(d.id)}
                        onChange={(e) => update(r.key, { departIds: e.target.checked ? [...r.departIds, d.id] : r.departIds.filter((x) => x !== d.id) })}
                        aria-label={d.label}
                      />
                    </td>
                  ))}
                  <td>{input('email', { type: 'email' })}</td>
                  <td>{input('phone', { type: 'tel', style: { width: 110 } })}</td>
                  <td className="row-status">
                    {r.result ? (
                      <span className={`pill ${r.result.kind === 'success' ? 'ok' : 'warn'}`}>{r.result.text}</span>
                    ) : (
                      r.warnings.map((w) => (
                        <span key={w} className="pill warn">
                          {w}
                        </span>
                      ))
                    )}
                    <button
                      type="button"
                      className="link"
                      title="Retirer la ligne"
                      onClick={() => setRows((list) => (list.length > 1 ? list.filter((x) => x.key !== r.key) : [blank()]))}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="actions" style={{ marginTop: 12 }}>
        <button type="button" className="secondary" onClick={() => setRows((list) => [...list, blank()])}>
          + Ligne
        </button>
        <label className="choice">
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
          Inscrire même si le départ est complet pour le blason
        </label>
        <label className="choice">
          <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
          Envoyer la confirmation aux archers qui ont un email
        </label>
        <button type="button" onClick={save} disabled={busy || pending === 0}>
          {busy ? 'Enregistrement…' : `Enregistrer ${pending} ligne${pending > 1 ? 's' : ''}`}
        </button>
      </div>
    </div>
  );
}
