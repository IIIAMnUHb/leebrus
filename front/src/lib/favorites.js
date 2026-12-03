import { useCallback, useEffect, useState } from "react";
import { storage } from "./storage.js";

const EVENT = "mt:favstops";

/** Favorite stop ids, synced across components and tabs. */
export function useFavStops() {
  const [ids, setIds] = useState(storage.getFavStops);
  useEffect(() => {
    const sync = () => setIds(storage.getFavStops());
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const toggle = useCallback((id) => {
    const cur = storage.getFavStops();
    storage.setFavStops(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { ids, has: (id) => ids.includes(id), toggle };
}
