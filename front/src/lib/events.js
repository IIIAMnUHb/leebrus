// Terminarz events (kartkówki, sprawdziany…) placed on the timetable lessons.
const norm = (s) => (s || "").toLowerCase().replace(/\s+/g, " ").trim();
const minutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  return m ? +m[1] * 60 + +m[2] : null;
};

/**
 * Splits one day's events between its lessons:
 *   1. the lesson running at the event's start time (TimeFrom),
 *   2. else the first lesson of the same subject,
 *   3. else the event belongs to the whole day (wycieczka, dzień otwarty…).
 * @param lessons [{ l, i, h }] as on the timetable (h = parseHour result)
 * @returns {{ byLesson: Map<number, object[]>, day: object[] }}
 */
export function placeEvents(events = [], lessons) {
  const byLesson = new Map();
  const day = [];
  const add = (i, e) => byLesson.set(i, [...(byLesson.get(i) || []), e]);
  for (const e of events) {
    const at = minutes(e.timeFrom);
    const byTime = at != null ? lessons.find(({ h }) => h && at >= h.startMin && at < h.endMin) : null;
    const bySubject = e.subject ? lessons.find(({ l }) => norm(l.subject) === norm(e.subject)) : null;
    const hit = byTime || bySubject;
    if (hit) add(hit.i, e);
    else day.push(e);
  }
  return { byLesson, day };
}

/** Tests in red, short tests in orange, everything else blue (like calendar colours in Calendar.app). */
export function eventColor(category = "") {
  const c = category.toLowerCase();
  if (/sprawdzian|test|praca klasowa|klasówka|egzamin/.test(c)) return "red";
  if (/kartkówk|odpowied/.test(c)) return "orange";
  if (/wycieczk|wyjści|apel|uroczyst/.test(c)) return "teal";
  return "blue";
}

/** "kartkówka" → "Kartkówka". */
export const capitalize = (s = "") => s.charAt(0).toUpperCase() + s.slice(1);
