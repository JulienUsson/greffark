import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { findAgeCategory, priceFor, WEAPONS } from '../../shared/categories';
import { competitionSubtitle } from '../../shared/mandat';
import { api, formatPrice, type MyRegistration, type PublicData } from '../api';
import { Brand, FaceBadge, StatusPill, useAsync } from '../components';

export function Manage() {
  const { token } = useParams();
  const [search] = useSearchParams();
  const reg = useAsync(() => api<MyRegistration>(`/api/registrations/${token}`), [token]);
  const slug = reg.data?.competition.slug;
  const pub = useAsync(() => (slug ? api<PublicData>(`/api/competitions/${slug}`) : Promise.resolve(undefined)), [slug]);
  const [busy, setBusy] = useState<number>();
  const [error, setError] = useState<string>();

  if (reg.error) {
    return (
      <main className="page">
        <Brand />
        <div className="alert error">{reg.error.message}</div>
      </main>
    );
  }
  if (!reg.data || !pub.data) {
    return (
      <main className="page">
        <Brand />
        <p>Chargement…</p>
      </main>
    );
  }
  const me = reg.data;
  const { settings, departs } = pub.data;
  const price = priceFor(me.ageCategory, settings.prices);
  const active = me.entries.filter((e) => e.status !== 'cancelled');
  const confirmed = me.entries.filter((e) => e.status === 'confirmed').length;
  const others = departs.filter((d) => !active.some((e) => e.departId === d.id));

  const act = async (departId: number, method: 'POST' | 'DELETE', path = '', question = 'Annuler votre inscription à ce départ ?') => {
    if (method === 'DELETE' && !confirm(question)) return;
    setBusy(departId);
    setError(undefined);
    try {
      reg.setData(await api<MyRegistration>(`/api/registrations/${token}/departs/${departId}${path}`, { method }));
      pub.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <main className="page">
      <Brand />
      <h1>{settings.name}</h1>
      <p className="subtitle">{competitionSubtitle(settings)}</p>
      {search.get('nouveau') && (
        <div className="alert success">Inscription enregistrée. Un email de confirmation vous a été envoyé avec le lien vers cette page.</div>
      )}
      {error && <div className="alert error">{error}</div>}
      <div className="card">
        <h2>
          {me.lastName.toUpperCase()} {me.firstName}
        </h2>
        <p>
          Licence {me.licence} · {me.club}
          <br />
          {WEAPONS.find((w) => w.code === me.weapon)?.label}, {findAgeCategory(me.ageCategory)?.label} {me.sex === 'F' ? 'femme' : 'homme'} ·{' '}
          <FaceBadge face={me.face} />
        </p>
        <CommentEditor token={token!} comment={me.comment} editable={me.editable} onSaved={(comment) => reg.setData({ ...me, comment })} />
      </div>
      {confirmed > 0 && (
        <div className="card greffe-qr">
          <img src={`/api/registrations/${token}/qr.svg`} width={180} height={180} alt="QR code à présenter au greffe" />
          <div>
            <h2>Au greffe</h2>
            <p>Présentez ce QR code à votre arrivée (sur votre téléphone ou imprimé) : il vous pointe et enregistre votre paiement plus vite.</p>
          </div>
        </div>
      )}
      <div className="card">
        <h2>Vos départs</h2>
        {active.length === 0 && <p>Vous n'êtes inscrit à aucun départ.</p>}
        <div className="departs">
          {active.map((e) =>
            e.status === 'offered' ? (
              <div key={e.departId} className="depart offer" style={{ cursor: 'default' }}>
                <span className="label" style={{ gridColumn: '1 / 3' }}>
                  {e.label} <StatusPill status={e.status} />
                </span>
                <span className="offer-text" style={{ gridColumn: '1 / 3' }}>
                  Une place s'est libérée et elle vous est réservée
                  {e.offerExpiresAt ? (
                    <>
                      {' '}
                      jusqu'au <strong>{formatDeadline(e.offerExpiresAt)}</strong>
                    </>
                  ) : null}
                  . Sans réponse, elle sera proposée à l'archer suivant.
                </span>
                <span className="status offer-actions" style={{ gridColumn: '1 / 3' }}>
                  <button className="small" disabled={busy !== undefined} onClick={() => act(e.departId, 'POST', '/accept')}>
                    Je confirme ma place
                  </button>
                  <button
                    className="secondary small"
                    disabled={busy !== undefined}
                    onClick={() => act(e.departId, 'DELETE', '', "Refuser la place ? Elle sera proposée à l'archer suivant et vous quitterez la liste d'attente de ce départ.")}
                  >
                    Je refuse
                  </button>
                </span>
              </div>
            ) : (
              <div key={e.departId} className="depart" style={{ cursor: 'default' }}>
                <span className="label" style={{ gridColumn: '1 / 3' }}>
                  {e.label} <StatusPill status={e.status} />
                  {e.target && <span className="pill target-pill">Cible {e.target}</span>}
                </span>
                <span className="status" style={{ gridColumn: '1 / 3' }}>
                  <button className="danger small" disabled={busy !== undefined} onClick={() => act(e.departId, 'DELETE')}>
                    Annuler ce départ
                  </button>
                </span>
              </div>
            ),
          )}
        </div>
        {active.some((e) => e.status === 'waiting') && (
          <p className="hint">
            {settings.waitlistConfirmHours
              ? `Si une place se libère pour votre blason, vous recevrez un email pour la confirmer : vous aurez ${settings.waitlistConfirmHours} h pour le faire.`
              : 'Si une place se libère pour votre blason, vous serez inscrit automatiquement et prévenu par email.'}
          </p>
        )}
      </div>
      {settings.registrationOpen && others.length > 0 && (
        <div className="card">
          <h2>Ajouter un départ</h2>
          <div className="departs">
            {others.map((d) => {
              const left = d.remaining[me.face];
              return (
                <div key={d.id} className="depart" style={{ cursor: 'default' }}>
                  <span className="label" style={{ gridColumn: '1 / 3' }}>
                    {d.label}{' '}
                    {left > 0 ? <span className="pill ok">{left} place{left > 1 ? 's' : ''}</span> : <span className="pill warn">Liste d'attente</span>}
                  </span>
                  <span className="status" style={{ gridColumn: '1 / 3' }}>
                    <button className="secondary small" disabled={busy !== undefined} onClick={() => act(d.id, 'POST')}>
                      {left > 0 ? "M'inscrire" : "Me mettre en liste d'attente"}
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="card summary">
        <div>
          <div className="hint">À régler au greffe le jour du concours</div>
          <div className="total">{price === null ? 'Tarif à préciser' : formatPrice(price * confirmed)}</div>
        </div>
      </div>
    </main>
  );
}

function formatDeadline(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    .format(new Date(iso))
    .replace(':', ' h ');
}

function CommentEditor({ token, comment, editable, onSaved }: { token: string; comment: string; editable: boolean; onSaved: (comment: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(comment);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!editing) {
    return (
      <div className="my-comment">
        {comment ? (
          <p>
            <span className="hint">Votre commentaire pour l'organisateur :</span>
            <br />
            {comment}
          </p>
        ) : null}
        {editable && (
          <button
            className="secondary small"
            onClick={() => {
              setValue(comment);
              setEditing(true);
            }}
          >
            {comment ? 'Modifier mon commentaire' : "Ajouter un commentaire pour l'organisateur"}
          </button>
        )}
      </div>
    );
  }
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<{ comment: string }>(`/api/registrations/${token}/comment`, { method: 'PUT', body: { comment: value } });
      onSaved(res.comment);
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="my-comment" onSubmit={save}>
      <label className="field">
        <span>Commentaire pour l'organisateur</span>
        <textarea rows={3} maxLength={500} value={value} autoFocus onChange={(e) => setValue(e.target.value)} />
      </label>
      {error && <div className="alert error">{error}</div>}
      <div className="row-actions">
        <button type="submit" disabled={busy || value.trim() === comment}>
          Enregistrer
        </button>
        <button type="button" className="secondary" onClick={() => setEditing(false)}>
          Annuler
        </button>
      </div>
    </form>
  );
}
