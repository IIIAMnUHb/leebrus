import { useCallback, useEffect, useState } from "react";
import { MAX_PINNED_BUSES, storage } from "./storage.js";

const EVENT = "mt:pinnedbuses";

export const pinKey = (p) => `${p.stopId}|${p.line}|${p.direction}`;

/** A departure matches a pin by line and direction (a line can serve two directions). */
export const matchesPin = (pin, d) => d.line === pin.line && (!pin.direction || d.direction === pin.direction);

/** Buses pinned to the Start screen, synced across components and tabs. */
export function usePinnedBuses() {
  const [pins, setPins] = useState(storage.getPinnedBuses);
  useEffect(() => {
    const sync = () => setPins(storage.getPinnedBuses());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const save = (next) => {
    storage.setPinnedBuses(next);
    window.dispatchEvent(new Event(EVENT));
  };

  const isPinned = useCallback((pin) => pins.some((p) => pinKey(p) === pinKey(pin)), [pins]);

  /** Returns false when the limit is reached. */
  const pin = useCallback((p) => {
    const cur = storage.getPinnedBuses();
    if (cur.some((x) => pinKey(x) === pinKey(p))) return true;
    if (cur.length >= MAX_PINNED_BUSES) return false;
    save([...cur, { stopId: p.stopId, line: p.line, direction: p.direction || "" }]);
    return true;
  }, []);

  const unpin = useCallback((p) => save(storage.getPinnedBuses().filter((x) => pinKey(x) !== pinKey(p))), []);

  return { pins, isPinned, pin, unpin, full: pins.length >= MAX_PINNED_BUSES };
}
