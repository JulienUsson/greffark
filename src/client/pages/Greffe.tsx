import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FACE_LABELS, findAgeCategory } from '../../shared/categories';
import { FREE_METHOD, paymentLabel, type PaymentMethod } from '../../shared/greffe';
import { parisToday } from '../../shared/mandat';
import { formatPrice } from '../api';
import { Brand } from '../components';
import { FinanceSummary } from '../greffe/FinanceSummary';
import { Scanner, scannerAvailable } from '../greffe/Scanner';
import { cachedCompetitions, sha256, useGreffe, type GreffeArcher, type GreffeData, type GreffeEntry } from '../greffe/store';

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function Greffe() {
  const { id } = useParams();
  const greffe = useGreffe(Number(id));
  const [search, setSearch] = useSearchParams();
  const highlighted = search.get('archer');
  const [departId, setDepartId] = useState<number>();
  const [query, setQuery] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string>();
  const [showFinance, setShowFinance] = useState(false);
  const data = greffe.data;

  useEffect(() => {
    if (!data || departId !== undefined) return;
    const today = parisToday();
    setDepartId((data.departs.find((d) => d.day === today) ?? data.departs[0])?.id);
  }, [data, departId]);

  useEffect(() => {
    if (!data || !highlighted) return;
    const mine = data.entries.filter((e) => e.archerId === highlighted && e.status === 'confirmed');
    if (mine.length > 0 && !mine.some((e) => e.departId === departId)) {
      const today = parisToday();
      const preferred = mine.find((e) => data.departs.find((d) => d.id === e.departId)?.day === today) ?? mine[0]!;
      setDepartId(preferred.departId);
    }
    setQuery('');
    const timer = window.setTimeout(() => document.getElementById(`archer-${highlighted}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 100);
    return () => window.clearTimeout(timer);
  }, [highlighted, data?.entries.length]);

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

  const list = data.entries
    .filter((e) => e.departId === departId)
    .map((e) => ({ entry: e, archer: archers.get(e.archerId)! }))
    .filter(({ archer }) => {
      if (!query) return true;
      const q = fold(query);
      return [archer.lastName, archer.firstName, archer.club, archer.licence].some((v) => fold(v).includes(q));
    })
    .sort((a, b) => a.archer.lastName.localeCompare(b.archer.lastName, 'fr') || a.archer.firstName.localeCompare(b.archer.firstName, 'fr'));
  const depart = data.finance.departs.find((d) => d.departId === departId);

  const onScan = async (text: string) => {
    setScanning(false);
    const token = text.match(/\/greffe\/([^/?#\s]+)/)?.[1] ?? text.trim();
    const hash = await sha256(token);
    const archer = data.archers.find((a) => a.tokenHash === hash);
    if (!archer) {
      setScanError("Ce QR code ne correspond à aucun archer inscrit à ce concours.");
      return;
    }
    setScanError(undefined);
    setSearch({ archer: archer.id });
  };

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
          type="search"
          placeholder="Nom, club ou licence…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (highlighted) setSearch({});
          }}
          autoFocus
        />
        {scannerAvailable() && (
          <button className="secondary" onClick={() => setScanning(true)}>
            Scanner un QR code
          </button>
        )}
      </div>
      {scanError && <div className="alert error">{scanError}</div>}
      {scanning && <Scanner onResult={onScan} onClose={() => setScanning(false)} />}
      <div className="greffe-list">
        {list.length === 0 && <p>{query ? 'Aucun archer ne correspond à la recherche sur ce départ.' : 'Aucun archer inscrit sur ce départ.'}</p>}
        {list.map(({ entry, archer }) => (
          <GreffeRow key={entry.id} data={data} entry={entry} archer={archer} highlighted={archer.id === highlighted} greffe={greffe} />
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

function GreffeRow({ data, entry, archer, highlighted, greffe }: { data: GreffeData; entry: GreffeEntry; archer: GreffeArcher; highlighted: boolean; greffe: Greffe }) {
  const [paying, setPaying] = useState(false);
  const [checking, setChecking] = useState(highlighted);
  useEffect(() => {
    if (highlighted) setChecking(true);
  }, [highlighted]);
  const others = data.entries.filter((e) => e.archerId === archer.id && e.id !== entry.id && e.status === 'confirmed' && !e.paymentMethod);
  const [alsoPay, setAlsoPay] = useState<string[]>([]);
  const cancelled = entry.status !== 'confirmed';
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
        {entry.target && <span className="pill target-pill">Cible {entry.target}</span>}
        {cancelled && <span className="pill warn">Annulé après paiement : à rembourser ?</span>}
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
        {!cancelled && (
          <button className={present ? 'ok' : 'secondary'} aria-pressed={present} onClick={() => greffe.setPresent(entry.id, !present)}>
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
          !cancelled && (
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

export function GreffeScan() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState<'looking' | 'public' | 'unknown'>('looking');
  useEffect(() => {
    let alive = true;
    (async () => {
      const hash = await sha256(token!);
      for (const data of cachedCompetitions()) {
        const archer = data.archers.find((a) => a.tokenHash === hash);
        if (archer) {
          navigate(`/admin/${data.competition.id}/greffe?archer=${archer.id}`, { replace: true });
          return;
        }
      }
      try {
        const res = await fetch(`/api/admin/greffe/scan/${encodeURIComponent(token!)}`, { credentials: 'same-origin' });
        if (res.ok) {
          const { competitionId, archerId } = (await res.json()) as { competitionId: number; archerId: string };
          navigate(`/admin/${competitionId}/greffe?archer=${archerId}`, { replace: true });
          return;
        }
        if (alive) setState(res.status === 404 ? 'unknown' : 'public');
      } catch {
        if (alive) setState('public');
      }
    })();
    return () => {
      alive = false;
    };
  }, [token]);
  return (
    <main className="page">
      <Brand />
      {state === 'looking' && <p>Recherche de l'inscription…</p>}
      {state === 'public' && (
        <div className="card">
          <h1>QR code du greffe</h1>
          <p>Ce QR code est à présenter au greffe du concours à votre arrivée : il permet de vous pointer et d'enregistrer votre paiement.</p>
          <Link className="button" to={`/inscription/${token}`}>
            Voir mon inscription
          </Link>
        </div>
      )}
      {state === 'unknown' && <div className="alert error">Ce QR code ne correspond à aucune inscription : elle a peut-être été supprimée.</div>}
    </main>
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
