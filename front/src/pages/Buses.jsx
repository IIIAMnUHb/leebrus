import { useEffect, useState } from "react";
import { api } from "../api/client.js";
import { Async } from "../components/Async.jsx";
import { Group, Row, Screen, SearchField } from "../components/ios.jsx";
import { InstallBanner } from "../components/Install.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import { useApi } from "../lib/useApi.js";
import { useFavStops } from "../lib/favorites.js";
import { t } from "../i18n.js";

function useDebounced(value, ms) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function Star({ id, fav, large }) {
  const on = fav.has(id);
  return (
    <button
      type="button"
      className={`star ${on ? "is-on" : ""} ${large ? "star-lg" : ""}`}
      aria-pressed={on}
      aria-label={on ? t.buses.unfavorite : t.buses.favorite}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        fav.toggle(id);
      }}
    >
      <svg width="22" height="22" viewBox="0 0 28 28" aria-hidden="true">
        <path d="M14 3.5l3.1 6.4 7 1-5.1 4.9 1.2 7L14 19.5l-6.2 3.3 1.2-7L3.9 10.9l7-1z" />
      </svg>
    </button>
  );
}

/** Stops sharing a name are opposite sides of the street; tell them apart by id. */
const stopRow = (s, fav) => <Row key={s.id} to={`/buses/${s.id}`} title={s.name} subtitle={`przystanek ${s.id}`} accessory={<Star id={s.id} fav={fav} />} />;

export default function Buses() {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(40);
  const q = useDebounced(query, 250);
  const fav = useFavStops();
  const { isAuthed } = useAuth();
  const results = useApi((signal) => api.stops(q, limit, { signal }), [q, limit]);
  const all = useApi((signal) => api.stops("", 1000, { signal }), [], { enabled: fav.ids.length > 0 });
  const favStops = fav.ids.map((id) => all.data?.items.find((s) => s.id === id) || { id, name: `#${id}` });

  useEffect(() => setLimit(40), [q]);

  return (
    <Screen title={t.nav.buses} toolbar={<SearchField value={query} onChange={setQuery} placeholder={t.buses.search} />}>
      {!isAuthed && !q && <InstallBanner />}
      {!q && favStops.length > 0 && <Group header={t.buses.favorites}>{favStops.map((s) => stopRow(s, fav))}</Group>}
      <Async q={results} isEmpty={(d) => d.items.length === 0} empty={t.buses.noResults}>
        {(d) => (
          <Group header={q ? `${t.buses.results}: ${d.total}` : t.buses.allStops}>
            {d.items.map((s) => stopRow(s, fav))}
            {d.total > d.items.length && (
              <button type="button" className="row is-tappable row-action" onClick={() => setLimit((l) => l + 60)}>
                {t.buses.more}
              </button>
            )}
          </Group>
        )}
      </Async>
    </Screen>
  );
}
