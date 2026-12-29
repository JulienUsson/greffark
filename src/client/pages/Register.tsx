import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AGE_CATEGORIES,
  faceFor,
  FACE_LABELS,
  findAgeCategory,
  isValidCombination,
  priceFor,
  trispotAllowed,
  WEAPONS,
  type Sex,
  type Weapon,
} from '../../shared/categories';
import { allowedCategories, competitionSubtitle, formatDate } from '../../shared/mandat';
import { normalizeName } from '../../shared/licence';
import { api, ApiError, formatPrice, type LicenceLookup, type MyRegistration, type PublicData } from '../api';
import { Brand, DepartFills, FaceBadge, useAsync } from '../components';
import { History } from './History';

type ArcherForm = {
  key: number;
  licence: string;
  lastName: string;
  firstName: string;
  sex: Sex | '';
  club: string;
  weapon: Weapon | '';
  ageCategory: string;
  trispot: boolean;
  departIds: number[];
  lookedUp: string;
  filled: boolean;
  lookup?: { kind: 'success' | 'warn'; text: string };
};

let nextKey = 1;

const emptyArcher = (club = ''): ArcherForm => ({
  key: nextKey++,
  licence: '',
  lastName: '',
  firstName: '',
  sex: '',
  club,
  weapon: '',
  ageCategory: '',
  trispot: false,
  departIds: [],
  lookedUp: '',
  filled: false,
});

const archerFace = (a: ArcherForm) => {
  if (!a.weapon || !a.ageCategory) return undefined;
  try {
    return faceFor(a.weapon, a.ageCategory, a.trispot && trispotAllowed(a.weapon, a.ageCategory));
  } catch {
    return undefined;
  }
};

export function Register() {
  const navigate = useNavigate();
  const { slug = '' } = useParams();
  const { data, error } = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const [archers, setArchers] = useState<ArcherForm[]>(() => [emptyArcher()]);
  const [contact, setContact] = useState({ email: '', phone: '', comment: '', consent: false, website: '' });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string>();
  const [done, setDone] = useState<{ token: string; archer: MyRegistration }[]>();

  const update = (key: number, patch: Partial<ArcherForm> | ((a: ArcherForm) => Partial<ArcherForm>)) =>
    setArchers((list) => list.map((a) => (a.key === key ? { ...a, ...(typeof patch === 'function' ? patch(a) : patch) } : a)));

  const total = useMemo(() => {
    if (!data) return undefined;
    let sum = 0;
    for (const a of archers) {
      if (!a.ageCategory) return undefined;
      const price = priceFor(a.ageCategory, data.settings.prices);
      if (price === null) return null;
      sum += price * a.departIds.length;
    }
    return sum;
  }, [archers, data]);

  if (error)
    return (
      <Shell>
        <div className="alert error">Impossible de charger la page : {error.message}</div>
      </Shell>
    );
  if (!data)
    return (
      <Shell>
        <p>Chargement…</p>
      </Shell>
    );
  const { settings } = data;
  if (data.archivedAt)
    return (
      <Shell>
        <History data={data} />
      </Shell>
    );
  const allowed = allowedCategories(settings.excludedCategories);

  const lookupLicence = async (a: ArcherForm) => {
    const key = `${a.licence.trim().toUpperCase()}|${a.lastName.trim().toUpperCase()}`;
    if (!settings.licenceLookup || a.licence.trim().length < 4 || !a.lastName.trim() || key === a.lookedUp) return;
    update(a.key, { lookedUp: key });
    try {
      const found = await api<LicenceLookup>('/api/licence-lookup', { method: 'POST', body: { licence: a.licence, lastName: a.lastName, competition: slug } });
      const label = found.ageCategory ? findAgeCategory(found.ageCategory)?.label : undefined;
      const corrected = normalizeName(a.lastName) !== normalizeName(found.lastName) ? ` Nom corrigé en ${found.lastName}.` : '';
      update(a.key, (current) => ({
        lastName: found.lastName,
        firstName: found.firstName || current.firstName,
        sex: found.sex,
        club: found.club || current.club,
        filled: true,
        ageCategory:
          found.ageCategory !== null &&
          allowed.some((c) => c.code === found.ageCategory) &&
          (!current.weapon || isValidCombination(current.weapon, found.ageCategory))
            ? found.ageCategory
            : current.ageCategory,
        lookup: found.canParticipate
          ? {
              kind: 'success',
              text: `Licence trouvée : nom, prénom, sexe et club complétés depuis la base FFTA${label ? `, catégorie ${label}` : ''}.${corrected}`,
            }
          : { kind: 'warn', text: `Licence trouvée, mais la FFTA ne la signale pas comme valide pour concourir : vérifiez-la auprès du club.${corrected}` },
      }));
    } catch (err) {
      update(a.key, {
        filled: false,
        lookup: {
          kind: 'warn',
          text:
            err instanceof ApiError && err.status === 404
              ? 'Licence introuvable dans la base FFTA, ou nom différent : remplissez le formulaire à la main.'
              : (err as Error).message,
        },
      });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(undefined);
    const missing = archers.findIndex((a) => a.departIds.length === 0);
    if (missing !== -1)
      return setSubmitError(archers.length > 1 ? `Choisissez au moins un départ pour l'archer ${missing + 1}.` : 'Choisissez au moins un départ.');
    setSubmitting(true);
    try {
      const res = await api<{ registrations: { token: string; archer: MyRegistration }[] }>(`/api/competitions/${slug}/registrations`, {
        method: 'POST',
        body: {
          ...contact,
          archers: archers.map(({ key: _k, lookedUp: _l, lookup: _lu, filled: _f, ...a }) => ({
            ...a,
            trispot: a.trispot && !!a.weapon && !!a.ageCategory && trispotAllowed(a.weapon, a.ageCategory),
          })),
        },
      });
      if (res.registrations.length === 1) navigate(`/inscription/${res.registrations[0]!.token}?nouveau=1`);
      else setDone(res.registrations);
    } catch (err) {
      setSubmitError((err as Error).message);
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <Shell>
        <h1>{settings.name}</h1>
        <div className="alert success">
          {done.length} inscriptions enregistrées. Un email récapitulatif a été envoyé à {contact.email}, avec le lien personnel de chaque archer.
        </div>
        <div className="card">
          {done.map(({ token, archer }) => (
            <p key={token}>
              <Link to={`/inscription/${token}`}>
                {archer.lastName.toUpperCase()} {archer.firstName}
              </Link>{' '}
              <span className="hint">· {archer.entries.map((e) => `${e.label} (${e.status === 'confirmed' ? 'inscrit' : "liste d'attente"})`).join(', ')}</span>
            </p>
          ))}
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1>{settings.name}</h1>
      {settings.organizer && (
        <p className="subtitle" style={{ marginBottom: 0 }}>
          {settings.organizer}
        </p>
      )}
      <p className="subtitle">
        {competitionSubtitle(settings) && `${competitionSubtitle(settings)} · `}
        <Link to={`/c/${slug}/mandat`}>Voir le mandat</Link>
        {settings.publicList && (
          <>
            {' · '}
            <Link to={`/c/${slug}/inscrits`}>Voir les inscrits</Link>
          </>
        )}
        {settings.publicPlan && (
          <>
            {' · '}
            <Link to={`/c/${slug}/plan`}>Plan des cibles</Link>
          </>
        )}
      </p>
      {settings.registrationOpen && settings.registrationDeadline && (
        <div className="alert warn">Inscription avant le {formatDate(settings.registrationDeadline, true)}.</div>
      )}
      {settings.registrationOpen && settings.review && (
        <div className="alert warn">
          Le concours approche : les nouvelles inscriptions doivent être validées par l'organisateur. Votre place est gardée en attendant, et vous recevrez un
          email dès qu'il aura décidé.
        </div>
      )}
      <DepartFills departs={data.departs} />
      {settings.info && <div className="card info">{settings.info}</div>}
      {!settings.registrationOpen ? (
        <div className="alert warn">Les inscriptions sont fermées.</div>
      ) : (
        <form onSubmit={submit}>
          {archers.map((a, index) => (
            <ArcherCard
              key={a.key}
              archer={a}
              index={index}
              count={archers.length}
              data={data}
              onChange={(patch) => update(a.key, patch)}
              onLookup={() => lookupLicence(a)}
              onRemove={() => setArchers((list) => list.filter((x) => x.key !== a.key))}
            />
          ))}
          <div className="add-archer">
            <button type="button" className="secondary" onClick={() => setArchers((list) => [...list, emptyArcher(list[list.length - 1]?.club)])}>
              + Inscrire un autre archer
            </button>
            <span className="hint">Famille, entraîneur ou club : plusieurs archers d'un coup, avec une seule adresse email.</span>
          </div>

          <div className="card">
            <h2>Contact</h2>
            <div className="grid-2">
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  required
                  value={contact.email}
                  onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                  autoComplete="email"
                />
                <span className="hint">
                  {archers.length > 1
                    ? 'Vous y recevrez le récapitulatif et le lien de chaque archer pour modifier son inscription.'
                    : 'Vous y recevrez la confirmation et le lien pour modifier votre inscription.'}
                </span>
              </label>
              <label className="field">
                <span>Téléphone (facultatif)</span>
                <input type="tel" value={contact.phone} onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))} autoComplete="tel" />
              </label>
              <label className="field span-2">
                <span>Commentaire pour l'organisateur (facultatif)</span>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={contact.comment}
                  placeholder="ex : arrivée vers 9 h, covoiturage avec le club, besoin d'une cible basse…"
                  onChange={(e) => setContact((c) => ({ ...c, comment: e.target.value }))}
                />
              </label>
            </div>
            <label className="honeypot" aria-hidden="true">
              Site web
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={contact.website}
                onChange={(e) => setContact((c) => ({ ...c, website: e.target.value }))}
              />
            </label>
            <label className="choice">
              <input type="checkbox" required checked={contact.consent} onChange={(e) => setContact((c) => ({ ...c, consent: e.target.checked }))} />
              <span>
                J'accepte que ces informations soient utilisées par le club organisateur pour gérer ce concours. Elles sont supprimées après le concours.
                {settings.publicList && " Le nom, le prénom, le club, la catégorie et l'arme de chaque archer apparaissent sur la liste publique des inscrits."}
              </span>
            </label>
          </div>

          {submitError && <div className="alert error">{submitError}</div>}
          <div className="card summary">
            <div>
              <div className="hint">À régler au greffe le jour du concours</div>
              <div className="total">{total === undefined ? '—' : total === null ? 'Tarif à préciser' : formatPrice(total)}</div>
              {archers.length > 1 && <div className="hint">{archers.length} archers</div>}
            </div>
            <button type="submit" disabled={submitting}>
              {submitting ? 'Envoi…' : archers.length > 1 ? `Inscrire les ${archers.length} archers` : "S'inscrire"}
            </button>
          </div>
        </form>
      )}
      <Resend slug={slug} />
    </Shell>
  );
}

function ArcherCard({
  archer: a,
  index,
  count,
  data,
  onChange,
  onLookup,
  onRemove,
}: {
  archer: ArcherForm;
  index: number;
  count: number;
  data: PublicData;
  onChange: (patch: Partial<ArcherForm>) => void;
  onLookup: () => void;
  onRemove: () => void;
}) {
  const { settings, departs } = data;
  const categories = allowedCategories(settings.excludedCategories).filter((c) => !a.weapon || c.weapons.includes(a.weapon));
  const canTrispot = a.weapon !== '' && a.ageCategory !== '' && trispotAllowed(a.weapon, a.ageCategory);
  const face = archerFace(a);
  const price = a.ageCategory ? priceFor(a.ageCategory, settings.prices) : undefined;
  const name = (field: string) => `${field}-${a.key}`;
  return (
    <section className="card archer-card">
      <div className="summary">
        <h2>{count > 1 ? `Archer ${index + 1}${a.firstName ? ` · ${a.firstName}` : ''}` : "L'archer"}</h2>
        {count > 1 && (
          <button type="button" className="secondary small" onClick={onRemove}>
            Retirer
          </button>
        )}
      </div>
      <div className="grid-2">
        <label className="field">
          <span>N° de licence</span>
          <input
            type="text"
            required
            value={a.licence}
            onChange={(e) => onChange({ licence: e.target.value, ...(a.filled ? { filled: false, lookup: undefined } : {}) })}
            onBlur={onLookup}
            placeholder="ex : 123456A"
            autoComplete="off"
          />
        </label>
        <label className="field">
          <span>Nom</span>
          <input
            type="text"
            required
            disabled={a.filled}
            value={a.lastName}
            onChange={(e) => onChange({ lastName: e.target.value })}
            onBlur={onLookup}
            autoComplete={index === 0 ? 'family-name' : 'off'}
          />
        </label>
        {settings.licenceLookup && !a.filled && !a.lookup && (
          <span className="hint span-2">Commencez par la licence et le nom : prénom, sexe, club et catégorie se complètent depuis la base FFTA.</span>
        )}
        <label className="field">
          <span>Prénom</span>
          <input
            type="text"
            required
            disabled={a.filled}
            value={a.firstName}
            onChange={(e) => onChange({ firstName: e.target.value })}
            autoComplete={index === 0 ? 'given-name' : 'off'}
          />
        </label>
        <label className="field">
          <span>Club</span>
          <input type="text" required disabled={a.filled} value={a.club} onChange={(e) => onChange({ club: e.target.value })} />
        </label>
      </div>
      {a.lookup && (
        <div className={`alert ${a.lookup.kind} lookup-alert`}>
          <span>{a.lookup.text}</span>
          {a.filled && (
            <button type="button" className="secondary small" onClick={() => onChange({ filled: false })}>
              Corriger
            </button>
          )}
        </div>
      )}
      <fieldset>
        <legend>Sexe</legend>
        <div className="choices">
          {(['F', 'H'] as const).map((s) => (
            <label key={s} className="choice">
              <input type="radio" name={name('sex')} required disabled={a.filled} checked={a.sex === s} onChange={() => onChange({ sex: s })} />
              {s === 'F' ? 'Femme' : 'Homme'}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Arme</legend>
        <div className="choices">
          {WEAPONS.map((w) => (
            <label key={w.code} className="choice">
              <input
                type="radio"
                name={name('weapon')}
                required
                checked={a.weapon === w.code}
                onChange={() =>
                  onChange({ weapon: w.code, ageCategory: AGE_CATEGORIES.find((c) => c.code === a.ageCategory)?.weapons.includes(w.code) ? a.ageCategory : '' })
                }
              />
              {w.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>Catégorie</span>
        <select required value={a.ageCategory} onChange={(e) => onChange({ ageCategory: e.target.value })}>
          <option value="">Choisir…</option>
          {categories.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
        <span className="hint">Catégorie de la saison en cours, comme sur la licence.</span>
      </label>
      {canTrispot && (
        <fieldset>
          <legend>Blason</legend>
          <div className="choices">
            <label className="choice">
              <input type="radio" name={name('trispot')} checked={!a.trispot} onChange={() => onChange({ trispot: false })} />
              {FACE_LABELS['40']}
            </label>
            <label className="choice">
              <input type="radio" name={name('trispot')} checked={a.trispot} onChange={() => onChange({ trispot: true })} />
              Trispot
            </label>
          </div>
        </fieldset>
      )}
      {face && (
        <p className="hint">
          Blason : <FaceBadge face={face} />
          {price !== undefined && ` · ${price === null ? 'tarif à préciser' : `${formatPrice(price)} par départ`}`}
        </p>
      )}
      <fieldset>
        <legend>Départs</legend>
        <div className="departs">
          {departs.map((d) => {
            const left = face ? d.remaining[face] : undefined;
            return (
              <label key={d.id} className="depart">
                <input
                  type="checkbox"
                  checked={a.departIds.includes(d.id)}
                  onChange={(e) => onChange({ departIds: e.target.checked ? [...a.departIds, d.id] : a.departIds.filter((x) => x !== d.id) })}
                />
                <span className="label">{d.label}</span>
                <span className="status">
                  {left === undefined ? (
                    <span className="hint">Choisissez l'arme et la catégorie pour voir les places</span>
                  ) : left > 0 ? (
                    <span className="pill ok">
                      {left} place{left > 1 ? 's' : ''} pour ce blason
                    </span>
                  ) : (
                    <span className="pill warn">Complet pour ce blason : liste d'attente</span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </section>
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
        <p>Si cette licence est inscrite, le lien vers l'inscription vient d'être envoyé à l'adresse email donnée lors de l'inscription.</p>
      ) : (
        <form onSubmit={submit} className="actions">
          <input type="text" required placeholder="N° de licence" value={licence} onChange={(e) => setLicence(e.target.value)} style={{ maxWidth: 220 }} />
          <button type="submit" className="secondary">
            Recevoir le lien par email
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
