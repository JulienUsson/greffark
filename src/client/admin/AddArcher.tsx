import { useState, type FormEvent } from 'react';
import {
  AGE_CATEGORIES,
  faceFor,
  FACE_LABELS,
  findAgeCategory,
  normalizeLicence,
  trispotAllowed,
  WEAPONS,
  type Sex,
  type Weapon,
} from '../../shared/categories';
import { api, type AdminDepart, type EntryStatus, type LicenceLookup } from '../api';
import { LicenseeSearch, type LicenseeHit } from './LicenseeSearch';

const empty = {
  licence: '',
  lastName: '',
  firstName: '',
  sex: 'H' as Sex,
  club: '',
  weapon: 'CL' as Weapon,
  ageCategory: '',
  trispot: false,
  email: '',
  phone: '',
  note: '',
};

type Result = { existing: boolean; archer: { lastName: string; firstName: string; entries: { label: string; status: EntryStatus }[] } };

export function AddArcher({ competitionId, departs, onDone }: { competitionId: number; departs: AdminDepart[]; onDone: () => void }) {
  const [form, setForm] = useState(empty);
  const [departIds, setDepartIds] = useState<number[]>([]);
  const [force, setForce] = useState(false);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'success' | 'error' | 'warn'; text: string }>();
  const [filled, setFilled] = useState(false);
  const [lookup, setLookup] = useState<{ licence: string; kind: 'success' | 'warn'; text: string }>();
  const [searching, setSearching] = useState(false);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const lookupLicence = async (value = form.licence) => {
    const licence = normalizeLicence(value);
    if (licence.length < 4 || lookup?.licence === licence) return;
    let found: Record<string, LicenceLookup>;
    try {
      found = await api<Record<string, LicenceLookup>>('/api/admin/licence-lookup', {
        method: 'POST',
        body: { licences: [licence], competition: competitionId },
      });
    } catch {
      return;
    }
    const f = found[licence];
    if (!f) {
      setFilled(false);
      return setLookup({ licence, kind: 'warn', text: 'Licence absente de la base FFTA : remplissez à la main.' });
    }
    setForm((current) => ({
      ...current,
      lastName: f.lastName,
      firstName: f.firstName,
      sex: f.sex,
      club: f.club || current.club,
      ageCategory:
        f.ageCategory && AGE_CATEGORIES.some((c) => c.code === f.ageCategory && c.weapons.includes(current.weapon)) ? f.ageCategory : current.ageCategory,
    }));
    setFilled(true);
    const label = f.ageCategory ? findAgeCategory(f.ageCategory)?.label : undefined;
    setLookup({
      licence,
      kind: f.canParticipate ? 'success' : 'warn',
      text: f.canParticipate
        ? `Complété depuis la base FFTA${label ? `, catégorie ${label}` : ''}.`
        : 'Complété depuis la base FFTA, mais la licence n’est pas signalée valide pour concourir.',
    });
  };

  const categories = AGE_CATEGORIES.filter((c) => c.weapons.includes(form.weapon));
  const canTrispot = form.ageCategory !== '' && trispotAllowed(form.weapon, form.ageCategory);
  const face = form.ageCategory && categories.some((c) => c.code === form.ageCategory) ? faceFor(form.weapon, form.ageCategory, form.trispot) : undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (departIds.length === 0) return setMessage({ kind: 'error', text: 'Choisissez au moins un départ.' });
    setBusy(true);
    setMessage(undefined);
    try {
      const res = await api<Result>(`/api/admin/competitions/${competitionId}/registrations`, {
        method: 'POST',
        body: { ...form, trispot: canTrispot && form.trispot, departIds, force, sendEmail: sendEmail && form.email !== '' },
      });
      const statuses = res.archer.entries.map(
        (x) =>
          `${x.label} : ${x.status === 'confirmed' ? 'inscrit' : x.status === 'pending' ? 'à valider' : x.status === 'waiting' || x.status === 'offered' ? "liste d'attente" : 'annulé'}`,
      );
      const who = `${res.archer.lastName.toUpperCase()} ${res.archer.firstName}`;
      setMessage({
        kind: res.archer.entries.some((x) => x.status === 'waiting') ? 'warn' : 'success',
        text: `${res.existing ? `Licence déjà connue (${who}) : départs ajoutés. ` : `${who} ajouté. `}${statuses.join(' · ')}`,
      });
      setForm(empty);
      setFilled(false);
      setLookup(undefined);
      setDepartIds([]);
      setForce(false);
      onDone();
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Ajouter un archer</h2>
      <p className="hint">
        Pour une inscription reçue par téléphone, par email ou sur place. Fonctionne même inscriptions fermées, et toutes les catégories sont possibles. Si la
        licence est déjà inscrite, les départs cochés lui sont ajoutés.
      </p>
      {message && <div className={`alert ${message.kind}`}>{message.text}</div>}
      <div className="grid-2">
        <label className="field">
          <span>N° de licence</span>
          <input
            type="text"
            required
            value={form.licence}
            onChange={(e) => {
              set('licence', e.target.value);
              setFilled(false);
              setLookup(undefined);
            }}
            onBlur={() => lookupLicence()}
          />
          <button type="button" className="link-button neutral" onClick={() => setSearching(!searching)}>
            {searching ? 'Fermer la recherche' : 'Retrouver une licence dans la base FFTA'}
          </button>
        </label>
        <label className="field">
          <span>Nom</span>
          <input type="text" required disabled={filled} value={form.lastName} onChange={(e) => set('lastName', e.target.value)} />
        </label>
        {searching && (
          <div className="span-2">
            <LicenseeSearch
              competitionId={competitionId}
              initial={{ q: form.lastName, firstName: form.firstName }}
              onPick={(hit: LicenseeHit) => {
                set('licence', hit.licence);
                setSearching(false);
                setLookup(undefined);
                void lookupLicence(hit.licence);
              }}
            />
          </div>
        )}
        {lookup && (
          <div className={`alert ${lookup.kind} lookup-alert span-2`}>
            <span>{lookup.text}</span>
            {filled && (
              <button type="button" className="secondary small" onClick={() => setFilled(false)}>
                Corriger
              </button>
            )}
          </div>
        )}
        <label className="field">
          <span>Prénom</span>
          <input type="text" required disabled={filled} value={form.firstName} onChange={(e) => set('firstName', e.target.value)} />
        </label>
        <label className="field">
          <span>Club</span>
          <input type="text" required disabled={filled} value={form.club} onChange={(e) => set('club', e.target.value)} />
        </label>
        <label className="field">
          <span>Sexe</span>
          <select disabled={filled} value={form.sex} onChange={(e) => set('sex', e.target.value as Sex)}>
            <option value="F">Femme</option>
            <option value="H">Homme</option>
          </select>
        </label>
        <label className="field">
          <span>Arme</span>
          <select
            value={form.weapon}
            onChange={(e) => {
              const weapon = e.target.value as Weapon;
              setForm((f) => ({
                ...f,
                weapon,
                ageCategory: AGE_CATEGORIES.find((c) => c.code === f.ageCategory)?.weapons.includes(weapon) ? f.ageCategory : '',
              }));
            }}
          >
            {WEAPONS.map((w) => (
              <option key={w.code} value={w.code}>
                {w.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Catégorie</span>
          <select required value={form.ageCategory} onChange={(e) => set('ageCategory', e.target.value)}>
            <option value="">Choisir…</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Blason</span>
          <select disabled={!canTrispot} value={form.trispot ? 'trispot' : 'unique'} onChange={(e) => set('trispot', e.target.value === 'trispot')}>
            <option value="unique">{face && !canTrispot ? FACE_LABELS[face] : FACE_LABELS['40']}</option>
            {canTrispot && <option value="trispot">Trispot</option>}
          </select>
        </label>
        <label className="field">
          <span>Email (facultatif)</span>
          <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
        </label>
        <label className="field">
          <span>Téléphone (facultatif)</span>
          <input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} />
        </label>
        <label className="field span-2">
          <span>Commentaire (visible seulement par les organisateurs)</span>
          <textarea rows={2} maxLength={1000} value={form.note} onChange={(e) => set('note', e.target.value)} />
        </label>
      </div>
      <fieldset>
        <legend>Départs</legend>
        <div className="choices">
          {departs.map((d) => (
            <label key={d.id} className="choice">
              <input
                type="checkbox"
                checked={departIds.includes(d.id)}
                onChange={(e) => setDepartIds((ids) => (e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id)))}
              />
              {d.label}
              {face && (
                <span className={d.remaining[face] > 0 ? 'pill ok' : 'pill warn'}>{d.remaining[face] > 0 ? `${d.remaining[face]} pl.` : 'complet'}</span>
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="choices" style={{ marginBottom: 12 }}>
        <label className="choice">
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
          Inscrire même si le départ est complet
        </label>
        <label className="choice">
          <input type="checkbox" disabled={form.email === ''} checked={sendEmail && form.email !== ''} onChange={(e) => setSendEmail(e.target.checked)} />
          Envoyer l'email de confirmation
        </label>
      </div>
      <button type="submit" disabled={busy}>
        {busy ? 'Ajout…' : 'Ajouter'}
      </button>
    </form>
  );
}
