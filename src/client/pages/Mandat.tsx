import QRCode from 'qrcode';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  allowedCategories,
  dayGroups,
  dayLabel,
  formatDate,
  formatDateRange,
  formatTime,
  mapsUrl,
  MENTIONS,
  PAYMENT_METHODS,
  splitList,
  youthRange,
} from '../../shared/mandat';
import { api, formatPrice, type Asset, type PublicData, type PublicDepart } from '../api';
import { Target, useAsync } from '../components';

export function rich(text: string): ReactNode {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>));
}

const RINGS = ['gold', 'red', 'blue', 'black'] as const;

const A4_HEIGHT_PX = (296 * 96) / 25.4;

function useFitToPage() {
  const observer = useRef<ResizeObserver>(undefined);
  return useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    const fit = () => {
      el.style.minHeight = '0px';
      const height = el.offsetHeight;
      el.style.minHeight = '';
      el.style.setProperty('--fit', String(Math.min(1, A4_HEIGHT_PX / height)));
    };
    observer.current = new ResizeObserver(fit);
    observer.current.observe(el);
    fit();
  }, []);
}

function Logo({ asset }: { asset?: Asset }) {
  return <div className="m-logo">{asset && <img src={`/api/assets/${asset.id}`} alt="" />}</div>;
}

function Header({ data, compact = false }: { data: PublicData; compact?: boolean }) {
  const { settings: s, assets } = data;
  const dates = formatDateRange(s.startDate, s.endDate);
  const mentions = MENTIONS.filter((m) => splitList(s.mentions).includes(m.code));
  return (
    <header className={`m-head${compact ? ' compact' : ''}`}>
      <Logo asset={assets.find((a) => a.kind === 'header-left')} />
      <div className="m-title">
        {s.organizer && <div className="m-organizer">{s.organizer}</div>}
        <h1>{s.name}</h1>
        {dates && <div className="m-dates">{dates.charAt(0).toUpperCase() + dates.slice(1)}</div>}
        {!compact && mentions.length > 0 && (
          <div className="m-mentions">
            {mentions.map((m) => (
              <span key={m.code}>{m.label}</span>
            ))}
          </div>
        )}
      </div>
      <Logo asset={assets.find((a) => a.kind === 'header-right')} />
    </header>
  );
}

function Section({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`m-section ${className}`}>
      <h2>
        <Target size={18} />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Schedule({ departs, shootingStart }: { departs: PublicDepart[]; shootingStart: string }) {
  const rows: [string, (d: PublicDepart) => string][] = [
    ['Ouverture du greffe', (d) => d.greffe],
    ["Début de l'échauffement", (d) => d.warmup],
    ['Fin des tirs', (d) => d.finish],
    ['Résultats et podiums', (d) => d.results],
    ['Rythme', (d) => d.rhythm],
  ];
  const generic = (d: PublicDepart, i: number) => d.label.trim().toLowerCase() === `départ ${i + 1}`;
  return (
    <table className="m-schedule">
      <thead>
        {departs.some((d) => d.day) && (
          <tr className="m-days">
            <th />
            {dayGroups(departs).map((g, i) => (
              <th key={i} colSpan={g.span}>
                {dayLabel(g.day)}
              </th>
            ))}
          </tr>
        )}
        <tr className="m-departs">
          <th>Départ</th>
          {departs.map((d, i) => (
            <th key={d.id}>
              <span className={`m-ring ${RINGS[i % RINGS.length]}`}>{i + 1}</span>
              {!generic(d, i) && <small>{d.label}</small>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.slice(0, 2).map(
          ([label, get]) =>
            departs.some((d) => get(d)) && (
              <tr key={label}>
                <th>{label}</th>
                {departs.map((d) => (
                  <td key={d.id}>{formatTime(get(d))}</td>
                ))}
              </tr>
            ),
        )}
        {shootingStart && (
          <tr>
            <th>Début des tirs</th>
            <td colSpan={departs.length}>{shootingStart}</td>
          </tr>
        )}
        {rows.slice(2).map(
          ([label, get]) =>
            departs.some((d) => get(d)) && (
              <tr key={label}>
                <th>{label}</th>
                {departs.map((d) => (
                  <td key={d.id}>{formatTime(get(d)) || '—'}</td>
                ))}
              </tr>
            ),
        )}
      </tbody>
    </table>
  );
}

export function Mandat() {
  const { slug = '' } = useParams();
  const { data, error } = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const [qr, setQr] = useState<string>();
  const firstPage = useFitToPage();
  const teamsPage = useFitToPage();
  const formUrl = `${window.location.origin}/c/${slug}`;

  useEffect(() => {
    QRCode.toString(formUrl, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#12284a', light: '#ffffff' } }).then(setQr);
  }, [formUrl]);

  if (error) return <div className="page alert error">{error.message}</div>;
  if (!data) return <div className="page">Chargement…</div>;
  const { settings: s, departs, assets } = data;
  const categories = allowedCategories(s.excludedCategories);
  const youth = youthRange(categories);
  const beginners = categories.some((c) => c.tier === 'beginner');
  const payments = splitList(s.payments);
  const partners = assets.filter((a) => a.kind === 'partner');
  const teams = s.teams
    .split('\n')
    .map((t) => t.trim())
    .filter(Boolean);
  const capacity = departs.length ? Math.max(...departs.map((d) => d.capacity)) : 0;
  const map = mapsUrl(s.coordinates, [s.venue, s.address].filter(Boolean).join(', '));
  const single = s.prices.youth === s.prices.adult && (!beginners || s.prices.beginner === null || s.prices.beginner === s.prices.adult);
  const contact = s.contactName || s.contactPhone || s.contactEmail;

  return (
    <div className="mandat-screen">
      <div className="mandat-toolbar no-print">
        <Link to={`/c/${slug}`}>← Inscription</Link>
        <button onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
      </div>

      <article className="mandat-page" ref={firstPage}>
        <Header data={data} />
        <div className="m-body">
          <p className="m-invite">
            {s.organizer || 'Le club'} a le plaisir de vous inviter à la compétition qu'il organise
            {s.venue || s.address ? ' :' : '.'}
          </p>
          {(s.venue || s.address) && (
            <div className="m-place">
              <div>
                {s.venue && <strong>{s.venue}</strong>}
                {s.address && <span>{s.address}</span>}
              </div>
              {map && (
                <a href={map} className="m-map">
                  {s.coordinates ? `GPS ${s.coordinates}` : 'Voir sur la carte'}
                </a>
              )}
            </div>
          )}
          {s.highlight && <div className="m-highlight">{rich(s.highlight)}</div>}

          <div className="m-grid">
            <Section title="Horaires">
              <div className="m-scroll">
                <Schedule departs={departs} shootingStart={s.shootingStart} />
              </div>
              <p className="m-note">{capacity} archers par départ, inscriptions prises par ordre d'arrivée. Inscription possible sur plusieurs départs.</p>
            </Section>
            <aside className="m-side">
              <div className="m-box">
                <h3>Tarifs par départ</h3>
                <dl className="m-prices">
                  {single ? (
                    <>
                      <dt>Tarif unique</dt>
                      <dd>{formatPrice(s.prices.adult)}</dd>
                    </>
                  ) : (
                    <>
                      {youth && (
                        <>
                          <dt>Jeunes ({youth})</dt>
                          <dd>{formatPrice(s.prices.youth)}</dd>
                        </>
                      )}
                      <dt>Adultes</dt>
                      <dd>{formatPrice(s.prices.adult)}</dd>
                      {beginners && (
                        <>
                          <dt>Débutants, découverte</dt>
                          <dd>{formatPrice(s.prices.beginner)}</dd>
                        </>
                      )}
                    </>
                  )}
                </dl>
              </div>
              <div className="m-box m-signup">
                <h3>Inscription en ligne</h3>
                {qr && <div className="m-qr" dangerouslySetInnerHTML={{ __html: qr }} />}
                <a href={formUrl} className="m-url">
                  {formUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                </a>
                {s.registrationDeadline && (
                  <p className="m-deadline">
                    <small>Avant le</small>
                    {formatDate(s.registrationDeadline, true)}
                  </p>
                )}
                <p className="m-confirm">Une confirmation vous sera adressée par email.</p>
              </div>
            </aside>
          </div>

          {(s.info || s.rewards) && (
            <div className={`m-cols${s.info && s.rewards ? '' : ' single'}`}>
              {s.info && (
                <Section title="Informations">
                  <p className="m-text">{rich(s.info)}</p>
                </Section>
              )}
              {s.rewards && (
                <Section title="Récompenses">
                  <p className="m-text">{rich(s.rewards)}</p>
                </Section>
              )}
            </div>
          )}

          <div className="m-facts">
            {s.referees && (
              <div>
                <h3>Arbitres</h3>
                <p>{s.referees}</p>
              </div>
            )}
            {contact && (
              <div>
                <h3>Renseignements</h3>
                <p>
                  {s.contactName && (
                    <>
                      {s.contactName}
                      <br />
                    </>
                  )}
                  {s.contactPhone && (
                    <>
                      <a href={`tel:${s.contactPhone.replace(/\s+/g, '')}`}>{s.contactPhone}</a>
                      <br />
                    </>
                  )}
                  {s.contactEmail && <a href={`mailto:${s.contactEmail}`}>{s.contactEmail}</a>}
                </p>
              </div>
            )}
            {payments.length > 0 && (
              <div>
                <h3>Paiement au greffe</h3>
                <p className="m-payments">
                  {payments.map((p) => (
                    <span key={p}>{PAYMENT_METHODS.find((m) => m.code === p)?.label ?? p}</span>
                  ))}
                </p>
              </div>
            )}
          </div>

          {s.closing && <p className="m-closing">{s.closing}</p>}
        </div>

        {partners.length > 0 && (
          <footer className="m-partners">
            {partners.map((p) => (
              <img key={p.id} src={`/api/assets/${p.id}`} alt="" />
            ))}
          </footer>
        )}
      </article>

      {teams.length > 0 && (
        <article className="mandat-page mandat-break" ref={teamsPage}>
          <Header data={data} compact />
          <div className="m-body">
            <h2 className="m-sheet-title">
              Fiche d'inscription des équipes
              <small>À envoyer ou à déposer au greffe avant le début des tirs</small>
            </h2>
            <p className="m-fill">
              <span>Club : </span>
              <span>Responsable : </span>
            </p>
            <div className="m-teams">
              {teams.map((team) => (
                <table key={team} className="m-team">
                  <thead>
                    <tr>
                      <th colSpan={3}>{team}</th>
                    </tr>
                    <tr>
                      <td>Tireur</td>
                      <td>Nom</td>
                      <td>Prénom</td>
                    </tr>
                  </thead>
                  <tbody>
                    {[1, 2, 3, 4].map((n) => (
                      <tr key={n}>
                        <td>{n}</td>
                        <td />
                        <td />
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
