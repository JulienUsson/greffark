import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FACE_LABELS, findAgeCategory } from '../../shared/categories';
import { FREE_METHOD, paymentLabel, type PaymentMethod } from '../../shared/greffe';
import { parisToday } from '../../shared/mandat';
import { api, ApiError, formatPrice } from '../api';
import { Brand } from '../components';
import { FinanceSummary } from '../greffe/FinanceSummary';
import { useGreffe, type GreffeArcher, type GreffeData, type GreffeEntry } from '../greffe/store';

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const terms = (query: string) => query.split(/\s+/).map(fold).filter(Boolean);

const matches = (archer: GreffeArcher, words: string[]) => {
  const fields = [archer.lastName, archer.firstName, archer.club, archer.licence, `${archer.lastName}${archer.firstName}`].map(fold);
  return words.every((w) => fields.some((f) => f.includes(w)));
};

export function Greffe() {
  const { id } = useParams();
  const greffe = useGreffe(Number(id));
  const [departId, setDepartId] = useState<number>();
  const [query, setQuery] = useState('');
  const [todo, setTodo] = useState(false);
  const [showFinance, setShowFinance] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const nextArcher = () => {
    setQuery('');
    searchInput.current?.focus();
  };
  const data = greffe.data;

  useEffect(() => {
    if (!data || departId !== undefined) return;
    const today = parisToday();
    setDepartId((data.departs.find((d) => d.day === today) ?? data.departs[0])?.id);
  }, [data, departId]);

  const archers = useMemo(() => new Map(data?.archers.map((a) => [a.id, a])), [data]);

  if (!data) {
    return (
      <main className="page wide greffe">
        <Brand to={`/admin/${id}`} />
        {greffe.state === 'login' ? (
          <LoginNeeded id={id!} />
        ) : greffe.state === 'offline' ? (
          <div className="alert error">Pas de réseau, et ce concours n'a pas encore été ouvert sur cet appareil : ouvrez le greffe une première fois en ligne.</div>
        ) : greffe.error ? (
          <div className="alert error">{greffe.error}</div>
        ) : (
          <p>Chargement…</p>
        )}
      </main>
    );
  }

  const words = terms(query);
  const inDepart = new Set(data.entries.filter((e) => e.departId === departId).map((e) => e.archerId));
  const firstWord = words[0] ?? '';
  const list = data.entries
    .filter((e) => (words.length === 0 ? e.departId === departId : e.departId === departId || !inDepart.has(e.archerId)))
    .filter((e) => !todo || (e.status === 'confirmed' && e.presentAt === null))
    .map((e) => ({ entry: e, archer: archers.get(e.archerId)! }))
    .filter(({ archer }) => words.length === 0 || matches(archer, words))
    .sort(
      (a, b) =>
        Number(b.entry.departId === departId) - Number(a.entry.departId === departId) ||
        Number(fold(b.archer.lastName).startsWith(firstWord)) - Number(fold(a.archer.lastName).startsWith(firstWord)) ||
        a.archer.lastName.localeCompare(b.archer.lastName, 'fr') ||
        a.archer.firstName.localeCompare(b.archer.firstName, 'fr'),
    );
  const single = words.length > 0 && new Set(list.map((r) => r.archer.id)).size === 1 ? list[0]!.archer.id : undefined;
  const depart = data.finance.departs.find((d) => d.departId === departId);
  const toPoint = data.entries.filter((e) => e.departId === departId && e.status === 'confirmed' && e.presentAt === null).length;

  return (
    <main className="page wide greffe">
      <Brand to={`/admin/${id}`}>
        <SyncBadge state={greffe.state} pending={greffe.pending} savedAt={greffe.savedAt} onRetry={greffe.sync} />
      </Brand>
      <p className="no-print">
        <Link to={`/admin/${id}`}>← Administration du concours</Link>
      </p>
      <h1>Greffe · {data.competition.name}</h1>
      {greffe.state === 'login' && <LoginNeeded id={id!} pending={greffe.pending} />}
      {greffe.state === 'error' && <div className="alert error">{greffe.error}</div>}
      <div className="greffe-departs" role="tablist">
        {data.departs.map((d) => (
          <button key={d.id} role="tab" aria-selected={d.id === departId} className={d.id === departId ? '' : 'secondary'} onClick={() => setDepartId(d.id)}>
            {d.label}
          </button>
        ))}
      </div>
      {depart && (
        <div className="greffe-summary">
          <div>
            <span className="big">
              {depart.present}/{depart.entries}
            </span>{' '}
            présents
          </div>
          <div>
            <span className="big">{formatPrice(depart.collected)}</span> encaissés
          </div>
          <div>
            <span className="big">{formatPrice(depart.remaining)}</span> à encaisser (présents)
          </div>
          <div>
            <span className="big">{depart.absent}</span> absent{depart.absent > 1 ? 's' : ''}
          </div>
        </div>
      )}
      <div className="greffe-search">
        <input
          ref={searchInput}
          type="search"
          aria-label="Rechercher un archer"
          placeholder="Nom, prénom, club ou licence… (ex : dur pa)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setQuery('');
          }}
          autoFocus
          autoComplete="off"
          spellCheck={false}
        />
        <button className={todo ? '' : 'secondary'} aria-pressed={todo} onClick={() => setTodo(!todo)}>
          À pointer ({toPoint})
        </button>
      </div>
      <div className="greffe-list">
        {list.length === 0 && (
          <p>{words.length > 0 ? 'Aucun archer ne correspond à la recherche.' : todo ? 'Tout le monde est pointé sur ce départ.' : 'Aucun archer inscrit sur ce départ.'}</p>
        )}
        {list.map(({ entry, archer }) => (
          <GreffeRow
            key={entry.id}
            data={data}
            entry={entry}
            archer={archer}
            highlighted={archer.id === single}
            otherDepart={entry.departId === departId ? undefined : data.departs.find((d) => d.id === entry.departId)?.label}
            onDone={words.length > 0 ? nextArcher : undefined}
            greffe={greffe}
          />
        ))}
      </div>
      <div className="card no-print">
        <button className="secondary" onClick={() => setShowFinance(!showFinance)}>
          {showFinance ? 'Masquer le bilan financier' : 'Bilan financier du concours'}
        </button>
        {showFinance && (
          <>
            <FinanceSummary finance={data.finance} departs={data.departs} />
            <a className="button secondary" href={`/api/admin/competitions/${id}/export/tresorier`}>
              Récapitulatif pour le trésorier (CSV)
            </a>
          </>
        )}
      </div>
    </main>
  );
}

type Greffe = ReturnType<typeof useGreffe>;

function GreffeRow({
  data,
  entry,
  archer,
  highlighted,
  otherDepart,
  onDone,
  greffe,
}: {
  data: GreffeData;
  entry: GreffeEntry;
  archer: GreffeArcher;
  highlighted: boolean;
  otherDepart?: string;
  onDone?: () => void;
  greffe: Greffe;
}) {
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(highlighted);
  useEffect(() => {
    if (highlighted) setChecking(true);
  }, [highlighted]);
  const others = data.entries.filter((e) => e.archerId === archer.id && e.id !== entry.id && e.status === 'confirmed' && !e.paymentMethod);
  const [alsoPay, setAlsoPay] = useState<string[]>([]);
  const toReview = entry.status === 'pending';
  const cancelled = entry.status !== 'confirmed' && !toReview;
  const [reviewing, setReviewing] = useState(false);
  const validate = async () => {
    setReviewing(true);
    try {
      await api(`/api/admin/entries/${entry.id}/review`, { method: 'POST', body: { accept: true } });
      await greffe.sync();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Pas de réseau : la validation demande une connexion.');
    } finally {
      setReviewing(false);
    }
  };
  const present = entry.presentAt !== null;
  const methods = [...data.competition.payments, FREE_METHOD.code] as PaymentMethod[];
  const departLabel = (departId: number) => data.departs.find((d) => d.id === departId)?.label ?? '';
  const total = archer.price === null ? null : archer.price * (1 + alsoPay.length);
  return (
    <div id={`archer-${archer.id}`} className={`greffe-row ${present ? 'present' : ''} ${highlighted ? 'highlighted' : ''} ${cancelled ? 'cancelled' : ''}`}>
      <div className="who">
        <strong>
          {archer.lastName.toUpperCase()} {archer.firstName}
        </strong>
        {otherDepart && <span className="pill offer">{otherDepart}</span>}
        {entry.target && <span className="pill target-pill">Cible {entry.target}</span>}
        {cancelled && <span className="pill warn">Annulé après paiement : à rembourser ?</span>}
        {toReview && <span className="pill pending">Inscription à valider</span>}
        {archer.ffta && <FftaPill state={archer.ffta.state} />}
        <div className="hint">
          {archer.club} · {archer.licence} · {archer.weapon} {archer.ageCategory} {archer.sex === 'F' ? 'F' : 'H'} · {FACE_LABELS[archer.face]}
        </div>
        {archer.comment && <div className="archer-comment">« {archer.comment} »</div>}
        {archer.note && <div className="archer-note">{archer.note}</div>}
      </div>
      <div className="actions">
        <button className="secondary small" aria-expanded={checking} onClick={() => setChecking(!checking)}>
          Licence
        </button>
        {toReview && (
          <button className="ok" disabled={reviewing} onClick={validate}>
            {reviewing ? 'Validation…' : "Valider l'inscription"}
          </button>
        )}
        {!cancelled && !toReview && (
          <button
            className={present ? 'ok' : 'secondary'}
            aria-pressed={present}
            onClick={() => {
              greffe.setPresent(entry.id, !present);
              if (!present && entry.paymentMethod) onDone?.();
            }}
          >
            {present ? '✓ Présent' : 'Pointer présent'}
          </button>
        )}
        {entry.paymentMethod ? (
          <span className="paid">
            <span className="pill ok">
              Payé {formatPrice(entry.paidAmount)} · {paymentLabel(entry.paymentMethod)}
            </span>
            <button
              className="link-button neutral"
              onClick={() => {
                if (confirm(`Annuler le paiement de ${archer.firstName} ${archer.lastName} pour ce départ ?`)) greffe.unpay(entry.id);
              }}
            >
              Annuler
            </button>
          </span>
        ) : (
          !cancelled &&
          !toReview && (
            <button
              onClick={() => {
                setAlsoPay(others.map((o) => o.id));
                setPaying(!paying);
              }}
            >
              Encaisser {archer.price === null ? '' : formatPrice(archer.price)}
            </button>
          )
        )}
      </div>
      {checking && <LicenceCheckPanel archer={archer} />}
      {paying && !entry.paymentMethod && (
        <div className="pay-panel">
          {others.length > 0 && (
            <div className="also">
              {others.map((o) => (
                <label key={o.id} className="choice">
                  <input
                    type="checkbox"
                    checked={alsoPay.includes(o.id)}
                    onChange={(e) => setAlsoPay(e.target.checked ? [...alsoPay, o.id] : alsoPay.filter((x) => x !== o.id))}
                  />
                  <span>
                    Encaisser aussi le {departLabel(o.departId)} ({formatPrice(archer.price)})
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="hint">
            Total : <strong>{formatPrice(total)}</strong>
            {archer.price === null && ' (tarif non défini pour cette catégorie : le paiement est enregistré à 0 €)'}
          </div>
          <div className="methods">
            {methods.map((m) => (
              <button
                key={m}
                className={m === FREE_METHOD.code ? 'secondary' : ''}
                onClick={() => {
                  greffe.pay([entry.id, ...alsoPay], m, present ? undefined : entry.id);
                  setPaying(false);
                  onDone?.();
                }}
              >
                {paymentLabel(m)}
              </button>
            ))}
            <button className="ghost" onClick={() => setPaying(false)}>
              Fermer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SyncBadge({ state, pending, savedAt, onRetry }: { state: string; pending: number; savedAt?: string; onRetry: () => void }) {
  const time = savedAt ? new Date(savedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  const label =
    state === 'offline'
      ? `Hors ligne${pending ? ` · ${pending} action${pending > 1 ? 's' : ''} en attente` : ''}`
      : state === 'syncing'
        ? 'Synchronisation…'
        : state === 'login'
          ? `Reconnexion nécessaire${pending ? ` · ${pending} en attente` : ''}`
          : state === 'error'
            ? 'Erreur de synchronisation'
            : `Synchronisé${time ? ` à ${time}` : ''}`;
  return (
    <button className={`sync-badge ${state}`} onClick={onRetry} title="Synchroniser maintenant">
      {label}
    </button>
  );
}

function LoginNeeded({ id, pending = 0 }: { id: string; pending?: number }) {
  return (
    <div className="alert warn">
      Votre session a expiré.{' '}
      {pending > 0 && `${pending} action${pending > 1 ? 's' : ''} en attente sont gardées sur cet appareil et seront envoyées après la reconnexion. `}
      <a href={`/admin/${id}`} target="_blank" rel="noreferrer">
        Se reconnecter
      </a>{' '}
      (dans un nouvel onglet), puis revenez ici.
    </div>
  );
}

const FFTA_PILLS: Record<NonNullable<GreffeArcher['ffta']>['state'], [string, string]> = {
  verified: ['ok', 'Licence vérifiée'],
  name: ['warn', 'Nom différent à la FFTA'],
  unknown: ['warn', 'Licence inconnue de la FFTA'],
  status: ['warn', 'Licence non valide'],
};

function FftaPill({ state }: { state: NonNullable<GreffeArcher['ffta']>['state'] }) {
  const [kind, label] = FFTA_PILLS[state];
  return <span className={`pill ${kind}`}>{label}</span>;
}

function LicenceCheckPanel({ archer }: { archer: GreffeArcher }) {
  const f = archer.ffta;
  const category = (code: string | null | undefined) => (code ? (findAgeCategory(code)?.label ?? code) : '—');
  return (
    <div className="licence-check">
      <p>
        Demandez la licence avec photo (appli ou attestation FFTA, ou carte) et vérifiez que la photo correspond à la personne, puis ces informations :
      </p>
      <dl>
        <dt>N° de licence</dt>
        <dd>
          <code>{archer.licence}</code>
        </dd>
        <dt>Nom</dt>
        <dd>
          {(f?.lastName ?? archer.lastName).toUpperCase()} {f?.firstName ?? archer.firstName}
          {f?.state === 'name' && <span className="hint"> (inscrit comme {archer.lastName.toUpperCase()} {archer.firstName})</span>}
        </dd>
        {f?.birthYear ? (
          <>
            <dt>Année de naissance</dt>
            <dd>{f.birthYear}</dd>
          </>
        ) : null}
        <dt>Club</dt>
        <dd>{f?.club ?? archer.club}</dd>
        <dt>Catégorie</dt>
        <dd>
          {category(archer.ageCategory)}
          {f?.category && <span className="hint"> (FFTA : {category(f.category)})</span>}
        </dd>
        <dt>Statut FFTA</dt>
        <dd>{f ? <FftaPill state={f.state} /> : <span className="hint">base FFTA non importée</span>}</dd>
      </dl>
    </div>
  );
}
