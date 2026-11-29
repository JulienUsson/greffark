import { useState, type FormEvent } from 'react';
import { api, type AdminDepart, type Overview } from '../api';

const toEuros = (cents: number | null) => (cents === null ? '' : String(cents / 100).replace('.', ','));
const toCents = (euros: string) => (euros.trim() === '' ? null : Math.round(Number(euros.replace(',', '.')) * 100));

export function SettingsForm({ data, onChange }: { data: Overview; onChange: () => void }) {
  const s = data.settings;
  const [form, setForm] = useState({
    name: s.name,
    location: s.location,
    dates: s.dates,
    info: s.info,
    registrationOpen: s.registrationOpen,
    priceYouth: toEuros(s.priceYouth),
    priceAdult: toEuros(s.priceAdult),
    priceBeginner: toEuros(s.priceBeginner),
  });
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string }>();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: {
          ...form,
          priceYouth: toCents(form.priceYouth),
          priceAdult: toCents(form.priceAdult),
          priceBeginner: toCents(form.priceBeginner),
        },
      });
      setMessage({ kind: 'success', text: 'Paramètres enregistrés.' });
      onChange();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    }
  };

  return (
    <>
      <form className="card" onSubmit={save}>
        <h2>Concours</h2>
        {message && <div className={`alert ${message.kind}`}>{message.text}</div>}
        <label className="choice" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={form.registrationOpen} onChange={(e) => set('registrationOpen', e.target.checked)} />
          <strong>Inscriptions ouvertes</strong>
        </label>
        <label className="field">
          <span>Nom du concours</span>
          <input type="text" value={form.name} onChange={(e) => set('name', e.target.value)} />
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Dates</span>
            <input type="text" value={form.dates} onChange={(e) => set('dates', e.target.value)} placeholder="ex : 17 et 18 janvier 2027" />
          </label>
          <label className="field">
            <span>Lieu</span>
            <input type="text" value={form.location} onChange={(e) => set('location', e.target.value)} />
          </label>
        </div>
        <label className="field">
          <span>Informations affichées sur la page d'inscription</span>
          <textarea rows={5} value={form.info} onChange={(e) => set('info', e.target.value)} placeholder="Horaires des départs, greffe, buvette…" />
        </label>
        <h3>Tarifs par départ (€)</h3>
        <div className="grid-2">
          <label className="field">
            <span>Jeunes (U11 à U21)</span>
            <input type="text" inputMode="decimal" value={form.priceYouth} onChange={(e) => set('priceYouth', e.target.value)} />
          </label>
          <label className="field">
            <span>Adultes</span>
            <input type="text" inputMode="decimal" value={form.priceAdult} onChange={(e) => set('priceAdult', e.target.value)} />
          </label>
          <label className="field">
            <span>Débutants et découverte</span>
            <input type="text" inputMode="decimal" value={form.priceBeginner} onChange={(e) => set('priceBeginner', e.target.value)} />
            <span className="hint">Laisser vide : « tarif à préciser ».</span>
          </label>
        </div>
        <button type="submit">Enregistrer</button>
      </form>
      <Departs departs={data.departs} onChange={onChange} />
    </>
  );
}

function Departs({ departs, onChange }: { departs: AdminDepart[]; onChange: () => void }) {
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();
  const run = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    setInfo(undefined);
    try {
      await fn();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="card">
      <h2>Départs</h2>
      <p className="hint">Le numéro d'ordre doit correspondre au numéro de départ (session) dans Ianseo.</p>
      {error && <div className="alert error">{error}</div>}
      {info && <div className="alert success">{info}</div>}
      {departs.map((d) => (
        <DepartRow
          key={d.id}
          depart={d}
          onSave={(body) =>
            run(async () => {
              const res = await api<{ promoted: number }>(`/api/admin/departs/${d.id}`, { method: 'PUT', body });
              if (res.promoted > 0) setInfo(`${res.promoted} archer(s) de la liste d'attente inscrit(s) et prévenu(s).`);
            })
          }
          onDelete={() => confirm(`Supprimer ${d.label} ?`) && run(() => api(`/api/admin/departs/${d.id}`, { method: 'DELETE' }))}
        />
      ))}
      <button
        className="secondary"
        onClick={() =>
          run(() =>
            api('/api/admin/departs', {
              method: 'POST',
              body: { label: `Départ ${departs.length + 1}`, buttes: 15, position: departs.length + 1 },
            }),
          )
        }
      >
        Ajouter un départ
      </button>
    </div>
  );
}

function DepartRow({
  depart,
  onSave,
  onDelete,
}: {
  depart: AdminDepart;
  onSave: (body: { label: string; buttes: number; position: number }) => void;
  onDelete: () => void;
}) {
  const [label, setLabel] = useState(depart.label);
  const [buttes, setButtes] = useState(String(depart.buttes));
  const [position, setPosition] = useState(String(depart.position));
  const dirty = label !== depart.label || buttes !== String(depart.buttes) || position !== String(depart.position);
  return (
    <div className="depart-row">
      <label className="field">
        <span>N°</span>
        <input type="number" min={1} value={position} onChange={(e) => setPosition(e.target.value)} />
      </label>
      <label className="field">
        <span>Libellé</span>
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} />
      </label>
      <label className="field">
        <span>Cibles</span>
        <input type="number" min={1} value={buttes} onChange={(e) => setButtes(e.target.value)} />
      </label>
      <div className="actions depart-actions">
        <button className="small" disabled={!dirty} onClick={() => onSave({ label, buttes: Number(buttes), position: Number(position) })}>
          Enregistrer
        </button>
        <button className="danger small" onClick={onDelete}>
          Supprimer
        </button>
      </div>
    </div>
  );
}
