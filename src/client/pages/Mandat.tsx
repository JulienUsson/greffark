import QRCode from 'qrcode';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { allowedCategories, dayGroups, formatDate, PAYMENT_METHODS, splitList, youthRange } from '../../shared/mandat';
import { api, formatPrice, type Asset, type PublicData } from '../api';
import { useAsync } from '../components';

export function rich(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}

function Logo({ asset }: { asset?: Asset }) {
  return <div className="mandat-logo">{asset && <img src={`/api/assets/${asset.id}`} alt="" />}</div>;
}

function Header({ data }: { data: PublicData }) {
  const { settings, assets } = data;
  return (
    <header className="mandat-header">
      <Logo asset={assets.find((a) => a.kind === 'header-left')} />
      <div className="mandat-title">
        {settings.organizer && <div className="mandat-organizer">{settings.organizer}</div>}
        <div className="mandat-name">{settings.name}</div>
        {settings.dates && <div className="mandat-name">{settings.dates}</div>}
      </div>
      <Logo asset={assets.find((a) => a.kind === 'header-right')} />
    </header>
  );
}

function mapsUrl(coordinates: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordinates.replace(/\s+/g, ''))}`;
}

export function Mandat() {
  const { slug = '' } = useParams();
  const { data, error } = useAsync(() => api<PublicData>(`/api/competitions/${slug}`), [slug]);
  const [qr, setQr] = useState<string>();
  const formUrl = `${window.location.origin}/c/${slug}`;

  useEffect(() => {
    QRCode.toString(formUrl, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then(setQr);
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
  const hasResults = departs.some((d) => d.results);

  return (
    <div className="mandat-screen">
      <div className="mandat-toolbar no-print">
        <Link to={`/c/${slug}`}>← Inscription</Link>
        <button onClick={() => window.print()}>Imprimer ou enregistrer en PDF</button>
      </div>

      <article className="mandat-page">
        <Header data={data} />

        <p className="mandat-center">
          {s.organizer || 'Le club'} a le plaisir de vous inviter à venir participer à la compétition qu'il organise
          {s.location && <> au {s.location}</>}.
          {s.coordinates && (
            <>
              <br />
              Coord. : <a href={mapsUrl(s.coordinates)}>{s.coordinates}</a>
            </>
          )}
        </p>

        {s.referees && (
          <p className="mandat-center">
            <span className="mandat-red">
              <strong>Arbitre(s)</strong>
            </span>{' '}
            : {s.referees}
          </p>
        )}

        {s.highlight && <p className="mandat-center mandat-highlight">{rich(s.highlight)}</p>}

        <div className="mandat-grid">
          <table className="mandat-schedule">
            <tbody>
              {departs.some((d) => d.day) && (
                <tr>
                  <th>Jours</th>
                  {dayGroups(departs).map((g, i) => (
                    <td key={i} colSpan={g.span} className="mandat-day">
                      {g.day}
                    </td>
                  ))}
                </tr>
              )}
              <tr>
                <th>Départ</th>
                {departs.map((d, i) => (
                  <td key={d.id} className="mandat-day">
                    {i + 1}
                  </td>
                ))}
              </tr>
              <tr>
                <th>Ouverture du greffe</th>
                {departs.map((d) => (
                  <td key={d.id}>{d.greffe}</td>
                ))}
              </tr>
              <tr>
                <th>Début de l'échauffement</th>
                {departs.map((d) => (
                  <td key={d.id}>{d.warmup}</td>
                ))}
              </tr>
              {s.shootingStart && (
                <tr>
                  <th>Début des tirs</th>
                  <td colSpan={departs.length}>{s.shootingStart}</td>
                </tr>
              )}
              {hasResults && (
                <tr>
                  <th>Remise des résultats et pot de l'amitié</th>
                  {departs.map((d) => (
                    <td key={d.id}>{d.results}</td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>

          <aside className="mandat-side">
            <h3 className="mandat-section">Tarifs</h3>
            <dl className="mandat-prices">
              {youth && (
                <>
                  <dt>Jeunes ({youth}) :</dt>
                  <dd>{formatPrice(s.prices.youth)}</dd>
                </>
              )}
              <dt>Adultes :</dt>
              <dd>{formatPrice(s.prices.adult)}</dd>
              {beginners && (
                <>
                  <dt>Débutants, découverte :</dt>
                  <dd>{formatPrice(s.prices.beginner)}</dd>
                </>
              )}
            </dl>
            <h3 className="mandat-section">Inscription</h3>
            <p>
              <a href={formUrl} className="mandat-link">
                Inscription uniquement par le formulaire en ligne
              </a>
            </p>
            {qr && <div className="mandat-qr" dangerouslySetInnerHTML={{ __html: qr }} />}
            <p className="mandat-url">{formUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}</p>
            {s.registrationDeadline && (
              <p className="mandat-deadline">
                Inscription avant le
                <br />
                {formatDate(s.registrationDeadline, true)}
              </p>
            )}
            <p className="mandat-red mandat-center">
              <strong>Une confirmation vous sera adressée</strong>
            </p>
          </aside>
        </div>

        {s.info && (
          <section>
            <h3 className="mandat-section">Informations</h3>
            <p className="mandat-text">{rich(s.info)}</p>
          </section>
        )}

        {s.rewards && (
          <section>
            <h3 className="mandat-section">Récompenses</h3>
            <p className="mandat-text">{rich(s.rewards)}</p>
          </section>
        )}

        {payments.length > 0 && (
          <div className="mandat-payments">
            <span className="mandat-red">
              <strong>Paiement sur place :</strong>
            </span>
            {payments.map((p) => (
              <span key={p} className="mandat-payment">
                {PAYMENT_METHODS.find((m) => m.code === p)?.label ?? p}
              </span>
            ))}
          </div>
        )}

        <p className="mandat-text">
          Merci de vous inscrire par le formulaire
          {s.registrationDeadline && <> avant le {formatDate(s.registrationDeadline, true)}</>}. Inscriptions prises par ordre d'arrivée (
          {capacity} archers par départ). Une confirmation vous sera adressée.
        </p>
        {s.closing && <p className="mandat-center mandat-closing">{s.closing}</p>}

        {partners.length > 0 && (
          <div className="mandat-partners">
            {partners.map((p) => (
              <img key={p.id} src={`/api/assets/${p.id}`} alt="" />
            ))}
          </div>
        )}
      </article>

      {teams.length > 0 && (
        <article className="mandat-page mandat-break">
          <Header data={data} />
          <h3 className="mandat-center">
            FICHE D'INSCRIPTION DES ÉQUIPES
            <br />
            <small>(à envoyer ou à déposer sur place avant le début des tirs)</small>
          </h3>
          <p className="mandat-fill">
            <span>Nom du club : ............................................</span>
            <span>Responsable : ..............................</span>
          </p>
          {teams.map((team) => (
            <table key={team} className="mandat-team">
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
        </article>
      )}
    </div>
  );
}
