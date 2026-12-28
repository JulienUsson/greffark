import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { AGE_CATEGORIES } from '../../shared/categories';
import {
  allowedCategories,
  competitionDays,
  dayLabel,
  DISCIPLINES,
  formatDateRange,
  mapsUrl,
  MENTIONS,
  PAYMENT_METHODS,
  splitList,
  toTimeInput,
  youthRange,
} from '../../shared/mandat';
import { api, type AdminDepart, type Asset, type Overview, type Schedule } from '../api';
import { PlaceSearch } from './PlaceSearch';

const toEuros = (cents: number | null) => (cents === null ? '' : String(cents / 100).replace('.', ','));
const toCents = (euros: string) => (euros.trim() === '' ? null : Math.round(Number(euros.replace(',', '.')) * 100));

type TextKey =
  'name' | 'organizer' | 'venue' | 'address' | 'coordinates' | 'contactName' | 'contactPhone' | 'contactEmail' | 'referees' | 'shootingStart' | 'closing';

export function SettingsForm({ data, onChange }: { data: Overview; onChange: () => void }) {
  const s = data.settings;
  const [form, setForm] = useState({
    name: s.name,
    organizer: s.organizer,
    mentions: splitList(s.mentions),
    startDate: s.startDate ?? '',
    endDate: s.endDate ?? '',
    venue: s.venue,
    address: s.address,
    coordinates: s.coordinates,
    contactName: s.contactName,
    contactPhone: s.contactPhone,
    contactEmail: s.contactEmail,
    referees: s.referees,
    highlight: s.highlight,
    info: s.info,
    rewards: s.rewards,
    closing: s.closing,
    shootingStart: s.shootingStart,
    registrationOpen: s.registrationOpen,
    publicList: s.publicList,
    publicPlan: s.publicPlan,
    reminderDays: s.reminderDays,
    waitlistConfirmHours: s.waitlistConfirmHours,
    reviewDays: s.reviewDays,
    notifyMode: s.notifyMode,
    notifyEmails: s.notifyEmails,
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
  const toggle = (key: 'payments' | 'excluded' | 'mentions', code: string, on: boolean) =>
    setForm((f) => ({ ...f, [key]: on ? [...f[key], code] : f[key].filter((c) => c !== code) }));
  const youth = youthRange(allowedCategories(form.excluded.join(',')));
  const shownDates = formatDateRange(form.startDate, form.endDate);
  const map = mapsUrl(form.coordinates, [form.venue, form.address].filter(Boolean).join(', '));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const { payments, excluded, mentions, ...rest } = form;
      await api(`/api/admin/competitions/${s.id}`, {
        method: 'PUT',
        body: {
          ...rest,
          startDate: form.startDate || null,
          endDate: form.endDate && form.endDate !== form.startDate ? form.endDate : null,
          registrationDeadline: form.registrationDeadline || null,
          priceYouth: toCents(form.priceYouth),
          priceAdult: toCents(form.priceAdult),
          priceBeginner: toCents(form.priceBeginner),
          payments: payments.join(','),
          excludedCategories: excluded.join(','),
          mentions: mentions.join(','),
        },
      });
      setMessage({ kind: 'success', text: 'Paramètres enregistrés.' });
      onChange();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    }
  };

  const text = (key: TextKey, label: string, placeholder = '', type = 'text', extra: ReactNode = null) => (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={form[key]}
        placeholder={placeholder}
        onChange={(e) => set(key, e.target.value)}
        list={key === 'name' ? 'disciplines' : undefined}
      />
      {extra}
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
      <form className="card settings" onSubmit={save}>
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
        <label className="choice" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={form.publicList} onChange={(e) => set('publicList', e.target.checked)} />
          <span>
            <strong>Publier la liste des inscrits</strong>{' '}
            <Link to={`/c/${data.settings.slug}/inscrits`} className="hint">
              (nom, club, catégorie et arme, par départ)
            </Link>
          </span>
        </label>
        <label className="choice" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={form.publicPlan} onChange={(e) => set('publicPlan', e.target.checked)} />
          <span>
            <strong>Publier le plan des cibles</strong>{' '}
            <Link to={`/c/${data.settings.slug}/plan`} className="hint">
              (chaque archer voit sa cible, aussi sur son lien personnel et dans l'email de rappel)
            </Link>
          </span>
        </label>
        {form.publicPlan && form.registrationOpen && (
          <p className="hint" style={{ marginTop: -6 }}>
            Le plan suit les inscriptions : tant qu'elles sont ouvertes, une cible peut encore changer. Publiez-le plutôt à la clôture.
          </p>
        )}
        <div className="grid-2">
          <label className="field">
            <span>Email de rappel aux inscrits</span>
            <select value={form.reminderDays} onChange={(e) => set('reminderDays', Number(e.target.value))}>
              <option value={0}>Pas de rappel</option>
              {[1, 2, 3, 5, 7].map((n) => (
                <option key={n} value={n}>
                  {n} jour{n > 1 ? 's' : ''} avant leur premier départ
                </option>
              ))}
            </select>
            <span className="hint">Horaires du greffe, lieu, montant à régler et lien pour se désister. Envoyé à partir de 9 h.</span>
          </label>
          <label className="field">
            <span>Place libérée sur liste d'attente</span>
            <select value={form.waitlistConfirmHours} onChange={(e) => set('waitlistConfirmHours', Number(e.target.value))}>
              <option value={0}>Inscrire automatiquement le suivant</option>
              {[12, 24, 48, 72].map((n) => (
                <option key={n} value={n}>
                  Le suivant a {n} h pour la confirmer
                </option>
              ))}
            </select>
            <span className="hint">
              Sans confirmation dans le délai, la place passe à l'archer suivant. Si le délai dépasse le début du concours, l'archer est inscrit directement.
            </span>
          </label>
          <label className="field">
            <span>Validation manuelle des nouvelles inscriptions</span>
            <select value={form.reviewDays ?? ''} onChange={(e) => set('reviewDays', e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Jamais</option>
              <option value={0}>Le jour du concours</option>
              {[1, 2, 3, 7].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'À partir de la veille' : `À partir de ${n} jours avant`}
                </option>
              ))}
            </select>
            <span className="hint">
              Les inscriptions arrivées à partir de ce jour (formulaire, départ ajouté, place libérée sur liste d'attente) gardent la place mais restent « à
              valider » : à valider ou refuser dans Inscrits. Les organisateurs sont prévenus par email, l'archer aussi après la décision. Les inscriptions
              ajoutées par l'administration ne sont pas concernées.
            </span>
          </label>
          <label className="field">
            <span>Prévenir les organisateurs</span>
            <select value={form.notifyMode} onChange={(e) => set('notifyMode', e.target.value as typeof form.notifyMode)}>
              <option value="off">Non</option>
              <option value="each">À chaque inscription ou désistement</option>
              <option value="daily">Un récapitulatif par jour (vers 8 h)</option>
            </select>
          </label>
          {form.notifyMode !== 'off' && (
            <label className="field span-2">
              <span>Adresses des organisateurs</span>
              <input
                type="text"
                value={form.notifyEmails}
                placeholder={form.contactEmail ? `par défaut : ${form.contactEmail}` : 'ex : president@club.fr, secretaire@club.fr'}
                onChange={(e) => set('notifyEmails', e.target.value)}
              />
              <span className="hint">Séparées par des virgules. Vide : l'email de contact du concours.</span>
            </label>
          )}
        </div>
        <div className="grid-2">
          {text('organizer', 'Club organisateur', "ex : Ar'Club Land")}
          {text('name', 'Intitulé du concours', 'ex : Compétition 2x18m + CRJ')}
          <datalist id="disciplines">
            {DISCIPLINES.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
        </div>
        <div className="choices" style={{ marginBottom: 12 }}>
          {MENTIONS.map((m) => (
            <label key={m.code} className="choice">
              <input type="checkbox" checked={form.mentions.includes(m.code)} onChange={(e) => toggle('mentions', m.code, e.target.checked)} />
              {m.label}
            </label>
          ))}
        </div>
        <label className="field">
          <span>Adresse de la page</span>
          <input type="text" required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(e) => set('slug', e.target.value)} />
          <span className="hint">
            {window.location.origin}/c/{form.slug || '…'} · lettres minuscules, chiffres et tirets. La changer casse les liens et QR codes déjà diffusés.
          </span>
        </label>

        <h3>Dates</h3>
        <div className="grid-3">
          <label className="field">
            <span>Premier jour</span>
            <input type="date" value={form.startDate} onChange={(e) => set('startDate', e.target.value)} />
          </label>
          <label className="field">
            <span>Dernier jour</span>
            <input type="date" value={form.endDate} min={form.startDate || undefined} onChange={(e) => set('endDate', e.target.value)} />
            <span className="hint">Vide pour un concours d'une journée.</span>
          </label>
          <label className="field">
            <span>Date limite d'inscription</span>
            <input
              type="date"
              value={form.registrationDeadline}
              max={form.startDate || undefined}
              onChange={(e) => set('registrationDeadline', e.target.value)}
            />
            <span className="hint">Les inscriptions se ferment automatiquement le lendemain.</span>
          </label>
        </div>
        {shownDates && (
          <p className="preview-line">
            Sur le mandat : <strong>{shownDates}</strong>
          </p>
        )}

        <h3>Lieu</h3>
        <PlaceSearch onPick={(place) => setForm((f) => ({ ...f, venue: place.venue || f.venue, address: place.address, coordinates: place.coordinates }))} />
        <div className="grid-3">
          {text('venue', 'Salle', 'ex : COSEC')}
          {text('address', 'Adresse', 'ex : rue Antoine de Saint-Exupéry, 63370 Lempdes')}
          {text(
            'coordinates',
            'Coordonnées GPS',
            'ex : 45.7705, 3.1885',
            'text',
            map && (
              <a className="hint" href={map} target="_blank" rel="noreferrer">
                Vérifier sur la carte ↗
              </a>
            ),
          )}
        </div>

        <h3>Contacts</h3>
        <div className="grid-3">
          {text('contactName', 'Renseignements', 'ex : Geneviève Duport')}
          {text('contactPhone', 'Téléphone', 'ex : 06 12 34 56 78', 'tel')}
          {text('contactEmail', 'Email', 'ex : concours@monclub.fr', 'email')}
        </div>
        {text('referees', 'Arbitre(s)', 'ex : Jean-Maurice Martin et Bernard Gorsse')}

        <h3>Contenu du mandat</h3>
        {text('shootingStart', 'Début des tirs', "ex : À l'issue des 3 volées d'échauffement")}
        {area(
          'highlight',
          'Encart mis en avant',
          'Affiché en évidence sous le titre (ex : Coupe Régionale Jeune, priorité aux débutants). **texte** pour du gras.',
          2,
        )}
        {area('info', 'Informations', 'Catégories, blasons, rythme de tir, tenue, licence, buvette… **texte** pour du gras.', 7)}
        {area('rewards', 'Récompenses', 'Individuelles, équipes, jour des podiums…', 5)}
        {area('teams', 'Fiche équipes', 'Une équipe par ligne (ex : Équipe classique féminine). Laisser vide pour ne pas imprimer la fiche.', 4)}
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
        <div className="grid-3">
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
        <div className="form-save">
          <button type="submit">Enregistrer</button>
        </div>
      </form>
      <Departs competitionId={s.id} days={competitionDays(s.startDate, s.endDate)} departs={data.departs} onChange={onChange} />
      <Logos competitionId={s.id} assets={data.assets} onChange={onChange} />
    </>
  );
}

function Departs({ competitionId, days, departs, onChange }: { competitionId: number; days: string[]; departs: AdminDepart[]; onChange: () => void }) {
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
      <p className="hint">
        Le numéro d'ordre doit correspondre au numéro de départ (session) dans Ianseo. Les horaires apparaissent sur le mandat.
        {days.length === 0 && ' Renseignez les dates du concours pour choisir le jour de chaque départ.'}
      </p>
      {error && <div className="alert error">{error}</div>}
      {info && <div className="alert success">{info}</div>}
      <datalist id="rhythms">
        {['AB/CD', 'AB', 'ABC', 'ABCD'].map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      {departs.map((d) => (
        <DepartRow
          key={d.id}
          depart={d}
          days={days}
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

function DepartRow({ depart, days, onSave, onDelete }: { depart: AdminDepart; days: string[]; onSave: (body: DepartBody) => void; onDelete: () => void }) {
  const initial = {
    position: String(depart.position),
    label: depart.label,
    buttes: String(depart.buttes),
    day: depart.day,
    greffe: toTimeInput(depart.greffe),
    warmup: toTimeInput(depart.warmup),
    finish: toTimeInput(depart.finish),
    results: toTimeInput(depart.results),
    rhythm: depart.rhythm,
  };
  const [row, setRow] = useState(initial);
  const dirty = (Object.keys(initial) as (keyof typeof initial)[]).some((k) => row[k] !== initial[k]);
  const change = (key: keyof typeof initial) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setRow((r) => ({ ...r, [key]: e.target.value }));
  const input = (key: keyof typeof initial, label: string, type = 'text', placeholder = '') => (
    <label className="field">
      <span>{label}</span>
      <input type={type} min={1} value={row[key]} placeholder={placeholder} onChange={change(key)} list={key === 'rhythm' ? 'rhythms' : undefined} />
    </label>
  );
  const dayOptions = row.day && !days.includes(row.day) ? [row.day, ...days] : days;
  return (
    <div className="depart-block">
      <div className="depart-row">
        {input('position', 'N°', 'number')}
        {input('label', 'Libellé', 'text', 'ex : Samedi après-midi')}
        {input('buttes', 'Cibles', 'number')}
        <div className="actions depart-actions">
          <button className="small" disabled={!dirty} onClick={() => onSave({ ...row, buttes: Number(row.buttes), position: Number(row.position) })}>
            Enregistrer
          </button>
          <button className="danger small" onClick={onDelete}>
            Supprimer
          </button>
        </div>
      </div>
      <div className="depart-schedule">
        {days.length > 0 ? (
          <label className="field">
            <span>Jour</span>
            <select value={row.day} onChange={change('day')}>
              <option value="">—</option>
              {dayOptions.map((d) => (
                <option key={d} value={d}>
                  {dayLabel(d)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          input('day', 'Jour', 'text', 'Samedi')
        )}
        {input('greffe', 'Greffe', 'time')}
        {input('warmup', 'Échauffement', 'time')}
        {input('finish', 'Fin des tirs', 'time')}
        {input('results', 'Résultats', 'time')}
        {input('rhythm', 'Rythme', 'text', 'AB/CD')}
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
