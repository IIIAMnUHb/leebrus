// The only place that calls fetch (see api-contracts/10-frontend.md).
import { storage } from "../lib/storage.js";

const BASE = "/api/v1";
const listeners = new Set();

export class ApiError extends Error {
  constructor(status, code, message, details, retryAfter) {
    super(message);
    Object.assign(this, { status, code, details, retryAfter });
  }
}

/** Subscribe to "session is gone" events. Returns an unsubscribe function. */
export function onUnauthorized(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function request(path, { method = "GET", body, auth = false, raw = false, signal } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = storage.getToken();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError(0, "NETWORK", "Network error");
  }

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      /* no body */
    }
    const e = payload?.error || {};
    const code = e.code || (res.status >= 500 ? "INTERNAL" : "NETWORK");
    const retryAfter = Number(res.headers.get("Retry-After")) || undefined;
    const error = new ApiError(res.status, code, e.message || res.statusText, e.details, retryAfter);
    if (auth && res.status === 401 && (code === "UNAUTHORIZED" || code === "LIBRUS_REAUTH_FAILED")) {
      storage.clearSession();
      listeners.forEach((fn) => fn(error));
    }
    throw error;
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}

const qs = (params) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};
const L = (path, opts) => request(`/librus${path}`, { auth: true, ...opts });

export const api = {
  login: (login, password) => request("/auth/login", { method: "POST", body: { login, password } }),
  logout: () => request("/auth/logout", { method: "POST", auth: true }),
  session: () => request("/auth/session", { auth: true }),

  me: (o) => L("/me", o),
  overview: (o) => L("/overview", o),
  timetable: (from, o) => L(`/timetable${qs({ from })}`, o),
  grades: (o) => L("/grades", o),
  grade: (id, kind, o) => L(`/grades/${id}${qs({ kind })}`, o),
  absences: (o) => L("/absences", o),
  absence: (id, o) => L(`/absences/${id}`, o),
  homeworkSubjects: (o) => L("/homework/subjects", o),
  homeworkList: (params, o) => L(`/homework${qs(params)}`, o),
  homework: (id, o) => L(`/homework/${id}`, o),
  calendar: (month, year, o) => L(`/calendar${qs({ month, year })}`, o),
  event: (id, o) => L(`/calendar/${id}`, o),
  messages: (folder, o) => L(`/messages${qs({ folder })}`, o),
  message: (folder, id, o) => L(`/messages/${folder}/${id}`, o),
  announcements: (o) => L("/announcements", o),
  /** Downloads an attachment with the bearer token (never put the token in a URL). */
  async downloadAttachment(file) {
    const res = await L(`/attachments${qs({ path: file.path, name: file.name })}`, { raw: true });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name || "attachment";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  },

  stops: (q, limit, o) => request(`/buses/stops${qs({ q, limit })}`, o),
  departures: (id, o) => request(`/buses/stops/${encodeURIComponent(id)}/departures`, o),
};
