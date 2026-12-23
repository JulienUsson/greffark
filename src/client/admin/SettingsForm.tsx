import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AGE_CATEGORIES } from '../../shared/categories';
import { allowedCategories, PAYMENT_METHODS, splitList, youthRange } from '../../shared/mandat';
import { api, type AdminDepart, type Asset, type Overview, type Schedule } from '../api';

const toEuros = (cents: number | null) => (cents === null ? '' : String(cents / 100).replace('.', ','));
const toCents = (euros: string) => (euros.trim() === '' ? null : Math.round(Number(euros.replace(',', '.')) * 100));

export function SettingsForm({ data, onChange }: { data: Overview; onChange: () => void }) {
  const s = data.settings;
  const [form, setForm] = useState({
    name: s.name,
    organizer: s.organizer,
    location: s.location,
    coordinates: s.coordinates,
    dates: s.dates,
    referees: s.referees,
    highlight: s.highlight,
    info: s.info,
    rewards: s.rewards,
    closing: s.closing,
    shootingStart: s.shootingStart,
    registrationOpen: s.registrationOpen,
    registrationDeadline: s.registrationDeadline ?? '',
    priceYouth: toEuros(s.priceYouth),
    priceAdult: toEuros(s.priceAdult),
    priceBeginner: toEuros(s.priceBeginner),
    payments: splitList(s.payments),
    excluded: splitList(s.excludedCategories),
    teams: s.teams,
    slug: s.slug,
  });
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string }>();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const toggle = (key: 'payments' | 'excluded', code: string, on: boolean) =>
    setForm((f) => ({ ...f, [key]: on ? [...f[key], code] : f[key].filter((c) => c !== code) }));
  const youth = youthRange(allowedCategories(form.excluded.join(',')));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const { payments, excluded, ...rest } = form;
      await api(`/api/admin/competitions/${s.id}`, {
        method: 'PUT',
        body: {
          ...rest,
          registrationDeadline: form.registrationDeadline || null,
          priceYouth: toCents(form.priceYouth),
          priceAdult: toCents(form.priceAdult),
          priceBeginner: toCents(form.priceBeginner),
          payments: payments.join(','),
          excludedCategories: excluded.join(','),
        },
      });
      setMessage({ kind: 'success', text: 'Paramètres enregistrés.' });
      onChange();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    }
  };

  const text = (key: 'name' | 'organizer' | 'location' | 'coordinates' | 'dates' | 'referees' | 'shootingStart' | 'closing', label: string, placeholder = '') => (
    <label className="field">
      <span>{label}</span>
      <input type="text" value={form[key]} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} />
    </label>
  );
  const area = (key: 'highlight' | 'info' | 'rewards' | 'teams', label: string, hint: string, rows = 5) => (
    <label className="field">
      <span>{label}</span>
      <textarea rows={rows} value={form[key]} onChange={(e) => set(key, e.target.value)} />
      <span className="hint">{hint}</span>
    </label>
  );

  return (
    <>
      <form className="card" onSubmit={save}>
        <div className="summary">
          <h2>Concours</h2>
          <Link to={`/c/${data.settings.slug}/mandat`} className="button secondary small">
            Voir le mandat
          </Link>
        </div>
        {message && <div className={`alert ${message.kind}`}>{message.text}</div>}
        <label className="choice" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={form.registrationOpen} onChange={(e) => set('registrationOpen', e.target.checked)} />
          <strong>Inscriptions ouvertes</strong>
        </label>
        <div className="grid-2">
          {text('organizer', 'Club organisateur', "ex : Ar'Club Land")}
          {text('name', 'Nom du concours', 'ex : Compétition 2x18m + CRJ')}
          {text('dates', 'Dates', 'ex : les 28 et 29 novembre 2026')}
          <label className="field">
            <span>Adresse de la page</span>
            <input type="text" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(e) => set('slug', e.target.value)} />
            <span className="hint">
              {window.location.origin}/c/{form.slug || '…'} · lettres minuscules, chiffres et tirets. La changer casse les liens et QR codes déjà diffusés.
            </span>
          </label>
          <label className="field">
            <span>Date limite d'inscription</span>
            <input type="date" value={form.registrationDeadline} onChange={(e) => set('registrationDeadline', e.target.value)} />
            <span className="hint">Les inscriptions se ferment automatiquement le lendemain.</span>
          </label>
          {text('location', 'Lieu', 'ex : COSEC, rue Antoine de Saint-Exupéry, 63370 LEMPDES')}
          {text('coordinates', 'Coordonnées GPS', 'ex : 45.7705, 3.1885')}
          {text('referees', 'Arbitre(s)')}
          {text('shootingStart', 'Début des tirs')}
        </div>
        {area('highlight', 'Encart mis en avant', 'Affiché en rouge sous les arbitres (ex : Coupe Régionale Jeune). **texte** pour du gras.', 2)}
        {area('info', 'Informations', 'Sélectif, catégories, blasons, rythme de tir, tenue, licence, buvette… **texte** pour du gras.', 7)}
        {area('rewards', 'Récompenses', 'Individuelles, équipes, jour des podiums…', 5)}
        {text('closing', 'Formule de fin', 'ex : Amitiés sportives.')}

        <h3>Catégories ouvertes</h3>
        <div className="choices" style={{ marginBottom: 12 }}>
          {AGE_CATEGORIES.map((c) => (
            <label key={c.code} className="choice">
              <input type="checkbox" checked={!form.excluded.includes(c.code)} onChange={(e) => toggle('excluded', c.code, !e.target.checked)} />
              {c.label}
            </label>
          ))}
        </div>

        <h3>Tarifs par départ (€)</h3>
        <div className="grid-2">
          <label className="field">
            <span>Jeunes{youth ? ` (${youth})` : ''}</span>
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
        <h3>Paiement sur place</h3>
        <div className="choices" style={{ marginBottom: 12 }}>
          {PAYMENT_METHODS.map((m) => (
            <label key={m.code} className="choice">
              <input type="checkbox" checked={form.payments.includes(m.code)} onChange={(e) => toggle('payments', m.code, e.target.checked)} />
              {m.label}
            </label>
          ))}
        </div>
        {area('teams', 'Fiche équipes', 'Une équipe par ligne (ex : Équipe classique féminine). Laisser vide pour ne pas imprimer la fiche.', 4)}
        <button type="submit">Enregistrer</button>
      </form>
      <Departs competitionId={s.id} departs={data.departs} onChange={onChange} />
      <Logos competitionId={s.id} assets={data.assets} onChange={onChange} />
    </>
  );
}

function Departs({ competitionId, departs, onChange }: { competitionId: number; departs: AdminDepart[]; onChange: () => void }) {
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
      <p className="hint">Le numéro d'ordre doit correspondre au numéro de départ (session) dans Ianseo. Les horaires apparaissent sur le mandat.</p>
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
            api(`/api/admin/competitions/${competitionId}/departs`, {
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

type DepartBody = Schedule & { label: string; buttes: number; position: number };

function DepartRow({ depart, onSave, onDelete }: { depart: AdminDepart; onSave: (body: DepartBody) => void; onDelete: () => void }) {
  const initial = {
    position: String(depart.position),
    label: depart.label,
    buttes: String(depart.buttes),
    day: depart.day,
    greffe: depart.greffe,
    warmup: depart.warmup,
    results: depart.results,
  };
  const [row, setRow] = useState(initial);
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some((k) => row[k] !== initial[k]);
  const input = (key: keyof typeof initial, label: string, type = 'text', placeholder = '') => (
    <label className="field">
      <span>{label}</span>
      <input type={type} min={1} value={row[key]} placeholder={placeholder} onChange={(e: ChangeEvent<HTMLInputElement>) => setRow((r) => ({ ...r, [key]: e.target.value }))} />
    </label>
  );
  return (
    <div className="depart-block">
      <div className="depart-row">
        {input('position', 'N°', 'number')}
        {input('label', 'Libellé')}
        {input('buttes', 'Cibles', 'number')}
        <div className="actions depart-actions">
          <button
            className="small"
            disabled={!dirty}
            onClick={() => onSave({ ...row, buttes: Number(row.buttes), position: Number(row.position) })}
          >
            Enregistrer
          </button>
          <button className="danger small" onClick={onDelete}>
            Supprimer
          </button>
        </div>
      </div>
      <div className="depart-schedule">
        {input('day', 'Jour', 'text', 'Samedi')}
        {input('greffe', 'Ouverture du greffe', 'text', '13h15')}
        {input('warmup', 'Échauffement', 'text', '13h45')}
        {input('results', 'Résultats', 'text', '18h30')}
      </div>
    </div>
  );
}

const KINDS: { kind: Asset['kind']; label: string; hint: string }[] = [
  { kind: 'header-left', label: 'Logo du club', hint: 'En haut à gauche du mandat' },
  { kind: 'header-right', label: 'Logo à droite', hint: 'En haut à droite (ex : CRJ)' },
  { kind: 'partner', label: 'Partenaires', hint: 'En bas du mandat, dans l’ordre d’ajout' },
];

function Logos({ competitionId, assets, onChange }: { competitionId: number; assets: Asset[]; onChange: () => void }) {
  const [error, setError] = useState<string>();
  const upload = async (kind: Asset['kind'], file: File) => {
    setError(undefined);
    if (file.size > 1_000_000) return setError('Image trop lourde (1 Mo maximum).');
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    try {
      if (kind !== 'partner') {
        for (const a of assets.filter((x) => x.kind === kind)) await api(`/api/admin/assets/${a.id}`, { method: 'DELETE' });
      }
      await api(`/api/admin/competitions/${competitionId}/assets`, { method: 'POST', body: { kind, mime: file.type, data } });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const remove = async (id: number) => {
    await api(`/api/admin/assets/${id}`, { method: 'DELETE' });
    onChange();
  };
  return (
    <div className="card">
      <h2>Logos du mandat</h2>
      {error && <div className="alert error">{error}</div>}
      {KINDS.map(({ kind, label, hint }) => (
        <div key={kind} className="field">
          <span>{label}</span>
          <span className="hint">{hint} — PNG, JPEG, SVG ou WebP, 1 Mo maximum.</span>
          <div className="logo-list">
            {assets
              .filter((a) => a.kind === kind)
              .map((a) => (
                <div key={a.id} className="logo-item">
                  <img src={`/api/assets/${a.id}`} alt="" />
                  <button className="danger small" onClick={() => remove(a.id)}>
                    Retirer
                  </button>
                </div>
              ))}
          </div>
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(kind, file);
              e.target.value = '';
            }}
          />
        </div>
      ))}
    </div>
  );
}
