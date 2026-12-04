import { useEffect } from "react";
import { api } from "../api/client.js";
import { useApi } from "../lib/useApi.js";
import { t } from "../i18n.js";
import { Async } from "./Async.jsx";
import { Group, PinGlyph, Row } from "./ios.jsx";

const REFRESH_MS = 20000;

/** Live departures for a stop, refreshed every 20 s while the tab is visible. */
// Several widgets may show the same stop (two pinned lines): they share one request.
const SHARE_MS = 5000;
const shared = new Map();
function sharedDepartures(stopId) {
  const hit = shared.get(stopId);
  if (hit && Date.now() - hit.at < SHARE_MS) return hit.promise;
  const promise = api.departures(stopId);
  shared.set(stopId, { at: Date.now(), promise });
  promise.catch(() => shared.delete(stopId));
  return promise;
}

export function useDepartures(stopId) {
  const enabled = Boolean(stopId);
  const q = useApi(() => sharedDepartures(stopId), [stopId], { enabled });
  const { reload } = q;
  useEffect(() => {
    if (!enabled) return undefined;
    const tick = () => document.visibilityState === "visible" && reload();
    const id = setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [reload, enabled]);
  return q;
}

export function LineBadge({ line }) {
  return <span className="line-badge">{line}</span>;
}

/** "3 min" → { value: "3", unit: "min" } so the number can be set large. */
export function splitEta(d) {
  const text = d.inText || d.time || "";
  const m = /^(\d+)\s*(min.*)$/i.exec(text);
  return m ? { value: m[1], unit: m[2] } : { value: text, unit: "" };
}

export function Eta({ d }) {
  const { value, unit } = splitEta(d);
  return (
    <span className={`eta ${d.live === false ? "eta-scheduled" : ""}`}>
      <b>{value}</b>
      {unit && <small>{unit}</small>}
    </span>
  );
}

/**
 * Departure board. With `onSelect`, rows are tappable; `isPinned(row)` marks pinned lines.
 */
export default function DeparturesList({ stopId, q: external, onSelect, isPinned, footer }) {
  const own = useDepartures(external ? null : stopId);
  const q = external || own;
  return (
    <Async q={q} isEmpty={(d) => d.departures.length === 0} empty={t.buses.noDepartures}>
      {(d) => (
        <Group
          footer={
            <>
              {footer && <span className="footer-line">{footer}</span>}
              <span className="footer-line">
                {t.buses.updated} {new Date(d.fetchedAt).toLocaleTimeString("pl-PL")}
              </span>
            </>
          }
        >
          {d.departures.map((r, i) => (
            <Row
              key={`${r.line}-${r.order}-${i}`}
              leading={<LineBadge line={r.line} />}
              title={
                <>
                  {r.direction}
                  {isPinned?.(r) && <PinGlyph />}
                </>
              }
              subtitle={
                r.live === false ? t.buses.scheduled : r.inText && r.time && r.inText !== r.time ? r.time : null
              }
              accessory={<Eta d={r} />}
              onClick={onSelect ? () => onSelect(r) : undefined}
              chevron={false}
            />
          ))}
        </Group>
      )}
    </Async>
  );
}
