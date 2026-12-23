import { Link } from "react-router-dom";
import { formatDate } from "../../shared/mandat";
import { api, type PublicList } from "../api";
import { Brand, useAsync } from "../components";

export function Home() {
  const { data, error } = useAsync(() => api<PublicList>("/api/public"), []);
  return (
    <main className="page">
      <Brand />
      {error && (
        <div className="alert error">
          Impossible de charger la page : {error.message}
        </div>
      )}
      {!data && !error && <p>Chargement…</p>}
      {data && (
        <>
          <h1>Concours</h1>
          {data.competitions.length === 0 && (
            <p className="subtitle">Aucun concours à venir pour le moment.</p>
          )}
          <div className="competitions">
            {data.competitions.map((c) => (
              <Link
                key={c.slug}
                to={`/c/${c.slug}`}
                className="card competition"
              >
                <h2>{c.name}</h2>
                <p className="subtitle">
                  {[c.dates, c.location].filter(Boolean).join(" · ")}
                </p>
                {c.registrationOpen ? (
                  <span className="pill ok">
                    Inscriptions ouvertes
                    {c.registrationDeadline
                      ? ` jusqu'au ${formatDate(c.registrationDeadline)}`
                      : ""}
                  </span>
                ) : (
                  <span className="pill muted">Inscriptions fermées</span>
                )}
              </Link>
            ))}
          </div>
          {data.history.length > 0 && (
            <>
              <h2>Concours passés</h2>
              <div className="competitions">
                {data.history.map((c) => (
                  <Link
                    key={c.slug}
                    to={`/c/${c.slug}`}
                    className="card competition past"
                  >
                    <h3>{c.name}</h3>
                    <p className="subtitle">
                      {[c.dates, c.location].filter(Boolean).join(" · ")}
                    </p>
                    {c.stats && (
                      <span className="hint">
                        {c.stats.archers} archers · {c.stats.clubs.length} clubs
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}
