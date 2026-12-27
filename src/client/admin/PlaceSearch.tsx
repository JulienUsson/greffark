import { useEffect, useRef, useState } from 'react';

export type Place = { venue: string; address: string; coordinates: string };

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: {
    _type: 'address' | 'poi';
    label?: string;
    name?: string | string[];
    postcode?: string | string[];
    city?: string | string[];
    category?: string[];
  };
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

function toPlace(f: Feature): Place & { title: string; detail: string } {
  const p = f.properties;
  const [lon, lat] = f.geometry.coordinates;
  const coordinates = `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  if (p._type === 'poi') {
    const name = first(p.name);
    const town = [first(p.postcode), first(p.city)].filter(Boolean).join(' ');
    return { venue: name, address: town, coordinates, title: name, detail: [p.category?.[0], town].filter(Boolean).join(' · ') };
  }
  return { venue: '', address: p.label ?? '', coordinates, title: p.label ?? '', detail: 'Adresse' };
}

export function PlaceSearch({ onPick }: { onPick: (place: Place) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ReturnType<typeof toPlace>[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) return setResults([]);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const url = `https://data.geopf.fr/geocodage/search?index=poi,address&limit=6&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, { signal: controller.signal });
        const data = (await res.json()) as { features?: Feature[] };
        setResults((data.features ?? []).map(toPlace));
        setActive(0);
        setFailed(false);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') setFailed(true);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const pick = (place: ReturnType<typeof toPlace>) => {
    onPick({ venue: place.venue, address: place.address, coordinates: place.coordinates });
    setQuery('');
    setResults([]);
    setOpen(false);
  };

  return (
    <div className="place-search" ref={box}>
      <label className="field">
        <span>Rechercher la salle ou l'adresse</span>
        <input
          type="search"
          value={query}
          placeholder="ex : COSEC Lempdes, gymnase Thiers, 15 avenue du Progrès Thiers"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!open || results.length === 0) return;
            if (e.key === 'ArrowDown') setActive((i) => (i + 1) % results.length);
            else if (e.key === 'ArrowUp') setActive((i) => (i - 1 + results.length) % results.length);
            else if (e.key === 'Enter') pick(results[active]!);
            else if (e.key === 'Escape') setOpen(false);
            else return;
            e.preventDefault();
          }}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-autocomplete="list"
        />
        <span className="hint">
          {failed ? 'Recherche indisponible : remplissez les champs à la main.' : 'Choisir un résultat remplit la salle, l’adresse et les coordonnées GPS.'}
        </span>
      </label>
      {open && results.length > 0 && (
        <ul className="place-results" role="listbox">
          {results.map((r, i) => (
            <li
              key={`${r.title}-${r.coordinates}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onMouseDown={() => pick(r)}
              onMouseEnter={() => setActive(i)}
            >
              <strong>{r.title}</strong>
              <small>{r.detail}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
