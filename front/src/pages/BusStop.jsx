import { useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api/client.js";
import DeparturesList, { LineBadge, useDepartures } from "../components/Departures.jsx";
import { ActionSheet, Group, PinGlyph, Row, Screen } from "../components/ios.jsx";
import { useApi } from "../lib/useApi.js";
import { useFavStops } from "../lib/favorites.js";
import { matchesPin, pinKey, usePinnedBuses } from "../lib/pins.js";
import { MAX_PINNED_BUSES } from "../lib/storage.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { t } from "../i18n.js";
import { Star } from "./Buses.jsx";

export default function BusStop() {
  const { id } = useParams();
  const fav = useFavStops();
  const pins = usePinnedBuses();
  const { isAuthed } = useAuth();
  const q = useDepartures(id);
  const [chosen, setChosen] = useState(null);
  const [notice, setNotice] = useState(null);
  // Name comes from the stop list (cached by the browser for an hour).
  const all = useApi((signal) => api.stops("", 1000, { signal }), []);
  const name = q.data?.stop.name || all.data?.items.find((s) => s.id === id)?.name || t.buses.departures;

  const here = pins.pins.filter((p) => p.stopId === id);
  const asPin = (d) => ({ stopId: id, line: d.line, direction: d.direction });
  const isPinned = (d) => here.some((p) => matchesPin(p, d));

  const actions = chosen
    ? pins.isPinned(asPin(chosen))
      ? [{ label: t.buses.unpinAction, destructive: true, onSelect: () => pins.unpin(asPin(chosen)) }]
      : [
          {
            label: t.buses.pinAction,
            onSelect: () => {
              const ok = pins.pin(asPin(chosen));
              setNotice(ok ? null : t.buses.pinFull.replace("{n}", MAX_PINNED_BUSES));
            },
          },
        ]
    : [];

  return (
    <Screen title={name} back={{ to: "/buses", label: t.nav.buses }} trailing={<Star id={id} fav={fav} large />}>
      <p className="screen-caption">przystanek {id}</p>

      {here.length > 0 && (
        <Group header={t.buses.pinnedHere}>
          {here.map((p) => (
            <Row
              key={pinKey(p)}
              leading={<LineBadge line={p.line} />}
              title={
                <>
                  {p.direction || `Linia ${p.line}`}
                  <PinGlyph />
                </>
              }
              accessory={
                <button type="button" className="btn-plain btn-destructive" onClick={() => pins.unpin(p)}>
                  Odepnij
                </button>
              }
              chevron={false}
            />
          ))}
        </Group>
      )}

      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      <DeparturesList
        stopId={id}
        q={q}
        isPinned={isPinned}
        onSelect={isAuthed ? setChosen : undefined}
        footer={isAuthed ? t.buses.pinHint : null}
      />

      {chosen && (
        <ActionSheet
          title={t.buses.lineTo.replace("{line}", chosen.line).replace("{dir}", chosen.direction)}
          message={name}
          actions={actions}
          onClose={() => setChosen(null)}
        />
      )}
    </Screen>
  );
}
