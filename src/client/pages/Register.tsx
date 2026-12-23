import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AGE_CATEGORIES, faceFor, FACE_LABELS, findAgeCategory, isValidCombination, priceFor, trispotAllowed, WEAPONS, type Sex, type Weapon } from '../../shared/categories';
import { allowedCategories, formatDate } from '../../shared/mandat';
import { api, ApiError, formatPrice, type LicenceLookup, type MyRegistration, type PublicData } from '../api';
import { Brand, FaceBadge, useAsync } from '../components';
import { History } from './History';

export function Register() {
  const navigate = useNavigate();
  const { slug = '' } = useParams();
  const { data, error } = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const [form, setForm] = useState({
    licence: '',
    lastName: '',
    firstName: '',
    sex: '' as Sex | '',
    club: '',
    weapon: '' as Weapon | '',
    ageCategory: '',
    trispot: false,
    email: '',
    phone: '',
    consent: false,
    website: '',
  });
  const [departIds, setDepartIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [lookedUp, setLookedUp] = useState('');
  const [lookup, setLookup] = useState<{ kind: 'success' | 'warn'; text: string }>();
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const categories = allowedCategories(data?.settings.excludedCategories ?? '').filter((c) => !form.weapon || c.weapons.includes(form.weapon));
  const canTrispot = form.weapon !== '' && form.ageCategory !== '' && trispotAllowed(form.weapon, form.ageCategory);
  const face = useMemo(() => {
    if (!form.weapon || !form.ageCategory) return undefined;
    try {
      return faceFor(form.weapon, form.ageCategory, form.trispot);
    } catch {
      return undefined;
    }
  }, [form.weapon, form.ageCategory, form.trispot]);
  const price = data && form.ageCategory ? priceFor(form.ageCategory, data.settings.prices) : undefined;

  if (error) return <Shell><div className="alert error">Impossible de charger la page : {error.message}</div></Shell>;
  if (!data) return <Shell><p>Chargement…</p></Shell>;
  const { settings, departs } = data;
  if (data.archivedAt) return <Shell><History data={data} /></Shell>;

  const lookupLicence = async () => {
    const key = `${form.licence.trim().toUpperCase()}|${form.lastName.trim().toUpperCase()}`;
    if (!settings.licenceLookup || form.licence.trim().length < 4 || !form.lastName.trim() || key === lookedUp) return;
    setLookedUp(key);
    try {
      const found = await api<LicenceLookup>('/api/licence-lookup', { method: 'POST', body: { licence: form.licence, lastName: form.lastName, competition: slug } });
      const label = found.ageCategory ? findAgeCategory(found.ageCategory)?.label : undefined;
      const usable = (weapon: Weapon | '') =>
        found.ageCategory !== null &&
        allowedCategories(settings.excludedCategories).some((c) => c.code === found.ageCategory) &&
        (!weapon || isValidCombination(weapon, found.ageCategory));
      setForm((f) => ({
        ...f,
        lastName: found.lastName,
        firstName: found.firstName || f.firstName,
        sex: found.sex,
        club: found.club || f.club,
        ageCategory: usable(f.weapon) ? found.ageCategory! : f.ageCategory,
      }));
      setLookup(
        found.canParticipate
          ? { kind: 'success', text: `Licence trouvée : nom, prénom, sexe et club complétés${label ? `, catégorie FFTA ${label}` : ''}. Vérifiez avant d'envoyer.` }
          : { kind: 'warn', text: 'Licence trouvée, mais la FFTA ne la signale pas comme valide pour concourir : vérifiez-la auprès de votre club.' },
      );
    } catch (err) {
      setLookup({
        kind: 'warn',
        text: err instanceof ApiError && err.status === 404 ? 'Licence introuvable dans la base FFTA, ou nom différent : remplissez le formulaire à la main.' : (err as Error).message,
      });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(undefined);
    if (departIds.length === 0) return setSubmitError('Choisissez au moins un départ.');
    setSubmitting(true);
    try {
      const res = await api<{ token: string; archer: MyRegistration }>(`/api/competitions/${slug}/registrations`, {
        method: 'POST',
        body: { ...form, trispot: canTrispot && form.trispot, departIds },
      });
      navigate(`/inscription/${res.token}?nouveau=1`);
    } catch (err) {
      setSubmitError((err as Error).message);
      setSubmitting(false);
    }
  };

  return (
    <Shell>
      <h1>{settings.name}</h1>
      {settings.organizer && <p className="subtitle" style={{ marginBottom: 0 }}>{settings.organizer}</p>}
      <p className="subtitle">
        {[settings.dates, settings.location].filter(Boolean).join(' · ')} · <Link to={`/c/${slug}/mandat`}>Voir le mandat</Link>
      </p>
      {settings.registrationOpen && settings.registrationDeadline && (
        <div className="alert warn">Inscription avant le {formatDate(settings.registrationDeadline, true)}.</div>
      )}
      {settings.info && <div className="card info">{settings.info}</div>}
      {!settings.registrationOpen ? (
        <div className="alert warn">Les inscriptions sont fermées.</div>
      ) : (
        <form onSubmit={submit}>
          <div className="card">
            <h2>L'archer</h2>
            <div className="grid-2">
              <label className="field">
                <span>N° de licence</span>
                <input type="text" required value={form.licence} onChange={(e) => set('licence', e.target.value)} onBlur={lookupLicence} placeholder="ex : 123456A" autoComplete="off" />
                {settings.licenceLookup && <span className="hint">Avec la licence et le nom, le reste se complète depuis la base FFTA.</span>}
              </label>
              <label className="field">
                <span>Club</span>
                <input type="text" required value={form.club} onChange={(e) => set('club', e.target.value)} />
              </label>
              <label className="field">
                <span>Nom</span>
                <input type="text" required value={form.lastName} onChange={(e) => set('lastName', e.target.value)} onBlur={lookupLicence} autoComplete="family-name" />
              </label>
              <label className="field">
                <span>Prénom</span>
                <input type="text" required value={form.firstName} onChange={(e) => set('firstName', e.target.value)} autoComplete="given-name" />
              </label>
            </div>
            {lookup && <div className={`alert ${lookup.kind}`}>{lookup.text}</div>}
            <fieldset>
              <legend>Sexe</legend>
              <div className="choices">
                {(['F', 'H'] as const).map((s) => (
                  <label key={s} className="choice">
                    <input type="radio" name="sex" required checked={form.sex === s} onChange={() => set('sex', s)} />
                    {s === 'F' ? 'Femme' : 'Homme'}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          <div className="card">
            <h2>Arme et catégorie</h2>
            <fieldset>
              <legend>Arme</legend>
              <div className="choices">
                {WEAPONS.map((w) => (
                  <label key={w.code} className="choice">
                    <input
                      type="radio"
                      name="weapon"
                      required
                      checked={form.weapon === w.code}
                      onChange={() => setForm((f) => ({ ...f, weapon: w.code, ageCategory: AGE_CATEGORIES.find((c) => c.code === f.ageCategory)?.weapons.includes(w.code) ? f.ageCategory : '' }))}
                    />
                    {w.label}
                  </label>
                ))}
              </div>
            </fieldset>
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
              <span className="hint">Catégorie de la saison en cours, comme sur votre licence.</span>
            </label>
            {canTrispot && (
              <fieldset>
                <legend>Blason</legend>
                <div className="choices">
                  <label className="choice">
                    <input type="radio" name="trispot" checked={!form.trispot} onChange={() => set('trispot', false)} />
                    {FACE_LABELS['40']}
                  </label>
                  <label className="choice">
                    <input type="radio" name="trispot" checked={form.trispot} onChange={() => set('trispot', true)} />
                    Trispot
                  </label>
                </div>
              </fieldset>
            )}
            {face && (
              <p className="hint">
                Vous tirerez sur : <FaceBadge face={face} />
              </p>
            )}
          </div>

          <div className="card">
            <h2>Départs</h2>
            <p className="hint">Vous pouvez vous inscrire sur plusieurs départs. Les places dépendent de votre blason.</p>
            <div className="departs">
              {departs.map((d) => {
                const left = face ? d.remaining[face] : undefined;
                return (
                  <label key={d.id} className="depart">
                    <input
                      type="checkbox"
                      checked={departIds.includes(d.id)}
                      onChange={(e) => setDepartIds((ids) => (e.target.checked ? [...ids, d.id] : ids.filter((x) => x !== d.id)))}
                    />
                    <span className="label">{d.label}</span>
                    <span className="status">
                      {left === undefined ? (
                        <span className="hint">Choisissez votre arme et votre catégorie pour voir les places</span>
                      ) : left > 0 ? (
                        <span className="pill ok">
                          {left} place{left > 1 ? 's' : ''} pour votre blason
                        </span>
                      ) : (
                        <span className="pill warn">Complet pour votre blason : liste d'attente</span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="card">
            <h2>Contact</h2>
            <div className="grid-2">
              <label className="field">
                <span>Email</span>
                <input type="email" required value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" />
                <span className="hint">Vous y recevrez la confirmation et le lien pour modifier votre inscription.</span>
              </label>
              <label className="field">
                <span>Téléphone (facultatif)</span>
                <input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" />
              </label>
            </div>
            <label className="honeypot" aria-hidden="true">
              Site web
              <input type="text" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => set('website', e.target.value)} />
            </label>
            <label className="choice">
              <input type="checkbox" required checked={form.consent} onChange={(e) => set('consent', e.target.checked)} />
              <span>
                J'accepte que ces informations soient utilisées par le club organisateur pour gérer ce concours. Elles sont supprimées après le concours.
              </span>
            </label>
          </div>

          {submitError && <div className="alert error">{submitError}</div>}
          <div className="card summary">
            <div>
              <div className="hint">À régler au greffe le jour du concours</div>
              <div className="total">
                {price === undefined ? '—' : price === null ? 'Tarif à préciser' : `${formatPrice(price * Math.max(departIds.length, 1))}`}
              </div>
              {price !== undefined && price !== null && <div className="hint">{formatPrice(price)} par départ</div>}
            </div>
            <button type="submit" disabled={submitting}>
              {submitting ? 'Envoi…' : "S'inscrire"}
            </button>
          </div>
        </form>
      )}
      <Resend slug={slug} />
    </Shell>
  );
}

function Resend({ slug }: { slug: string }) {
  const [licence, setLicence] = useState('');
  const [sent, setSent] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api(`/api/competitions/${slug}/registrations/resend`, { method: 'POST', body: { licence } });
    setSent(true);
  };
  return (
    <div className="card">
      <h3>Déjà inscrit ?</h3>
      {sent ? (
        <p>Si cette licence est inscrite, le lien vers votre inscription vient d'être envoyé à l'adresse email donnée lors de l'inscription.</p>
      ) : (
        <form onSubmit={submit} className="actions">
          <input type="text" required placeholder="N° de licence" value={licence} onChange={(e) => setLicence(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="submit" className="secondary">
            Recevoir mon lien par email
          </button>
        </form>
      )}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="page">
      <Brand />
      {children}
    </main>
  );
}
