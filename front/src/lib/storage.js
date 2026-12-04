// The only module touching localStorage (keys from api-contracts/10-frontend.md).
const KEYS = { token: "mt.token", user: "mt.user", favStops: "mt.favStops", pinnedBuses: "mt.pinnedBuses", installDismissed: "mt.installDismissed", homeAttendance: "mt.homeAttendance", theme: "mt.theme" };
const MAX_FAV_STOPS = 10;
export const MAX_PINNED_BUSES = 12;

const str = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export const storage = {
  getToken: () => localStorage.getItem(KEYS.token),
  getUser: () => readJson(KEYS.user, null),
  setSession(token, user) {
    localStorage.setItem(KEYS.token, token);
    localStorage.setItem(KEYS.user, JSON.stringify(user ?? null));
  },
  clearSession() {
    localStorage.removeItem(KEYS.token);
    localStorage.removeItem(KEYS.user);
  },
  getFavStops() {
    const v = readJson(KEYS.favStops, []);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX_FAV_STOPS) : [];
  },
  setFavStops(ids) {
    localStorage.setItem(KEYS.favStops, JSON.stringify([...new Set(ids)].slice(0, MAX_FAV_STOPS)));
  },
  /** The "add to Home Screen" banner was closed (the row in "Więcej" stays). */
  /** Attendance widget on the Start screen: shown unless switched off in "Więcej". */
  /** "auto" | "light" | "dark" */
  getTheme: () => (["light", "dark"].includes(localStorage.getItem(KEYS.theme)) ? localStorage.getItem(KEYS.theme) : "auto"),
  setTheme: (theme) => (theme === "auto" ? localStorage.removeItem(KEYS.theme) : localStorage.setItem(KEYS.theme, theme)),
  getHomeAttendance: () => localStorage.getItem(KEYS.homeAttendance) !== "0",
  setHomeAttendance: (on) => localStorage.setItem(KEYS.homeAttendance, on ? "1" : "0"),
  getInstallDismissed: () => localStorage.getItem(KEYS.installDismissed) === "1",
  setInstallDismissed: () => localStorage.setItem(KEYS.installDismissed, "1"),
  /** Buses pinned to the Start screen: [{ stopId, line, direction }]. */
  getPinnedBuses() {
    const v = readJson(KEYS.pinnedBuses, []);
    return Array.isArray(v)
      ? v
          .filter((p) => p && str(p.stopId, 12) && str(p.line, 12) && (p.direction === "" || str(p.direction, 120)))
          .map(({ stopId, line, direction }) => ({ stopId, line, direction }))
          .slice(0, MAX_PINNED_BUSES)
      : [];
  },
  setPinnedBuses(pins) {
    localStorage.setItem(KEYS.pinnedBuses, JSON.stringify(pins.slice(0, MAX_PINNED_BUSES)));
  },
};
