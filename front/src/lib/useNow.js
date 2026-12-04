import { useEffect, useState } from "react";

/** Current time, refreshed every `ms` (default: each minute, on the minute) and when the tab comes back. */
export function useNow(ms = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    let interval;
    const timeout = setTimeout(() => {
      tick();
      interval = setInterval(tick, ms);
    }, ms - (Date.now() % ms));
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timeout);
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ms]);
  return now;
}

/** Is lesson `h` (parseHour result) running at `now`? */
export const isRunning = (h, now) => {
  if (!h) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  return h.startMin <= m && m < h.endMin;
};
