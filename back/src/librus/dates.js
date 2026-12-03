"use strict";
// Date helpers in the server's local timezone (set TZ=Europe/Warsaw in production).

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fmt(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Parses YYYY-MM-DD strictly (rejects 2026-02-31). Returns a local Date at 00:00 or null. */
function parseDate(s) {
  if (typeof s !== "string" || !DATE_RE.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function mondayOf(d) {
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
}

function daysBetween(a, b) {
  return Math.round((b - a) / 86400000);
}

module.exports = { fmt, parseDate, addDays, mondayOf, daysBetween };
