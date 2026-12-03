// Helpers around GET /librus/absences (api-contracts/02-librus.md).

/** Semester shown by default: II once it has any marks, otherwise I. */
export function currentSemester(data) {
  return data?.semesters?.[1]?.length ? 1 : 0;
}

const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();

/** date → entries, over both semesters. */
export function entriesByDate(data) {
  const map = new Map();
  for (const days of data?.semesters || []) for (const d of days) map.set(d.date, d.entries);
  return map;
}

/**
 * Pairs the lessons of one day with attendance marks. The timetable has no lesson
 * numbers, so the k-th lesson of a subject gets the k-th mark of that subject.
 * @returns Map<lessonIndex, entry>
 */
export function matchLessons(entries = [], lessons) {
  const pool = entries.filter((e) => e.subject);
  const out = new Map();
  for (const { l, i } of lessons) {
    if (!l || l.cancelled) continue;
    const at = pool.findIndex((e) => norm(e.subject) === norm(l.subject));
    if (at >= 0) out.set(i, pool.splice(at, 1)[0]);
  }
  return out;
}

/** Colour of a percentage, like the Screen Time / Health rings. */
export function percentColor(p) {
  if (p == null) return "gray";
  if (p >= 90) return "green";
  if (p >= 80) return "yellow";
  if (p >= 50) return "orange";
  return "red";
}

export const fmtPercent = (p) => (p == null ? "–" : `${p.toLocaleString("pl-PL", { maximumFractionDigits: 1 })}%`);
