export function fmt(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function parse(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

export function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

/** Mail.app-style date: time today, "wczoraj", weekday this week, else d.mm.yyyy. */
export function mailDate(s) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(s || "");
  if (!m) return s;
  const d = parse(m[1]);
  const today = new Date();
  const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - d) / 86400000);
  if (diff === 0) return m[2] || "dziś";
  if (diff === 1) return "wczoraj";
  if (diff > 1 && diff < 7) return d.toLocaleDateString("pl-PL", { weekday: "long" });
  return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
}

/** "2026-12-03" → "3.12" */
export function short(s) {
  const d = parse(s);
  return d ? `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}` : s;
}
