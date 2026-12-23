import { findAgeCategory, WEAPONS } from "../../shared/categories";
import type { CompetitionStats } from "../../shared/stats";
import type { PublicData } from "../api";

export function History({ data }: { data: PublicData }) {
  const { settings } = data;
  return (
    <>
      <h1>{settings.name}</h1>
      <p className="subtitle">
        {[settings.dates, settings.location].filter(Boolean).join(" · ")}
      </p>
      <div className="alert warn">
        Ce concours est terminé. Les inscriptions sont fermées.
      </div>
      {data.stats && <StatsView stats={data.stats} />}
    </>
  );
}

const label = (code: string) =>
  WEAPONS.find((w) => w.code === code)?.label ??
  findAgeCategory(code)?.label ??
  code;

function Counts({
  title,
  values,
}: {
  title: string;
  values: Record<string, number>;
}) {
  const rows = Object.entries(values).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <div className="card">
      <h3>{title}</h3>
      <div className="bars">
        {rows.map(([key, n]) => (
          <div key={key} className="bar-row">
            <span>{label(key)}</span>
            <span className="bar">
              <span style={{ width: `${(n / max) * 100}%` }} />
            </span>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatsView({ stats }: { stats: CompetitionStats }) {
  return (
    <>
      <div className="stats">
        <div className="stat">
          <strong>{stats.archers}</strong>
          <span>archers</span>
        </div>
        <div className="stat">
          <strong>{stats.entries}</strong>
          <span>tirs (départs)</span>
        </div>
        <div className="stat">
          <strong>{stats.clubs.length}</strong>
          <span>clubs</span>
        </div>
      </div>
      <div className="card">
        <h3>Départs</h3>
        <div className="bars">
          {stats.departs.map((d) => (
            <div key={d.label} className="bar-row">
              <span>{d.label}</span>
              <span className="bar">
                <span
                  style={{
                    width: `${Math.min(100, (d.confirmed / Math.max(1, d.capacity)) * 100)}%`,
                  }}
                />
              </span>
              <strong>
                {d.confirmed}/{d.capacity}
              </strong>
            </div>
          ))}
        </div>
      </div>
      <div className="grid-2">
        <Counts title="Armes" values={stats.byWeapon} />
        <Counts title="Catégories" values={stats.byCategory} />
      </div>
      <div className="card">
        <h3>Clubs</h3>
        <ol className="clubs">
          {stats.clubs.map((c) => (
            <li key={c.club}>
              {c.club} <span className="hint">· {c.archers}</span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
